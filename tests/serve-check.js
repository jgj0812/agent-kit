// 자체 시험용: ak serve 의 인증·세션·HTTP 를 확인한다.
//   node tests/serve-check.js <키트 폴더> [준비물 폴더(cache/serve) — 있으면 실제 WebSocket·터미널까지]
// 출력: 한 줄에 하나씩 "ok <이름>" / "fail <이름> — <내용>" / "skip <이름> — <이유>"
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const KIT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'kit'));
const DEPS = process.argv[3] && fs.existsSync(path.join(process.argv[3], 'node_modules', 'ws')) ? process.argv[3] : null;
const APP = path.join(KIT, 'bin', 'serve-app');
const { Auth, isAllowedAddress, isAllowedHost, sha } = require(path.join(APP, 'auth.js'));
const { Sessions, Ring } = require(path.join(APP, 'sessions.js'));
const { createServer, projectStore } = require(path.join(APP, 'server.js'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ak-serve-check-'));
let failed = 0;
const ok = (n) => console.log(`ok ${n}`);
const fail = (n, d) => { failed++; console.log(`fail ${n} — ${d}`); };
const check = (n, cond, d = '') => (cond ? ok(n) : fail(n, d || '조건 거짓'));
const skip = (n, why) => console.log(`skip ${n} — ${why}`);

// ---------- 출처 ----------
check('사설·루프백 주소 허용', ['127.0.0.1', '::1', '::ffff:192.168.0.5', '10.1.2.3', '172.20.0.1', '100.101.2.3', 'fd7a:115c:a1e0::1'].every(isAllowedAddress));
check('공인 주소 거부', !['8.8.8.8', '172.32.0.1', '100.128.0.1', '2001:4860::8888', '', null].some(isAllowedAddress));
check('Host: IP·localhost·ts.net 허용', ['192.168.0.5:7317', 'localhost:7317', '[::1]:7317', 'pc.tail1234.ts.net'].every((h) => isAllowedHost(h)));
check('Host: 다른 이름 거부 (DNS 재바인딩)', !isAllowedHost('evil.example.com:7317') && !isAllowedHost(''));
check('Host: SERVE_HOSTS 로 더한 이름 허용', isAllowedHost('home-pc.lan:7317', ['home-pc.lan']));

// ---------- 터미널 창 떼기 키 (Ctrl+]) ----------
{
  const { findDetach } = require(path.join(APP, 'daemon.js'));
  check('떼기 키: 0x1d 앞까지 보냄', findDetach('ab\x1dcd') === 'ab');
  check('떼기 키: Win32 키 입력 모드(ConPTY)의 Ctrl+] 누름', findDetach('x\x1b[221;27;29;1;8;1_\x1b[221;27;29;0;8;1_') === 'x');
  check('떼기 키: Uc 없이 Vk·Ctrl 로도', findDetach('\x1b[221;27;0;1;4;1_') === '');
  check('떼기 키: kitty 키보드 방식(Claude Code)의 Ctrl+]', findDetach('a\x1b[93;5u') === 'a' && findDetach('\x1b[93;5:1u') === '' && findDetach('\x1b[93;7u') === '');
  check('떼기 키: kitty 의 ] 만·Ctrl+] 뗌·다른 Ctrl 키는 무시', [ '\x1b[93;1u', '\x1b[93;5:3u', '\x1b[91;5u', '\x1b[?5u' ].every((x) => findDetach(x) === null));
  check('떼기 키: Ctrl 없는 ] 와 키 뗌·다른 키는 무시', [ '\x1b[221;27;93;1;0;1_', '\x1b[221;27;29;0;8;1_', '\x1b[65;30;97;1;0;1_q', 'abc' ].every((x) => findDetach(x) === null));
}

// ---------- 하루 한 번 알림 ----------
{
  const { hintDue } = require(path.join(APP, 'daemon.js'));
  const kit = path.join(TMP, 'hintkit'), t0 = Date.parse('2026-01-01T00:00:00Z');
  check('알림: 처음에는 알림', hintDue(kit, 'setup', t0) === true);
  check('알림: 같은 날 다시는 안 함', hintDue(kit, 'setup', t0 + 3600e3) === false);
  check('알림: 하루 지나면 다시', hintDue(kit, 'setup', t0 + 25 * 3600e3) === true);
  check('알림: 이름이 다르면 따로', hintDue(kit, 'other', t0 + 25 * 3600e3) === true);
}

// ---------- 짝짓기·토큰 ----------
{
  const dir = path.join(TMP, 'auth');
  const seen = [];
  const a = new Auth({ dir, onPair: (p) => seen.push(p) });
  const { pairId, code } = a.startPairing({ name: '내 폰', ip: '192.168.0.9' });
  check('짝짓기: 6자리 코드·요청 알림', /^\d{6}$/.test(code) && seen.length === 1 && seen[0].code === code);
  check('짝짓기: 허락 전에는 대기', a.pairStatus(pairId).status === 'pending');
  a.decide(pairId, true);
  const r = a.pairStatus(pairId);
  check('짝짓기: 허락하면 쿠키 한 번', r.status === 'ok' && /^ak_dev=[A-Za-z0-9_-]+; Path=\/; HttpOnly; SameSite=Strict/.test(r.cookie || ''), JSON.stringify(r));
  check('짝짓기: 쿠키는 한 번만', a.pairStatus(pairId).status === 'unknown');
  const token = (r.cookie || '').match(/^ak_dev=([^;]+)/)[1];
  const raw = fs.readFileSync(path.join(dir, 'devices.json'), 'utf8');
  check('devices.json 에 토큰 원문 없음·해시만', !raw.includes(token) && raw.includes(sha(token)));
  const req = (t) => ({ headers: { cookie: `x=1; ak_dev=${t}` } });
  check('기기 토큰 확인', a.device(req(token)) && a.device(req(token)).name === '내 폰');
  check('틀린 토큰 거부', !a.device(req(token.slice(0, -2) + 'xx')) && !a.device({ headers: {} }));
  check('새로 읽어도 기기 유지', new Auth({ dir }).device(req(token)));
  const p2 = a.startPairing({ name: '남의 기기' }); a.decide(p2.pairId, false);
  check('거절하면 쿠키 없음', a.pairStatus(p2.pairId).status === 'denied');
  check('같은 이름 기기는 번호를 붙임', (() => { const q = a.startPairing({ name: '내 폰' }); a.decide(q.pairId, true); return a.list().some((d) => d.name === '내 폰 (2)'); })());
  check('해제하면 거부', a.revoke('내 폰') && !a.device(req(token)) && !new Auth({ dir }).device(req(token)));
  const b = new Auth({ dir: path.join(TMP, 'auth2') });
  let limited = false; try { for (let i = 0; i < 5; i++) b.startPairing({ name: 'x' + i }); } catch (e) { limited = e.status === 429; }
  check('기다리는 요청은 3개까지', limited);
  const s = new Auth({ dir: path.join(TMP, 'auth3'), secure: true }); const q = s.startPairing({ name: 'h' }); s.decide(q.pairId, true);
  check('HTTPS 모드 쿠키는 Secure', /; Secure$/.test(s.pairStatus(q.pairId).cookie));
}

// ---------- 세션 (가짜 터미널) ----------
function fakeSpawner(log) {
  return (file, args, opts) => {
    const data = [], exit = [];
    const p = { file, args, opts, size: [opts.cols, opts.rows], written: '', alive: true,
      write(d) { p.written += d; }, resize(c, r) { p.size = [c, r]; }, kill() { if (p.alive) { p.alive = false; exit.forEach((cb) => cb({ exitCode: 9 })); } },
      onData(cb) { data.push(cb); }, onExit(cb) { exit.push(cb); },
      emit(d) { data.forEach((cb) => cb(d)); }, end(code) { p.alive = false; exit.forEach((cb) => cb({ exitCode: code })); } };
    log.push(p); return p;
  };
}
const client = (id) => { const c = { id, got: [], send: (m) => c.got.push(m), close() {} }; return c; };
{
  const ptys = [];
  const S = new Sessions({ startPty: fakeSpawner(ptys), command: (e) => ({ file: 'bash', args: ['/kit/bin/ak', e] }), bufferChars: 50 });
  let bad = false; try { S.create({ engine: 'rm', cwd: TMP }); } catch (e) { bad = e.status === 400; }
  check('세션: 모르는 엔진 거부', bad);
  const s = S.create({ engine: 'codex', cwd: TMP, cols: 90, rows: 20 });
  const p = ptys[0];
  check('세션: ak <엔진> 실행·크기·세션 표시 환경', p.args.join(' ') === '/kit/bin/ak codex' && p.size.join('x') === '90x20' && p.opts.env.AK_SERVE_SESSION === s.id);
  p.emit('\x1b]0;Codex 작업\x07hello ');
  check('세션: 창 제목을 목록에', S.list()[0].title === 'Codex 작업');
  const A = client('A'), B = client('B');
  S.attach(s.id, A, 100, 30);
  check('세션: 붙으면 지난 출력 재생', A.got.some((m) => m.t === 'out' && m.d.includes('hello')));
  check('세션: 처음 붙은 기기 크기 적용', p.size.join('x') === '100x30');
  S.attach(s.id, B, 40, 15);
  check('세션: 둘째 기기는 크기를 바꾸지 않음', p.size.join('x') === '100x30');
  p.emit('world');
  check('세션: 출력은 두 기기 모두에', [A, B].every((c) => c.got.some((m) => m.t === 'out' && m.d === 'world')));
  S.input(s.id, 'B', 'ls\r');
  check('세션: 입력한 기기 크기로 바뀜', p.written === 'ls\r' && p.size.join('x') === '40x15' && A.got.some((m) => m.t === 'size' && m.cols === 40));
  S.size(s.id, 'A', 120, 40);
  check('세션: 치지 않는 기기의 크기 변경은 대기', p.size.join('x') === '40x15');
  S.detach(s.id, 'B');
  check('세션: 치던 기기가 떠나면 남은 기기 크기로', p.size.join('x') === '120x40');
  p.emit('x'.repeat(80));
  check('세션: 출력 버퍼는 한도까지만', new Ring(50).size === 0 && S.get(s.id).buf.text().length <= 50);
  p.end(3);
  check('세션: 끝나면 상태·종료코드', S.list()[0].status === 'exited' && S.list()[0].exitCode === 3 && A.got.some((m) => m.t === 'exit' && m.code === 3));
  S.input(s.id, 'A', 'ignored');
  check('세션: 끝난 뒤 입력은 버림', !ptys[0].written.includes('ignored'));
  S.restart(s.id);
  check('세션: 다시 시작', ptys.length === 2 && S.list()[0].status === 'running' && A.got.some((m) => m.t === 'reset'));
  let busy = false; try { S.restart(s.id); } catch (e) { busy = e.status === 409; }
  check('세션: 실행 중엔 다시 시작 거부', busy);
  S.remove(s.id);
  check('세션: 지우면 터미널도 끝냄', !ptys[1].alive && S.list().length === 0);
}

// ---------- HTTP ----------
function request(port, method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let d = ''; res.on('data', (c) => (d += c)); res.on('end', () => { let j = null; try { j = JSON.parse(d); } catch (_) {} resolve({ status: res.statusCode, headers: res.headers, body: d, json: j }); });
    });
    req.on('error', (e) => resolve({ status: 0, error: e.code }));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}
class StubWss { constructor() { this.clients = new Set(); } handleUpgrade() {} }

async function httpChecks() {
  const ptys = [];
  const LOCAL = 'L'.repeat(43); let stopped = false;
  const auth = new Auth({ dir: path.join(TMP, 'http') });
  const S = new Sessions({ startPty: fakeSpawner(ptys), command: (e, a = []) => ({ file: 'bash', args: ['ak', e, ...a] }) });
  const proj = projectStore(path.join(TMP, 'http'), TMP);
  const webDir = path.join(APP, 'web');
  const server = createServer({ sessions: S, auth, WebSocketServer: DEPS ? require(require('module').createRequire(path.join(DEPS, 'package.json')).resolve('ws')).WebSocketServer : StubWss,
    webDir, vendor: {}, projects: proj, version: 't', local: { token: LOCAL, status: () => ({ pid: 1 }), stop: () => { stopped = true; } } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const origin = { Origin: `http://127.0.0.1:${port}`, 'Content-Type': 'application/json' };
  let r = await request(port, 'GET', '/');
  check('HTTP: 웹앱은 열림·CSP', r.status === 200 && /ak serve/.test(r.body) && /default-src 'self'/.test(r.headers['content-security-policy'] || ''));
  r = await request(port, 'GET', '/api/sessions');
  check('HTTP: 짝짓기 없으면 401', r.status === 401);
  r = await request(port, 'POST', '/api/sessions', { headers: origin, body: { engine: 'claude', cwd: TMP } });
  check('HTTP: 짝짓기 없이 세션 시작 불가', r.status === 401 && ptys.length === 0);
  r = await request(port, 'GET', '/api/me', { headers: { Host: `evil.example.com:${port}` } });
  check('HTTP: 모르는 Host 는 끊음', r.status === 0);
  r = await request(port, 'POST', '/api/pair', { headers: { ...origin, Origin: 'http://evil.example.com' }, body: { name: 'x' } });
  check('HTTP: 다른 출처의 짝짓기 요청 거부', r.status === 403);
  r = await request(port, 'POST', '/api/pair', { headers: origin, body: { name: '시험 기기' } });
  const pairId = r.json && r.json.pairId;
  check('HTTP: 짝짓기 시작', r.status === 200 && /^[0-9a-f]{32}$/.test(pairId || '') && /^\d{6}$/.test(r.json.code));
  auth.decide(pairId, true);
  r = await request(port, 'GET', `/api/pair/${pairId}`);
  const cookie = String((r.headers['set-cookie'] || [''])[0]).split(';')[0];
  check('HTTP: 허락 뒤 쿠키', r.status === 200 && /^ak_dev=/.test(cookie));
  const authed = { ...origin, Cookie: cookie };
  r = await request(port, 'GET', '/api/sessions', { headers: { Cookie: 'pref=%E0%A4%A; ' + cookie } });
  check('HTTP: 같은 주소 다른 앱의 이상한 쿠키가 있어도 그대로 씀', r.status === 200);
  await new Promise((res) => {   // 이상한 주소의 웹소켓 요청 하나로 서버가 죽지 않음
    const sock = require('net').connect(port, '127.0.0.1', () => sock.write(`GET //a:99999 HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nCookie: pref=%E0%A4%A\r\n\r\n`));
    sock.on('close', res); sock.on('error', res); setTimeout(() => { sock.destroy(); res(); }, 1000);
  });
  r = await request(port, 'GET', '/api/sessions', { headers: { Cookie: cookie } });
  check('HTTP: 이상한 웹소켓 요청 뒤에도 서버가 살아 있음', r.status === 200);
  r = await request(port, 'POST', '/api/sessions', { headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: { engine: 'claude', cwd: TMP } });
  check('HTTP: 쿠키가 있어도 Origin 없는 쓰기는 거부', r.status === 403);
  r = await request(port, 'POST', '/api/sessions', { headers: authed, body: { engine: 'claude', cwd: 'relative/dir' } });
  check('HTTP: 상대 경로 폴더 거부', r.status === 400);
  r = await request(port, 'POST', '/api/sessions', { headers: authed, body: { engine: 'claude', cwd: TMP } });
  const sid = r.json && r.json.session && r.json.session.id;
  check('HTTP: 세션 시작', r.status === 200 && ptys.length === 1 && ptys[0].opts.cwd === path.resolve(TMP));
  r = await request(port, 'GET', '/api/projects', { headers: authed });
  check('HTTP: 최근 프로젝트에 추가', r.json && r.json.projects[0] === path.resolve(TMP));
  r = await request(port, 'POST', `/api/sessions/${sid}/kill`, { headers: authed });
  check('HTTP: 세션 끝내기', r.status === 200 && !ptys[0].alive);

  // 이 PC 의 터미널 창·ak serve 명령이 쓰는 /local
  const L = { 'x-ak-local': LOCAL, 'Content-Type': 'application/json' };
  r = await request(port, 'GET', '/local/status');
  check('local: 열쇠 없으면 거부', r.status === 403);
  r = await request(port, 'GET', '/local/status', { headers: { 'x-ak-local': 'L'.repeat(42) + 'x' } });
  check('local: 틀린 열쇠 거부', r.status === 403);
  r = await request(port, 'GET', '/local/status', { headers: { ...L, Origin: origin.Origin } });
  check('local: 브라우저(Origin)에서 온 요청 거부', r.status === 403);
  r = await request(port, 'GET', '/local/status', { headers: { Cookie: cookie } });
  check('local: 웹 기기 쿠키로는 못 씀', r.status === 403);
  r = await request(port, 'GET', '/local/status', { headers: L });
  check('local: 상태', r.status === 200 && r.json.pid === 1 && Array.isArray(r.json.sessions));
  r = await request(port, 'POST', '/local/sessions', { headers: L, body: { engine: 'claude', cwd: TMP, args: ['--resume', 'abc'], env: { MY_VAR: '1', PATH: 'p' }, cols: 90, rows: 25 } });
  const lp = ptys[ptys.length - 1];
  check('local: 터미널 세션은 인자·환경을 그대로', r.status === 200 && r.json.session.from === 'terminal' && lp.args.join(' ') === 'ak claude --resume abc' && lp.opts.env.MY_VAR === '1' && lp.opts.env.AK_SERVE_SESSION === r.json.session.id, JSON.stringify(r.json));
  const lsid = r.json && r.json.session.id;
  r = await request(port, 'POST', '/local/sessions', { headers: L, body: { engine: 'claude', cwd: TMP, args: [1] } });
  check('local: 이상한 인자 거부', r.status === 400);
  r = await request(port, 'GET', '/api/sessions', { headers: authed });
  check('웹에서도 터미널 세션이 보임', r.json && r.json.sessions.some((x) => x.id === lsid));
  const pr = auth.startPairing({ name: '폰' });
  r = await request(port, 'GET', '/local/pairs', { headers: L });
  check('local: 기다리는 연결 요청 목록', r.json && r.json.pairs.some((p) => p.pairId === pr.pairId && p.code === pr.code));
  r = await request(port, 'POST', `/local/pairs/${pr.pairId}`, { headers: L, body: { allow: true } });
  check('local: 연결 허락', r.status === 200 && auth.pairStatus(pr.pairId).status === 'ok');
  r = await request(port, 'POST', `/local/pairs/${pr.pairId}`, { headers: L, body: { allow: true } });
  check('local: 끝난 요청은 다시 허락 못 함', r.status === 410);
  r = await request(port, 'DELETE', `/local/sessions/${lsid}`, { headers: L });
  check('local: 세션 지우기', r.status === 200 && !S.get(lsid) && !lp.alive);
  // 연결 해제는 돌고 있는 서버에서 바로 먹어야 한다
  r = await request(port, 'POST', '/api/pair', { headers: origin, body: { name: '버릴 기기' } });
  auth.decide(r.json.pairId, true);
  r = await request(port, 'GET', `/api/pair/${r.json.pairId}`);
  const lostCookie = String((r.headers['set-cookie'] || [''])[0]).split(';')[0];
  r = await request(port, 'GET', '/api/sessions', { headers: { Cookie: lostCookie } });
  const before = r.status;
  r = await request(port, 'POST', '/local/devices/revoke', { headers: L, body: { name: '버릴 기기' } });
  const rv = r.status;
  r = await request(port, 'GET', '/api/sessions', { headers: { Cookie: lostCookie } });
  check('local: 연결 해제하면 그 기기는 바로 못 씀', before === 200 && rv === 200 && r.status === 401, `${before} ${rv} ${r.status}`);
  check('local: 해제한 기기가 파일에서도 빠짐', !new Auth({ dir: path.join(TMP, 'http') }).list().some((d) => d.name === '버릴 기기'));
  r = await request(port, 'POST', '/local/devices/revoke', { headers: L, body: { name: '없는 기기' } });
  check('local: 없는 기기 해제는 404', r.status === 404);
  r = await request(port, 'POST', '/local/devices/revoke', { headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: { name: '시험 기기' } });
  check('local: 웹 기기 쿠키로 해제 못 함', r.status === 403);
  r = await request(port, 'POST', '/local/stop', { headers: L });
  await new Promise((res) => setTimeout(res, 100));
  check('local: 서버 끄기 요청', r.status === 200 && stopped);

  if (!DEPS) { skip('WebSocket 왕복', '준비물(cache/serve) 없음 — ak serve --setup 뒤 다시'); server.close(); return; }
  const WS = require(require('module').createRequire(path.join(DEPS, 'package.json')).resolve('ws'));
  const s2 = S.create({ engine: 'codex', cwd: TMP }); const p2 = ptys[ptys.length - 1];
  const open = (headers, at = '/ws') => new Promise((resolve) => {
    const w = new WS(`ws://127.0.0.1:${port}${at}?session=${s2.id}&cols=80&rows=24`, { headers });
    const got = []; w.on('message', (d) => got.push(JSON.parse(String(d))));
    w.on('open', () => resolve({ w, got, ok: true })); w.on('error', () => resolve({ ok: false })); w.on('unexpected-response', (_q, res) => resolve({ ok: false, status: res.statusCode }));
  });
  let c = await open({ Origin: origin.Origin });
  check('WS: 쿠키 없으면 거부', !c.ok && c.status === 401);
  c = await open({ Origin: 'http://evil.example.com', Cookie: cookie });
  check('WS: 다른 출처 거부', !c.ok && c.status === 403);
  c = await open({ Origin: origin.Origin, Cookie: cookie });
  check('WS: 연결', c.ok);
  if (c.ok) {
    p2.emit('출력 시험');
    c.w.send(JSON.stringify({ t: 'in', d: '/ak:approve 001\r' }));
    await new Promise((r) => setTimeout(r, 300));
    check('WS: 출력 받기', c.got.some((m) => m.t === 'out' && m.d.includes('출력 시험')));
    check('WS: 입력이 터미널로', p2.written === '/ak:approve 001\r');
    c.w.close();
  }
  c = await open({ Cookie: cookie }, '/local/ws');
  check('WS: 웹 기기 쿠키로 /local/ws 거부', !c.ok && c.status === 403);
  c = await open({ 'x-ak-local': LOCAL }, '/local/ws');
  check('WS: 터미널 창(열쇠)으로 연결', c.ok);
  if (c.ok) {
    c.w.send(JSON.stringify({ t: 'in', d: 'x' }));
    await new Promise((r) => setTimeout(r, 200));
    check('WS: 터미널 창 입력', p2.written.endsWith('x'));
    c.w.close();
  }
  server.close();
}

// ---------- 실제 터미널 (node-pty) ----------
async function ptyCheck() {
  if (!DEPS) { skip('실제 터미널 왕복', '준비물 없음'); return; }
  const req = require('module').createRequire(path.join(DEPS, 'package.json'));
  let nodePty; try { nodePty = req('node-pty'); } catch (e) { fail('node-pty 불러오기', e.message.split('\n')[0]); return; }
  const { nodePtySpawner } = require(path.join(APP, 'pty.js'));
  const bash = require(path.join(KIT, 'bin', 'gitbash.js'))();
  const out = [];
  const S = new Sessions({ startPty: nodePtySpawner(nodePty), command: () => ({ file: bash, args: ['-c', 'read -r x; echo "받음:$x"; stty size'] }) });
  const s = S.create({ engine: 'claude', cwd: TMP, cols: 77, rows: 21 });
  S.attach(s.id, { id: 'c', send: (m) => out.push(m), close() {} }, 77, 21);
  S.input(s.id, 'c', '한글\r');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !out.some((m) => m.t === 'exit')) await new Promise((r) => setTimeout(r, 100));
  const text = out.filter((m) => m.t === 'out').map((m) => m.d).join('');
  check('실제 터미널: 한글 입출력', text.includes('받음:한글'), JSON.stringify(text.slice(-200)));
  check('실제 터미널: 크기 전달', /21 77/.test(text), JSON.stringify(text.slice(-120)));
  check('실제 터미널: 종료 감지', out.some((m) => m.t === 'exit'));
  S.killAll();
}

// ---------- Tailscale (가짜) ----------
async function tailscaleChecks() {
  const { startTailscale, findTailscale } = require(path.join(APP, 'tailscale.js'));
  const log = path.join(TMP, 'ts-args.txt');
  const fake = path.join(TMP, 'fake-tailscale.js');
  fs.writeFileSync(fake, `require('fs').writeFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' '));
if (process.env.FAKE_TS === 'fail') { console.error('Serve is not enabled on your tailnet.'); process.exit(1); }
console.log('Available within your tailnet:\\nhttps://home-pc.tail1234.ts.net\\n\\n|-- / proxy http://127.0.0.1:7317\\nPress Ctrl+C to exit.');
setInterval(() => {}, 1000);`);
  const t = await startTailscale([process.execPath, fake], 7317);
  check('Tailscale: 포그라운드 serve 명령', fs.readFileSync(log, 'utf8') === 'serve --https=443 --yes http://127.0.0.1:7317', fs.readFileSync(log, 'utf8'));
  check('Tailscale: ts.net 주소 읽기', t.url === 'https://home-pc.tail1234.ts.net');
  const exited = new Promise((r) => t.child.on('exit', () => r(true)));
  t.child.kill();
  check('Tailscale: ak serve 가 끝나면 serve 도 끝남', await Promise.race([exited, new Promise((r) => setTimeout(() => r(false), 3000))]));
  process.env.FAKE_TS = 'fail';
  let err = null; try { await startTailscale([process.execPath, fake], 7317); } catch (e) { err = e; }
  delete process.env.FAKE_TS;
  check('Tailscale: 실패하면 이유와 함께 거부', err && /Serve is not enabled/.test(err.message), err && err.message);
  check('Tailscale: 없으면 null', findTailscale({ PATH: TMP, ProgramFiles: TMP }) === null);
}

(async () => {
  try { await httpChecks(); await ptyCheck(); await tailscaleChecks(); } catch (e) { fail('예외', e.stack); }
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  process.exit(failed ? 1 : 0);
})();
