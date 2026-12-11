// 자체 시험용: kit/bin/*.js 의 자식 프로세스 호출에 windowsHide 가 있는지 본다.
// 콘솔 없이 뜬 프로세스(상태줄 백그라운드, 훅)가 콘솔 프로그램을 부르면 Windows 가 새 터미널 창을 띄운다.
// 출력: 빠진 곳 "파일:줄" 한 줄씩. 없으면 아무것도 출력하지 않는다.
const fs = require('fs'), path = require('path');
const dir = process.argv[2];
for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(dir, name), 'utf8');
  const re = /\b(execFileSync|execSync|spawnSync|spawn|execFile)\(/g;
  let m;
  while ((m = re.exec(src))) {
    let depth = 0, i = m.index + m[0].length - 1;
    for (; i < src.length; i++) { if (src[i] === '(') depth++; else if (src[i] === ')' && --depth === 0) break; }
    if (!/windowsHide\s*:\s*true/.test(src.slice(m.index, i))) console.log(`${name}:${src.slice(0, m.index).split('\n').length}`);
  }
}
