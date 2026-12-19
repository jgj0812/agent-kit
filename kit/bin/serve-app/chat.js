'use strict';
// 웹 채팅은 AI공방이 이미 쥐고 있는 세션의 대화 번호로만 기록을 읽는다.
// 원문 저장·임의 파일 경로 API 없이 사용자에게 보이는 메시지와 도구 상태만 뽑는다.
const fs = require('fs'), path = require('path'), os = require('os');
const { claudeSlug, scan } = require('./conv');
const { wsKey } = require('./workspace');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BYTES = 4 * 1024 * 1024, MAX_MESSAGES = 160, MAX_TEXT = 16000;
const supported = (s) => s && s.kind === 'conductor' && s.run !== 'shell' && ['claude', 'codex', 'copilot', 'agy'].includes(s.engine);

function confirmed(s) {
  if (s.chatBound) return true;
  const args = s.args || [];
  if (s.engine === 'codex') return args[0] === 'resume' && args[1] === s.convId;
  if (s.engine === 'copilot') return scan('copilot', args).id === s.convId;
  if (s.engine === 'agy') return scan('agy', args).id === s.convId;
  return !args.includes('--fork-session') && scan('claude', args).id === s.convId;
}

function unquoteYaml(v) {
  const s = String(v || '').trim();
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    try { return JSON.parse(s); } catch (_) { return s.slice(1, -1); }
  }
  if (s.length >= 2 && s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  return s;
}

function copilotValid(file, root, s) {
  if (!inside(root, file)) return false;
  const head = readHead(file);
  if (head?.type === 'session.start' && typeof head.data?.sessionId === 'string' && head.data.sessionId.toLowerCase() !== s.convId.toLowerCase()) return false;
  let cwd = head?.type === 'session.start' ? (head.data?.context?.cwd || head.data?.cwd || '') : '';
  if (!cwd) {
    const ws = inside(root, path.join(path.dirname(file), 'workspace.yaml'));
    if (ws) {
      try {
        const y = fs.readFileSync(ws, 'utf8');
        const m = y.match(/^cwd:\s*(.+)$/m);
        if (m) cwd = unquoteYaml(m[1]);
      } catch (_) {}
    }
  }
  return typeof cwd === 'string' && !!cwd && wsKey(cwd) === wsKey(s.cwd);
}

function inside(root, file) {
  try {
    const base = fs.realpathSync(root), real = fs.realpathSync(file), relative = path.relative(base, real);
    return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative) && fs.statSync(real).isFile() ? real : null;
  } catch (_) { return null; }
}
function entries(dir) { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return []; } }
function readHead(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r'); const b = Buffer.alloc(256 * 1024);
    const n = fs.readSync(fd, b, 0, b.length, 0);
    return JSON.parse(b.subarray(0, n).toString('utf8').split('\n')[0]);
  } catch (_) { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

function transcript(s, home = os.homedir()) {
  if (!supported(s) || !UUID.test(s.convId || '') || !confirmed(s)) return null;
  // 별도 엔진 설정 폴더는 이 PC에서 직접 시작한 칸의 환경에만 들어온다.
  const env = s.baseEnv || process.env;
  if (s.engine === 'claude') {
    const root = path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects');
    return inside(root, path.join(root, claudeSlug(s.cwd), `${s.convId}.jsonl`));
  }
  if (s.engine === 'copilot') {
    const root = path.join(env.COPILOT_HOME || path.join(home, '.copilot'), 'session-state');
    const file = inside(root, path.join(root, s.convId, 'events.jsonl')) || inside(root, path.join(root, `${s.convId}.jsonl`));
    return file && copilotValid(file, root, s) ? file : null;
  }
  if (s.engine === 'agy') {
    const root = path.join(env.AGY_DATA_DIR || path.join(home, '.gemini', 'antigravity-cli'), 'brain');
    return inside(root, path.join(root, s.convId, '.system_generated', 'logs', 'transcript.jsonl'));
  }
  const root = path.join(env.CODEX_HOME || path.join(home, '.codex'), 'sessions');
  const suffix = `-${s.convId.toLowerCase()}.jsonl`;
  function find(dir, depth) {
    for (const e of entries(dir).sort((a, b) => b.name.localeCompare(a.name))) {
      if (depth && e.isDirectory() && /^\d{2,4}$/.test(e.name)) {
        const file = find(path.join(dir, e.name), depth - 1); if (file) return file;
      } else if (e.isFile() && e.name.startsWith('rollout-') && e.name.toLowerCase().endsWith(suffix)) {
        const file = inside(root, path.join(dir, e.name)); if (!file) continue;
        const row = readHead(file), meta = row?.payload;
        if (row?.type === 'session_meta' && typeof meta?.id === 'string' && meta.id.toLowerCase() === s.convId.toLowerCase() &&
            meta.cwd && wsKey(meta.cwd) === wsKey(s.cwd)) return file;
      }
    }
    return null;
  }
  return find(root, 3);
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((b) => b && ['text', 'Text', 'input_text', 'output_text'].includes(b.type) && typeof b.text === 'string').map((b) => b.text).join('\n');
}
function message(role, text, timestamp, key) {
  if (typeof text !== 'string' || !text.trim()) return null;
  return { id: key, role, text: text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + '\n… (내용 일부 생략)' : text, at: typeof timestamp === 'string' ? timestamp : '' };
}
function formatClaudeCommand(content) {
  const name = content.match(/<command-name>([\s\S]*?)<\/command-name>/)?.[1]?.trim();
  if (!name) return content;
  const args = content.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1]?.trim();
  return args ? `${name} ${args}` : name;
}
function formatAskQuestion(input) {
  const qs = Array.isArray(input?.questions) ? input.questions : [];
  if (!qs.length) return '';
  return qs.map((q) => {
    const head = typeof q?.header === 'string' && q.header.trim() ? `[${q.header.trim()}] ` : '';
    const text = typeof q?.question === 'string' ? q.question.trim() : '';
    return head + text;
  }).filter(Boolean).join('\n');
}
function formatAskAnswer(row, block) {
  const res = row?.toolUseResult;
  if (res && typeof res === 'object' && res.answers && typeof res.answers === 'object') {
    const headers = new Map();
    if (Array.isArray(res.questions)) {
      for (const q of res.questions) {
        if (typeof q?.question === 'string' && typeof q?.header === 'string' && q.header.trim()) headers.set(q.question, q.header.trim());
      }
    }
    const lines = Object.entries(res.answers)
      .filter(([, v]) => typeof v === 'string' && v.trim())
      .map(([k, v]) => `${headers.has(k) ? `[${headers.get(k)}] ` : ''}${v.trim()}`);
    if (lines.length) return lines.join('\n');
  }
  const raw = typeof block?.content === 'string' ? block.content.trim() : '';
  const m = raw.match(/^(?:Your questions have been answered|User has answered your questions):\s*([\s\S]+)$/i);
  return m ? m[1].trim() : '';
}
function parseClaude(row, offset, id) {
  if (!row || row.isSidechain || row.isMeta || row.sessionId !== id || !['user', 'assistant'].includes(row.type)) return [];
  const content = row.message?.content, key = row.uuid || String(offset), out = [];
  if (typeof content === 'string') {
    if (row.type === 'user' && /^\s*<local-command-(?:stdout|stderr|caveat)>/.test(content)) return [];
    const text = row.type === 'user' && content.includes('<command-name>') ? formatClaudeCommand(content) : content;
    return [message(row.type, text, row.timestamp, key)].filter(Boolean);
  }
  if (!Array.isArray(content)) return [];
  for (const [i, block] of content.entries()) {
    const bid = `${key}:${i}`;
    if (block?.type === 'text') out.push(message(row.type, block.text, row.timestamp, bid));
    else if (block?.type === 'thinking' && row.type === 'assistant' && row.thinkingDisplay === 'updates') {
      out.push(message('assistant', block.thinking, row.timestamp, bid));
    } else if (block?.type === 'tool_use' && row.type === 'assistant') {
      const q = block.name === 'AskUserQuestion' ? formatAskQuestion(block.input) : '';
      if (q) out.push(message('assistant', q, row.timestamp, bid));
      else out.push(message('tool', `${block.name || '도구'} 실행`, row.timestamp, bid));
    } else if (block?.type === 'tool_result' && row.type === 'user') {
      const a = !block.is_error ? formatAskAnswer(row, block) : '';
      if (a) out.push(message('user', a, row.timestamp, bid));
      else out.push(message('tool', block.is_error ? '도구 실패' : '도구 결과 수신', row.timestamp, bid));
    }
  }
  return out.filter(Boolean);
}
function parseCodex(row, offset, id) {
  // response_item에는 모델용 지침과 같은 메시지의 복사본도 있다. 사용자에게 표시되는 event_msg만 사용한다.
  if (row?.type !== 'event_msg') return [];
  const p = row.payload || {}, item = p.item || {}, key = item.id || String(offset);
  if (p.thread_id && p.thread_id !== id) return [];
  let role, text;
  if (p.type === 'user_message' || p.type === 'agent_message') { role = p.type === 'user_message' ? 'user' : 'assistant'; text = p.message; }
  else if (p.type === 'item_completed') {
    if (item.type === 'UserMessage' || item.type === 'AgentMessage') { role = item.type === 'UserMessage' ? 'user' : 'assistant'; text = textOf(item.content); }
    else if (['CommandExecution', 'FileChange', 'McpToolCall', 'WebSearch', 'DynamicToolCall'].includes(item.type)) {
      role = 'tool'; const label = { CommandExecution: '명령 실행', FileChange: '파일 변경', McpToolCall: item.tool || 'MCP 도구', WebSearch: '웹 검색', DynamicToolCall: '도구 실행' }[item.type];
      const status = { completed: '완료', failed: '실패', running: '실행 중', in_progress: '실행 중', declined: '거절', interrupted: '중단' }[item.status];
      text = `${label}${Number.isInteger(item.exit_code) ? ` · 종료코드 ${item.exit_code}` : ''}${status ? ` · ${status}` : ''}`;
    }
  }
  return role ? [message(role, text, row.timestamp, key)].filter(Boolean) : [];
}
function parseCopilot(row, offset) {
  if (!row || typeof row !== 'object' || typeof row.type !== 'string') return [];
  const d = row.data && typeof row.data === 'object' ? row.data : {};
  if (d.parentToolCallId || row.agentId) return [];
  const key = row.id || String(offset);
  if (row.type === 'user.message') return [message('user', textOf(d.content), row.timestamp, key)].filter(Boolean);
  if (row.type === 'assistant.message') return [message('assistant', textOf(d.content), row.timestamp, key)].filter(Boolean);
  if (row.type === 'tool.execution_start') return [message('tool', `${d.toolName || d.name || '도구'} 실행`, row.timestamp, key)].filter(Boolean);
  if (row.type === 'tool.execution_complete') {
    const name = d.toolName || d.name || '';
    const failed = d.success === false || !!d.error;
    const label = name ? `${name} ${failed ? '실패' : '완료'}` : (failed ? '도구 실패' : '도구 결과 수신');
    return [message('tool', label, row.timestamp, key)].filter(Boolean);
  }
  if (row.type === 'session.error' && d.message) return [message('tool', `오류 · ${String(d.message).slice(0, 200)}`, row.timestamp, key)].filter(Boolean);
  return [];
}
function parseAgy(row, offset) {
  if (!row || typeof row !== 'object' || typeof row.type !== 'string') return [];
  const key = row.step_index != null ? String(row.step_index) : String(offset);
  if (row.type === 'USER_INPUT' && row.source === 'USER_EXPLICIT') {
    const raw = String(row.content || '');
    const m = raw.match(/<USER_REQUEST>\r?\n?([\s\S]*?)\r?\n?<\/USER_REQUEST>/);
    return [message('user', m ? m[1] : raw, row.created_at, `u:${key}`)].filter(Boolean);
  }
  if (row.type === 'PLANNER_RESPONSE' && row.source === 'MODEL') {
    const out = [];
    if (typeof row.content === 'string') out.push(message('assistant', row.content, row.created_at, `a:${key}`));
    if (Array.isArray(row.tool_calls)) {
      for (const [i, tc] of row.tool_calls.entries()) {
        if (tc && typeof tc === 'object') out.push(message('tool', `${tc.name || '도구'} 실행`, row.created_at, `t:${key}:${i}`));
      }
    }
    return out.filter(Boolean);
  }
  if (row.type === 'GENERIC' && row.source === 'MODEL') {
    const label = row.error ? '도구 실패' : Number.isInteger(row.exit_code) ? `명령 실행 · 종료코드 ${row.exit_code}` : '도구 결과 수신';
    return [message('tool', label, row.created_at, `r:${key}`)].filter(Boolean);
  }
  return [];
}

function createChat({ home = os.homedir(), maxBytes = MAX_BYTES, maxMessages = MAX_MESSAGES } = {}) {
  const cache = new Map();
  const waiting = (s) => ({ available: true, waiting: true, revision: `${s.convId || s.id}:${s.startedAt}:waiting`, messages: [], hasMore: false, oldestOffset: 0 });
  const parseLine = (s, row, offset) => (
    s.engine === 'claude' ? parseClaude(row, offset, s.convId)
      : s.engine === 'copilot' ? parseCopilot(row, offset)
      : s.engine === 'agy' ? parseAgy(row, offset)
      : parseCodex(row, offset, s.convId)
  );
  function readRange(s, fd, start, end, skipIncompleteTail) {
    const size = Math.max(0, end - start);
    if (!size) return { messages: [], first: 0 };
    const buf = Buffer.alloc(size);
    const len = fs.readSync(fd, buf, 0, size, start), data = buf.subarray(0, len);
    let first = start ? data.indexOf(10) + 1 : 0;
    if (start && !first) first = data.length;
    const lines = data.subarray(first).toString('utf8').split('\n');
    if (skipIncompleteTail && (!data.length || data[data.length - 1] !== 10)) lines.pop(); // 아직 쓰는 줄은 다음 요청에서 읽음
    const messages = [], seen = new Set(); let offset = start + first;
    for (const line of lines) {
      let row; try { row = JSON.parse(line); } catch (_) {}
      if (row) {
        for (const m of parseLine(s, row, offset)) {
          if (seen.has(m.id)) continue;
          seen.add(m.id); messages.push({ ...m, _offset: offset });
        }
      }
      offset += Buffer.byteLength(line) + 1;
    }
    return { messages, first };
  }
  function sliceTail(messages, limit, maxChars) {
    const kept = [];
    let chars = 0;
    for (let i = messages.length - 1; i >= 0 && kept.length < limit; i--) {
      chars += messages[i].text.length;
      if (chars > maxChars && kept.length > 0) break;
      kept.unshift(messages[i]);
    }
    return { items: kept, dropped: messages.length - kept.length };
  }
  const stripOffset = (list) => list.map(({ _offset, ...m }) => m);

  function read(s, revision, opts = {}) {
    if (!supported(s)) return { available: false, reason: '이 엔진은 터미널 화면에서 이용해 주세요.' };
    if (!s.convId || !UUID.test(s.convId)) return waiting(s);
    if (!confirmed(s)) return waiting(s);
    let item = cache.get(s.id);
    if (item?.convId === s.convId && !item.file && item.retryAt > Date.now()) return waiting(s);
    if (!item || item.convId !== s.convId || !item.file || inside(item.root, item.file) !== item.file) {
      const file = transcript(s, home);
      if (!file) {
        cache.set(s.id, { convId: s.convId, retryAt: Date.now() + 2500 });
        if (cache.size > 100) cache.delete(cache.keys().next().value);
        return waiting(s);
      }
      // 매번 같은 번호를 다시 찾지 않되, 파일은 실제 경로·번호가 바뀌면 다시 검증한다.
      const env = s.baseEnv || process.env;
      const baseRoot = s.engine === 'copilot' ? path.join(env.COPILOT_HOME || path.join(home, '.copilot'), 'session-state') : path.dirname(file);
      item = { convId: s.convId, file, root: path.dirname(file), baseRoot, revision: '', messages: [], truncated: false, hasMore: false, oldestOffset: 0 };
      cache.set(s.id, item);
      if (cache.size > 100) cache.delete(cache.keys().next().value);
    }
    let fd;
    try {
      fd = fs.openSync(item.file, 'r'); const stat = fs.fstatSync(fd);
      if (!stat.isFile()) return waiting(s);
      const next = `${s.convId}:${s.startedAt}:${stat.size}:${stat.mtimeMs}`;
      const before = Number.isInteger(opts?.before) && opts.before > 0 ? opts.before : null;
      if (before !== null) {
        if (s.engine === 'codex') {
          const head = readHead(item.file), meta = head?.payload;
          if (head?.type !== 'session_meta' || String(meta?.id || '').toLowerCase() !== s.convId.toLowerCase() || !meta?.cwd || wsKey(meta.cwd) !== wsKey(s.cwd)) {
            cache.delete(s.id); return waiting(s);
          }
        } else if (s.engine === 'copilot' && !copilotValid(item.file, item.baseRoot, s)) {
          cache.delete(s.id); return waiting(s);
        }
        let cursor = Math.min(before, stat.size);
        const pageLimit = Math.max(1, Math.min(maxMessages, 80));
        for (let tries = 0; tries < 4 && cursor > 0; tries++) {
          const start = Math.max(0, cursor - maxBytes);
          const { messages, first } = readRange(s, fd, start, cursor, false);
          if (messages.length) {
            const { items, dropped } = sliceTail(messages, pageLimit, 120000);
            const oldestOffset = dropped > 0 ? items[0]._offset : (start + first);
            const hasMore = dropped > 0 || start > 0;
            return { available: true, revision: next, messages: stripOffset(items), hasMore, oldestOffset, truncated: hasMore };
          }
          if (start === 0) return { available: true, revision: next, messages: [], hasMore: false, oldestOffset: 0, truncated: false };
          cursor = start + first;
          if (cursor >= before) break;
        }
        return { available: true, revision: next, messages: [], hasMore: cursor > 0, oldestOffset: cursor, truncated: cursor > 0 };
      }
      if (revision === next) return { available: true, revision: next, unchanged: true };
      if (item.revision !== next) {
        if (s.engine === 'codex') {
          const head = readHead(item.file), meta = head?.payload;
          if (head?.type !== 'session_meta' || String(meta?.id || '').toLowerCase() !== s.convId.toLowerCase() || !meta?.cwd || wsKey(meta.cwd) !== wsKey(s.cwd)) {
            cache.delete(s.id); return waiting(s);
          }
        } else if (s.engine === 'copilot' && !copilotValid(item.file, item.baseRoot, s)) {
          cache.delete(s.id); return waiting(s);
        }
        const start = Math.max(0, stat.size - maxBytes);
        const { messages, first } = readRange(s, fd, start, stat.size, true);
        const { items, dropped } = sliceTail(messages, maxMessages, 240000);
        item.messages = stripOffset(items);
        item.oldestOffset = dropped > 0 && items.length ? items[0]._offset : (start + first);
        item.hasMore = dropped > 0 || start > 0;
        item.truncated = item.hasMore;
        item.revision = next;
      }
      return { available: true, revision: next, messages: item.messages, truncated: item.truncated, hasMore: item.hasMore, oldestOffset: item.oldestOffset };
    } catch (_) { cache.delete(s.id); return waiting(s); }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  return { read };
}

module.exports = { createChat, supported, transcript, parseClaude, parseCodex, parseCopilot, parseAgy, UUID };
