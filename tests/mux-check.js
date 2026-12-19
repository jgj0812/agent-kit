#!/usr/bin/env node
// 칸 나누기 화면(serve-app/mux.js)·키 나누기(keys.js) 시험. selftest.sh serve 묶음이 부른다.
//   node tests/mux-check.js <키트 폴더> [준비물 폴더(cache/serve)]
// 출력: 줄마다 "ok 이름" / "fail 이름 — 이유" / "skip 이름 — 이유". 진짜 그리기 시험은 준비물에 @xterm/headless 가 있을 때만.
'use strict';
const fs = require('fs'), path = require('path');
const KIT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'kit'));
const DEPS = process.argv[3] && fs.existsSync(path.join(process.argv[3], 'node_modules')) ? process.argv[3] : null;
const APP = path.join(KIT, 'bin', 'serve-app');
const { tokenize, shortcutKey, trackModes, newModes, kittyFlags } = require(path.join(APP, 'keys.js'));
const { Mux, layoutPanes, textWidth, SIDE } = require(path.join(APP, 'mux.js'));
let failed = 0;
const check = (n, cond, d = '') => { if (cond) console.log(`ok ${n}`); else { failed++; console.log(`fail ${n} — ${d || '조건 거짓'}`); } };
const skip = (n, why) => console.log(`skip ${n} — ${why}`);

// ---- 키 나누기 ----
{
  let t = tokenize('ab\x1b[A\x1bOD\x1b[5~가');
  check('키: 글자·방향키·PgUp·한글을 하나씩', t.map((x) => x.key).join('|') === 'a|b|up|left|pgup|가', JSON.stringify(t));
  check('키: 원래 글자 그대로', t.map((x) => x.raw).join('') === 'ab\x1b[A\x1bOD\x1b[5~가');
  check('키: 두벌식 자모를 단축키에서만 영문 키로 확인', tokenize('ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡ').map(shortcutKey).join('') === 'qwertyuiopasdfghjklzxcvbnm' && tokenize('ㅈ')[0].key === 'ㅈ');
  check('키: 현대 한글 자모와 완성된 한글 구별', shortcutKey(tokenize('ᄌ')[0]) === 'w' && shortcutKey(tokenize('한')[0]) === '한');
  check('키: Win32·kitty 한글 Shift+g', shortcutKey(tokenize(`\x1b[71;34;${'ㅎ'.charCodeAt(0)};1;16;1_`)[0]) === 'G' && shortcutKey(tokenize(`\x1b[${'ㅎ'.charCodeAt(0)};2u`)[0]) === 'G');
  check('키: Ctrl+w·Ctrl+z·Ctrl+r을 명령 키로 처리', shortcutKey(tokenize('\x17')[0]) === 'w' && shortcutKey(tokenize('\x1b[122;5u')[0]) === 'z' && shortcutKey(tokenize('\x12')[0]) === 'r');
  check('키: Win32 한글 모드에서 Uc 없는 Ctrl+w도 명령 키', shortcutKey(tokenize('\x1b[87;17;0;1;8;1_')[0]) === 'w');
  check('키: Tab·Enter·Ctrl+]는 기존 이름 유지', tokenize('\t\r\x1d').map(shortcutKey).join('') === '\t\r\x1d');
  // Win32 키 입력: Ctrl 누름, ] 누름(Uc 29), ] 뗌, Ctrl 뗌, z 누름·뗌
  const w = '\x1b[17;29;0;1;8;1_\x1b[221;27;29;1;8;1_\x1b[221;27;29;0;8;1_\x1b[17;29;0;0;0;1_\x1b[90;44;122;1;0;1_\x1b[90;44;122;0;0;1_';
  t = tokenize(w);
  check('키(Win32): 누름·뗌·수식키를 알아봄', JSON.stringify(t.map((x) => [x.key, x.up])) === JSON.stringify([[null, false], ['\x1d', false], [null, true], [null, true], ['z', false], [null, true]]), JSON.stringify(t));
  check('키(Win32): 누름·뗌 짝', t[1].id === t[2].id && t[4].id === t[5].id && t[1].id !== t[4].id);
  check('키(Win32): Uc 없이 ] + Ctrl 도 Ctrl+]', tokenize('\x1b[221;27;0;1;8;1_')[0].key === '\x1d');
  check('키(Win32): 방향키', tokenize('\x1b[37;75;0;1;0;1_')[0].key === 'left');
  t = tokenize('\x1b[93;5u\x1b[93;5:3u\x1b[122u\x1b[27u');
  check('키(kitty): Ctrl+] · 뗌 · 글자 · Esc', JSON.stringify(t.map((x) => [x.key, x.up])) === JSON.stringify([['\x1d', false], [null, true], ['z', false], ['esc', false]]), JSON.stringify(t));
  t = tokenize('x\x1b[200~붙인\x1d글\x1b[201~y');
  check('키: 붙여넣기는 통째로 (안의 Ctrl+] 는 명령 아님)', t.length === 3 && t[1].key === 'paste' && t[1].raw.includes('\x1d'), JSON.stringify(t));
  check('키: Alt+글자·Esc', tokenize('\x1bx')[0].key === null && tokenize('\x1b')[0].key === 'esc');
  t = tokenize('\x1b[<64;10;5M\x1b[<0;3;4m');
  check('키: 마우스(SGR) 휠·뗌', t.length === 2 && t[0].key === 'mouse' && t[0].mouse.b === 64 && t[0].mouse.x === 10 && t[0].mouse.y === 5 && !t[0].mouse.release && t[1].mouse.release, JSON.stringify(t));
  const st = newModes();
  check('키 방식: 처음엔 꺼짐', !st.win32 && kittyFlags(st) === 0);
  trackModes(st, 'a\x1b[?9001hb\x1b[>1u');
  check('키 방식: Win32·kitty 켜기', st.win32 && kittyFlags(st) === 1);
  trackModes(st, '\x1b[>5u\x1b[=2;2u');
  check('키 방식: kitty 넣기·더하기', kittyFlags(st) === 7 && st.kitty.length === 2);
  trackModes(st, '\x1b[<u');
  check('키 방식: kitty 빼기', kittyFlags(st) === 1);
  check('키 방식: 바뀐 것만 알림', trackModes(st, 'plain') === false && trackModes(st, '\x1b[?9001l') === true && !st.win32);
}

// ---- 배치 ----
{
  const P = (id, running = true, startedAt = 0, hidden = false) => ({ id, running, startedAt, hidden });
  let L = layoutPanes(120, 30, [P('m')]);
  check('배치: 지휘자만이면 전체 (맨 아래 줄 = 상태 줄)', JSON.stringify(L.rects.get('m')) === JSON.stringify({ x: 0, y: 0, w: 120, h: 29 }));
  L = layoutPanes(120, 30, [P('m'), P('a', true, 1)]);
  const m = L.rects.get('m'), a = L.rects.get('a');
  check('배치: 넓으면 좌우 (가운데 세로줄)', m.x === 0 && m.w === 60 && a.x === 61 && a.w === 59 && a.h === 29 && L.sep.x === 60, JSON.stringify([...L.rects]));
  L = layoutPanes(120, 30, [P('m'), P('a', true, 1), P('b', true, 2)]);
  check('배치: 작업자는 오른쪽에 위에서 아래로', L.rects.get('a').y === 0 && L.rects.get('b').y === 14 && L.rects.get('a').h + L.rects.get('b').h === 29);
  L = layoutPanes(120, 30, [P('m'), P('a', false, 1), P('b', true, 2), P('c', true, 3), P('d', true, 4)]);
  check('배치: 자리가 모자라면 끝난 것부터 숨김', L.hidden.join() === 'a' && L.rects.size === 4, JSON.stringify(L.hidden));
  L = layoutPanes(80, 30, [P('m'), P('a', true, 1), P('b', true, 2)]);
  check('배치: 좁으면 위아래, 최근 하나만', L.rects.get('m').w === 80 && L.rects.get('b').y === L.rects.get('m').h && L.hidden.join() === 'a', JSON.stringify([...L.rects, L.hidden]));
  L = layoutPanes(60, 12, [P('m'), P('a', true, 1)]);
  check('배치: 아주 작으면 지휘자만', L.rects.size === 1 && L.hidden.join() === 'a');
  L = layoutPanes(120, 30, [P('m'), P('a', true, 1)], { zoom: 'a' });
  check('배치: 크게 보기', L.rects.size === 1 && L.rects.get('a').w === 120 && L.hidden.join() === 'm');
  L = layoutPanes(120, 30, [P('m'), P('a', true, 1, true)]);
  check('배치: 숨긴 칸은 빼고', L.rects.size === 1 && L.hidden.join() === 'a');
  check('글자 폭: 한글 2칸', textWidth('가a') === 3);
}

// ---- 클립보드 (끌어서 복사·오른쪽 클릭 붙여넣기) ----
const clipDone = (async () => {
  const { makeClipboard, osc52, remote } = require(path.join(APP, 'clipboard.js'));
  check('클립보드: OSC 52 신호 (UTF-8 base64)', osc52('가a') === '\x1b]52;c;' + Buffer.from('가a').toString('base64') + '\x07');
  check('클립보드: SSH 접속 판단', remote({ SSH_CONNECTION: '1 2 3 4' }) && !remote({}));
  let w = [];
  let c = makeClipboard({ write: (x) => w.push(x), impl: { set: async () => {}, get: async () => '붙임' } });
  check('클립보드: 이 PC 클립보드로 복사 (터미널 신호 안 씀)', (await c.copy('x')) === 'os' && w.length === 0);
  check('클립보드: 이 PC 클립보드 읽기', (await c.read()) === '붙임');
  c = makeClipboard({ write: (x) => w.push(x), impl: { set: async () => { throw new Error('x'); }, get: async () => '' } });
  check('클립보드: 복사 도구가 실패하면 OSC 52 로', (await c.copy('가')) === 'osc52' && w[0] === osc52('가'));
  w = [];
  c = makeClipboard({ write: (x) => w.push(x), env: { SSH_TTY: '/dev/pts/1' }, platform: 'win32' });
  check('클립보드: SSH 접속이면 복사는 OSC 52 로만', (await c.copy('a')) === 'osc52' && w.length === 1);
  check('클립보드: SSH 접속이면 읽지 않음 (Ctrl+V 안내)', await c.read().then(() => false, () => true));
  check('클립보드: 빈 글자는 복사 안 함', (await c.copy('')) === null && w.length === 1);
})().catch((e) => { failed++; console.log(`fail 클립보드 예외 — ${e.stack}`); });

(async () => {
  await clipDone;
  if (!DEPS) { skip('칸 나누기 그리기', '준비물 없음'); return; }
  const req = require('module').createRequire(path.join(DEPS, 'package.json'));
  let Terminal, U11;
  try { Terminal = req('@xterm/headless').Terminal; U11 = req('@xterm/addon-unicode11').Unicode11Addon; } catch (e) { skip('칸 나누기 그리기', `준비물이 예전 것 (${e.message.split('\n')[0]}) — ak serve --setup 뒤 다시`); return; }
  const W = 120, H = 30;
  const log = { input: [], size: [], connect: [], disconnect: [], remove: [], detach: 0, exit: null, writes: [] };
  const actions = {
    write: (s) => log.writes.push(s), input: (id, d) => log.input.push([id, d]), size: (id, c, r) => log.size.push([id, c, r]),
    connect: (id) => log.connect.push(id), disconnect: (id) => log.disconnect.push(id), remove: (id) => log.remove.push(id),
    detach: () => log.detach++, switched: (w) => log.switched.push(w), spawnShell: (cwd) => { log.spawn.push(cwd); return spawnNext(cwd); },
    copy: (t) => { log.copy.push(t); return Promise.resolve('os'); }, readClipboard: () => clipNext(),
  };
  log.copy = []; log.switched = []; log.spawn = [];
  let clipNext = () => Promise.resolve('');
  let spawnNext = () => Promise.reject(new Error('없음'));
  const WSA = 'C:/p/proj';
  const main = { id: 'main00000000', engine: 'claude', kind: 'conductor', run: 'kit', ws: WSA, wsName: 'proj', status: 'running', cols: 80, rows: 24, title: '', startedAt: 1 };
  const mux = new Mux({ Terminal, Unicode11Addon: U11, cols: W, rows: H, ws: WSA, wsName: 'proj', focus: main, actions, schedule: () => {} });
  mux.side = false;   // 이 묶음은 목록 없이 (목록은 아래 작업 공간 시험에서)
  // 바깥 화면 흉내: mux 가 쓴 것을 그대로 받아 글자를 읽는다
  const screen = new Terminal({ cols: W, rows: H, allowProposedApi: true }); screen.loadAddon(new U11()); screen.unicode.activeVersion = '11';
  const settle = () => Promise.all([...mux.panes.values()].map((p) => new Promise((r) => p.term.write('', r))));
  const draw = async () => { await settle(); log.writes = []; mux.render(); const o = log.writes.join(''); await new Promise((r) => screen.write(o, r)); return o; };
  const line = (y) => screen.buffer.active.getLine(y).translateToString(true);
  const lines = () => Array.from({ length: H }, (_, y) => line(y));

  check('그리기: 지휘자 칸 연결', log.connect.join() === main.id);
  mux.message(main.id, { t: 'info', session: { ...main, modes: { win32: true, kitty: [] } }, protocol: 3 });
  check('그리기: 붙으면 칸 크기를 가져감(take)', JSON.stringify(log.size.pop()) === JSON.stringify([main.id, 120, 28]));
  mux.message(main.id, { t: 'size', cols: 120, rows: 28 });
  mux.message(main.id, { t: 'out', d: '\x1b[1;31m빨강\x1b[0m 지휘자 화면', snap: true });
  let o = await draw();
  check('그리기: 제목 줄 (번호·지휘자·엔진)', /^ 1 지휘자 · claude/.test(line(0)), line(0));
  check('그리기: 칸 내용 (한글)', line(1).startsWith('빨강 지휘자 화면'), line(1));
  check('그리기: 색 유지', o.includes('\x1b[0;1;31m빨강'));
  check('그리기: 상태 줄 안내 (작업 공간 이름)', /AI공방 · proj · Ctrl\+\] \? 도움말/.test(line(H - 1)), line(H - 1));
  check('그리기: 고른 칸의 키 방식을 바깥 터미널에 (Win32 키 입력)', o.includes('\x1b[?9001h'));
  o = await draw();
  check('그리기: 바뀐 것이 없으면 줄을 다시 쓰지 않음', !/\x1b\[\d+;1H/.test(o), JSON.stringify(o));

  // 위임: 작업자가 생기면 칸이 열림
  const wk = { id: 'work00000001', engine: 'codex', kind: 'worker', parent: main.id, ws: WSA, status: 'running', title: '001-x · 구현 · codex', startedAt: 5, agent: { state: 'working', app: 'codex' }, cols: 80, rows: 24 };
  mux.sessions([{ ...main }, wk, { id: 'other0000000', parent: 'zzz', ws: 'C:/p/other', status: 'running', engine: 'agy' }]);
  check('작업자: 이 작업 공간 칸만 연결 (다른 작업 공간은 아님)', log.connect.join() === `${main.id},${wk.id}`);
  check('작업자: 칸 크기 알림 (좌우)', log.size.some((s) => s[0] === wk.id && s[1] === 59 && s[2] === 28) && log.size.some((s) => s[0] === main.id && s[1] === 60), JSON.stringify(log.size));
  mux.message(wk.id, { t: 'info', session: wk, protocol: 3 });
  mux.message(wk.id, { t: 'size', cols: 59, rows: 28 });
  mux.message(main.id, { t: 'size', cols: 60, rows: 28 });
  mux.message(wk.id, { t: 'out', d: '작업자 출력', snap: true });
  await draw();
  check('작업자: 오른쪽 칸 제목 (번호·제목·상태)', /^ 1 지휘자 · claude +│ 2 작업자 · codex · 001-x · 구현 · codex +작업 중 $/.test(line(0)), line(0));
  check('작업자: 가운데 세로줄과 내용', /^빨강 지휘자 화면 +│작업자 출력 *$/.test(line(1)), line(1));
  check('작업자: 열렸다고 알림', /칸 열림: 2 작업자/.test(line(H - 1)), line(H - 1));
  check('작업자: 입력은 여전히 지휘자로 (칸이 열려도 고른 칸 그대로)', (mux.key('hi'), log.input.pop().join() === `${main.id},hi`));

  // 칸 이동·명령
  mux.key('\x1d'); await draw();
  check('키: Ctrl+] 다음은 명령 안내', /Ctrl\+\] → /.test(line(H - 1)), line(H - 1));
  mux.key('l');
  check('키: Ctrl+] l → 오른쪽 칸', mux.focus === wk.id);
  mux.key('ok'); check('키: 고른 칸으로 입력', log.input.pop().join() === `${wk.id},ok`);
  o = await draw();
  check('키: 칸을 옮기면 키 방식도 그 칸 것으로 (Win32 끔)', o.includes('\x1b[?9001l'));
  mux.key('\x1b[221;27;29;1;8;1_\x1b[221;27;29;0;8;1_\x1b[72;35;104;1;0;1_\x1b[72;35;104;0;0;1_');   // Win32: Ctrl+] 누름·뗌, h 누름·뗌
  check('키(Win32): Ctrl+] h → 왼쪽, 명령 키는 칸에 안 감', mux.focus === main.id && !log.input.some((x) => /221|72;35/.test(x[1])), JSON.stringify(log.input.slice(-2)));
  const koreanInputCount = log.input.length;
  mux.key('\x1dㅣ'); check('키(한글): Ctrl+] l 자리로 오른쪽 칸', mux.focus === wk.id && log.input.length === koreanInputCount);
  mux.key(`\x1b[221;27;29;1;8;1_\x1b[221;27;29;0;8;1_\x1b[72;35;${'ㅗ'.charCodeAt(0)};1;0;1_\x1b[72;35;0;0;0;1_`);
  check('키(한글 Win32): h 자리로 왼쪽, 누름·뗌 모두 소비', mux.focus === main.id && log.input.length === koreanInputCount);
  mux.key('한글ㅈ'); check('키(한글): 평소 입력은 원문 그대로', log.input.pop().join() === `${main.id},한글ㅈ`);
  mux.key('\x1d\x0c'); check('키(한글 조합 없이): Ctrl+] Ctrl+l → 오른쪽', mux.focus === wk.id && log.input.length === koreanInputCount);
  mux.key('\x1d\x08'); check('키(한글 조합 없이): Ctrl+] Ctrl+h → 왼쪽', mux.focus === main.id && log.input.length === koreanInputCount);
  mux.key('\x17'); check('키: 평소 Ctrl+w는 칸에 그대로 전달', log.input.pop().join() === `${main.id},\x17`);
  const n0 = log.input.length;
  mux.key('\x1d\x1d'); check('키: Ctrl+] 두 번 = 글자 보냄', log.input.length === n0 + 1 && log.input[n0][1] === '\x1d');
  mux.key('\x1b[93;5u\x1b[93;5:3u'); mux.key('\x1b[122u\x1b[122;1:3u');
  check('키(kitty): Ctrl+] z → 크게 보기', mux.zoom === main.id && log.input.length === n0 + 1);
  await draw();
  check('크게 보기: 고른 칸만, 숨은 칸은 상태 줄에', /^ 1 지휘자/.test(line(0)) && !line(1).includes('│') && /숨김: 2 codex\(작업 중\)/.test(line(H - 1)), line(H - 1));
  mux.key('\x1dㅋ'); check('키(한글): z 자리로 크게 보기 되돌리기', mux.zoom === null);
  mux.key('\x1d?'); await draw();
  check('도움말 상자', lines().some((l) => l.includes('작업 공간 화면 — Ctrl+] 를 누른 다음')));
  const n1 = log.input.length; mux.key('q'); await draw();
  check('도움말: 아무 키나 닫기 (칸에 안 감)', !mux.help && log.input.length === n1 && !lines().some((l) => l.includes('작업 공간 화면 — Ctrl+]')));
  mux.key('\x1d9'); await draw(); check('없는 번호는 알림', /9번 칸이 없습니다/.test(line(H - 1)));
  mux.key('\x1dh\x1dx'); await draw();
  check('도는 지휘자 x = 숨기기 (작업 공간 화면에서는 큰 칸도)', mux.panes.get(main.id).hidden && mux.focus === wk.id && /1번 칸을 숨겼습니다/.test(line(H - 1)), line(H - 1));
  mux.key('\x1dx'); check('보이는 칸이 하나뿐이면 숨기지 않음', !mux.panes.get(wk.id).hidden && /하나뿐/.test(mux.flashMsg));
  mux.key('\x1d1\x1dz'); check('숨긴 칸 번호로 다시 보기', !mux.panes.get(main.id).hidden && mux.zoom === null && mux.focus === main.id);
  mux.key('\x1d2\x1dx'); await draw();
  check('도는 작업자 x = 숨기기 (작업은 계속)', mux.panes.has(wk.id) && mux.lay.hidden.includes(wk.id) && log.remove.length === 0 && /숨김: 2/.test(line(H - 1)), line(H - 1));
  mux.key('\x1d2'); check('숨은 칸 번호 → 크게 보기로', mux.zoom === wk.id && mux.focus === wk.id);
  mux.key('\x1dz');
  // 엔진의 질문에 칸 화면이 답함 (커서 위치)
  mux.message(main.id, { t: 'out', d: '\x1b[6n' }); await settle();
  check('질문에 답: 커서 위치(DSR)를 그 칸에 보냄', log.input.some((x) => x[0] === main.id && /^\x1b\[\d+;\d+R$/.test(x[1])), JSON.stringify(log.input.slice(-2)));

  // 스크롤
  mux.key('\x1dh');
  mux.message(main.id, { t: 'out', d: Array.from({ length: 80 }, (_, i) => `\r\n줄 ${i}`).join('') }); await draw();
  const bottom = line(27);
  mux.key('\x1d['); mux.key('\x1b[A\x1b[A\x1b[A'); await draw();
  check('스크롤: 위로 3줄', /스크롤 ↑3/.test(line(0)) && line(27) !== bottom && bottom.startsWith('줄 78') && line(27).startsWith('줄 75'), line(27));
  check('스크롤: 안내 줄', /스크롤: ↑↓/.test(line(H - 1)));
  const n2 = log.input.length; mux.key('ㅂ'); await draw();
  check('스크롤: 한글 q 자리로 끝 (칸에 안 감)', !mux.scrollMode && line(27) === bottom && log.input.length === n2);

  // 끝난 작업자 → x 로 닫기 (서버 목록에서도 지움)
  mux.message(wk.id, { t: 'exit', code: 0 }); await draw();
  check('끝난 작업자: 제목에 끝남', /끝남\(0\)/.test(line(0)), line(0));
  mux.key('\x1dl\x1dx');
  check('끝난 작업자: x 로 닫기 → 목록에서도 지우고 연결 끊음', log.remove.join() === wk.id && log.disconnect.join() === wk.id && !mux.panes.has(wk.id) && mux.focus === main.id);
  // 이 창을 열기 전에 끝난 작업자는 열지 않음, 목록에서 사라지면 칸도 닫음
  mux.sessions([{ ...main }, { ...wk, id: 'old000000000', status: 'exited' }]);
  check('작업자: 이미 끝난 것은 열지 않음', !mux.panes.has('old000000000'));
  mux.sessions([{ ...main }, { ...wk, id: 'new000000000' }]);
  mux.sessions([{ ...main }]);
  check('작업자: 목록에서 사라지면 칸도 닫음', !mux.panes.has('new000000000') && log.disconnect.includes('new000000000'));
  // 마우스 (mouse 를 켠 화면만)
  check('마우스: 꺼 두면 바깥 터미널에 마우스 보고를 켜지 않음', !log.writes.join('').includes('?1000h'));
  const mm = new Mux({ Terminal, Unicode11Addon: U11, cols: W, rows: H, ws: WSA, focus: { ...main, id: 'mmain0000000' }, actions, schedule: () => {}, mouse: true });
  const mw = { ...wk, id: 'mwork0000000', parent: 'mmain0000000' };
  mm.sessions([{ ...main, id: 'mmain0000000' }, mw]);
  mm.message('mmain0000000', { t: 'size', cols: 60, rows: 28 });
  mm.message('mmain0000000', { t: 'out', d: Array.from({ length: 60 }, (_, i) => `\r\nm${i}`).join('') });
  mm.message(mw.id, { t: 'size', cols: 59, rows: 28 });
  await new Promise((r) => mm.panes.get('mmain0000000').term.write('', r));
  log.writes = []; mm.render();
  check('마우스: 켜면 바깥 터미널에 마우스 보고(SGR)를 켬', log.writes.join('').includes('\x1b[?1000h\x1b[?1002h\x1b[?1006h'));
  const ni = log.input.length;
  mm.key('\x1b[<64;10;10M\x1b[<64;10;10M');
  check('마우스: 휠 위로 = 커서 아래 칸 스크롤 (칸에 안 감)', mm.panes.get('mmain0000000').scroll === 6 && log.input.length === ni, String(mm.panes.get('mmain0000000').scroll));
  mm.key('\x1b[<65;10;10M');
  check('마우스: 휠 아래로', mm.panes.get('mmain0000000').scroll === 3);
  mm.key('\x1b[<0;80;5M\x1b[<0;80;5m');
  check('마우스: 클릭 = 그 칸 고르기 (칸에 안 감)', mm.focus === mw.id && log.input.length === ni);
  mm.message(mw.id, { t: 'out', d: '\x1b[?1000h\x1b[?1006h' });
  await new Promise((r) => mm.panes.get(mw.id).term.write('', r));
  mm.key('\x1b[<0;70;6M');
  check('마우스: 칸의 프로그램이 마우스를 켰으면 그 칸 좌표로 넘김', JSON.stringify(log.input[log.input.length - 1]) === JSON.stringify([mw.id, '\x1b[<0;9;5M']), JSON.stringify(log.input.slice(-1)));
  mm.key('\x1d?'); mm.key('\x1b[<0;10;10M');
  check('마우스: 도움말은 클릭으로도 닫힘', !mm.help);
  // 끌어서 고르기 → 복사 (지휘자 칸: 마우스를 안 켠 프로그램)
  const mp = mm.panes.get('mmain0000000'); mp.scroll = 0;
  mm.message('mmain0000000', { t: 'out', d: '\x1b[2J\x1b[H안녕 hello world\r\nsecond line' });
  await new Promise((r) => mp.term.write('', r));
  const NL = process.platform === 'win32' ? '\r\n' : '\n';
  const ni2 = log.input.length;
  mm.key('\x1b[<0;1;2M\x1b[<32;5;3M');
  log.writes = []; mm.prev = []; mm.render();
  check('끌기: 고른 곳은 반전으로 그림', /;7m/.test(log.writes.join('')) && mm.focus === 'mmain0000000');
  mm.key('\x1b[<0;5;3m'); await new Promise((r) => setTimeout(r, 5));
  check('끌기: 놓으면 그 칸 글자만 복사 (여러 줄, 줄 끝 빈칸 없이)', log.copy[0] === '안녕 hello world' + NL + 'secon', JSON.stringify(log.copy));
  check('끌기: 복사 알림', /복사함 \(\d+자\)/.test(mm.flashMsg || ''), mm.flashMsg);
  check('끌기: 칸 프로그램에는 아무것도 안 감', log.input.length === ni2);
  mm.key('\x1b[<0;2;2M\x1b[<32;3;2M\x1b[<0;3;2m'); await new Promise((r) => setTimeout(r, 5));
  check('끌기: 한글(두 칸 글자)은 반으로 자르지 않음', log.copy[1] === '안녕', JSON.stringify(log.copy[1]));
  mm.key('\x1b[<0;20;2M\x1b[<0;20;2m'); await new Promise((r) => setTimeout(r, 5));
  check('끌기: 그냥 클릭은 복사 안 함', log.copy.length === 2 && !mm.sel);
  mm.key('\x1b[<0;1;2M\x1b[<32;70;2M');
  check('끌기: 칸 밖으로 끌어도 그 칸 안에서만', mm.sel && mm.sel.id === 'mmain0000000' && mm.sel.b.col <= 59, JSON.stringify(mm.sel));
  mm.key('\x1b[<0;70;2m'); await new Promise((r) => setTimeout(r, 5));
  check('끌기: 오른쪽 칸 글자는 섞이지 않음', log.copy[2] === '안녕 hello world', JSON.stringify(log.copy[2]));
  mm.key('a');
  check('끌기: 글을 치면 선택 지움', !mm.sel);
  // 마우스를 켠 칸(누름·뗌만): 끄는 움직임은 넘기지 않음
  const ni3 = log.input.length;
  mm.key('\x1b[<32;70;6M');
  check('마우스: 움직임을 바라지 않은 칸에는 끌기 움직임을 안 넘김', log.input.length === ni3);
  // 오른쪽 클릭 = 붙여넣기
  clipNext = () => Promise.resolve('l1\nl2\x1b[201~x');
  mm.key('\x1b[<2;10;10M\x1b[<2;10;10m'); await new Promise((r) => setTimeout(r, 5));
  check('오른쪽 클릭: 그 칸에 붙여넣기 (줄바꿈은 CR, 끝 표시는 지움)', JSON.stringify(log.input[log.input.length - 1]) === JSON.stringify(['mmain0000000', 'l1\rl2x']), JSON.stringify(log.input.slice(-1)));
  mm.message('mmain0000000', { t: 'out', d: '\x1b[?2004h' }); await new Promise((r) => mp.term.write('', r));
  mm.key('\x1b[<2;10;10M'); await new Promise((r) => setTimeout(r, 5));
  check('오른쪽 클릭: 칸이 붙여넣기 표시를 켰으면 감싸서', log.input[log.input.length - 1][1] === '\x1b[200~l1\rl2x\x1b[201~');
  clipNext = () => Promise.reject(new Error('no'));
  mm.key('\x1b[<2;10;10M'); await new Promise((r) => setTimeout(r, 5));
  check('오른쪽 클릭: 클립보드를 못 읽으면 Ctrl+V 안내', /Ctrl\+V/.test(mm.flashMsg || ''), mm.flashMsg);
  mm.close();
  mux.key('\x1dd'); check('Ctrl+] d → 창 떼기', log.detach === 1);
  mux.message(main.id, { t: 'exit', code: 3 }); await draw();
  check('칸이 끝나도 창은 남음 (끝남 표시·알림)', log.detach === 1 && /끝남\(3\)/.test(line(0)) && /1번 칸이 끝났습니다 \(종료코드 3\)/.test(line(H - 1)), line(0) + ' / ' + line(H - 1));
  // 좁은 창: 위아래
  mux.resize(80, 30); mux.sessions([{ ...main }, { ...wk, id: 'nar000000000' }]); await draw();
  check('좁은 창: 위아래 두 칸', lines().filter((l) => /^ \d+ (지휘자|작업자)/.test(l)).length === 2 && /^ \d+ /.test(line(0)), lines().join('\n').slice(0, 400));
  mux.close();

  // ---- 작업 공간 (1.89): 왼쪽 목록 · 바꾸기 · 셸 칸 · 빈 작업 공간 ----
  {
    const L2 = { input: [], connect: [], disconnect: [], remove: [], switched: [], spawn: [], writes: [], size: [] };
    let spawn2 = null;
    const act2 = { ...actions, write: (x) => L2.writes.push(x), connect: (id) => L2.connect.push(id), disconnect: (id) => L2.disconnect.push(id),
      remove: (id) => L2.remove.push(id), input: (id, d) => L2.input.push([id, d]), size: (id, c, r) => L2.size.push([id, c, r]),
      switched: (w) => L2.switched.push(w), spawnShell: (cwd) => { L2.spawn.push(cwd); return Promise.resolve(spawn2); } };
    const a1 = { id: 'aaaa00000001', engine: 'claude', run: 'kit', kind: 'conductor', ws: 'C:/p/alpha', wsName: 'alpha', status: 'running', startedAt: 1, cols: 80, rows: 24 };
    const b1 = { id: 'bbbb00000001', engine: 'codex', run: 'plain', kind: 'conductor', ws: 'C:/p/beta', wsName: 'beta', status: 'running', startedAt: 2, agent: { state: 'blocked' } };
    const c1 = { id: 'cccc00000001', engine: 'agy', run: 'kit', kind: 'conductor', ws: 'C:/p/gamma', wsName: 'gamma', status: 'running', startedAt: 3, terms: 1 };
    const g = new Mux({ Terminal, Unicode11Addon: U11, cols: 120, rows: 30, ws: a1.ws, wsName: 'alpha', focus: a1, list: [a1, b1, c1], actions: act2, schedule: () => {} });
    const sc = new Terminal({ cols: 120, rows: 30, allowProposedApi: true }); sc.loadAddon(new U11()); sc.unicode.activeVersion = '11';
    const gdraw = async () => { await Promise.all([...g.panes.values()].map((p) => new Promise((r) => p.term.write('', r)))); L2.writes = []; g.prev = []; g.render(); await new Promise((r) => sc.write('\x1b[H\x1b[2J' + L2.writes.join(''), r)); };
    const gl = (y) => sc.buffer.active.getLine(y).translateToString(true);
    g.relayout(); await gdraw();
    check('작업 공간: 이 작업 공간 칸만 연결', L2.connect.join() === a1.id, L2.connect.join());
    check('작업 공간: 둘 이상이면 왼쪽 목록이 저절로', gl(0).startsWith(' 작업 공간') && g.lay.rects.get(a1.id).x === SIDE + 1, gl(0) + ' x=' + (g.lay.rects.get(a1.id) || {}).x);
    check('작업 공간 목록: 지금 것 ▶ · 사람 필요 · 다른 창', /^▶ alpha +1 *│/.test(gl(1)) && /^  beta +1 사람│/.test(gl(2)) && /^  gamma +1 창│/.test(gl(3)), [gl(1), gl(2), gl(3)].join(' / '));
    check('작업 공간: 다른 작업 공간이 사람을 기다리면 상태 줄에', /beta 가 사람을 기다립니다 — Ctrl\+\] w/.test(gl(29)), gl(29));
    check('작업 공간: 칸 제목은 목록 오른쪽부터', /^ 작업 공간 +│ 1 지휘자 · claude/.test(gl(0)), gl(0));
    g.key('\x1d\x17'); await gdraw();
    check('Ctrl+] Ctrl+w: 고르기 안내', /작업 공간 고르기/.test(gl(29)) && g.pick === 0, gl(29));
    g.key('ㅓ\r');
    check('한글 w·j 자리 Enter: 다른 작업 공간으로 (칸 다시 연결·마지막 작업 공간 기록)', g.wsName === 'beta' && L2.disconnect.join() === a1.id && L2.connect.slice(-1)[0] === b1.id && L2.switched.join() === 'C:/p/beta' && g.pick === null, JSON.stringify([g.wsName, L2.disconnect, L2.connect, L2.switched]));
    await gdraw();
    check('바꾼 작업 공간: 키트 없는 엔진 칸 제목 · 번호는 1부터', /^ 작업 공간 +│ 1 엔진\(키트 없음\) · codex/.test(gl(0)), gl(0));
    g.key('\x1d)');
    check('Ctrl+] ): 다음 작업 공간 (다른 창에 떠 있는 것은 건너뜀)', g.wsName === 'alpha', g.wsName);
    g.key('\x1d)\x1d)');
    check('Ctrl+] ) 두 번: 다시 돌아옴', g.wsName === 'alpha', g.wsName);
    g.mouse = true; g.key('\x1b[<0;3;4M'); g.mouse = false;
    check('목록 클릭: 다른 터미널 창에 떠 있는 작업 공간으로는 안 바꿈', g.wsName === 'alpha' && /다른 터미널 창에 떠 있습니다/.test(g.flashMsg), g.flashMsg);
    g.key('\x1b[<0;3;3M');
    check('목록 클릭: 그 작업 공간으로', g.wsName === 'beta');
    g.key('\x1d(');
    check('Ctrl+] (: 이전 작업 공간', g.wsName === 'alpha');
    // 셸 칸
    spawn2 = { id: 'shel00000001', engine: 'shell', run: 'shell', kind: 'conductor', ws: a1.ws, status: 'running', startedAt: 9, cols: 80, rows: 24 };
    g.key('\x1dc'); await new Promise((r) => setTimeout(r, 5));
    check('Ctrl+] c: 이 작업 공간 폴더에서 셸 칸을 열고 고름', L2.spawn.join() === 'C:/p/alpha' && g.panes.has(spawn2.id) && g.focus === spawn2.id, JSON.stringify([L2.spawn, g.focus]));
    await gdraw();
    check('셸 칸 제목', /│ 2 셸 /.test(gl(0)), gl(0));
    // 다른 셸 칸(목록으로 온 것)에서 claude·ak claude 를 띄우면 칸 제목에 보임
    const sx = { ...spawn2, id: 'shelx0000001', startedAt: 10 };
    const all = () => Array.from({ length: 29 }, (_, y) => gl(y)).join('\n');
    g.sessions([a1, b1, c1, { ...sx, agent: { state: 'working', app: 'claude', from: 'kit' } }]);
    await gdraw();
    check('셸 칸에서 ak claude: "셸 → claude 지휘자" + 상태', /│ \d 셸 → claude 지휘자 .*작업 중/.test(all()), all());
    g.sessions([a1, b1, c1, { ...sx, agent: { state: 'blocked', app: 'claude', from: 'plain' } }]);
    await gdraw();
    check('셸 칸에서 claude(키트 없음): "셸 → claude" + 사람 필요', /│ \d 셸 → claude +사람 필요/.test(all()), all());
    g.sessions([a1, b1, c1, { ...sx, agent: null }]);
    await gdraw();
    check('claude 를 끝내면(상태 지움) 다시 "셸"', /│ 3 셸 +$/m.test(all()), all());
    g.sessions([a1, b1, c1]);
    check('셸 칸: 막 연 칸은 목록에 아직 없어도 닫지 않음', g.panes.has(spawn2.id));
    g.key('\x1dx'); await gdraw();
    check('도는 셸 x: 끝낼지 묻기', g.confirm && /2번 셸 칸을 끝낼까요\? y/.test(gl(29)), gl(29));
    g.key('n');
    check('묻기: 다른 키 = 그대로 (칸에 안 감)', !g.confirm && g.panes.has(spawn2.id) && L2.remove.length === 0 && !L2.input.some((x) => x[1] === 'n'));
    g.key('\x1dㅌㅛ');
    check('묻기: 한글 x·y 자리로 끝내고 지움', L2.remove.join() === spawn2.id && !g.panes.has(spawn2.id));
    spawn2 = { ...spawn2, id: 'shel00000002' };
    g.key('\x1dc'); await new Promise((r) => setTimeout(r, 5));
    g.message(spawn2.id, { t: 'exit', code: 0 });
    check('셸에서 exit = 칸 닫기 (목록에서도 지움)', !g.panes.has(spawn2.id) && L2.remove.includes(spawn2.id));
    // 이 폴더에서 agb claude 등을 치면 그 칸이 저절로 열림 · 다른 창이 보는 칸은 안 가져옴
    const a2 = { ...a1, id: 'aaaa00000002', run: 'plain', startedAt: 20 };
    const a3 = { ...a1, id: 'aaaa00000003', run: 'plain', startedAt: 21, terms: 1 };
    g.sessions([a1, a2, a3, b1, c1]);
    check('새 칸: 이 작업 공간에 생긴 세션은 칸으로 열림', g.panes.has(a2.id) && /칸 열림: \d+ 엔진\(키트 없음\) · claude/.test(g.flashMsg), g.flashMsg);
    check('새 칸: 다른 터미널 창이 보는 칸은 가져오지 않음', !g.panes.has(a3.id));
    g.sessions([a1, b1, c1]);
    check('목록에서 사라지면 칸도 닫음', !g.panes.has(a2.id));
    g.key('\x1db'); await gdraw();
    check('Ctrl+] b: 목록 접기', !gl(0).startsWith(' 작업 공간') && g.lay.rects.get(a1.id).x === 0, gl(0));
    g.close();
    // 빈 작업 공간
    const L3 = []; const e = new Mux({ Terminal, Unicode11Addon: U11, cols: 120, rows: 30, ws: 'C:/p/empty', focus: null, list: [], actions: { ...act2, write: (x) => L3.push(x) }, schedule: () => {} });
    e.relayout(); e.render();
    const es = new Terminal({ cols: 120, rows: 30, allowProposedApi: true }); es.loadAddon(new U11()); es.unicode.activeVersion = '11';
    await new Promise((r) => es.write(L3.join(''), r));
    const el = Array.from({ length: 30 }, (_, y) => es.buffer.active.getLine(y).translateToString(true));
    check('빈 작업 공간: 셸 열기 안내 (작업 공간 하나면 목록 없음)', el.some((l) => l.includes('빈 작업 공간')) && el.some((l) => l.includes('Ctrl+] c   셸 칸 열기')) && !el[0].startsWith(' 작업 공간') && /AI공방 · empty/.test(el[29]), el.filter(Boolean).join(' / '));
    e.key('hi\x1dx\x1dz\x1d[');
    check('빈 작업 공간: 키를 쳐도 망가지지 않음', !e.closed && /스크롤할 기록이 없습니다|닫을 칸이 없습니다/.test(e.flashMsg), e.flashMsg);
    e.close();
  }
  console.log(`# ${mux.stats.frames}번 그림, 평균 ${(mux.stats.ms / Math.max(1, mux.stats.frames)).toFixed(2)}ms`);
})().catch((e) => { failed++; console.log(`fail 예외 — ${e.stack}`); }).finally(() => process.exitCode = failed ? 1 : 0);
