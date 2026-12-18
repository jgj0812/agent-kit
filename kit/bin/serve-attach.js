#!/usr/bin/env node
// 터미널에서 친 ak <엔진> 을 agb serve 아래에서 띄우고, 이 터미널을 그 세션의 창으로 쓴다 (Herdr 처럼).
// 창을 닫거나 Ctrl+] 로 떼어도 세션은 계속 돈다 → 폰·다른 창(agb attach)에서 이어 본다.
//   serve-attach.js <claude|codex|agy|copilot> [엔진 인자...]   ak 가 부른다
//   serve-attach.js --attach [세션 id]                         agb attach — 터미널 창이 닫힌 세션에만 (다른 창에 떠 있으면 거부)
//   serve-attach.js --run kit|plain|shell [엔진 인자...]       agb ak <엔진> · agb <엔진> · (셸 칸)
//                   같은 폴더·같은 명령이 이미 돌면 열지 않고 알리기만 한다 (종료코드 1)
//   serve-attach.js --open                                     agb (지금 폴더의 작업 공간)
// 종료코드: 90 = 이 방식으로 못 함 → ak·agb 가 예전처럼 터미널에서 바로 실행한다. 3 = 열 수 없음(--attach·--open·셸). 그 밖에는 엔진의 종료코드.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit');
const APP = path.join(KIT, 'bin', 'serve-app');
const D = require(path.join(APP, 'daemon.js'));
const P = D.paths(KIT);
const say = (m) => process.stderr.write(m + '\n');
const FALLBACK = 90;

const argv = process.argv.slice(2);
const attachMode = argv[0] === '--attach';
const openMode = argv[0] === '--open';                                   // agb
const runMode = argv[0] === '--run' ? String(argv[1] || '') : null;      // agb: kit | plain | shell
const gate = openMode || runMode !== null;                               // agb 로 부름 (SERVE_ATTACH 와 상관없음)
const noDirect = attachMode || openMode || runMode === 'shell';          // 바로 실행으로 넘길 수 없는 것
const fallback = (m) => { if (m) say(m); process.exit(noDirect ? 3 : FALLBACK); };
const LAST = path.join(P.state, 'last.json');                            // 마지막에 본 작업 공간 (agb 만 쳤을 때 고르기)

function conf(name) {
  try {
    for (const line of fs.readFileSync(path.join(KIT, 'agents.conf'), 'utf8').split(/\r?\n/)) {
      const m = line.match(new RegExp(`^\\s*${name}=["']?([^"'#]*?)["']?\\s*(?:#.*)?$`)); if (m) return m[1].trim();
    }
  } catch (_) {}
  return '';
}

(async () => {
  // 사람이 보는 터미널이 아니거나 에이전트 안이면 예전처럼
  if (D.agentVars().length || !process.stdin.isTTY || !process.stdout.isTTY) fallback(noDirect ? 'AI공방(agb)은 사람이 보는 터미널에서만 쓸 수 있습니다 (AI공방 칸 안에서는 새 칸을 열 수 없습니다).' : '');
  if (runMode !== null && !['kit', 'plain', 'shell'].includes(runMode)) { say(`모르는 실행 종류: ${runMode}`); process.exit(2); }
  if (!attachMode && !gate && /^(off|0|false|no)$/i.test(conf('SERVE_ATTACH'))) fallback('');
  // Herdr 칸 안: 칸이 이미 세션을 붙잡고 있고, 위임이 그 칸을 나눠야 하니(HERDR_PANE_ID) 예전처럼 바로 실행
  if (!attachMode && (process.env.HERDR_ENV || process.env.HERDR_PANE_ID)) fallback(noDirect ? 'Herdr 칸 안에서는 AI공방 화면을 열 수 없습니다.' : '');
  let WS;
  try { WS = require('module').createRequire(path.join(P.cache, 'package.json'))('ws'); } catch (_) {
    // 준비물을 안 깐 PC 에서 ak claude 마다 같은 말을 하지 않게 하루 한 번만 알린다
    if (noDirect) fallback('AI공방 준비물이 없습니다 — agb serve --setup');
    fallback(D.hintDue(KIT, 'setup') ? 'ak: 폰·다른 창에서 이어 보기 준비물이 없어 이 터미널에서 바로 시작합니다 (켜기: agb serve --setup, 이 안내 끄기: SERVE_ATTACH="off", 하루 한 번만 알림)' : '');
  }

  let d = await D.find(KIT);
  if (!d) {
    if (attachMode) fallback('agb serve 가 꺼져 있습니다 — 열린 세션이 없습니다.');
    process.stderr.write('ak: agb serve 를 뒤에서 띄우는 중 … ');
    d = await D.start(KIT);
    if (!d) fallback(`실패 — 이 터미널에서 바로 시작합니다 (기록: ${P.log})`);
    say('완료');
  }
  const mine = (() => { try { return fs.readFileSync(path.join(KIT, 'VERSION'), 'utf8').trim(); } catch (_) { return ''; } })();
  if (gate && !(d.status.protocol >= 4)) {
    say(`AI공방 서버가 예전 버전(${d.status.version})이라 이 명령을 쓸 수 없습니다 — agb serve stop 뒤 다시 하세요 (열린 세션은 그대로 이어집니다).`);
    process.exit(3);
  }
  if (d.status.version !== mine) say(`ak: ⚠ agb serve 가 예전 버전(${d.status.version})입니다 — agb serve stop 하면 다음부터 새 버전 서버로 뜹니다 (열린 세션은 그대로).`);

  let session;
  if (openMode) session = await openHere(d);
  else if (runMode !== null) {
    const [engine, ...args] = argv.slice(2);
    const r = await D.request(d.port, 'POST', '/local/sessions', { token: d.token, timeout: 10000, body: {
      run: runMode, engine: runMode === 'shell' ? 'shell' : engine, args: runMode === 'shell' ? [] : args, reuse: runMode !== 'shell',
      cwd: process.cwd(), env: D.cleanEnv(process.env), cols: process.stdout.columns, rows: process.stdout.rows } });
    if (r.status !== 200) fallback(`agb: AI공방에서 시작하지 못했습니다 (${(r.json && r.json.error) || r.error || r.status})${noDirect ? '' : ' — 이 터미널에서 바로 시작합니다'}`);
    session = r.json.session;
    if (r.json.existing) {   // 같은 폴더·같은 명령이 이미 돎 → 이 창으로 끌고 오지 않고 알리기만
      const what = runMode === 'kit' ? `ak ${session.engine}` : `${session.engine} (키트 없음)`;
      say(`agb: 이 폴더에서 같은 명령(${what})이 이미 다른 창에서 돌고 있어 새로 열지 않았습니다.\n     그 창을 닫았다면 다시 붙기: agb attach ${session.id}`);
      process.exit(1);
    }
  } else if (attachMode) {
    const running = (d.status.sessions || []).filter((s) => s.status === 'running');
    const list = running.filter(free);
    const want = argv[1];
    if (want) {
      session = (d.status.sessions || []).find((s) => s.id === want || s.id.startsWith(want));
      if (session && !free(session)) { say(`agb: ${label(session)} 는 이미 다른 터미널 창에 떠 있습니다 — 그 창에서 보세요 (창을 닫은 뒤에 agb attach).`); process.exit(1); }
    }
    else if (!list.length && running.length) { say('agb: 열린 세션은 모두 다른 터미널 창에 떠 있습니다 — 그 창에서 보세요.'); process.exit(0); }
    else if (list.length === 1) session = list[0];
    else if (list.length > 1) {
      const items = list.map((s) => `${s.id}|${s.engine} · ${path.basename(s.cwd)}${s.title ? ' · ' + s.title.slice(0, 40) : ''}|`);
      const r = cp.spawnSync(process.execPath, [path.join(KIT, 'bin', 'ak-menu.js'), '어느 세션에 붙을까요?', list[0].id, ...items],
        { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8', windowsHide: true, env: { ...process.env, AK_TEAM_START: '1' } });
      if (r.status !== 0) process.exit(r.status === 1 ? 0 : 2);
      session = list.find((s) => s.id === String(r.stdout).trim());
    }
    if (!session) { say(want ? `그런 세션이 없습니다: ${want} (agb serve status)` : '열린 세션이 없습니다. 새로 시작: ak claude (또는 ak codex·ak agy·ak copilot)'); process.exit(want ? 2 : 0); }
  } else {
    const [engine, ...args] = argv;
    const r = await D.request(d.port, 'POST', '/local/sessions', { token: d.token, timeout: 10000, body: {
      engine, args, cwd: process.cwd(), env: D.cleanEnv(process.env), cols: process.stdout.columns, rows: process.stdout.rows } });
    if (r.status !== 200) fallback(`ak: agb serve 에서 시작하지 못해 이 터미널에서 바로 시작합니다 (${(r.json && r.json.error) || r.error || r.status})`);
    session = r.json.session;
  }
  try { if (session.ws) { fs.mkdirSync(P.state, { recursive: true }); fs.writeFileSync(LAST, JSON.stringify({ ws: session.ws, at: Date.now() }) + '\n'); } } catch (_) {}
  const M = loadMux();
  if (M) runMux(WS, d, session, M); else run(WS, d, session, attachMode || openMode);
})().catch((e) => fallback(`ak: ${e.message} — 이 터미널에서 바로 시작합니다`));

// 고르기 창 (ak-menu.js). items: [{ id, name }] → 고른 id. 그만두면 종료
function menu(title, def, items) {
  const r = cp.spawnSync(process.execPath, [path.join(KIT, 'bin', 'ak-menu.js'), title, def, ...items.map((x) => `${x.id}|${x.name}|`)],
    { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8', windowsHide: true, env: { ...process.env, AK_TEAM_START: '1' } });
  if (r.status !== 0) process.exit(r.status === 1 ? 0 : 2);
  return String(r.stdout).trim();
}
// 이 PC 터미널 창이 붙어 있지 않은 세션 (폰·웹으로 보는 것은 상관없음). 예전 서버는 terms 가 없음 = 셀 수 없음
const free = (s) => !(s.terms > 0);
const label = (s) => `${s.run === 'shell' ? '셸' : s.run === 'plain' ? s.engine + ' (키트 없음)' : s.engine + ' (키트)'} · ${path.basename(s.cwd)}${s.title ? ' · ' + String(s.title).slice(0, 40) : ''}`;
async function newShell(d) {
  const r = await D.request(d.port, 'POST', '/local/sessions', { token: d.token, timeout: 10000, body: {
    run: 'shell', engine: 'shell', cwd: process.cwd(), env: D.cleanEnv(process.env), cols: process.stdout.columns, rows: process.stdout.rows } });
  if (r.status !== 200) fallback(`agb: 셸 칸을 열지 못했습니다 (${(r.json && r.json.error) || r.error || r.status})`);
  return r.json.session;
}
// agb 만 쳤을 때: 이 폴더의 작업 공간에 칸이 있으면 그것, 없으면 마지막 작업 공간이 남아 있을 때만 고르기, 아니면 여기서 셸 칸
async function openHere(d) {
  const W = require(path.join(APP, 'workspace.js'));
  const here = W.workspaceOf(process.cwd()), hk = W.wsKey(here);
  const top = (d.status.sessions || []).filter((s) => s.status === 'running' && s.kind !== 'worker' && s.ws);
  const pick = (list, title) => list.length === 1 ? list[0] : list.find((s) => s.id === menu(title, list[0].id, list.map((s) => ({ id: s.id, name: label(s) }))));
  const mine = top.filter((s) => W.wsKey(s.ws) === hk);
  const mineFree = mine.filter(free);
  if (mineFree.length) return pick(mineFree, `${path.basename(here)} — 어느 칸을 볼까요?`);
  if (mine.length) { say(`agb: ${path.basename(here)} 작업 공간은 이미 다른 터미널 창에 떠 있습니다 — 그 창에서 보세요.`); process.exit(1); }
  const last = D.readJson(LAST);
  const prev = last && last.ws && W.wsKey(last.ws) !== hk ? top.filter((s) => W.wsKey(s.ws) === W.wsKey(last.ws) && free(s)) : [];
  if (prev.length) {
    const c = menu('어디서 작업할까요?', 'here', [{ id: 'here', name: `여기(${path.basename(process.cwd()) || process.cwd()})서 작업 — 셸 칸` }, { id: 'last', name: `마지막 작업 공간(${prev[0].wsName || path.basename(last.ws)}) 열기` }]);
    if (c === 'last') return pick(prev, '어느 칸을 볼까요?');
  }
  return newShell(d);
}

// 칸 나누기 화면 준비물 (agb serve 준비물의 @xterm/headless). 없거나 SERVE_MUX="off" 면 null → 예전 한 칸 창
function loadMux() {
  if (/^(off|0|false|no)$/i.test(conf('SERVE_MUX'))) return null;
  try {
    const r = require('module').createRequire(path.join(P.cache, 'package.json'));
    let U11 = null; try { U11 = r('@xterm/addon-unicode11').Unicode11Addon; } catch (_) {}
    return { Terminal: r('@xterm/headless').Terminal, U11, Mux: require(path.join(APP, 'mux.js')).Mux };
  } catch (_) { return null; }
}

// 엔진·ConPTY·칸 나누기 화면이 켜 둔 터미널 모드를 되돌린다 (kitty 키보드·Win32 키 입력·보조 화면·마우스·붙여넣기·포커스·커서)
const RESTORE = '\x1b[=0;1u\x1b[<99u\x1b[?9001l\x1b[?1l\x1b[?1049l\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?1004l\x1b[?25h\x1b[0m\r\n';

// 칸 나누기 화면: 지휘자 칸 + 위임 작업자 칸 (mux.js). 세션마다 웹소켓 하나, 작업자가 생기는 것은 이벤트 통로로 안다
function runMux(WS, d, session, M) {
  const out = process.stdout, inp = process.stdin;
  const headers = { 'x-ak-local': d.token };
  const socks = new Map();
  let done = false, exiting = false, mux = null, ev = null;
  const finish = (code, msg) => {
    if (done) return; done = true;
    if (mux) mux.close();
    for (const w of socks.values()) { try { w.close(); } catch (_) {} }
    try { ev && ev.close(); } catch (_) {}
    try { inp.setRawMode(false); } catch (_) {}
    inp.pause();
    out.write(RESTORE);
    if (msg) say(msg);
    setTimeout(() => process.exit(code), 50);
  };
  const sendTo = (id, obj) => { const w = socks.get(id); if (w && w.readyState === 1) w.send(JSON.stringify(obj)); };
  const clip = require(path.join(APP, 'clipboard.js')).makeClipboard({ write: (s) => { if (!done) out.write(s); } });
  const actions = {
    write: (str) => { if (!done) out.write(str); },
    copy: (text) => clip.copy(text),
    readClipboard: () => clip.read(),
    input: (id, data) => sendTo(id, { t: 'in', d: data }),
    size: (id, cols, rows) => {
      const w = socks.get(id); if (!w) return;
      w.wantSize = { t: 'size', cols, rows, take: true };
      if (w.readyState === 1) w.send(JSON.stringify(w.wantSize));
    },
    connect: (id) => {
      const w = new WS(`ws://127.0.0.1:${d.port}/local/ws?session=${id}&cols=${out.columns || 100}&rows=${out.rows || 30}`, { headers });
      socks.set(id, w);
      w.on('open', () => { if (w.wantSize) w.send(JSON.stringify(w.wantSize)); });
      w.on('message', (raw) => { let m; try { m = JSON.parse(String(raw)); } catch (_) { return; } if (mux) mux.message(id, m); });
      w.on('close', () => {
        if (socks.get(id) !== w) return;
        socks.delete(id);
        // 서버가 꺼져도 세션(지킴이)은 계속 돈다 → 서버가 다시 뜨면 agb attach 로 다시 붙는다
        if (id === session.id && !exiting) finish(1, `ak: agb serve 와 연결이 끊겼습니다. 세션(${session.id})은 계속 돌고 있을 수 있습니다 — 다시 붙기: agb attach ${session.id}`);
      });
      w.on('error', (e) => { if (id === session.id && !exiting) finish(1, `ak: agb serve 에 붙지 못했습니다: ${e.message}`); });
    },
    disconnect: (id) => { const w = socks.get(id); socks.delete(id); try { w && w.close(); } catch (_) {} },
    remove: (id) => D.request(d.port, 'DELETE', `/local/sessions/${id}`, { token: d.token }),
    detach: () => finish(0, `ak: 창만 뗐습니다 — 세션(${session.id})은 계속 돕니다. 다시 붙기: agb attach ${session.id}  (폰: agb serve 웹앱)`),
    mainExit: (c) => {
      exiting = true;   // 아래 정리(DELETE)로 연결이 닫혀도 '끊겼습니다' 로 끝내지 않게
      let code = typeof c === 'number' && c >= 0 ? c : 1;
      if (code === FALLBACK) code = FALLBACK + 1;   // 90 은 "바로 실행으로 넘김" 신호라 엔진의 90 은 91 로
      // 터미널에서 시작한 세션은 끝나면 목록에서도 지운다
      const cleanup = session.from === 'terminal' ? D.request(d.port, 'DELETE', `/local/sessions/${session.id}`, { token: d.token }) : Promise.resolve();
      cleanup.then(() => finish(code));
    },
  };
  out.write('\x1b[?1049h\x1b[H\x1b[2J');
  inp.setRawMode(true); inp.setEncoding('utf8'); inp.resume();
  const mouse = !/^(off|0|false|no)$/i.test(conf('SERVE_MUX_MOUSE'));
  mux = new M.Mux({ Terminal: M.Terminal, Unicode11Addon: M.U11, cols: out.columns || 100, rows: out.rows || 30, main: session, actions, mouse });
  mux.relayout();
  mux.flash(`칸 나누기 화면 — Ctrl+] ? 도움말 · Ctrl+] d 창 떼기${mouse ? ' · 끌기 = 복사, 오른쪽 클릭 = 붙여넣기' : ''}`, 8000);
  // 진단: AK_ATTACH_DEBUG=1 이면 받은 키 처음 30개를 임시 폴더 ak-attach-keys.log 에 남긴다 (키 문제 조사용)
  let dbg = process.env.AK_ATTACH_DEBUG ? 30 : 0;
  const dlog = path.join(require('os').tmpdir(), 'ak-attach-keys.log');
  if (dbg) fs.writeFileSync(dlog, `mux node ${process.version} raw=${inp.isRaw}\n`);
  inp.on('data', (s) => {
    if (dbg > 0) { dbg--; fs.appendFileSync(dlog, JSON.stringify(s) + '\n'); }
    mux.key(s);
  });
  out.on('resize', () => mux.resize(out.columns, out.rows));
  // 이벤트 통로: 지휘자 아래 작업자가 생기고 끝나는 것·제목·작업 상태
  const events = () => {
    if (done) return;
    ev = new WS(`ws://127.0.0.1:${d.port}/local/events`, { headers });
    ev.on('message', (raw) => { let m; try { m = JSON.parse(String(raw)); } catch (_) { return; } if (m.t === 'sessions') mux.sessions(m.sessions); });
    ev.on('error', () => {});
  };
  events();
}

function run(WS, d, session, reattach) {
  const out = process.stdout, inp = process.stdin;
  const cols = out.columns || 100, rows = out.rows || 30;
  const ws = new WS(`ws://127.0.0.1:${d.port}/local/ws?session=${session.id}&cols=${cols}&rows=${rows}`, { headers: { 'x-ak-local': d.token } });
  let done = false, exiting = false;
  const restore = () => {
    try { inp.setRawMode(false); } catch (_) {}
    inp.pause();
    // 엔진·ConPTY 가 켜 둔 터미널 모드를 되돌린다 (kitty 키보드·Win32 키 입력·보조 화면·마우스·붙여넣기·포커스·커서)
    out.write('\x1b[<99u\x1b[?9001l\x1b[?1049l\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[?1004l\x1b[?25h\x1b[0m\r\n');
  };
  const finish = (code, msg) => {
    if (done) return; done = true;
    restore();
    if (msg) say(msg);
    try { ws.close(); } catch (_) {}
    setTimeout(() => process.exit(code), 50);
  };
  ws.on('open', () => {
    inp.setRawMode(true); inp.setEncoding('utf8'); inp.resume();
    // 진단: AK_ATTACH_DEBUG=1 이면 받은 키 처음 30개를 임시 폴더 ak-attach-keys.log 에 남긴다 (떼기 키 문제 조사용)
    let dbg = process.env.AK_ATTACH_DEBUG ? 30 : 0;
    const dlog = require('path').join(require('os').tmpdir(), 'ak-attach-keys.log');
    if (dbg) fs.writeFileSync(dlog, `node ${process.version} ${process.execPath} raw=${inp.isRaw} MSYS=${process.env.MSYSTEM || ''}\n`);
    inp.on('data', (s) => {
      const before = D.findDetach(s);
      if (dbg > 0) { dbg--; fs.appendFileSync(dlog, `${JSON.stringify(s)} → ${before === null ? '-' : 'DETACH'}\n`); }
      if (before !== null) {
        if (before) ws.send(JSON.stringify({ t: 'in', d: before }));
        finish(0, `ak: 창만 뗐습니다 — 세션(${session.id})은 계속 돕니다. 다시 붙기: agb attach ${session.id}  (폰: agb serve 웹앱)`);
        return;
      }
      ws.send(JSON.stringify({ t: 'in', d: s }));
    });
    out.on('resize', () => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'size', cols: out.columns, rows: out.rows })); });
    ws.send(JSON.stringify({ t: 'size', cols: out.columns, rows: out.rows }));
  });
  let first = true;
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(String(raw)); } catch (_) { return; }
    if (m.t === 'info' && first) { first = false; if (reattach) out.write('\x1b[H\x1b[2J'); }
    else if (m.t === 'out') out.write(m.d);
    else if (m.t === 'exit') {
      exiting = true;   // 아래 정리(DELETE)로 연결이 닫혀도 '끊겼습니다' 로 끝내지 않게
      let code = typeof m.code === 'number' && m.code >= 0 ? m.code : 1;
      if (code === FALLBACK) code = FALLBACK + 1;   // 90 은 "바로 실행으로 넘김" 신호라 엔진의 90 은 91 로
      // 터미널에서 시작한 세션은 끝나면 목록에서도 지운다
      const cleanup = session.from === 'terminal' ? D.request(d.port, 'DELETE', `/local/sessions/${session.id}`, { token: d.token }) : Promise.resolve();
      cleanup.then(() => finish(code));
    } else if (m.t === 'reset') out.write('\x1bc');
  });
  // 서버가 꺼져도 세션(지킴이)은 계속 돈다 → 서버가 다시 뜨면 agb attach 로 다시 붙는다
  ws.on('close', () => exiting || finish(1, `ak: agb serve 와 연결이 끊겼습니다. 세션(${session.id})은 계속 돌고 있을 수 있습니다 — 다시 붙기: agb attach ${session.id}`));
  ws.on('error', (e) => finish(1, `ak: agb serve 에 붙지 못했습니다: ${e.message}`));
}
