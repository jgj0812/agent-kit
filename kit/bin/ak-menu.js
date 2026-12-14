#!/usr/bin/env node
// ak 만 쳤을 때의 선택지 창. ak 가 부른다.
//   ak-menu.js <제목> <기본 id> <id|이름|안 되는 이유> ...
//   이유가 비어 있는 항목만 고를 수 있다. 고른 id 를 stdout 에 출력 (화면은 stderr 에 그린다 — ak 가 $(...) 로 받으므로)
//   키: ↑↓(또는 k·j) 이동, 숫자 바로 고르기, Enter 결정, q·Esc·Ctrl+C 그만
//   키 입력 창이 아니면(파이프 등) 번호·이름을 한 줄로 받는다
// 종료코드: 0 고름, 1 그만, 2 고를 수 없는 값
// 시험용: AK_MENU_KEYS="down,down,enter" (up·down·enter·q·1~9) — 키 입력 창 없이 선택지 창 동작을 흉내
'use strict';
const [title, def, ...raw] = process.argv.slice(2);
const suffix = id => process.env.AK_TEAM_START === '1' ? '' : ' ak ' + id;
const items = raw.map((s) => { const [id, name, why] = s.split('|'); return { id: id || '', name: name || id || '', why: why || '' }; });
const ok = items.filter((x) => !x.why);
const err = process.stderr;
if (!ok.length) process.exit(2);
let cur = Math.max(0, ok.findIndex((x) => x.id === def));
const done = (code, id) => { if (id) process.stdout.write(id + '\n'); process.exit(code); };

const SIM = process.env.AK_MENU_KEYS;
if (!process.stdin.isTTY && !SIM) {   // 줄 입력
  err.write(`${title}\n`);
  ok.forEach((x, i) => err.write(`  ${i + 1}) ${x.name.padEnd(12)}${suffix(x.id)}\n`));
  items.filter((x) => x.why).forEach((x) => err.write(`     ${x.name.padEnd(12)} (${x.why})\n`));
  err.write(`번호나 이름 (Enter=${ok[cur].id}, q=그만): `);
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => { buf += d; if (buf.includes('\n')) pick(buf.split('\n')[0]); });
  process.stdin.on('end', () => pick(buf));
  function pick(a) {
    a = a.trim();
    if (!a) done(0, ok[cur].id);
    if (/^q$/i.test(a)) done(1);
    const n = /^\d+$/.test(a) ? ok[+a - 1] : ok.find((x) => x.id === a);
    if (!n) { err.write(`ak: 고를 수 없는 값: ${a}\n`); done(2); }
    done(0, n.id);
  }
} else {   // 선택지 창
  const DIM = '\x1b[2m', BOLD = '\x1b[1m', CYAN = '\x1b[36m', OFF = '\x1b[0m';
  const lines = items.length + 2;
  let drawn = false;
  const draw = () => {
    let s = drawn ? `\x1b[${lines}A` : '';
    s += `\x1b[2K${BOLD}${title}${OFF}\n`;
    for (const x of items) {
      if (x.why) { s += `\x1b[2K    ${DIM}${x.name.padEnd(12)} ${x.why}${OFF}\n`; continue; }
      const i = ok.indexOf(x), on = i === cur;
      s += `\x1b[2K  ${on ? `${CYAN}❯ ${BOLD}` : '  '}${i + 1}. ${x.name.padEnd(12)}${OFF}${DIM}${suffix(x.id)}${OFF}\n`;
    }
    s += `\x1b[2K${DIM}  ↑↓ 이동 · Enter 선택 · q 그만${OFF}\n`;
    err.write(s); drawn = true;
  };
  const finish = (code, id) => { if (!SIM && process.stdin.isTTY) { try { process.stdin.setRawMode(false); } catch (_) {} } err.write('\x1b[?25h'); done(code, id); };
  process.on('SIGTERM', () => finish(1));
  process.on('SIGINT', () => finish(1));
  err.write('\x1b[?25l'); draw();
  const onKey = (k) => {
    if (k === '\u0003' || k === 'q' || k === 'Q' || k === '\u001b') return finish(1);
    if (k === '\r' || k === '\n') return finish(0, ok[cur].id);
    if (k === '\u001b[A' || k === 'k') cur = (cur + ok.length - 1) % ok.length;
    else if (k === '\u001b[B' || k === 'j' || k === '\t') cur = (cur + 1) % ok.length;
    else if (/^[1-9]$/.test(k) && +k <= ok.length) { cur = +k - 1; draw(); return finish(0, ok[cur].id); }
    draw();
  };
  if (SIM) { const map = { up: '\u001b[A', down: '\u001b[B', enter: '\r' }; for (const k of SIM.split(',')) onKey(map[k] || k); finish(1); }
  else { process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8'); process.stdin.on('data', onKey); }
}
