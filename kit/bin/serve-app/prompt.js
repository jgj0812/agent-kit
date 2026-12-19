'use strict';
// 현재 화면과 엔진의 사람 필요 신호가 함께 확인된 번호 선택 화면만 카드로 읽는다.
// 선택 상태가 실제 터미널에서 확인된 뒤 별도의 Enter로 제출한다.
const NUMBERED = /^\s*([›❯❱⟩>▸▶►»‣→➜➤\uE0B0])?\s*(\d{1,2})\.\s+(.+)$/;
const CODEX_APPROVAL = /^(?:Would you like to (?:run the following command|make the following edits|grant these permissions|send input to (?:the existing terminal|terminal \d+))\?|Do you want to approve network access to .+\?)$/i;
const CLAUDE_APPROVAL = /^(?:Do you want to .+\?|Would you like to proceed\?)$/i;
const COPILOT_APPROVAL = /^(?:Do you want to .+\?|Allow .+\?|Confirm .+\?)$/i;
const AGY_APPROVAL = /^(?:Requesting permission for:|Run this command\?|Do you want to .+\?|Allow .+\?|Proceed\?)$/i;
const COPILOT_FOOTER_NUM = /^Confirm with number keys or ↑\/?↓ keys and Enter,\s*Cancel with Esc$/i;
const isCopilotFooter = (s) => COPILOT_FOOTER_NUM.test(s) || (/\benter to select\b/i.test(s) && /\besc to cancel\b/i.test(s) && /\bto navigate\b/i.test(s));
const isAgyFooter = (s, below) => /↑\/?↓\s+Navigate/i.test(s) && (/\b(?:tab\s+Amend|ctrl\+g|enter|select|submit)\b/i.test(s) || below.some((line) => /^\s*esc to cancel\b/i.test(line)));
const stripBox = (line) => String(line).replace(/^\s*[│┃]\s?(.*)[│┃]\s*$/, '$1').trimEnd();
const stripCopilot = (line) => String(line).replace(/\s*[█▓▒░]\s*$/, '').replace(/^\s*[│┃]\s?(.*?)(?:\s*[│┃])?\s*$/, '$1').trimEnd();

function parsePrompt(engine, rawLines) {
  if (!Array.isArray(rawLines)) return null;
  const raw = rawLines.map((line) => String(line).trimEnd());
  while (raw.length && !raw.at(-1).trim()) raw.pop();
  const lines = raw.map(engine === 'copilot' ? stripCopilot : stripBox);
  while (lines.length && (!lines.at(-1).trim() || /^[\s─━═╰╯└┘]+$/.test(lines.at(-1)))) { lines.pop(); raw.pop(); }
  let end = lines.length - 1;
  let footer = lines.at(-1)?.trim() || '';
  let type, start = -1, multi = false;
  if (engine === 'codex') {
    if (/^(?:Press )?enter to confirm (?:or|\|) esc to cancel$/i.test(footer)) {
      type = 'approval'; start = lines.findLastIndex((line) => CODEX_APPROVAL.test(line.trim()));
    } else if (/\benter to submit (?:answer|all)\b/i.test(footer) && /\besc to interrupt\b/i.test(footer) && /\btab to add notes\b/i.test(footer)) {
      type = 'question'; start = lines.findLastIndex((line) => /^Question \d+\/\d+\b/i.test(line.trim()));
    }
  } else if (engine === 'claude') {
    const isClaudeQ = (s) => /\bEsc to cancel\b/i.test(s) && /\bEnter to (?:select|submit)\b/i.test(s) && /\bto (?:navigate|switch)\b/i.test(s);
    const isClaudeMulti = (s) => /\bEsc to cancel\b/i.test(s) && /\bspace to toggle\b/i.test(s) && /\bto (?:navigate|switch)\b/i.test(s);
    const isClaudeA = (s) => /\bEsc to cancel\b/i.test(s) && /\b(?:Tab to amend|Enter to confirm)\b/i.test(s);
    // Claude Code 하단에 커스텀 상태줄이 붙는 경우를 고려해 끝에서 6줄 이내에서 안내 줄을 찾는다.
    let footerIdx = -1;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 6); i--) {
      const f = lines[i].trim();
      if (isClaudeQ(f) || isClaudeMulti(f) || isClaudeA(f)) { footerIdx = i; break; }
    }
    if (footerIdx >= 0) {
      const tail = raw.slice(footerIdx + 1).filter((line) => line.trim());
      if (tail.length > 4 || tail.some((line) => NUMBERED.test(line))) return null;
      end = footerIdx;
      footer = lines[footerIdx].trim();
      if (isClaudeQ(footer) || isClaudeMulti(footer)) {
        type = 'question';
        multi = isClaudeMulti(footer);
        // 부가 선택지 앞의 경계선과 질문 앞의 경계선을 구분한다.
        const firstOption = lines.slice(0, end).findLastIndex((line) => NUMBERED.exec(line)?.[2] === '1');
        if (firstOption < 1) return null;
        start = lines.slice(0, firstOption).findLastIndex((line) => /^(?:\s*[─━═]{4,}|\s*←\s)/.test(line));
        if (start < 0) start = Math.max(0, firstOption - 4);
      } else {
        type = 'approval'; start = lines.slice(0, end).findLastIndex((line) => CLAUDE_APPROVAL.test(line.trim()));
        if (start >= 0) {
          const detail = lines.slice(0, start).findLastIndex((line) => /^\s*(?:Bash command|Edit file|Create file|Write file|Tool use|Read file)(?:\s*·.*|\s*)$/i.test(line));
          if (detail >= 0) start = detail;
          else return null; // 실행할 명령이나 변경 내용의 머리말이 화면에서 잘렸을 수 있다.
        }
      }
    }
  } else if (engine === 'copilot') {
    // Copilot은 대화상자 아래에 상태줄(좁은 화면에서 여러 줄)이 붙을 수 있으므로 끝에서 12줄 이내의 안내 줄을 찾는다.
    let footerIdx = -1;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 12); i--) {
      if (isCopilotFooter(lines[i].trim())) { footerIdx = i; break; }
    }
    if (footerIdx >= 0) {
      const below = raw.slice(footerIdx + 1).map((line) => line.replace(/\s*[█▓▒░]\s*$/, '')).filter((line) => line.trim());
      const hasBoxClose = below.length > 0 && /^\s*[╰└][─━═]{4,}[╯┘](?:\s*[│┃])?\s*$/.test(below[0]);
      const tail = hasBoxClose ? below.slice(1) : below;
      // 안내 줄 아래에 새 대화/다른 박스가 있으면 지나간 출력으로 보고 무시한다.
      if (tail.length > 8 || tail.some((line) => /^\s*[│┃╭┌]/.test(line) || NUMBERED.test(line))) return null;
      end = footerIdx;
      footer = lines[footerIdx].trim();
      const firstOption = lines.slice(0, end).findLastIndex((line) => NUMBERED.exec(line)?.[2] === '1');
      if (firstOption < 1) return null;
      const outerBoxTop = raw.slice(0, firstOption).findLastIndex((line) => /^\s*[╭┌][─━═]{4,}[╮┐](?:\s*[█▓▒░│┃])?\s*$/.test(line));
      const sepTop = outerBoxTop >= 0 ? outerBoxTop : lines.slice(0, firstOption).findLastIndex((line) => /^\s*[─━═]{4,}\s*$/.test(line));
      start = sepTop >= 0 ? sepTop + 1 : Math.max(0, firstOption - 6);
      const isApproval = lines.slice(start, firstOption).some((line) => COPILOT_APPROVAL.test(line.trim()));
      type = isApproval ? 'approval' : 'question';
    }
  } else if (engine === 'agy') {
    // Antigravity는 안내 줄 아래에 기본 상태줄(esc to cancel · 모델)과 커스텀 상태줄이 붙을 수 있다.
    let footerIdx = -1;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 10); i--) {
      if (isAgyFooter(lines[i].trim(), lines.slice(i + 1))) { footerIdx = i; break; }
    }
    if (footerIdx >= 0) {
      const tail = raw.slice(footerIdx + 1).filter((line) => line.trim());
      if (tail.length > 6 || tail.some((line) => NUMBERED.test(line))) return null;
      end = footerIdx;
      footer = lines[footerIdx].trim();
      const firstOption = lines.slice(0, end).findLastIndex((line) => NUMBERED.exec(line)?.[2] === '1');
      if (firstOption < 1) return null;
      const sepTop = lines.slice(0, firstOption).findLastIndex((line) => /^\s*[─━═]{4,}\s*$/.test(line));
      const reqTop = lines.slice(0, firstOption).findLastIndex((line) => /^Requesting permission for:/i.test(line.trim()));
      if (sepTop >= 0) start = sepTop > 0 && /^\s*(?:Command|Edit file|Write file|Create file|Read file|Tool|MCP)\b/i.test(lines[sepTop - 1]) ? sepTop - 1 : sepTop + 1;
      else if (reqTop >= 0) start = reqTop;
      else start = Math.max(0, firstOption - 6);
      const isApproval = /\btab\s+Amend\b/i.test(footer) || lines.slice(start, firstOption).some((line) => AGY_APPROVAL.test(line.trim()));
      type = isApproval ? 'approval' : 'question';
    }
  }
  if (start < 0 || start >= end) return null;
  const body = lines.slice(start, end);
  const first = body.findIndex((line) => NUMBERED.test(line));
  if (first < 1) return null;
  // 숨겨진 목록·단일 선택 화면에 섞인 체크박스는 터미널에서 처리한다.
  if (body.some((line) => (!multi && /^\s*[›❯]?\s*\[[ xX]\]/.test(line)) || /(?:^|\s)(?:\d+ more (?:options|choices)|(?:scroll|page) to see more)(?:\s|$)/i.test(line))) return null;
  const options = [];
  let selected = -1, hasSubmit = false;
  for (const line of body.slice(first)) {
    const match = NUMBERED.exec(line);
    if (match) {
      if (hasSubmit) return null;
      const number = Number(match[2]);
      if (number !== options.length + 1 || number > 12) return null;
      if (match[1]) { if (selected !== -1) return null; selected = number; }
      const rest = match[3].trim();
      if (multi) {
        const box = /^\[([ xX✓✔])\]\s*(.+)$/.exec(rest);
        if (!box) return null;
        const label = box[2].trim();
        options.push({ number, label, checked: box[1] !== ' ', freeText: /^Type something\b/i.test(label) });
      } else {
        if (/^\[[ xX]\]/.test(rest)) return null;
        options.push(engine === 'claude' && type === 'question' && /^Type something\b/i.test(rest)
          ? { number, label: rest, freeText: true }
          : { number, label: rest });
      }
    } else if (line.trim()) {
      if (multi) {
        const sub = /^\s*([›❯❱⟩>▸▶►»‣→➜➤\uE0B0])?\s*Submit\s*$/i.exec(line);
        if (sub) {
          if (hasSubmit) return null;
          hasSubmit = true;
          if (sub[1]) { if (selected !== -1) return null; selected = options.length + 1; }
          continue;
        }
      }
      if (/^\s*[›❯❱⟩>▸▶►»‣→➜➤\uE0B0]/.test(line)) return null;
      if (/^[\s─━═]+$/.test(line)) continue;
      if (hasSubmit) return null;
      options.at(-1).label += '\n' + line.trim();
    }
  }
  if (options.length < 2 || selected === -1) return null;
  if (multi && !hasSubmit) return null;
  if (type === 'approval' && (!options.some((o) => /^Yes\b/i.test(o.label)) || !options.some((o) => /^No\b/i.test(o.label)))) return null;
  if (engine === 'claude' && type === 'question' && !options.some((o) => /^(?:Type something|Submit)\b/i.test(o.label))) return null;
  const detailRaw = engine === 'copilot'
    ? body.slice(0, first).map(stripCopilot).filter((line) => !/^\s*[╭╮╰╯┌┐└┘─━═]+\s*$/.test(line))
    : engine === 'agy'
      ? body.slice(0, first).filter((line) => !/^\s*[─━═]{4,}\s*$/.test(line))
      : engine === 'claude' && type === 'question'
        ? body.slice(0, first).filter((line) => !/^\s*[─━═]{4,}\s*$/.test(line)).map((line) => line.replace(/^\s*[│┃]\s?/, ''))
        : body.slice(0, first);
  const detail = detailRaw.join('\n').trim();
  if (!detail) return null;
  if (type === 'approval') {
    if (/(?:\b\d+ lines? (?:hidden|omitted)\b|\b(?:truncated|show more)\b|…|^\s*\.{3}\s*$)/im.test(detail)) return null;
    const detailLines = detail.split('\n').filter((line) => line.trim());
    if (engine === 'claude' && detailLines.length < 3) return null;
    if ((engine === 'copilot' || engine === 'agy') && detailLines.length < 2) return null;
    if (engine === 'agy' && /^Requesting permission for:$/i.test(detailLines.at(-1).trim())) return null;
    if (engine === 'codex' && /^Would you like to run the following command\?/i.test(detail) && !detailLines.some((line) => /^\s*\$\s*\S/.test(line))) return null;
    if (engine === 'codex' && /^Would you like to grant these permissions\?/i.test(detail) && !detailLines.some((line) => /^\s*Permission rule:\s*\S/i.test(line))) return null;
  }
  return multi ? { type, multi: true, detail, options, selected, footer } : { type, detail, options, selected, footer };
}

module.exports = { parsePrompt };
