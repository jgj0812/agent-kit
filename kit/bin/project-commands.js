// 프로젝트 AGENTS.md 의 명령표(빌드·테스트·lint·의존성)에서 명령을 읽는다.
// agy-perms.js(agy 권한 규칙)와 copilot-args.js(Copilot 허용 도구)가 같이 쓴다.
//   projectCommands(dir) → { cmds: [{ purpose, cmd }], note? }
//   commandPrefix(cmd)   → 자리표시자(<파일>, {경로}, [옵션]) 앞까지 { prefix, midToken } (없으면 null)
'use strict';
const fs = require('fs');
const path = require('path');

function projectCommands(dir, { splitCommands = true } = {}) {
  const f = path.join(dir, 'AGENTS.md');
  if (!fs.existsSync(f)) return { cmds: [], note: `AGENTS.md 없음: ${f}` };
  const text = fs.readFileSync(f, 'utf8');
  const want = /빌드|build|테스트|test|lint|format|의존성|install/i;
  const skip = /개발 실행|dev|run\b.*서버/i;
  const cmds = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/);
    if (!m || !want.test(m[1]) || skip.test(m[1])) continue;
    for (const b of m[2].matchAll(/`([^`]+)`/g)) {
      const c = b[1].trim();
      if (!c || /\{\{|^-$|없음|해당 없음/.test(c)) continue;
      if (!splitCommands) { cmds.push({ purpose: m[1], cmd: c }); continue; }
      // "npm run lint && npm run format" 처럼 이어진 명령은 나눠서 각각 허용
      for (const part of c.split(/\s*(?:&&|;|\|\|)\s*/)) if (part.trim()) cmds.push({ purpose: m[1], cmd: part.trim() });
    }
  }
  return { cmds };
}

// "npx vitest run <파일>"  → { prefix: 'npx vitest run', midToken: false }
// "go test ./<패키지경로>" → { prefix: 'go test ./',     midToken: true }  (자리표시자가 낱말 중간)
function commandPrefix(cmd) {
  let c = String(cmd).replace(/\s+/g, ' ').trim();
  const cut = c.search(/[<{\[]/);
  const midToken = cut > 0 && !/\s/.test(c[cut - 1]);
  if (cut >= 0) c = c.slice(0, cut).trim();
  return c ? { prefix: c, midToken } : null;
}

module.exports = { projectCommands, commandPrefix };
