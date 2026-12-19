'use strict';
// 엔진이 OSC 7501을 내지 않는 시작 화면만 보충한다. 실제 화면과 선택지가 모두 있어야 감지하며,
// 화면 맨 아래의 선택 안내까지 확인해 지나간 대화나 출력에 섞인 문구는 무시한다.
function startupWait(app, lines) {
  const text = lines.map((line) => String(line).replace(/[│┃╭╮╰╯┌┐└┘─━┬┴┼]/g, ' ').trim())
    .filter(Boolean).join(' ').replace(/\s+/g, ' ');
  if (app === 'copilot') {
    if (/Confirm folder trust/i.test(text) && /Do you trust the files in this folder\?/i.test(text) &&
        /2\.\s*Yes, and remember this folder for future sessions/i.test(text) && /3\.\s*No\s*\(Esc\)/i.test(text) &&
        /(?:enter to select\s*·\s*esc to cancel|Cancel with Esc)\s*$/i.test(text)) return '폴더 신뢰 확인';
  } else if (app === 'codex') {
    if (/Trust this folder\?/i.test(text) && /Trust and continue/i.test(text) && /(?:Back to Agent Command Center|Keep current directory|Quit)/i.test(text) &&
        /(?:enter continue\s*·\s*esc\s+(?:back|quit|cancel))(?:\s*·\s*(?:\^c|ctrl\+c)\s+quit)?\s*$/i.test(text)) return '폴더 신뢰 확인';
    if (/Do you trust the contents of this directory\?|allow Codex to work in this folder/i.test(text) &&
        /Yes, continue/i.test(text) && /No, quit/i.test(text) &&
        /(?:No, quit|Press enter to continue(?: and create a sandbox\.{0,3})?)\s*$/i.test(text)) return '폴더 신뢰 확인';
    if (/Welcome to Codex/i.test(text) && /Sign in with ChatGPT/i.test(text) && /Sign in with Device Code/i.test(text) &&
        /Press enter to continue\s*$/i.test(text)) return '로그인 필요';
  }
  return '';
}

module.exports = { startupWait };
