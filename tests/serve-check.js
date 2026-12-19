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

async function pushChecks() {
  const { createPush, subscription } = require(path.join(APP, 'push'));
  const dir = path.join(TMP, 'push');
  const auth = new Auth({ dir, secure: true });
  const token = 'test-device-'.repeat(4);
  auth.devices.push({ name: '폰', hash: sha(token) });
  const dev = auth.devices[0];
  const crypto = require('crypto');
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: { p256dh: crypto.createECDH('prime256v1').generateKeys().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } };
  const sent = [];
  let expired = false;
  const webPush = { generateVAPIDKeys: () => ({ publicKey: 'public', privateKey: 'private' }), async sendNotification(s, payload, opts) {
    sent.push({ s, payload: JSON.parse(payload), opts });
    if (expired) throw Object.assign(new Error('gone'), { statusCode: 410 });
  } };
  fs.mkdirSync(dir, { recursive: true });
  const push = createPush({ dir, webPush, auth, subject: () => 'https://pc.test.ts.net' });
  check('푸시: 열쇠를 재사용', createPush({ dir, webPush: { generateVAPIDKeys() { throw new Error('새 열쇠'); } }, auth }).publicKey === push.publicKey);
  const S = new Sessions({ startPty: fakeSpawner([]), command: () => ({ file: 'bash', args: [] }) });
  const server = createServer({ sessions: S, auth, secure: true, push, WebSocketServer: StubWss, webDir: path.join(APP, 'web'), projects: projectStore(dir, TMP) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const port = server.address().port, headers = { Cookie: `ak_dev=${token}`, Origin: `https://127.0.0.1:${port}` };
    check('푸시: 인증 없으면 조회 거부', (await request(port, 'GET', '/api/push')).status === 401);
    check('푸시: 다른 출처 등록 거부', (await request(port, 'POST', '/api/push', { headers: { ...headers, Origin: 'https://evil.example' }, body: sub })).status === 403);
    check('푸시: 내부 주소 등록 거부', (await request(port, 'POST', '/api/push', { headers, body: { ...sub, endpoint: 'https://127.0.0.1/test' } })).status === 400);
    check('푸시: 잘못된 암호화 열쇠 거부', (await request(port, 'POST', '/api/push', { headers, body: { ...sub, keys: { ...sub.keys, p256dh: 'a'.repeat(87) } } })).status === 400);
    check('푸시: 공개 열쇠만 반환', (await request(port, 'GET', '/api/push', { headers })).json.publicKey === 'public');
    check('푸시: 구독 등록 및 저장', (await request(port, 'POST', '/api/push', { headers, body: sub })).status === 200 && new Auth({ dir }).devices[0].push.endpoint === sub.endpoint);
    const s = S.create({ engine: 'codex', cwd: TMP });
    const tick = () => new Promise((r) => setImmediate(r));
    S.setAgent(s.id, 'working'); S.setAgent(s.id, 'blocked', '비밀 질문'); S.setAgent(s.id, 'blocked', '다른 질문');
    await tick();
    check('푸시: blocked 진입 한 번만, 질문 내용 제외', sent.length === 1 && sent[0].payload.id === s.id && !JSON.stringify(sent[0].payload).includes('비밀 질문'));
    const visible = { devHash: dev.hash, sessionId: s.id, readyState: 1, viewUntil: Date.now() + 45000 };
    server.wss.clients.add(visible);
    S.setAgent(s.id, 'working'); S.setAgent(s.id, 'blocked'); await tick();
    check('푸시: 보고 있는 기기 제외', sent.length === 1);
    visible.viewUntil = 0;
    S.setAgent(s.id, 'working'); S.setAgent(s.id, 'blocked'); await tick();
    check('푸시: 다시 대기하면 알림', sent.length === 2);
    server.wss.clients.delete(visible);
    expired = true;
    S.setAgent(s.id, 'working'); S.setAgent(s.id, 'blocked'); await tick();
    check('푸시: 만료 구독 자동 제거', sent.length === 3 && !dev.push);
    auth.setPush(dev, subscription(sub));
    check('푸시: 기기별 끄기', (await request(port, 'DELETE', '/api/push', { headers })).status === 200 && !dev.push);
    auth.setPush(dev, subscription(sub)); auth.revoke('폰');
    S.setAgent(s.id, 'working'); S.setAgent(s.id, 'blocked'); await tick();
    check('푸시: 연결 해제 뒤 전송 없음', sent.length === 3);
  } finally { await new Promise((r) => server.close(r)); }
}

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
  check('HTTP: 웹앱은 열림·CSP', r.status === 200 && /AI공방/.test(r.body) && /default-src 'self'/.test(r.headers['content-security-policy'] || ''));
  check('HTTP: 웹앱 작업 공간·새 세션·기기 설정 화면', ['workspace-list', 'workspace-summary', 'new-session-toggle', 'device-settings'].every((id) => r.body.includes(`id="${id}"`)));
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
  // 이벤트 통로: 목록·작업 상태가 바뀌면 알림
  c = await open({ Origin: origin.Origin }, '/ws/events');
  check('이벤트: 쿠키 없으면 거부', !c.ok && c.status === 401);
  c = await open({ 'x-ak-local': 'X'.repeat(43) }, '/local/events');
  check('이벤트: 열쇠가 틀리면 거부 (이 PC)', !c.ok && c.status === 403);
  c = await open({ Origin: origin.Origin, Cookie: cookie }, '/ws/events');
  check('이벤트: 연결하면 버전과 목록', c.ok && (await new Promise((r) => setTimeout(r, 150)), c.got[0] && c.got[0].t === 'hello' && c.got[0].protocol === 5 && c.got[1].t === 'sessions' && c.got[1].sessions.some((x) => x.id === s2.id)), JSON.stringify(c.got).slice(0, 200));
  if (c.ok) {
    const n0 = c.got.length;
    p2.emit('\x1b]7501;state=blocked:app=codex\x07');
    await new Promise((r) => setTimeout(r, 400));
    const last = c.got[c.got.length - 1];
    check('이벤트: 작업 상태가 바뀌면 목록을 다시 보냄', c.got.length > n0 && last.t === 'sessions' && last.sessions.find((x) => x.id === s2.id).agent.state === 'blocked');
    c.w.close();
  }
  const lc = await open({ 'x-ak-local': LOCAL }, '/local/events');
  check('이벤트: 이 PC 터미널(열쇠)로 연결', lc.ok);
  if (lc.ok) lc.w.close();
  r = await request(port, 'GET', '/api/me');
  check('HTTP: /api/me 에 통신 버전', r.status === 200 && JSON.parse(r.body).protocol === 5);
  server.close();
}

// ---------- 실제 터미널 (node-pty) ----------
// 위임 작업자 세션 (1-2): 지휘자 열쇠(AK_SERVE_SPAWN) 로 자기 아래 작업자 띄우기·상태 보기만
async function workerChecks() {
  const crypto = require('crypto');
  const { MAX_WORKERS } = require(path.join(APP, 'sessions.js'));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ptys = [], saved = new Map();
  const S = new Sessions({ startPty: fakeSpawner(ptys), command: (e, a = []) => ({ file: 'bash', args: ['ak', e, ...a] }),
    workerCommand: (runner) => ({ file: 'bash', args: [runner] }), workerKeepMs: 80,
    store: { save: (m) => saved.set(m.id, m), remove: (id) => saved.delete(id), list: () => [...saved.values()] } });
  const cd = S.create({ engine: 'claude', cwd: TMP }); const cdPty = ptys[ptys.length - 1];
  const cap = cdPty.opts.env.AK_SERVE_SPAWN;
  check('열쇠: 지휘자 세션에만 작업자 띄우기 열쇠 (환경변수)', typeof cap === 'string' && cap.length >= 30 && !/KEY|SECRET|TOKEN/.test('AK_SERVE_SPAWN'));
  check('열쇠: 기록에는 해시만 (원문 없음)', !JSON.stringify([...saved.values()]).includes(cap) && saved.get(cd.id).capHash === crypto.createHash('sha256').update(cap).digest('hex'));
  check('열쇠: 열쇠 → 그 지휘자', S.byCap(cap) && S.byCap(cap).id === cd.id && S.byCap('x'.repeat(40)) === null && S.byCap('') === null);
  const cd2 = S.create({ engine: 'codex', cwd: TMP }); const cap2 = ptys[ptys.length - 1].opts.env.AK_SERVE_SPAWN;
  check('열쇠: 지휘자마다 다름', cap2 && cap2 !== cap && S.byCap(cap2).id === cd2.id);
  const wk = S.create({ kind: 'worker', parent: cd.id, engine: 'agy', runner: '/p/.agents/runs/001-x-implementer.out.md.run.sh', title: '001-x · 구현 · agy', cwd: TMP, baseEnv: { PATH: 'p', AK_SERVE_SPAWN: cap, HERDR_PANE_ID: 'w1:p1' } });
  const wp = ptys[ptys.length - 1];
  check('작업자: runner 를 bash 로 실행', wp.args.join(' ') === '/p/.agents/runs/001-x-implementer.out.md.run.sh' && wp.file === 'bash');
  check('작업자: 열쇠를 받지 않음 (AK_SERVE_WORKER=1)', wp.opts.env.AK_SERVE_SPAWN === undefined && wp.opts.env.AK_SERVE_WORKER === '1' && wp.opts.env.AK_SERVE_SESSION === wk.id);
  check('agy 상태 알림: 지휘자 칸은 AGY_CLI_OSC7501=on, 작업자는 안 켬', cdPty.opts.env.AGY_CLI_OSC7501 === 'on' && wp.opts.env.AGY_CLI_OSC7501 === undefined);
  const cdx = S.create({ engine: 'agy', cwd: TMP, baseEnv: { PATH: 'p', AGY_CLI_OSC7501: 'off' } });
  check('agy 상태 알림: 사용자가 정한 값은 그대로', ptys[ptys.length - 1].opts.env.AGY_CLI_OSC7501 === 'off');
  ptys[ptys.length - 1].end(0); S.remove && S.remove(cdx.id);
  check('작업자: 제목·부모·엔진 표시', wk.title === '001-x · 구현 · agy' && wk.parent === cd.id && wk.engine === 'agy' && wk.kind === 'worker');
  check('작업자: 기록에 runner·부모', saved.get(wk.id).runner.endsWith('.run.sh') && saved.get(wk.id).parent === cd.id);
  const bad = (o, st) => { try { S.create({ kind: 'worker', cwd: TMP, ...o }); return false; } catch (e) { return e.status === st; } };
  check('작업자: runner 없으면 거부', bad({ parent: cd.id, engine: 'agy' }, 400));
  check('작업자: 엔진 이름이 이상하면 거부', bad({ parent: cd.id, engine: 'a b;rm', runner: 'r' }, 400));
  for (let i = 1; i < MAX_WORKERS; i++) S.create({ kind: 'worker', parent: cd.id, engine: 'codex', runner: 'r' + i, cwd: TMP });
  check(`작업자: 지휘자 하나에 ${MAX_WORKERS}개까지`, bad({ parent: cd.id, engine: 'codex', runner: 'r' }, 429));
  let r0 = false; try { S.restart(wk.id); } catch (e) { r0 = e.status === 409 || e.status === 400; }
  wp.end(0);
  let r1 = false; try { S.restart(wk.id); } catch (e) { r1 = e.status === 400; }
  check('작업자: 끝나도 다시 시작은 안 됨 (지휘자가 다시 위임)', r0 && r1);
  check('작업자: 끝나면 잠시 목록에 남음', S.get(wk.id) && S.get(wk.id).status === 'exited');
  await wait(150);
  check('작업자: 잠시 뒤 목록에서 정리', !S.get(wk.id));

  // HTTP: /local/workers
  const LOCAL = 'L'.repeat(43);
  const auth = new Auth({ dir: path.join(TMP, 'wk') });
  const proj = projectStore(path.join(TMP, 'wk'), TMP);
  const server = createServer({ sessions: S, auth, WebSocketServer: StubWss, webDir: path.join(APP, 'web'), vendor: {}, projects: proj, version: 't',
    local: { token: LOCAL, status: () => ({ pid: 1 }), stop: () => {} } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const J = { 'Content-Type': 'application/json' };
  const body = { runner: '/p/r.sh', cwd: TMP, engine: 'codex', title: '002 · 시험 · codex', env: { PATH: 'x' } };
  const n0 = ptys.length;
  let r = await request(port, 'POST', '/local/workers', { headers: J, body });
  check('작업자 API: 열쇠 없으면 403', r.status === 403 && ptys.length === n0);
  r = await request(port, 'POST', '/local/workers', { headers: { ...J, 'x-ak-spawn': 'z'.repeat(32) }, body });
  check('작업자 API: 틀린 열쇠 403', r.status === 403 && ptys.length === n0);
  r = await request(port, 'POST', '/local/workers', { headers: { ...J, 'x-ak-local': LOCAL }, body });
  check('작업자 API: 이 PC 열쇠(x-ak-local)로도 안 됨 — 지휘자 열쇠만', r.status === 403 && ptys.length === n0);
  r = await request(port, 'POST', '/local/workers', { headers: { ...J, 'x-ak-spawn': cap2, Origin: `http://127.0.0.1:${port}` }, body });
  check('작업자 API: 브라우저(Origin 있음) 거부', r.status === 403 && ptys.length === n0);
  r = await request(port, 'POST', '/local/workers', { headers: { ...J, 'x-ak-spawn': cap2 }, body: { ...body, cwd: 'C:/없는/폴더/zz' } });
  check('작업자 API: 없는 폴더 거부', r.status >= 400 && r.status < 500 && ptys.length === n0);
  r = await request(port, 'POST', '/local/workers', { headers: { ...J, 'x-ak-spawn': cap2 }, body });
  const wid = r.json && r.json.session && r.json.session.id;
  check('작업자 API: 지휘자 열쇠로 띄움 → 그 지휘자 아래', r.status === 200 && S.get(wid) && S.get(wid).parent === cd2.id && S.get(wid).kind === 'worker' && S.get(wid).from === 'delegate');
  check('작업자 API: 받은 환경을 쓰되 열쇠는 안 넘김', ptys[ptys.length - 1].opts.env.PATH === 'x' && ptys[ptys.length - 1].opts.env.AK_SERVE_SPAWN === undefined);
  r = await request(port, 'GET', `/local/workers/${wid}`, { headers: { 'x-ak-spawn': cap2 } });
  check('작업자 API: 자기 작업자 상태 보기', r.status === 200 && r.json.status === 'running');
  r = await request(port, 'GET', `/local/workers/${wid}`, { headers: { 'x-ak-spawn': cap } });
  check('작업자 API: 다른 지휘자의 작업자는 안 보임', r.status === 404);
  // 지휘자 자기 작업 상태 (Claude 훅 → serve-state.js)
  let ch = 0; const offc = S.subscribe(() => ch++);
  r = await request(port, 'POST', '/local/self/state', { headers: { ...J, 'x-ak-spawn': cap2 }, body: { state: 'blocked', msg: '권한 확인: Bash\x1b[31m' } });
  check('자기 상태: 열쇠로 그 지휘자 상태만 바꿈 (사람 필요)', r.status === 200 && S.get(cd2.id).agent.state === 'blocked' && S.get(cd2.id).agent.msg === '권한 확인: Bash [31m' && S.get(cd2.id).agent.app === 'codex' && !S.get(cd.id).agent, JSON.stringify(S.get(cd2.id).agent));
  check('자기 상태: 바뀌면 목록 알림', ch >= 1);
  r = await request(port, 'POST', '/local/self/state', { headers: { ...J, 'x-ak-spawn': cap2 }, body: { state: 'working', from: 'kit', app: 'claude' } });
  check('자기 상태: 무엇이 알리는지(from·app) 기록 — 셸 칸에서 띄운 claude 표시용', S.get(cd2.id).agent.app === 'claude' && S.get(cd2.id).agent.from === 'kit', JSON.stringify(S.get(cd2.id).agent));
  r = await request(port, 'POST', '/local/self/state', { headers: { ...J, 'x-ak-spawn': cap2 }, body: { state: 'working', from: 'root', app: 'rm -rf' } });
  check('자기 상태: 모르는 from·app 은 버림 (엔진 이름은 세션 것)', S.get(cd2.id).agent.app === 'codex' && !('from' in S.get(cd2.id).agent), JSON.stringify(S.get(cd2.id).agent));
  r = await request(port, 'POST', '/local/self/state', { headers: { ...J, 'x-ak-spawn': cap2 }, body: { state: 'blocked', msg: '권한 확인: Bash' } });
  r = await request(port, 'POST', '/local/self/state', { headers: { ...J, 'x-ak-spawn': cap2 }, body: { state: 'hack' } });
  check('자기 상태: 모르는 상태 거부', r.status === 400 && S.get(cd2.id).agent.state === 'blocked');
  r = await request(port, 'POST', '/local/self/state', { headers: J, body: { state: 'done' } });
  check('자기 상태: 열쇠 없으면 403', r.status === 403);
  r = await request(port, 'POST', '/local/self/state', { headers: { ...J, 'x-ak-spawn': cap2, Origin: `http://127.0.0.1:${port}` }, body: { state: 'done' } });
  check('자기 상태: 브라우저(Origin) 거부', r.status === 403);
  r = await request(port, 'POST', '/local/self/state', { headers: { ...J, 'x-ak-spawn': cap2 }, body: { state: 'clear' } });
  check('자기 상태: clear 면 지움', r.status === 200 && S.get(cd2.id).agent === null);
  offc();
  r = await request(port, 'GET', `/local/workers/${cd2.id}`, { headers: { 'x-ak-spawn': cap2 } });
  check('작업자 API: 지휘자 세션은 상태 보기 대상 아님', r.status === 404);
  // 열쇠로는 그 밖의 것을 못 함: 입력·목록·끝내기·세션 시작
  for (const [m, p, b] of [['GET', '/local/status'], ['GET', '/local/sessions'], ['POST', '/local/stop', {}], ['POST', '/local/sessions', { engine: 'claude', cwd: TMP }], ['POST', `/local/sessions/${wid}/input`, { d: 'x' }], ['DELETE', `/local/workers/${wid}`], ['POST', `/local/workers/${wid}`, { d: 'x' }]]) {
    r = await request(port, m, p, { headers: { ...J, 'x-ak-spawn': cap2 }, body: b });
    check(`작업자 열쇠로 ${m} ${p.replace(wid, '<id>')} 안 됨`, r.status === 403 || r.status === 404 || r.status === 401, String(r.status));
  }
  check('작업자 열쇠로 입력이 들어가지 않음', !ptys[ptys.length - 1].written);
  cdPty.end(0);
  r = await request(port, 'POST', '/local/workers', { headers: { ...J, 'x-ak-spawn': cap }, body });
  check('작업자 API: 끝난 지휘자의 열쇠는 무효', r.status === 403);
  // 지휘자를 다시 시작하면 새 열쇠
  S.restart(cd.id);
  const cap3 = ptys[ptys.length - 1].opts.env.AK_SERVE_SPAWN;
  check('열쇠: 다시 시작하면 새 열쇠, 예전 것은 무효', cap3 && cap3 !== cap && S.byCap(cap) === null && S.byCap(cap3).id === cd.id);
  await new Promise((r2) => server.close(r2));
}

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

// ---------- 서버를 다시 켜도 세션 유지: 대화 번호(conv)·지킴이(host)·세션 기록 ----------
async function persistChecks() {
  const conv = require(path.join(APP, 'conv.js'));
  const UU = /^[0-9a-f]{8}-[0-9a-f]{4}-/;
  let r = conv.prepare('claude', []);
  check('대화 번호: Claude 는 --session-id 로 정함', r.args[0] === '--session-id' && UU.test(r.convId) && r.args[1] === r.convId);
  r = conv.prepare('copilot', ['--model', 'x']);
  check('대화 번호: Copilot 도 --session-id', r.args.join(' ') === `--model x --session-id ${r.convId}`);
  r = conv.prepare('claude', ['--resume', 'abc-1']);
  check('대화 번호: 사용자가 --resume <번호> 로 열면 그 번호', r.convId === 'abc-1' && r.args.join(' ') === '--resume abc-1');
  r = conv.prepare('claude', ['--continue']);
  check('대화 번호: --continue 면 시작 뒤 찾음', r.convId === null && r.args.join(' ') === '--continue');
  check('대화 번호: Codex·agy 는 시작 뒤 찾음', conv.prepare('codex', []).convId === null && conv.prepare('agy', ['--mode', 'plan']).convId === null);
  check('대화 번호: codex resume <번호>', conv.prepare('codex', ['resume', 'r1']).convId === 'r1');
  check('이어 열기: Claude', conv.resumeArgs('claude', 'u1', ['--model', 'x', '--session-id', 'u0', '-c']).join(' ') === '--model x --resume u1');
  check('이어 열기: Copilot', conv.resumeArgs('copilot', 'u1', ['--resume=u0']).join(' ') === '--session-id u1');
  check('이어 열기: Codex', conv.resumeArgs('codex', 'c1', ['--foo']).join(' ') === 'resume c1' && conv.resumeArgs('codex', null, []).join(' ') === 'resume --last');
  check('이어 열기: agy', conv.resumeArgs('agy', 'a1', ['--mode', 'plan', '-r', 'a0']).join(' ') === '--mode plan --conversation a1');
  check('이어 열기: 한 마디도 안 한 Claude 대화는 같은 번호로 새로', conv.resumeArgs('claude', 'u2', [], TMP, path.join(TMP, 'nohome')).join(' ') === '--session-id u2');
  check('이어 열기: 번호를 모르면 가장 최근 대화', conv.resumeArgs('claude', null, []).join(' ') === '--continue' && conv.resumeArgs('agy', null, []).join(' ') === '--continue');

  // 엔진 기록에서 찾기 (가짜 홈)
  const home = path.join(TMP, 'home'), proj = path.join(TMP, 'proj'), other = path.join(TMP, 'other');
  fs.mkdirSync(proj, { recursive: true }); fs.mkdirSync(other, { recursive: true });
  const since = Date.now() - 1000, d = new Date();
  const cdir = path.join(home, '.codex', 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
  fs.mkdirSync(cdir, { recursive: true });
  const meta = (id, cwd, at) => JSON.stringify({ timestamp: new Date(at).toISOString(), type: 'session_meta', payload: { id, cwd, timestamp: new Date(at).toISOString() } }) + '\n{}\n';
  fs.writeFileSync(path.join(cdir, 'rollout-a-old.jsonl'), meta('old', proj, since - 3600e3));
  fs.writeFileSync(path.join(cdir, 'rollout-b-other.jsonl'), meta('otherdir', other, since + 100));
  fs.writeFileSync(path.join(cdir, 'rollout-c-mine.jsonl'), meta('mine', proj, since + 200));
  fs.writeFileSync(path.join(cdir, 'rollout-d-later.jsonl'), meta('later', proj, since + 900));
  check('찾기: Codex — 같은 폴더·시작 뒤 가장 이른 기록', conv.discover('codex', proj, since, home) === 'mine');
  check('찾기: Codex — 없으면 null', conv.discover('codex', path.join(TMP, 'none'), since, home) === null);
  const adir = path.join(home, '.gemini', 'antigravity-cli', 'conversations'); fs.mkdirSync(adir, { recursive: true });
  fs.writeFileSync(path.join(adir, '11111111-1111-1111-1111-111111111111.db'), '');
  check('찾기: agy — 시작 뒤 생긴 대화', conv.discover('agy', proj, since, home) === '11111111-1111-1111-1111-111111111111' && conv.discover('agy', proj, Date.now() + 60e3, home) === null);
  const cl = path.join(home, '.claude', 'projects', conv.claudeSlug(proj)); fs.mkdirSync(cl, { recursive: true });
  fs.writeFileSync(path.join(cl, '22222222-2222-2222-2222-222222222222.jsonl'), '{}\n');
  check('찾기: Claude — 그 폴더의 최근 대화', conv.discover('claude', proj, since, home) === '22222222-2222-2222-2222-222222222222');
  const cp2 = path.join(home, '.copilot', 'session-state', '33333333-3333-3333-3333-333333333333'); fs.mkdirSync(cp2, { recursive: true });
  fs.writeFileSync(path.join(cp2, 'workspace.yaml'), `id: x\ncwd: ${proj}\nupdated_at: ${new Date().toISOString()}\n`);
  check('찾기: Copilot — 같은 폴더의 최근 세션', conv.discover('copilot', proj, since, home) === '33333333-3333-3333-3333-333333333333');

  // 세션 기록: 만들 때 남기고, 끝나면 지운다. 이어 열기·다시 붙기
  const ptys = [], saved = new Map(), forgot = [];
  const store = { save: (m) => saved.set(m.id, JSON.parse(JSON.stringify(m))), remove: (id) => saved.delete(id), list: () => [...saved.values()] };
  const S = new Sessions({ startPty: fakeSpawner(ptys), command: (e, a = []) => ({ file: 'bash', args: ['ak', e, ...a] }), store, conv, forget: (id) => forgot.push(id), discoverAfter: [] });
  const s1 = S.create({ engine: 'claude', cwd: proj, baseEnv: { SECRET_X: 'v', PATH: 'p' } });
  const m1 = saved.get(s1.id);
  check('기록: 시작하면 남김 (대화 번호 포함, 환경변수는 안 씀)', m1 && m1.engine === 'claude' && UU.test(m1.convId) && m1.args.includes('--session-id') && !JSON.stringify(m1).includes('SECRET_X'));
  check('기록: 엔진에 --session-id 를 넘김', ptys[0].args.join(' ') === `ak claude --session-id ${m1.convId}`);
  check('기록: 지킴이에게 세션 id 를 넘김', ptys[0].opts.id === s1.id);
  ptys[0].end(0);
  check('기록: 엔진이 끝나면 지움 (다시 켜도 되살리지 않음)', !saved.has(s1.id) && forgot.includes(s1.id));
  const s2 = S.create({ engine: 'codex', cwd: proj });
  S.remove(s2.id);
  check('기록: 지우면 같이 지움', !saved.has(s2.id));
  // 재부팅 뒤: 같은 대화로 다시 열기
  const convHome = { ...conv, resumeArgs: (e, c, a, cwd) => conv.resumeArgs(e, c, a, cwd, home) };   // 실제 홈은 건드리지 않게 가짜 홈으로
  const S2 = new Sessions({ startPty: fakeSpawner(ptys), command: (e, a = []) => ({ file: 'bash', args: ['ak', e, ...a] }), store, conv: convHome, discoverAfter: [] });
  fs.writeFileSync(path.join(cl, 'u9.jsonl'), '{}\n');   // 가짜 홈의 Claude 대화 기록
  const re = S2.restore({ id: 'aaaaaaaaaaaa', engine: 'claude', cwd: proj, args: ['--model', 'x', '--session-id', 'u9'], from: 'terminal', convId: 'u9' });
  const rp = ptys[ptys.length - 1];
  check('이어 열기: --resume <번호> 로 다시 열고 표시', rp.args.join(' ') === 'ak claude --model x --resume u9' && re.restored === true && re.id === 'aaaaaaaaaaaa' && re.from === 'terminal');
  check('이어 열기: 화면에 안내', S2.get(re.id).buf.text().includes('이어 엽니다'));
  check('이어 열기: 다시 기록 (또 재부팅돼도 이어 열 수 있게)', saved.has(re.id) && saved.get(re.id).convId === 'u9');
  // 서버만 다시 켰을 때: 살아 있는 지킴이에 다시 붙기
  const h = { pid: 1, written: '', detached: false, dataCb: null, exitCb: null, write(d) { h.written += d; }, resize() {}, kill() {}, onData(cb) { h.dataCb = cb; }, onExit(cb) { h.exitCb = cb; }, detach() { h.detached = true; } };
  const ad = S2.adopt({ id: 'bbbbbbbbbbbb', engine: 'codex', cwd: proj, args: [], from: 'web', convId: 'c1', startedAt: 123 }, { handle: h, buffer: '\x1b]0;예전 제목\x07지난 화면' });
  check('다시 붙기: 지난 화면·제목·시작 시각 그대로', S2.get(ad.id).buf.text().includes('지난 화면') && ad.title === '예전 제목' && ad.startedAt === 123 && ad.status === 'running');
  h.dataCb('새 출력'); S2.input(ad.id, 'x', 'ls\r');
  check('다시 붙기: 출력·입력이 지킴이로', S2.get(ad.id).buf.text().endsWith('새 출력') && h.written === 'ls\r');
  S2.detachAll();
  check('서버만 끝낼 때: 세션은 두고 연결만 뗌', h.detached && S2.get(ad.id).status === 'running');

  // 진짜 지킴이 프로세스 (가짜 PTY 모듈): 서버가 떠나도 살아 있고 다시 붙으면 지난 화면이 온다
  const { hostSpawner } = require(path.join(APP, 'pty.js'));
  const fakePty = path.join(TMP, 'fake-pty.js');
  fs.writeFileSync(fakePty, `exports.spawn = (file, args, o) => { const d = [], e = []; let alive = true;
    setTimeout(() => d.forEach((cb) => cb('시작:' + args.join(' ') + ':' + o.env.AK_X + '\\n')), 50);
    return { pid: 4242, onData: (cb) => d.push(cb), onExit: (cb) => e.push(cb), resize() {},
      write: (s) => { if (s === 'quit') { alive = false; e.forEach((cb) => cb({ exitCode: 7 })); } else d.forEach((cb) => cb('받음:' + s + '\\n')); },
      kill: () => { if (alive) { alive = false; e.forEach((cb) => cb({ exitCode: 1 })); } } }; };\n`);
  const sdir = path.join(TMP, 'hoststate');
  const hs = hostSpawner({ stateDir: sdir, ptyModule: fakePty });
  const out = [];
  const hh = hs.startPty('eng', ['a', 'b'], { cwd: TMP, env: { AK_X: '환경' }, id: 'cccccccccccc' });
  hh.onData((d) => out.push(d));
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  for (let i = 0; i < 50 && !out.join('').includes('시작'); i++) await wait(100);
  hh.write('하나');
  for (let i = 0; i < 30 && !out.join('').includes('받음:하나'); i++) await wait(100);
  check('지킴이: 엔진을 띄우고 환경·인자를 넘김 (IPC 로, 디스크에 안 씀)', out.join('').includes('시작:a b:환경') && !fs.readFileSync(path.join(sdir, 'sessions', 'cccccccccccc.host.json'), 'utf8').includes('환경'), out.join(''));
  check('지킴이: 입력·출력', out.join('').includes('받음:하나'));
  hh.detach();
  await wait(300);
  const again = await hs.attach('cccccccccccc');
  check('지킴이: 서버가 떠나도 살아 있고 다시 붙으면 지난 화면', again && again.handle && again.buffer.includes('받음:하나') && again.status === 'running');
  let code = 'none';
  if (again && again.handle) {
    again.handle.onExit((e) => { code = e.exitCode; });
    again.handle.write('quit');
    for (let i = 0; i < 30 && code === 'none'; i++) await wait(100);
  }
  check('지킴이: 엔진이 끝나면 종료코드를 알리고 기록에 남김', code === 7 && hs.record('cccccccccccc').status === 'exited');
  await wait(800);
  const gone = await hs.attach('cccccccccccc');
  check('지킴이: 끝난 뒤 다시 붙으면 끝남으로', gone && gone.handle === null && gone.status === 'exited' && gone.exitCode === 7);
  hs.forget('cccccccccccc');
  check('지킴이: 기록 지우기', hs.record('cccccccccccc') === null);
  const bad = await hs.attach('dddddddddddd');
  check('지킴이: 없는 세션은 null', bad === null);
}

// ---------- 서버 정리 (1.81): 화면 상태(스냅숏)·세션 종류·작업 상태·알림 ----------
async function screenChecks() {
  const { PROTOCOL, parseAgent } = require(path.join(APP, 'sessions.js'));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  check('통신 버전 5', PROTOCOL === 5);
  // 가짜 화면: 스냅숏은 "요청한 때까지 쓴 것"만 (진짜 xterm 처럼), 답은 조금 뒤에
  const screens = [];
  const fakeScreen = (c, r) => { const sc = { data: '', size: [c, r], write(d) { sc.data += d; }, resize(c2, r2) { sc.size = [c2, r2]; },
    snapshot(cb) { const snap = '[SNAP]' + sc.data; setTimeout(() => cb(snap), 30); }, dispose() { sc.disposed = true; } }; screens.push(sc); return sc; };
  const ptys = [];
  const S = new Sessions({ startPty: fakeSpawner(ptys), command: (e) => ({ file: 'bash', args: ['ak', e] }), screen: fakeScreen });
  const s = S.create({ engine: 'claude', cwd: TMP, cols: 90, rows: 20 });
  const p = ptys[0], sc = screens[screens.length - 1];
  check('화면 상태: 세션마다 하나, 크기 그대로', sc && sc.size.join('x') === '90x20' && !S.get(s.id).buf);
  p.emit('앞 출력 ');
  const A = client('A');
  S.attach(s.id, A, 90, 20);
  p.emit('붙는 중 출력');   // 스냅숏을 만드는 동안 온 출력
  check('붙기: 스냅숏 전에는 출력을 보내지 않고 모음', !A.got.some((m) => m.t === 'out'));
  await wait(60);
  const outs = A.got.filter((m) => m.t === 'out');
  check('붙기: info(버전) → 지금 화면 한 장 → 그 뒤 출력, 겹침·빠짐 없음',
    A.got[0].t === 'info' && A.got[0].protocol === 5 && outs.length === 2 && outs[0].snap === true && outs[0].d === '[SNAP]앞 출력 ' && outs[1].d === '붙는 중 출력' && !outs[1].snap,
    JSON.stringify(A.got));
  p.emit('나중');
  check('붙은 뒤: 바로 보냄', A.got[A.got.length - 1].d === '나중');
  S.size(s.id, 'A', 100, 30);
  check('크기: 화면 상태도 같이', sc.size.join('x') === '100x30');
  // 작업 상태(OSC 7501) — 조각에 걸쳐 와도 읽는다, 바뀌면 알림
  let changes = 0; const off = S.subscribe(() => changes++);
  const msg = Buffer.from('계획 짜는 중').toString('base64');
  p.emit(`x\x1b]7501;state=working:app=codex:ms`); p.emit(`g=${msg}\x1b\\y`);
  let info = S.list().find((x) => x.id === s.id);
  check('작업 상태: 조각에 걸친 OSC 7501 도 읽음', info.agent && info.agent.state === 'working' && info.agent.app === 'codex' && info.agent.msg === '계획 짜는 중', JSON.stringify(info.agent));
  check('알림: 작업 상태가 바뀌면', changes >= 1);
  p.emit('\x1b]0;새 제목\x07');
  check('알림: 제목이 바뀌면', S.list().find((x) => x.id === s.id).title === '새 제목' && changes >= 2);
  p.emit('\x1b]0;C:\\Program Files\\Git\\bin\\bash.exe\x07');
  check('제목: ConPTY 의 실행 파일 경로 제목은 무시', S.list().find((x) => x.id === s.id).title === '새 제목');
  const c0 = changes; p.emit('그냥 출력');
  check('알림: 그냥 출력엔 없음', changes === c0);
  p.emit('\x1b]7501;state=clear:app=codex\x07');
  check('작업 상태: clear 면 지움', S.list().find((x) => x.id === s.id).agent === null);
  check('작업 상태: 모르는 상태는 무시', parseAgent('state=hack:app=x', { state: 'idle' }).state === 'idle' && parseAgent('state=blocked:app=claude', null).state === 'blocked');
  // Codex 가 내는 모양 (kind·id) — ak codex 가 남긴 "키트 지휘자"(from) 를 이어받음, 대화상자가 끝나면 그 전 상태로
  let pa = parseAgent('state=working:app=codex', { state: 'idle', app: 'codex', from: 'kit' });
  check('작업 상태: 같은 엔진의 알림은 from 을 이어받음', pa.from === 'kit' && pa.state === 'working', JSON.stringify(pa));
  check('작업 상태: 다른 엔진이면 안 이어받음', !('from' in parseAgent('state=working:app=claude', { state: 'idle', app: 'codex', from: 'kit' })));
  pa = parseAgent('state=blocked:app=codex:kind=permission', pa);
  check('작업 상태: kind=permission → "권한 확인"', pa.state === 'blocked' && pa.msg === '권한 확인' && pa.from === 'kit', JSON.stringify(pa));
  check('작업 상태: kind=question → 질문', parseAgent('state=blocked:app=codex:kind=question', null).msg === '질문에 답해 주세요');
  const root = parseAgent('state=idle:app=codex', { state: 'idle', app: 'codex', from: 'kit' });
  const dlg = parseAgent('state=blocked:app=codex:kind=permission:id=startup/hooks', root);
  check('작업 상태: 시작 대화상자는 사람 필요', dlg.state === 'blocked' && dlg.from === 'kit');
  const back = parseAgent('state=clear:app=codex:id=startup/hooks', dlg);
  check('작업 상태: 대화상자가 끝나면 그 전 상태로 (지우지 않음)', back === root, JSON.stringify(back));
  const ag = parseAgent('state=blocked:kind=permission:app=antigravity:msg=' + Buffer.from('Trust this folder?').toString('base64'), { state: 'idle', app: 'agy', from: 'kit' });
  check('작업 상태: agy(app=antigravity) → agy, from 이어받음, 알림 글', ag.app === 'agy' && ag.from === 'kit' && ag.msg === 'Trust this folder?', JSON.stringify(ag));
  // Copilot 도 스스로 낸다 (실제 copilot 1.0.128 이 낸 모양: ESC ]7501;state=idle:app=copilot ESC \)
  const cpa = parseAgent('state=blocked:app=copilot:kind=permission', parseAgent('state=idle:app=copilot', { state: 'idle', app: 'copilot', from: 'kit' }));
  check('작업 상태: Copilot 알림도 from 이어받음, 권한 확인', cpa.app === 'copilot' && cpa.from === 'kit' && cpa.msg === '권한 확인', JSON.stringify(cpa));
  check('작업 상태: 메시지의 제어 문자 제거', !/\x1b/.test(parseAgent(`state=done:app=a:msg=${Buffer.from('a\x1b[31mb').toString('base64')}`).msg));
  off();
  // 키 방식 (Win32 키 입력·kitty 키보드): 붙을 때 info 로 알려 준다 (화면 한 장에는 담기지 않으므로)
  p.emit('\x1b[?9001h\x1b[?1004h'); p.emit('\x1b[>1u');
  let mi = S.get(s.id).modes;
  check('키 방식: Win32 키 입력·kitty 깃발을 따라감', mi.win32 === true && mi.kitty.join() === '1', JSON.stringify(mi));
  p.emit('\x1b[<u\x1b[?9001l');
  mi = S.list().find((x) => x.id === s.id).modes;
  check('키 방식: 끄면 따라 끔 (목록 info 에도)', mi.win32 === false && mi.kitty.length === 0, JSON.stringify(mi));
  // 크기 가져가기(take): 입력하지 않은 창도 배치를 바꾸면 그 크기로
  const TB = client('B');
  S.attach(s.id, TB, 50, 15);
  S.size(s.id, 'B', 50, 15);
  check('크기: 입력한 적 없는 창은 크기를 못 바꿈', S.get(s.id).cols === 100);
  S.size(s.id, 'B', 50, 15, true);
  check('크기: take 면 그 창 크기로', S.get(s.id).cols === 50 && S.get(s.id).rows === 15 && sc.size.join('x') === '50x15');
  S.detach(s.id, 'B');
  // 세션 종류
  let bad = false; try { S.create({ engine: 'codex', cwd: TMP, kind: 'worker', parent: 'nope00000000', runner: 'r.sh' }); } catch (e) { bad = e.status === 404; }
  check('세션 종류: 지휘자 없는 작업자 거부', bad);
  bad = false; try { S.create({ engine: 'codex', cwd: TMP, kind: 'boss' }); } catch (e) { bad = e.status === 400; }
  check('세션 종류: 모르는 종류 거부', bad);
  const saved = new Map();
  const S2 = new Sessions({ startPty: fakeSpawner(ptys), command: (e, a = []) => ({ file: 'bash', args: ['ak', e, ...a] }), screen: fakeScreen,
    store: { save: (m) => saved.set(m.id, m), remove: (id) => saved.delete(id), list: () => [...saved.values()] }, conv: require(path.join(APP, 'conv.js')), discoverAfter: [] });
  const cd = S2.create({ engine: 'claude', cwd: TMP });
  const wk = S2.create({ engine: 'codex', cwd: TMP, kind: 'worker', parent: cd.id, runner: 'r.sh' });
  check('세션 종류: 지휘자·작업자와 부모가 목록에', cd.kind === 'conductor' && cd.parent === null && wk.kind === 'worker' && wk.parent === cd.id);
  check('세션 종류: 기록에도 남김 (서버를 다시 켜도)', saved.get(wk.id).kind === 'worker' && saved.get(wk.id).parent === cd.id);
  check('작업자: 대화 번호를 붙이지 않음 (지휘자만)', !ptys[ptys.length - 1].args.includes('--session-id'));
  const ad = S2.adopt({ id: 'eeeeeeeeeeee', engine: 'codex', kind: 'worker', parent: cd.id, cwd: TMP, args: [] }, { handle: { onData() {}, onExit() {}, write() {}, resize() {}, kill() {} }, buffer: '지난 화면' });
  check('다시 붙기: 종류·부모 그대로, 지난 화면을 화면 상태로', ad.kind === 'worker' && ad.parent === cd.id && screens[screens.length - 1].data === '지난 화면');
  S2.remove(cd.id);
  check('지우기: 화면 상태 정리', screens.some((x) => x.disposed));

  // 진짜 화면 상태 (준비물에 @xterm/headless 가 있을 때)
  if (!DEPS) { skip('진짜 화면 상태', '준비물 없음'); return; }
  const req = require('module').createRequire(path.join(DEPS, 'package.json'));
  const { loadScreen } = require(path.join(APP, 'screen.js'));
  const L = loadScreen(req);
  if (!L.make) { skip('진짜 화면 상태', `준비물이 예전 것 (${L.why}) — ak serve --setup 뒤 다시`); return; }
  const S3 = new Sessions({ startPty: fakeSpawner(ptys), command: (e) => ({ file: 'bash', args: ['ak', e] }), screen: L.make });
  const r3 = S3.create({ engine: 'claude', cwd: TMP, cols: 50, rows: 6 });
  const p3 = ptys[ptys.length - 1];
  let big = ''; for (let i = 0; i < 40; i++) big += `줄 ${i} \x1b[31m빨강\x1b[0m 한글\r\n`;
  p3.emit(big + '\x1b]0;제목\x07끝 커서');
  const B = client('B'); S3.attach(r3.id, B, 50, 6);
  for (let i = 0; i < 40 && !B.got.some((m) => m.snap); i++) await wait(25);
  const snap = B.got.find((m) => m.snap);
  const { Terminal } = req('@xterm/headless');
  const t = new Terminal({ cols: 50, rows: 6, scrollback: 3000, allowProposedApi: true });
  await new Promise((r) => t.write(snap ? snap.d : '', r));
  const b = t.buffer.active, lines = []; for (let y = 0; y < b.length; y++) lines.push(b.getLine(y).translateToString(true));
  check('진짜 화면 상태: 스냅숏으로 지난 화면·스크롤 기록·한글이 그대로', snap && lines.some((l) => l.startsWith('줄 0 빨강 한글')) && lines.some((l) => l.startsWith('끝 커서')) && b.cursorX === 7 /* 끝(2)+공백+커(2)+서(2) */, JSON.stringify({ n: lines.length, first: lines.slice(0, 2), cx: b.cursorX, has0: lines.some((l) => l.startsWith("줄 0 ")) }));
  check('진짜 화면 상태: 출력 전체보다 작음 (화면 한 장)', snap && snap.d.length < big.length * 2);
}

// AI공방 1.88: 실행 종류(kit·plain·shell)·작업 공간·같은 명령 다시 쓰기·셸 고르기
async function runChecks() {
  const W = require(path.join(APP, 'workspace.js'));
  const gitOk = (out) => () => out, gitNo = () => { throw new Error('not a repo'); };
  W.workspaceOf('/tmp/x'); // 캐시 초기화용 아님 — 아래는 다른 폴더라 캐시와 안 겹침
  check('작업 공간: git 이면 메인 체크아웃 (worktree 도)', W.workspaceOf(path.join(TMP, 'wt-a'), { exec: gitOk(path.join(TMP, 'main-r', '.git') + '\n') }) === W.norm(path.join(TMP, 'main-r')));
  check('작업 공간: git 이 아니면 그 폴더', W.workspaceOf(path.join(TMP, 'plain-b'), { exec: gitNo }) === W.norm(path.join(TMP, 'plain-b')));
  const nm = W.wsNames(['/a/x/proj', '/b/y/proj', '/c/solo']);
  check('작업 공간 이름: 같은 이름이면 부모 폴더까지', nm.get('/a/x/proj') === 'x/proj' && nm.get('/b/y/proj') === 'y/proj' && nm.get('/c/solo') === 'solo', JSON.stringify([...nm]));
  check('작업 공간 비교: Windows 는 대소문자 무시', W.wsKey('C:/Users/A/p', 'win32') === W.wsKey('c:/users/a/P', 'win32'));

  const { shellCommand, splitArgs } = require(path.join(APP, 'shell.js'));
  const fsOf = (files) => (f) => files.includes(String(f).replace(/\\/g, '/'));
  const winEnv = { Path: 'C:\\pw;C:\\Windows\\System32', PATHEXT: '.EXE;.CMD', SystemRoot: 'C:\\Windows', ComSpec: 'C:\\Windows\\System32\\cmd.exe' };
  let c = shellCommand({ platform: 'win32', env: winEnv, exists: fsOf(['C:/pw/pwsh.EXE']) });
  check('셸(Windows): pwsh 가 있으면 PowerShell 7 (-NoLogo)', c.name === 'pwsh' && c.args.join() === '-NoLogo', JSON.stringify(c));
  c = shellCommand({ platform: 'win32', env: winEnv, exists: fsOf(['C:/Windows/System32/powershell.EXE']) });
  check('셸(Windows): 없으면 Windows PowerShell', c.name === 'powershell', JSON.stringify(c));
  c = shellCommand({ platform: 'win32', env: winEnv, conf: 'cmd', exists: fsOf(['C:/Windows/System32/cmd.EXE']) });
  check('셸(Windows): SERVE_SHELL=cmd', c.name === 'cmd' && c.args.length === 0, JSON.stringify(c));
  c = shellCommand({ platform: 'win32', env: winEnv, conf: 'bash', gitbash: () => 'C:/Git/bin/bash.exe' });
  check('셸(Windows): bash 는 Git Bash (WSL 아님), 로그인 셸', c.file === 'C:/Git/bin/bash.exe' && c.args.join() === '-l', JSON.stringify(c));
  c = shellCommand({ platform: 'win32', env: winEnv, conf: '"C:\\Program Files\\Git\\bin\\bash.exe" --login -i', exists: () => true });
  check('셸: 경로(빈칸 따옴표)+인자 그대로', c.file === 'C:\\Program Files\\Git\\bin\\bash.exe' && c.args.join(' ') === '--login -i', JSON.stringify(c));
  c = shellCommand({ platform: 'darwin', env: { SHELL: '/bin/zsh', PATH: '/usr/bin' }, exists: (f) => f === '/bin/zsh' });
  check('셸(macOS): 로그인 셸 $SHELL -l', c.file === '/bin/zsh' && c.args.join() === '-l', JSON.stringify(c));
  c = shellCommand({ platform: 'linux', env: { PATH: '/usr/bin' }, exists: () => false });
  check('셸(Linux): $SHELL 이 없으면 /bin/sh -l', c.file === '/bin/sh' && c.args.join() === '-l', JSON.stringify(c));
  let threw = false; try { shellCommand({ platform: 'linux', env: { PATH: '/usr/bin' }, conf: 'nosuchsh', exists: () => false }); } catch (e) { threw = /찾지 못했습니다/.test(e.message); }
  check('셸: 없는 셸 이름은 알림', threw);
  check('셸: 인자 나누기 (따옴표)', JSON.stringify(splitArgs('a "b c" d')) === '["a","b c","d"]');

  const ptys = [], calls = [];
  const S = new Sessions({ startPty: fakeSpawner(ptys), workspace: (cwd) => W.norm(path.dirname(cwd)),
    command: (e, a = [], run) => { calls.push([e, run]); return run === 'shell' ? { file: 'pwsh', args: ['-NoLogo'] } : { file: 'bash', args: [run === 'plain' ? 'agb' : 'ak', ...(run === 'plain' ? ['__exec'] : []), e, ...a] }; } });
  const dirA = path.join(TMP, 'projA', 'sub');
  const k = S.create({ engine: 'claude', cwd: dirA, run: 'kit', from: 'terminal' });
  check('실행 종류: kit 은 ak <엔진> (기본)', k.run === 'kit' && ptys[0].args.join(' ') === 'ak claude' && k.ws === W.norm(path.join(TMP, 'projA')) && k.wsName === 'projA', JSON.stringify(k));
  const pl = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: ['--model', 'x'], reuse: true });
  check('실행 종류: plain 은 agb __exec <엔진> (키트 없이), 같은 폴더에 키트 지휘자가 있어도 새 칸', !pl.existing && pl.run === 'plain' && ptys[1].args.join(' ') === 'agb __exec claude --model x' && ptys.length === 2, JSON.stringify(pl));
  check('실행 종류: plain 도 작업자 열쇠를 받음 (상태 알리기용)', !!ptys[1].opts.env.AK_SERVE_SPAWN && !ptys[1].opts.env.AK_SERVE_WORKER);
  const again = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: ['--model', 'x'], reuse: true });
  check('같은 명령: 같은 폴더·종류·엔진·인자면 새로 안 만들고 그 칸 (existing)', again.existing === true && again.id === pl.id && ptys.length === 2, JSON.stringify(again));
  const other = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: [], reuse: true });
  check('같은 명령: 인자가 다르면 새 칸', !other.existing && other.id !== pl.id && ptys.length === 3);
  const noReuse = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: ['--model', 'x'] });
  check('같은 명령: reuse 없이 부르면(ak claude) 늘 새 칸', !noReuse.existing && ptys.length === 4);
  ptys[1].end(0); ptys[3].end(0);   // 같은 명령으로 띄운 칸 둘 다 끝냄
  const after = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: ['--model', 'x'], reuse: true });
  check('같은 명령: 끝난 칸은 다시 쓰지 않음', !after.existing && after.id !== pl.id);
  const sh = S.create({ engine: 'anything', cwd: dirA, run: 'shell', from: 'terminal', args: ['-c', 'evil'], reuse: true });
  check('셸 칸: 엔진·인자는 무시하고 SERVE_SHELL 명령 (셸은 다시 쓰지 않음)', sh.run === 'shell' && sh.engine === 'shell' && ptys[ptys.length - 1].file === 'pwsh' && calls[calls.length - 1][1] === 'shell', JSON.stringify(sh));
  const sh2 = S.create({ engine: 'shell', cwd: dirA, run: 'shell', from: 'terminal', reuse: true });
  check('셸 칸: 같은 폴더에서 또 열면 새 셸', !sh2.existing && sh2.id !== sh.id);
  threw = false; try { S.create({ engine: 'claude', cwd: dirA, run: 'root' }); } catch (e) { threw = e.status === 400; }
  check('실행 종류: 모르는 값 거부', threw);
  threw = false; try { S.create({ engine: 'bash', cwd: dirA, run: 'plain' }); } catch (e) { threw = e.status === 400; }
  check('plain: 엔진 넷만', threw);
  const w = S.create({ kind: 'worker', parent: sh.id, engine: 'codex', runner: 'r.sh', cwd: path.join(TMP, 'elsewhere', 'wt'), from: 'delegate' });
  check('작업자: 셸 칸(그 안에서 친 ak claude) 아래에도, 작업 공간은 부모 것', w.kind === 'worker' && w.ws === sh.ws, JSON.stringify(w));
  const B = S.create({ engine: 'codex', cwd: path.join(TMP, 'other', 'projA', 'x'), run: 'kit' });
  const L1 = S.list();
  check('목록: 같은 폴더 이름의 다른 작업 공간은 부모 폴더까지', L1.find((x) => x.id === k.id).wsName.endsWith('/projA') && L1.find((x) => x.id === B.id).wsName === 'other/projA' || L1.find((x) => x.id === B.id).wsName.endsWith('/projA'), JSON.stringify(L1.map((x) => x.wsName)));
  const meta = []; const S2 = new Sessions({ startPty: fakeSpawner([]), command: () => ({ file: 'bash', args: [] }), store: { save: (m) => meta.push(m), remove() {}, list: () => [] } });
  S2.create({ engine: 'claude', cwd: dirA, run: 'plain', args: ['-x'] });
  check('기록: run·처음 인자(userArgs)를 남김 (환경은 안 남김)', meta[0].run === 'plain' && JSON.stringify(meta[0].userArgs) === '["-x"]' && !('baseEnv' in meta[0]), JSON.stringify(meta[0]));
  const S3 = new Sessions({ startPty: fakeSpawner([]), command: () => { throw new Error('셸을 찾지 못했습니다: zz'); } });
  const bad = S3.create({ engine: 'shell', cwd: dirA, run: 'shell' });
  check('셸을 못 찾으면 칸에 이유를 보여 주고 끝남 (서버는 계속)', bad.status === 'exited' && /셸을 찾지 못했습니다/.test(S3.get(bad.id).buf.text()), bad.status);

  // 터미널 창 수(terms): 이 PC 터미널 창만 센다 — 폰·웹은 안 셈 (agb attach 가 떠 있는 창을 가로채지 않게)
  S.attach(k.id, { id: 'web1', send() {}, close() {} }, 80, 24);
  check('창 수: 폰·웹만 붙어 있으면 terms 0', S.info(S.get(k.id)).terms === 0 && S.info(S.get(k.id)).clients === 1);
  S.attach(k.id, { id: 'term1', local: true, send() {}, close() {} }, 80, 24);
  check('창 수: 이 PC 터미널 창이 붙으면 terms 1', S.info(S.get(k.id)).terms === 1);
  S.detach(k.id, 'term1');
  check('창 수: 창을 닫으면 다시 0', S.info(S.get(k.id)).terms === 0);

  // HTTP: plain·shell 은 이 PC 열쇠(/local)로만, 웹 다시 시작도 막음
  const LOCAL = 'Q'.repeat(43);
  const auth = new Auth({ dir: path.join(TMP, 'runhttp') });
  const hp = [];
  const HS = new Sessions({ startPty: fakeSpawner(hp), command: (e, a = [], run) => ({ file: 'bash', args: [run || 'kit', e, ...a] }) });
  const server = createServer({ sessions: HS, auth, WebSocketServer: StubWss, webDir: path.join(APP, 'web'), vendor: {}, projects: projectStore(path.join(TMP, 'runhttp'), TMP), version: 't', local: { token: LOCAL, status: () => ({ pid: 1 }), stop() {} } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const L = { 'x-ak-local': LOCAL, 'Content-Type': 'application/json' };
  let r = await request(port, 'POST', '/local/sessions', { headers: L, body: { run: 'plain', engine: 'codex', cwd: TMP, reuse: true } });
  check('local: plain 세션', r.status === 200 && r.json.session.run === 'plain' && r.json.existing === false && hp[0].args[0] === 'plain', JSON.stringify(r.json));
  r = await request(port, 'POST', '/local/sessions', { headers: L, body: { run: 'plain', engine: 'codex', cwd: TMP, reuse: true } });
  check('local: 같은 명령이면 existing: true (새 칸 없음)', r.status === 200 && r.json.existing === true && hp.length === 1 && !('existing' in r.json.session));
  r = await request(port, 'POST', '/local/sessions', { headers: L, body: { run: 'shell', cwd: TMP } });
  const shid = r.json && r.json.session.id;
  check('local: 셸 세션', r.status === 200 && r.json.session.run === 'shell' && hp[1].args[0] === 'shell');
  r = await request(port, 'POST', '/local/sessions', { headers: L, body: { engine: 'claude', cwd: TMP } });
  check('local: run 없으면 예전처럼 키트 지휘자', r.status === 200 && r.json.session.run === 'kit');
  auth.decide(auth.startPairing({ name: 'p' }).pairId, true);
  const dev = auth.listDevices ? null : null; void dev;
  const pr = auth.startPairing({ name: '폰2' }); auth.decide(pr.pairId, true);
  const origin = { Origin: `http://127.0.0.1:${port}`, 'Content-Type': 'application/json' };
  r = await request(port, 'GET', `/api/pair/${pr.pairId}`);
  const cookie = String((r.headers['set-cookie'] || [''])[0]).split(';')[0];
  const authed = { ...origin, Cookie: cookie };
  r = await request(port, 'POST', '/api/sessions', { headers: authed, body: { run: 'shell', engine: 'claude', cwd: TMP } });
  check('웹: run 을 보내도 키트 지휘자만 (셸·plain 은 못 만듦)', r.status === 200 && r.json.session.run === 'kit' && hp[hp.length - 1].args[0] === 'kit', JSON.stringify(r.json && r.json.session));
  hp[1].end(0);
  r = await request(port, 'POST', `/api/sessions/${shid}/restart`, { headers: authed });
  check('웹: 끝난 셸 칸 다시 시작 거부', r.status === 403 && HS.get(shid).status === 'exited', String(r.status));
  await new Promise((r2) => server.close(r2));
}

(async () => {
  try { await runChecks(); await httpChecks(); await pushChecks(); await persistChecks(); await screenChecks(); await workerChecks(); await ptyCheck(); await tailscaleChecks(); } catch (e) { fail('예외', e.stack); }
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  process.exit(failed ? 1 : 0);
})();
