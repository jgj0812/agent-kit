#!/usr/bin/env node
// 터미널에서 친 ak <엔진> 을 ak serve 아래에서 띄우고, 이 터미널을 그 세션의 창으로 쓴다 (Herdr 처럼).
// 창을 닫거나 Ctrl+] 로 떼어도 세션은 계속 돈다 → 폰·다른 창(ak attach)에서 이어 본다.
//   serve-attach.js <claude|codex|agy|copilot> [엔진 인자...]   ak 가 부른다
//   serve-attach.js --attach [세션 id]                         ak attach
// 종료코드: 90 = 이 방식으로 못 함 → ak 가 예전처럼 터미널에서 바로 실행한다. 그 밖에는 엔진의 종료코드.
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
const fallback = (m) => { if (m) say(m); process.exit(attachMode ? 3 : FALLBACK); };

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
  if (D.agentVars().length || !process.stdin.isTTY || !process.stdout.isTTY) fallback(attachMode ? 'ak attach 는 사람이 보는 터미널에서만 쓸 수 있습니다.' : '');
  if (!attachMode && /^(off|0|false|no)$/i.test(conf('SERVE_ATTACH'))) fallback('');
  // Herdr 칸 안: 칸이 이미 세션을 붙잡고 있고, 위임이 그 칸을 나눠야 하니(HERDR_PANE_ID) 예전처럼 바로 실행
  if (!attachMode && (process.env.HERDR_ENV || process.env.HERDR_PANE_ID)) fallback('');
  let WS;
  try { WS = require('module').createRequire(path.join(P.cache, 'package.json'))('ws'); } catch (_) {
    // 준비물을 안 깐 PC 에서 ak claude 마다 같은 말을 하지 않게 하루 한 번만 알린다
    if (attachMode) fallback('ak serve 준비물이 없습니다 — ak serve --setup');
    fallback(D.hintDue(KIT, 'setup') ? 'ak: 폰·다른 창에서 이어 보기 준비물이 없어 이 터미널에서 바로 시작합니다 (켜기: ak serve --setup, 이 안내 끄기: SERVE_ATTACH="off", 하루 한 번만 알림)' : '');
  }

  let d = await D.find(KIT);
  if (!d) {
    if (attachMode) fallback('ak serve 가 꺼져 있습니다 — 열린 세션이 없습니다.');
    process.stderr.write('ak: ak serve 를 뒤에서 띄우는 중 … ');
    d = await D.start(KIT);
    if (!d) fallback(`실패 — 이 터미널에서 바로 시작합니다 (기록: ${P.log})`);
    say('완료');
  }
  const mine = (() => { try { return fs.readFileSync(path.join(KIT, 'VERSION'), 'utf8').trim(); } catch (_) { return ''; } })();
  if (d.status.version !== mine) say(`ak: ⚠ ak serve 가 예전 버전(${d.status.version})입니다 — ak serve stop 하면 다음부터 새 버전 서버로 뜹니다 (열린 세션은 그대로).`);

  let session;
  if (attachMode) {
    const list = (d.status.sessions || []).filter((s) => s.status === 'running');
    const want = argv[1];
    if (want) session = (d.status.sessions || []).find((s) => s.id === want || s.id.startsWith(want));
    else if (list.length === 1) session = list[0];
    else if (list.length > 1) {
      const items = list.map((s) => `${s.id}|${s.engine} · ${path.basename(s.cwd)}${s.title ? ' · ' + s.title.slice(0, 40) : ''}|`);
      const r = cp.spawnSync(process.execPath, [path.join(KIT, 'bin', 'ak-menu.js'), '어느 세션에 붙을까요?', list[0].id, ...items],
        { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8', windowsHide: true, env: { ...process.env, AK_TEAM_START: '1' } });
      if (r.status !== 0) process.exit(r.status === 1 ? 0 : 2);
      session = list.find((s) => s.id === String(r.stdout).trim());
    }
    if (!session) { say(want ? `그런 세션이 없습니다: ${want} (ak serve status)` : '열린 세션이 없습니다. 새로 시작: ak claude (또는 ak codex·ak agy·ak copilot)'); process.exit(want ? 2 : 0); }
  } else {
    const [engine, ...args] = argv;
    const r = await D.request(d.port, 'POST', '/local/sessions', { token: d.token, timeout: 10000, body: {
      engine, args, cwd: process.cwd(), env: D.cleanEnv(process.env), cols: process.stdout.columns, rows: process.stdout.rows } });
    if (r.status !== 200) fallback(`ak: ak serve 에서 시작하지 못해 이 터미널에서 바로 시작합니다 (${(r.json && r.json.error) || r.error || r.status})`);
    session = r.json.session;
  }
  run(WS, d, session, attachMode);
})().catch((e) => fallback(`ak: ${e.message} — 이 터미널에서 바로 시작합니다`));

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
        finish(0, `ak: 창만 뗐습니다 — 세션(${session.id})은 계속 돕니다. 다시 붙기: ak attach ${session.id}  (폰: ak serve 웹앱)`);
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
  // 서버가 꺼져도 세션(지킴이)은 계속 돈다 → 서버가 다시 뜨면 ak attach 로 다시 붙는다
  ws.on('close', () => exiting || finish(1, `ak: ak serve 와 연결이 끊겼습니다. 세션(${session.id})은 계속 돌고 있을 수 있습니다 — 다시 붙기: ak attach ${session.id}`));
  ws.on('error', (e) => finish(1, `ak: ak serve 에 붙지 못했습니다: ${e.message}`));
}
