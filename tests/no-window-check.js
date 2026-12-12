// 자체 시험용: kit/bin/*.js 의 자식 프로세스 호출에 windowsHide 가 있는지 본다.
// 콘솔 없이 뜬 프로세스(상태줄 백그라운드, 훅)가 콘솔 프로그램을 부르면 Windows 가 새 터미널 창을 띄운다.
// 출력: 빠진 곳 "파일:줄" 한 줄씩. 없으면 아무것도 출력하지 않는다.
'use strict';
const fs = require('fs'), path = require('path');
const dir = process.argv[2];
if (!dir) { console.error('usage: node tests/no-window-check.js <dir>'); process.exit(2); }

// 주석과 문자열을 공백으로 치환한 동일 길이 소스를 만들어 괄호·식별자 오탐을 방지한다.
function stripCommentsAndStrings(src) {
  const out = [];
  let i = 0, n = src.length;
  const pushBlank = (s) => { for (let k = 0; k < s.length; k++) out.push(s[k] === '\n' ? '\n' : ' '); };
  while (i < n) {
    const ch = src[i], nx = src[i + 1];
    if (ch === '/' && nx === '/') {
      const start = i; i += 2;
      while (i < n && src[i] !== '\n') i++;
      pushBlank(src.slice(start, i));
    } else if (ch === '/' && nx === '*') {
      const start = i; i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i = Math.min(n, i + 2);
      pushBlank(src.slice(start, i));
    } else if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch, start = i; i++;
      while (i < n) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === q) { i++; break; }
        i++;
      }
      pushBlank(src.slice(start, i));
    } else {
      out.push(ch); i++;
    }
  }
  return out.join('');
}

for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(dir, name), 'utf8');
  const clean = stripCommentsAndStrings(src);
  const re = /\b(execFileSync|execSync|spawnSync|spawn|execFile|exec|fork)\s*\(/g;
  let m;
  while ((m = re.exec(clean))) {
    // RegExp.prototype.exec(...) 호출은 자식 프로세스 호출이 아니다
    const prev = clean.slice(Math.max(0, m.index - 20), m.index);
    if (m[1] === 'exec' && /\.\s*$/.test(prev) && !/\b(?:cp|child_process)\s*\.\s*$/.test(prev)) continue;
    let depth = 0, i = m.index + m[0].length - 1;
    for (; i < clean.length; i++) {
      if (clean[i] === '(') depth++;
      else if (clean[i] === ')' && --depth === 0) break;
    }
    const callText = clean.slice(m.index, i + 1);
    if (!/\bwindowsHide\s*:\s*true\b/.test(callText)) {
      // runChild 등 options 변수에 windowsHide: true 를 담는 경우 같은 함수 블록 앞선 정의도 허용하지 않고 명시적 호출 확인
      // 단 opts 변수를 넘기는 경우 같은 함수 내 const opts = { ... windowsHide: true ... } 확인
      const fnCtx = clean.slice(Math.max(0, m.index - 600), m.index);
      const usesOpts = /,\s*opts\s*\)$/.test(callText) && /\bconst\s+opts\s*=\s*\{[^}]*\bwindowsHide\s*:\s*true\b/.test(fnCtx);
      const usesSpreadOpts = /\.\.\.\s*opts\b/.test(callText) && /\bconst\s+opts\s*=\s*\{[^}]*\bwindowsHide\s*:\s*true\b/.test(fnCtx);
      if (!usesOpts && !usesSpreadOpts) console.log(`${name}:${src.slice(0, m.index).split('\n').length}`);
    }
  }
}
