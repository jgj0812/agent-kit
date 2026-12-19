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

async function restoreStatusChecks() {
  const { waitForRestore } = require(path.join(APP, 'daemon'));
  const sessions = new Sessions({ startPty: fakeSpawner([]), command: () => ({ file: 'fake', args: [] }) });
  const dir = path.join(TMP, 'restore-status'), token = 'R'.repeat(43);
  const auth = new Auth({ dir });
  let restoring = 2;
  sessions.create({ engine: 'claude', cwd: TMP });
  const server = createServer({ sessions, auth, WebSocketServer: StubWss, webDir: path.join(APP, 'web'), projects: projectStore(dir, TMP), local: { token, status: () => ({ restoring }) } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = server.address().port;
    const initial = await request(port, 'GET', '/local/status', { headers: { 'x-ak-local': token } });
    check('서버 재시작: 아직 확인 중이면 남은 세션 수를 알려 줌', initial.json.restoring === 2 && initial.json.sessions.length === 1);
    const complete = waitForRestore({ port, token, status: initial.json });
    const first = setTimeout(() => { sessions.create({ engine: 'codex', cwd: path.join(TMP, 'restore-2') }); restoring--; }, 50);
    const second = setTimeout(() => { sessions.create({ engine: 'agy', cwd: path.join(TMP, 'restore-3') }); restoring--; }, 300);
    try {
      const final = await complete;
      check('서버 재시작: 시작 목록은 복구 완료 후 세 세션 모두 표시', final.status.restoring === 0 && final.status.sessions.length === 3);
      check('서버 재시작: 확인할 세션 없는 서버는 바로 반환', await waitForRestore(final) === final);
    } finally { clearTimeout(first); clearTimeout(second); }
  } finally { await new Promise((resolve) => server.close(resolve)); }
}

async function promptChecks() {
  const { parsePrompt } = require(path.join(APP, 'prompt'));
  const codexApproval = ['Would you like to run the following command?', '', 'Reason: Check a file', '$ cat sample.txt', '', '› 1. Yes, proceed (y)', '  2. No, continue without running it', '', 'Press enter to confirm or esc to cancel'];
  const codexQuestion = ['Question 1/1 (1 unanswered)', '', 'Which color?', '', '› 1. Red', '  2. Blue', '  3. None of the above', '', 'tab to add notes | enter to submit answer | esc to interrupt'];
  const claudeApproval = ['Bash command', '  cat sample.txt', 'Do you want to proceed?', '❯ 1. Yes', '  2. No', 'Esc to cancel · Tab to amend'];
  const claudeQuestion = ['← Color ✔ Submit →', 'Which color?', '❯ 1. Red', '     A red color', '  2. Blue', '  3. Type something.', '────────', '  4. Chat about this', 'Enter to select · ↑/↓ to navigate · Esc to cancel'];
  const copilotApproval = ['╭──────────────────────────────╮', '│ Run shell command            │', '│   cat sample.txt             │', '│ Do you want to run this command? │', '│ ❯ 1. Yes                     │', '│   2. Yes, and approve for session │', '│   3. No (Esc)                │', '│ Confirm with number keys or ↑↓ keys and Enter, Cancel with Esc │', '╰──────────────────────────────╯'];
  const copilotNestedWithStatus = [
    'Permission request (2 remaining)',
    '╭────────────────────────────────────────────╮',
    '│ 전체 테스트 실행                             │',
    '│ ────────────────────────────────────────── │',
    '│ ╭────────────────────────────────────────╮ │',
    '│ │ npm test                               │ │',
    '│ ╰────────────────────────────────────────╯ │',
    '│ Do you want to run this command?           │',
    '│ > 1. Yes                                   │',
    '│   2. Yes, and don\'t ask again for `npm test` │',
    '│   3. No, and tell Copilot what to do differently │',
    '│   (Esc to stop)                            │',
    '│ ↑/↓ to navigate · enter to select · esc to cancel │',
    '╰────────────────────────────────────────────╯',
    'Copilot Fusion → mai-code-2-flash | Copilot 0.35 AIC',
    '월 1% | Claude 5h 3% · 7d 73% | Codex 5h 57%',
    'Agy 5h 6% · 7d 26%',
  ];
  const copilotQuestion = ['Which color?', '❯ 1. Red', '  2. Blue', '↑/↓ to navigate · enter to select · esc to cancel'];
  check('질문 카드: Codex 명령과 실제 선택 표시', parsePrompt('codex', codexApproval)?.type === 'approval' && parsePrompt('codex', codexApproval)?.selected === 1 && parsePrompt('codex', codexApproval)?.detail.includes('cat sample.txt'));
  check('질문 카드: Codex 단일 질문', parsePrompt('codex', codexQuestion)?.type === 'question' && parsePrompt('codex', codexQuestion)?.options.length === 3);
  check('질문 카드: Claude 권한에 명령 표시', parsePrompt('claude', claudeApproval)?.detail.includes('cat sample.txt'));
  const clSubApproval = [
    'Bash command · from the implementer agent',
    'Check line ending state',
    '  git config core.autocrlf',
    'Do you want to proceed?',
    '❯ 1. Yes',
    '  2. No',
    'tab to amend · ctrl+x ctrl+k twice t... · esc to cancel',
  ];
  check('질문 카드: Claude 서브에이전트 권한 머리말 인식', parsePrompt('claude', clSubApproval)?.type === 'approval' && parsePrompt('claude', clSubApproval)?.detail.includes('git config core.autocrlf'));
  check('질문 카드: Claude 질문 및 설명', parsePrompt('claude', claudeQuestion)?.options[0].label.includes('A red color') && parsePrompt('claude', claudeQuestion)?.options.length === 4);
  const claudeMultiQuestion = [
    '────────────────────────────────────────',
    'Ask 뒤집을 대상 ✔  사용 장면 ✔  동작 방식 ✔',
    ' Submit',
    '',
    '│ \'입력한 글자를 뒤집는\' 대상은 무엇인가요?',
    '  1. 텍스트 칸 내용',
    '     예: \'가나다\' → \'다나가\'',
    '  2. Base64 문자열',
    '❯ 3. 둘 다 (칸별 버튼) ✔',
    '     각 칸에 [뒤집기] 버튼을 두고 그 칸 내용만 뒤집음',
    '  4. Type something else',
    '',
    '←/→ to switch · enter to select · esc to cancel',
  ];
  const clMulti = parsePrompt('claude', claudeMultiQuestion);
  check('질문 카드: Claude 다중 질문(to switch · Type something else)', clMulti?.type === 'question' && clMulti?.selected === 3 && clMulti?.options.length === 4 && clMulti?.detail.includes('대상은 무엇인가요?') && !clMulti?.detail.includes('│'));
  const clSubmit = parsePrompt('claude', ['────────', 'Ask Submit', '', 'Ready to submit your answers?', '❯ 1. Submit answers', '  2. Cancel', '←/→ to switch · enter to select · esc to cancel']);
  check('질문 카드: Claude 다중 질문 Submit 탭', clSubmit?.type === 'question' && clSubmit?.selected === 1 && clSubmit?.options.length === 2);
  const clMultiBox = [
    '────────────────────────────────────────',
    'Ask · Retro',
    '',
    '│ Which proposals should I apply?',
    '❯ 1. [ ] 1. Strengthen L-G04',
    '     Global rule',
    '  2. [x] 2. AGENTS.md rule',
    '  3. [ ] Type something else',
    '  Submit',
    '',
    '↑/↓ to navigate · space to toggle · esc to cancel',
  ];
  const clBox = parsePrompt('claude', clMultiBox);
  check('질문 카드: Claude 체크박스 복수 선택(space to toggle · Submit)', clBox?.multi === true && clBox?.selected === 1 && clBox?.options.length === 3 && clBox?.options[0].checked === false && clBox?.options[1].checked === true && clBox?.options[2].freeText === true);
  const clFree = parsePrompt('claude', [
    '────────',
    'Ask 기대 동작',
    '',
    '기대한 동작은 무엇인가요?',
    '  1. 끝 줄바꿈은 제자리',
    '  2. 줄마다 따로 뒤집기',
    '> 3. Type something else',
    '',
    '↑/↓ to navigate · enter to submit · ctrl+g to edit in Notepad · esc to cancel',
  ]);
  check('질문 카드: Claude 직접 입력(enter to submit) 선택 유지 및 freeText 표시', clFree?.type === 'question' && clFree?.selected === 3 && clFree?.options[2]?.freeText === true);
  check('질문 카드: Copilot 권한에 명령 표시', parsePrompt('copilot', copilotApproval)?.type === 'approval' && parsePrompt('copilot', copilotApproval)?.selected === 1 && parsePrompt('copilot', copilotApproval)?.detail.includes('cat sample.txt') && parsePrompt('copilot', copilotApproval)?.options.length === 3);
  const cpNested = parsePrompt('copilot', copilotNestedWithStatus);
  check('질문 카드: Copilot 중첩 상자와 상태줄 포함 권한 화면', cpNested?.type === 'approval' && cpNested?.selected === 1 && cpNested?.detail.includes('전체 테스트 실행') && cpNested?.detail.includes('npm test') && cpNested?.options.length === 3);
  const cpScroll = parsePrompt('copilot', copilotNestedWithStatus.map((l) => l.replace('> 1.', '\uE0B0 1.') + ' █'));
  check('질문 카드: Copilot 오른쪽 스크롤바·특수 선택 기호 포함 화면', cpScroll?.type === 'approval' && cpScroll?.selected === 1 && cpScroll?.detail.includes('npm test'));
  const agyApproval = [
    'Command',
    '────────────────────────────────────────',
    '',
    'Requesting permission for:',
    '  npm.cmd test -- src/codec/base64.test.ts',
    '',
    'Run this command?',
    '> 1. Yes, run command',
    '  2. Yes, and always allow in this conversation',
    '  3. No, cancel',
    '',
    '  ↑/↓ Navigate · tab Amend · ctrl+g edit/expand command',
    'esc to cancel          accept-edits · Gemini Neon · medium · ⚑ 1 needs you',
    'base64 │ main │ ctx 4% ░░░░░░░░ │ Agy 5h 24% (3h47m) · 7d 26% (11h36m)',
  ];
  const agyQuestion = ['Which option?', '> 1. First', '  2. Second', '↑/↓ Navigate · Enter select', 'esc to cancel'];
  const agyParsed = parsePrompt('agy', agyApproval);
  check('질문 카드: Antigravity 명령 권한과 아래 상태줄 처리', agyParsed?.type === 'approval' && agyParsed?.selected === 1 && agyParsed?.detail.includes('npm.cmd test') && agyParsed?.options.length === 3);
  check('질문 카드: Antigravity 단일 질문 및 내용 없는 승인 거부', parsePrompt('agy', agyQuestion)?.type === 'question' && parsePrompt('agy', agyQuestion)?.options.length === 2 &&
    !parsePrompt('agy', ['Run this command?', '> 1. Yes', '  2. No', '↑/↓ Navigate · tab Amend']));
  check('질문 카드: Copilot 단일 질문', parsePrompt('copilot', copilotQuestion)?.type === 'question' && parsePrompt('copilot', copilotQuestion)?.options.length === 2);
  check('질문 카드: 지나간 출력·누락된 선택·복수 선택·생략된 권한은 터미널', !parsePrompt('codex', [...codexApproval, '새 메시지 입력']) && !parsePrompt('codex', codexApproval.filter((l) => !l.includes('›'))) && !parsePrompt('claude', claudeQuestion.map((l) => l.replace('1. Red', '1. [ ] Red'))) && !parsePrompt('codex', codexApproval.map((l) => l.replace('cat sample.txt', '…'))) && !parsePrompt('copilot', copilotApproval.map((l) => l.replace('cat sample.txt', '…'))));
  check('질문 카드: 승인할 명령·권한 내용이 없으면 터미널', !parsePrompt('codex', codexApproval.filter((l) => !l.startsWith('$'))) && !parsePrompt('claude', claudeApproval.filter((l) => !l.includes('cat sample.txt'))) && !parsePrompt('codex', codexApproval.map((l) => l.replace('run the following command', 'grant these permissions'))) && !parsePrompt('copilot', ['Do you want to run this command?', '❯ 1. Yes', '  2. No', 'Confirm with number keys or ↑↓ keys and Enter, Cancel with Esc']));
  check('질문 카드: 명령에 포함된 세로줄 문자를 보존', parsePrompt('codex', codexApproval.map((l) => l.replace('cat sample.txt', 'echo │')))?.detail.includes('echo │'));
  const ptys = [], S = new Sessions({ startPty: fakeSpawner(ptys), command: () => ({ file: 'fake', args: [] }) });
  const one = S.create({ engine: 'codex', cwd: TMP }), two = S.create({ engine: 'claude', cwd: path.join(TMP, 'prompt-two') });
  let lines = codexApproval;
  const s = S.get(one.id);
  s.scr = { visibleLines: (cb) => setImmediate(() => cb(lines)), write() {}, resize() {}, dispose() {} };
  const dir = path.join(TMP, 'prompt'), auth = new Auth({ dir }), token = 'test-prompt-device-'.repeat(4);
  auth.devices.push({ name: '시험 기기', hash: sha(token) });
  const server = createServer({ sessions: S, auth, WebSocketServer: StubWss, webDir: path.join(APP, 'web'), projects: projectStore(dir, TMP) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const port = server.address().port, headers = { Cookie: `ak_dev=${token}`, Origin: `http://127.0.0.1:${port}` };
    const chatRoute = `/api/sessions/${one.id}/chat`, promptRoute = `/api/sessions/${one.id}/prompt`;
    const get = async () => (await request(port, 'GET', chatRoute, { headers })).json.prompt;
    const post = (body, h = headers) => request(port, 'POST', promptRoute, { headers: h, body });
    S.setAgent(one.id, 'idle');
    check('질문 카드: 엔진 사람 필요 신호 없으면 카드 없음', await get() === null);
    S.setAgent(one.id, 'blocked', '권한 확인');
    const card = await get();
    check('질문 카드: 짝지은 기기의 해당 칸 카드', card?.selected === 1);
    const action = { revision: card.revision, action: 'select', option: 2 };
    check('질문 카드: 미연결 기기·다른 출처·작업자 열쇠 응답 거부', (await post(action, {})).status === 403 && (await post(action, { ...headers, Origin: 'http://evil.example' })).status === 403 && (await post(action, { Origin: headers.Origin, 'x-ak-spawn': ptys[0].opts.env.AK_SERVE_SPAWN })).status === 401);
    check('질문 카드: 선택 이동은 Enter 없이 같은 칸에만 전송', (await post(action)).status === 200 && ptys[0].written === '\x1b[B' && !ptys[1].written);
    check('질문 카드: 같은 화면에서 확인 중 중복 응답 차단', (await get())?.pending === true && (await post(action)).status === 409);
    lines = codexApproval.map((line) => line.replace('› 1.', '  1.').replace('  2.', '› 2.'));
    const chosen = await get();
    check('질문 카드: 실제 선택 반영 후 확인 허용', chosen.selected === 2 && !chosen.pending && (await post({ revision: chosen.revision, action: 'confirm', option: 1 })).status === 400);
    const submit = { revision: chosen.revision, action: 'confirm', option: 2 };
    const race = await Promise.all([post(submit), post(submit)]);
    check('질문 카드: 동시에 확인해도 Enter 한 번만 전송', race.map((r) => r.status).sort().join(',') === '200,409' && ptys[0].written === '\x1b[B\r' && !ptys[1].written);
    S.setAgent(one.id, 'working');
    check('질문 카드: 작업을 시작하면 카드 사라짐', await get() === null && (await post(submit)).status === 409);
    S.setAgent(one.id, 'blocked', '질문에 답해 주세요'); lines = codexQuestion;
    const next = await get();
    S.input(one.id, 'other-device', 'x');
    check('질문 카드: 다른 터미널 입력 뒤 오래된 화면 응답 거부', (await post({ revision: next.revision, action: 'confirm', option: 1 })).status === 409);
    const cancel = await get();
    lines = codexQuestion.map((line) => line.replace('Which color?', 'Which size?'));
    check('질문 카드: 질문 내용이 달라진 경우에도 오래된 응답 거부', (await post({ revision: cancel.revision, action: 'cancel' })).status === 409);
    const newCard = await get();
    check('질문 카드: 취소는 Esc 하나만 전달', (await post({ revision: newCard.revision, action: 'cancel' })).status === 200 && ptys[0].written.endsWith('x\x1b'));
    check('질문 카드: 다른 칸에 잘못된 카드 제출 거부', (await request(port, 'POST', `/api/sessions/${two.id}/prompt`, { headers, body: submit })).status === 409);
  } finally { await new Promise((resolve) => server.close(resolve)); }
}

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
    const previous = { id: '111111111111', status: 'running', agent: { state: 'blocked', app: 'copilot' } };
    push.update([previous], () => false, true, previous.id); await tick();
    push.update([previous], () => false); await tick();
    check('푸시: 서버에서 복구한 시작 대기는 중복 전송하지 않음', sent.length === 0);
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
    S.setAgent(s.id, 'working'); S.setAgent(s.id, 'done'); S.setAgent(s.id, 'done'); await tick();
    check('푸시: working → done 작업 완료 알림 한 번만', sent.length === 3 && sent[2].payload.kind === 'done' && /작업 완료/.test(sent[2].payload.title));
    server.wss.clients.delete(visible);
    expired = true;
    S.setAgent(s.id, 'working'); S.setAgent(s.id, 'blocked'); await tick();
    check('푸시: 만료 구독 자동 제거', sent.length === 4 && !dev.push);
    auth.setPush(dev, subscription(sub));
    check('푸시: 기기별 끄기', (await request(port, 'DELETE', '/api/push', { headers })).status === 200 && !dev.push);
    auth.setPush(dev, subscription(sub)); auth.revoke('폰');
    S.setAgent(s.id, 'working'); S.setAgent(s.id, 'blocked'); await tick();
    check('푸시: 연결 해제 뒤 전송 없음', sent.length === 4);
    const { createDesktopNotify } = require(path.join(APP, 'desktop-notify'));
    const dSent = [];
    const dn = createDesktopNotify({ send: (title, body, meta) => dSent.push({ title, body, meta }) });
    dn.update([{ id: 'a1', status: 'running', wsName: 'base64', engine: 'claude', agent: { state: 'blocked' } }], false);
    check('데스크톱 알림: 서버 시작 복구 중에는 미전송', dSent.length === 0);
    dn.update([{ id: 'a1', status: 'running', wsName: 'base64', engine: 'claude', agent: { state: 'working' } }], true);
    dn.update([{ id: 'a1', status: 'running', wsName: 'base64', engine: 'claude', agent: { state: 'blocked', msg: '비밀' } }], true);
    dn.update([{ id: 'a1', status: 'running', wsName: 'base64', engine: 'claude', agent: { state: 'blocked' } }], true);
    dn.update([{ id: 'a1', status: 'running', wsName: 'base64', engine: 'claude', agent: { state: 'working' } }], true);
    dn.update([{ id: 'a1', status: 'running', wsName: 'base64', engine: 'claude', agent: { state: 'done' } }], true);
    dn.update([{ id: 'a1', status: 'running', wsName: 'base64', engine: 'claude', agent: { state: 'done' } }], true);
    check('데스크톱 알림: blocked·완료(working→done) 각 1회, 비밀 원문 제외',
      dSent.length === 2 && dSent[0].meta.kind === 'blocked' && !dSent[0].body.includes('비밀') && dSent[1].meta.kind === 'done' && /작업 완료/.test(dSent[1].title));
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

async function chatChecks() {
  const { createChat } = require(path.join(APP, 'chat'));
  const { codexConversationConfig } = require(path.join(KIT, 'bin', 'serve-hooks'));
  const actualExe = process.execPath;
  try {
    const before = codexConversationConfig('kit');
    process.execPath = 'C:/fnm_multishells/123_456/node.exe';
    check('채팅: Codex 시작 훅 정의가 Node 임시 경로에 따라 바뀌지 않음', before === codexConversationConfig('kit') && before.includes('command="node ') && codexConversationConfig('plain').includes('command="node '));
  } finally { process.execPath = actualExe; }
  const conv = require(path.join(APP, 'conv'));
  const dir = path.join(TMP, 'chat'), cwd = path.join(dir, 'project'); fs.mkdirSync(cwd, { recursive: true });
  const env = { CLAUDE_CONFIG_DIR: path.join(dir, '.claude'), CODEX_HOME: path.join(dir, '.codex'), COPILOT_HOME: path.join(dir, '.copilot'), AGY_DATA_DIR: path.join(dir, '.agy') };
  const ptys = [], S = new Sessions({ conv, discoverAfter: [], startPty: fakeSpawner(ptys), command: () => ({ file: 'bash', args: [] }) });
  const claude = S.create({ engine: 'claude', cwd, baseEnv: env });
  const codexId = '01234567-89ab-cdef-0123-456789abcdef';
  const codex = S.create({ engine: 'codex', cwd, run: 'plain', baseEnv: env, args: ['resume', codexId] });
  const copilot = S.create({ engine: 'copilot', cwd, run: 'plain', baseEnv: env });
  const c = S.get(claude.id), d = S.get(codex.id), p = S.get(copilot.id);
  const cfile = path.join(env.CLAUDE_CONFIG_DIR, 'projects', conv.claudeSlug(cwd), `${c.convId}.jsonl`);
  const dfile = path.join(env.CODEX_HOME, 'sessions', '2026', '12', '19', `rollout-test-${codexId}.jsonl`);
  const pfile = path.join(env.COPILOT_HOME, 'session-state', p.convId, 'events.jsonl');
  const write = (file, rows) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n'); };
  write(cfile, [
    { type: 'user', uuid: 'u', sessionId: c.convId, message: { content: '한글 질문' } },
    { type: 'user', uuid: 'meta', isMeta: true, sessionId: c.convId, message: { content: '숨긴 지침' } },
    { type: 'assistant', uuid: 'a', sessionId: c.convId, message: { content: [{ type: 'thinking', thinking: '숨긴 생각' }, { type: 'text', text: 'Claude 답' }, { type: 'tool_use', name: 'Bash', input: { command: '비밀 명령' } }] } },
    { type: 'user', uuid: 'r', sessionId: c.convId, message: { content: [{ type: 'tool_result', content: '비밀 출력' }] } },
    { type: 'assistant', uuid: 'other', sessionId: 'other', message: { content: [{ type: 'text', text: '다른 대화' }] } },
  ]);
  write(dfile, [
    { type: 'session_meta', payload: { id: codexId, cwd } },
    { type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '내부 지침' }] } },
    { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', id: 'du', content: [{ type: 'text', text: 'Codex 질문' }] } } },
    { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'AgentMessage', id: 'da', content: [{ type: 'Text', text: 'Codex 답' }] } } },
    { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'CommandExecution', id: 'dt', exit_code: 0, aggregated_output: '비밀 출력' } } },
    { type: 'event_msg', payload: { type: 'item_completed', thread_id: 'other', item: { type: 'AgentMessage', id: 'other', content: [{ type: 'Text', text: '다른 대화 답' }] } } },
    { type: 'event_msg', payload: { type: 'agent_message', message: '이전 형식 답' } },
  ]);
  write(pfile, [
    { type: 'session.start', id: 'ps', timestamp: '2026-12-19T05:00:00Z', data: { sessionId: p.convId, context: { cwd } } },
    { type: 'user.message', id: 'pu', timestamp: '2026-12-19T05:00:01Z', data: { content: 'Copilot 질문' } },
    { type: 'tool.execution_start', id: 'pt1', timestamp: '2026-12-19T05:00:02Z', data: { toolName: 'bash', arguments: { command: '비밀 명령' } } },
    { type: 'tool.execution_complete', id: 'pt2', timestamp: '2026-12-19T05:00:03Z', data: { toolName: 'bash', success: true, result: '비밀 출력' } },
    { type: 'assistant.message', id: 'psub', timestamp: '2026-12-19T05:00:04Z', data: { parentToolCallId: 'sub1', content: '서브에이전트 내부' } },
    { type: 'assistant.message', id: 'pa', timestamp: '2026-12-19T05:00:05Z', data: { content: 'Copilot 답' } },
  ]);
  const chat = createChat({ home: dir });
  const cr = chat.read(c), dr = chat.read(d), pr = chat.read(p);
  check('채팅: Claude 사용자·답변·도구 상태', cr.messages?.map((m) => m.role).join(',') === 'user,assistant,tool,tool' && cr.messages[0].text === '한글 질문');
  const { parseClaude } = require(path.join(APP, 'chat'));
  const clCmd = parseClaude({ type: 'user', sessionId: c.convId, uuid: 'u-cmd', message: { content: '<command-message>ak:spec</command-message>\n<command-name>/ak:spec</command-name>\n<command-args>글자 뒤집기</command-args>' } }, 0, c.convId);
  const clAskQ = parseClaude({ type: 'assistant', sessionId: c.convId, uuid: 'a-ask', message: { content: [{ type: 'tool_use', name: 'AskUserQuestion', input: { questions: [{ header: '대상', question: '무엇을 뒤집을까요?' }] } }] } }, 1, c.convId);
  const clAskA = parseClaude({ type: 'user', sessionId: c.convId, uuid: 'u-ask', toolUseResult: { questions: [{ header: '대상', question: '무엇을 뒤집을까요?' }], answers: { '무엇을 뒤집을까요?': '둘 다' } }, message: { content: [{ type: 'tool_result', content: 'Your questions have been answered: ...' }] } }, 2, c.convId);
  check('채팅: Claude 슬래시 명령 태그 정리 및 AskUserQuestion 질문·답변 말풍선 표시', clCmd[0]?.text === '/ak:spec 글자 뒤집기' && clAskQ[0]?.role === 'assistant' && clAskQ[0]?.text === '[대상] 무엇을 뒤집을까요?' && clAskA[0]?.role === 'user' && clAskA[0]?.text === '[대상] 둘 다');
  const clUpd = parseClaude({ type: 'assistant', sessionId: c.convId, uuid: 'a-upd', thinkingDisplay: 'updates', message: { content: [{ type: 'thinking', thinking: '진행 요약 문장' }] } }, 3, c.convId);
  const clHid = parseClaude({ type: 'assistant', sessionId: c.convId, uuid: 'a-hid', message: { content: [{ type: 'thinking', thinking: '숨긴 내부 생각' }] } }, 4, c.convId);
  check('채팅: Claude thinkingDisplay=updates 요약은 표시하고 일반 thinking은 제외', clUpd[0]?.role === 'assistant' && clUpd[0]?.text === '진행 요약 문장' && clHid.length === 0);
  check('채팅: 내부 지침·생각·다른 대화·도구 원문 제외', !/숨긴|비밀|다른 대화/.test(JSON.stringify(cr.messages)));
  check('채팅: Codex 새·이전 event_msg 형식과 중복 모델 입력 제외', dr.messages?.map((m) => m.text).join('|') === 'Codex 질문|Codex 답|명령 실행 · 종료코드 0|이전 형식 답');
  check('채팅: Copilot 사용자·답변·도구 상태와 서브에이전트·원문 제외', pr.messages?.map((m) => m.text).join('|') === 'Copilot 질문|bash 실행|bash 완료|Copilot 답' && !/비밀|서브에이전트/.test(JSON.stringify(pr.messages)));
  check('채팅: Copilot 다른 프로젝트·추정 번호·세션 ID 불일치 거부', chat.read({ ...p, id: 'p-other', cwd: TMP }).waiting && chat.read({ ...p, id: 'p-guess', args: ['--continue'], chatBound: false }).waiting);
  check('채팅: 변경 없는 기록은 다시 안 보냄', chat.read(d, dr.revision).unchanged === true);
  fs.appendFileSync(dfile, JSON.stringify({ type: 'event_msg', payload: { type: 'agent_message', message: '새 답' } }));
  check('채팅: 쓰는 중인 줄은 다음 요청까지 기다림', chat.read(d).messages.at(-1).text === '이전 형식 답');
  fs.appendFileSync(dfile, '\n');
  check('채팅: 파일 추가 내용을 다음 요청에서 봄', chat.read(d).messages.at(-1).text === '새 답');
  check('채팅: 다른 프로젝트·임의 경로·셸·작업자 기록 불가', chat.read({ ...d, id: 'other', cwd: TMP }).waiting && chat.read({ ...d, id: 'bad', convId: '../../bad' }).waiting && !chat.read({ ...d, run: 'shell' }).available && !chat.read({ ...d, kind: 'worker' }).available);
  check('채팅: 단순히 시각과 폴더로 추정한 대화 번호는 공개하지 않음', chat.read({ ...d, id: 'guessed', args: [], chatBound: false }).waiting);
  // 오래된 기록 더 보기 (before 커서 페이지네이션)
  const pagedChat = createChat({ home: dir, maxMessages: 2 });
  const pg1 = pagedChat.read(d);
  const pg2 = pg1.hasMore ? pagedChat.read(d, null, { before: pg1.oldestOffset }) : null;
  const pg3 = pg2?.hasMore ? pagedChat.read(d, null, { before: pg2.oldestOffset }) : null;
  check('채팅: 오래된 기록 더 보기 커서 페이지네이션',
    pg1.hasMore === true && pg1.messages.length === 2 && pg1.messages.map((m) => m.text).join('|') === '이전 형식 답|새 답' &&
    pg2?.hasMore === true && pg2.messages.length === 2 && pg2.messages.map((m) => m.text).join('|') === 'Codex 답|명령 실행 · 종료코드 0' &&
    pg3?.hasMore === false && pg3.messages.length === 1 && pg3.messages[0].text === 'Codex 질문',
    JSON.stringify({ pg1: pg1.messages?.map((m) => m.text), pg2: pg2?.messages?.map((m) => m.text), pg3: pg3?.messages?.map((m) => m.text), more: [pg1.hasMore, pg2?.hasMore, pg3?.hasMore] }));
  const auth = new Auth({ dir: path.join(dir, 'auth') });
  const token = 'test-chat-device-'.repeat(4); auth.devices.push({ name: '시험 기기', hash: sha(token) });
  const server = createServer({ sessions: S, auth, chat, WebSocketServer: StubWss, webDir: path.join(APP, 'web'), projects: projectStore(dir, cwd) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const port = server.address().port, headers = { Cookie: `ak_dev=${token}`, Origin: `http://127.0.0.1:${port}` };
    const route = `/api/sessions/${c.id}/chat`;
    check('채팅 HTTP: 짝짓기 없는 기록 조회 거부', (await request(port, 'GET', route)).status === 401);
    check('채팅 HTTP: 작업자 열쇠로 기록 조회 거부', (await request(port, 'GET', route, { headers: { 'x-ak-spawn': ptys[0].opts.env.AK_SERVE_SPAWN } })).status === 401);
    const response = await request(port, 'GET', route, { headers });
    check('채팅 HTTP: 해당 칸의 기록만 반환', response.status === 200 && response.json.messages[0].text === '한글 질문');
    const revision = response.json.revision;
    S.setAgent(c.id, 'blocked');
    check('채팅 HTTP: 사람 필요 상태에서 입력 거부', (await request(port, 'POST', route, { headers, body: { text: '예', revision } })).status === 409 && !ptys[0].written);
    S.setAgent(c.id, 'idle');
    check('채팅 HTTP: 오래된 기록에 대한 전송 거부', (await request(port, 'POST', route, { headers, body: { text: '낡은 답', revision: 'old' } })).status === 409);
    check('채팅 HTTP: 다른 출처의 쓰기 거부', (await request(port, 'POST', route, { headers: { ...headers, Origin: 'http://evil.example' }, body: { text: '답', revision } })).status === 403);
    check('채팅 HTTP: 제어 문자 전송 거부', (await request(port, 'POST', route, { headers, body: { text: 'a\x1bb', revision } })).status === 400);
    check('채팅 HTTP: 붙여넣기 모드가 없으면 여러 줄 전송 거부', (await request(port, 'POST', route, { headers, body: { text: '한 줄\n두 줄', revision } })).status === 409);
    check('채팅 HTTP: 직접 친 글을 같은 터미널로 보내고 Enter', (await request(port, 'POST', route, { headers, body: { text: '좋아', revision } })).status === 200 && ptys[0].written === '좋아\r' && !ptys[1].written);
    check('채팅 HTTP: 중복 클릭 전송 거부', (await request(port, 'POST', route, { headers, body: { text: '좋아', revision } })).status === 409 && ptys[0].written === '좋아\r');
    check('채팅: 시작 훅은 다른 엔진·다른 칸 번호를 바꾸지 않음', !S.bindConversation(c.id, 'codex', codexId) && c.convId !== codexId);
    const fresh = S.create({ engine: 'claude', cwd, run: 'plain', baseEnv: env }); const f = S.get(fresh.id);
    S.setAgent(f.id, 'idle');
    const empty = chat.read(f);
    check('채팅: 첫 대화 기록을 기다리는 중에도 입력 가능', empty.waiting && (await request(port, 'GET', `/api/sessions/${f.id}/chat`, { headers })).json.inputReady === true);
    S.bindConversation(f.id, 'claude', f.convId);
    check('채팅: 시작 훅 뒤 첫 메시지 전송', (await request(port, 'POST', `/api/sessions/${f.id}/chat`, { headers, body: { text: '첫 질문', revision: empty.revision } })).status === 200 && ptys[3].written === '첫 질문\r');
    const multi = S.create({ engine: 'claude', cwd, run: 'plain', baseEnv: env }); const ms = S.get(multi.id);
    ms.scr = { bracketedPaste: () => true }; S.setAgent(multi.id, 'idle'); S.chatInput(multi.id, '한 줄\n두 줄'); ms.scr = null;
    check('채팅: 여러 줄은 붙여넣기 한 번으로 전송하고 Enter', ptys[4].written === '\x1b[200~한 줄\r두 줄\x1b[201~\r');
    const duplicate = S.create({ engine: 'claude', cwd, run: 'plain', baseEnv: env, args: ['--resume', c.convId] });
    check('채팅 HTTP: 같은 대화가 두 칸에 열려 있으면 조회 거부', (await request(port, 'GET', route, { headers })).status === 409);
    S.remove(duplicate.id);
    const newCodex = S.create({ engine: 'codex', cwd, run: 'plain', baseEnv: env });
    const newId = '01234567-89ab-cdef-0123-456789abcdee';
    const own = { 'x-ak-spawn': ptys[ptys.length - 1].opts.env.AK_SERVE_SPAWN };
    const newRoute = `/api/sessions/${newCodex.id}/chat`;
    const waiting = (await request(port, 'GET', newRoute, { headers })).json;
    check('채팅: 기존 Codex 기록 미연결 상태에서도 입력 가능', waiting.waiting && waiting.inputReady && (await request(port, 'POST', newRoute, { headers, body: { text: '첫 Codex 질문', revision: waiting.revision } })).status === 200 && ptys.at(-1).written === '첫 Codex 질문\r');
    const tempKit = path.join(dir, 'kit'), daemonDir = path.join(tempKit, 'state', 'serve');
    fs.mkdirSync(daemonDir, { recursive: true });
    fs.writeFileSync(path.join(daemonDir, 'daemon.json'), JSON.stringify({ port }));
    const hook = require('child_process').spawn(process.execPath, [path.join(KIT, 'bin', 'codex-approve-hook.js')], { env: { ...process.env, AGENT_KIT_HOME: tempKit, AK_SERVE_SPAWN: own['x-ak-spawn'], AK_SERVE_SESSION: newCodex.id, AK_SERVE_WORKER: '' }, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    hook.stdin.end(JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: '첫 Codex 질문', session_id: newId, cwd }));
    const hookExit = await new Promise((resolve, reject) => { hook.on('error', reject); hook.on('exit', resolve); });
    check('채팅: 기존 Codex 입력 훅이 실제 대화 번호 연결', hookExit === 0 && S.get(newCodex.id).chatBound && S.get(newCodex.id).convId === newId);
    const newFile = path.join(path.dirname(dfile), `rollout-test-${newId}.jsonl`);
    write(newFile, [{ type: 'session_meta', payload: { id: newId, cwd } }, { type: 'event_msg', payload: { type: 'user_message', message: '첫 Codex 질문' } }]);
    const connected = (await request(port, 'GET', newRoute, { headers })).json;
    check('채팅: 연결된 Codex 기록 표시', connected.messages?.[0]?.text === '첫 Codex 질문');
    const { conversationId } = require(path.join(KIT, 'bin', 'serve-report.js'));
    check('채팅: 기록 파일 이름에서 유효한 대화 번호 확인', conversationId({ transcript_path: newFile }) === newId && conversationId({ transcript_path: `C:\\logs\\rollout-test-${newId}.jsonl` }) === newId && !conversationId({ session_id: 'bad', transcript_path: 'other.jsonl' }));
    const result = await request(port, 'POST', '/local/self/state', { headers: own, body: { state: 'conversation', app: 'codex', convId: newId, id: c.id } });
    check('채팅: 자기 시작 훅의 대화 번호만 반영', result.status === 200 && S.get(newCodex.id).convId === newId && c.convId !== newId && !S.get(newCodex.id).agent);
    S.kill(newCodex.id); S.restart(newCodex.id);
    check('채팅: 새 Codex 실행에는 이전 대화 번호를 남기지 않음', S.get(newCodex.id).convId === null);
    const pRoute = `/api/sessions/${p.id}/chat`;
    const pGet = await request(port, 'GET', pRoute, { headers });
    check('채팅 HTTP: Copilot 기록 조회 및 메시지 전송', pGet.status === 200 && pGet.json.messages?.at(-1)?.text === 'Copilot 답' &&
      (await request(port, 'POST', pRoute, { headers, body: { text: 'Copilot 이어 질문', revision: pGet.json.revision } })).status === 200 && ptys[2].written === 'Copilot 이어 질문\r');
    S.setAgent(p.id, 'working');
    check('채팅 HTTP: Copilot 작업 중 입력 거부', (await request(port, 'POST', pRoute, { headers, body: { text: '대기', revision: pGet.json.revision } })).status === 409);
    const contCopilot = S.create({ engine: 'copilot', cwd, run: 'plain', baseEnv: env, args: ['--continue'] });
    const contId = '11223344-5566-7788-99aa-bbccddeeff00';
    const contOwn = { 'x-ak-spawn': ptys[ptys.length - 1].opts.env.AK_SERVE_SPAWN };
    const cpHook = require('child_process').spawn(process.execPath, [path.join(KIT, 'bin', 'copilot-approve-hook.js')], { env: { ...process.env, AGENT_KIT_HOME: tempKit, AK_SERVE_SPAWN: contOwn['x-ak-spawn'], AK_SERVE_SESSION: contCopilot.id, AK_SERVE_WORKER: '' }, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    cpHook.stdin.end(JSON.stringify({ prompt: '이어서 질문', sessionId: contId, cwd }));
    const cpExit = await new Promise((resolve, reject) => { cpHook.on('error', reject); cpHook.on('exit', resolve); });
    const contDir = path.join(env.COPILOT_HOME, 'session-state', contId);
    write(path.join(contDir, 'events.jsonl'), [{ type: 'user.message', id: 'cu', data: { content: '이어서 질문' } }]);
    fs.writeFileSync(path.join(contDir, 'workspace.yaml'), `cwd: ${JSON.stringify(cwd)}\nupdated_at: 2026-12-19T05:10:00Z\n`);
    const contRes = (await request(port, 'GET', `/api/sessions/${contCopilot.id}/chat`, { headers })).json;
    check('채팅: Copilot --continue 입력 훅 연결 및 workspace.yaml 일치 검증', cpExit === 0 && S.get(contCopilot.id).chatBound && contRes.messages?.[0]?.text === '이어서 질문');
    check('채팅: Copilot sessionId 및 events.jsonl 경로에서 번호 추출', conversationId({ sessionId: contId }) === contId && conversationId({ transcriptPath: path.join(contDir, 'events.jsonl') }) === contId);
    const agyId = '22334455-6677-8899-aabb-ccddeeff0011';
    const agy = S.create({ engine: 'agy', cwd, run: 'plain', baseEnv: env });
    const agyOwn = { 'x-ak-spawn': ptys[ptys.length - 1].opts.env.AK_SERVE_SPAWN };
    const agyRoute = `/api/sessions/${agy.id}/chat`;
    const agyWait = (await request(port, 'GET', agyRoute, { headers })).json;
    check('채팅: Antigravity 기록 미연결 상태에서도 입력 가능', agyWait.waiting && agyWait.inputReady && (await request(port, 'POST', agyRoute, { headers, body: { text: 'Agy 첫 질문', revision: agyWait.revision } })).status === 200 && ptys.at(-1).written === 'Agy 첫 질문\r');
    const agyHookSub = require('child_process').spawn(process.execPath, [path.join(KIT, 'bin', 'agy-approve-hook.js')], { env: { ...process.env, AGENT_KIT_HOME: tempKit, AK_SERVE_SPAWN: agyOwn['x-ak-spawn'], AK_SERVE_SESSION: agy.id, AK_SERVE_WORKER: '' }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    agyHookSub.stdin.end(JSON.stringify({ hookEventName: 'PreInvocation', invocationNum: 0, conversationId: '99999999-9999-9999-9999-999999999999', rootConversationId: agyId, lastUserInput: '서브', cwd }));
    await new Promise((resolve, reject) => { agyHookSub.on('error', reject); agyHookSub.on('exit', resolve); });
    check('채팅: Antigravity 서브에이전트 훅은 대화 번호를 덮어쓰지 않음', !S.get(agy.id).chatBound && !S.get(agy.id).convId);
    const agyHook = require('child_process').spawn(process.execPath, [path.join(KIT, 'bin', 'agy-approve-hook.js')], { env: { ...process.env, AGENT_KIT_HOME: tempKit, AK_SERVE_SPAWN: agyOwn['x-ak-spawn'], AK_SERVE_SESSION: agy.id, AK_SERVE_WORKER: '' }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let agyOut = ''; agyHook.stdout.on('data', (d) => { agyOut += d; });
    agyHook.stdin.end(JSON.stringify({ hookEventName: 'PreInvocation', invocationNum: 0, conversationId: agyId, rootConversationId: agyId, lastUserInput: 'Agy 첫 질문', cwd }));
    const agyExit = await new Promise((resolve, reject) => { agyHook.on('error', reject); agyHook.on('exit', resolve); });
    const agyFile = path.join(env.AGY_DATA_DIR, 'brain', agyId, '.system_generated', 'logs', 'transcript.jsonl');
    write(agyFile, [
      { type: 'USER_INPUT', source: 'USER_EXPLICIT', step_index: 1, created_at: '2026-12-19T06:00:00Z', content: '<USER_REQUEST>\nAgy 첫 질문\n</USER_REQUEST>' },
      { type: 'SYSTEM_MESSAGE', source: 'SYSTEM', step_index: 2, content: '숨긴 시스템 알림' },
      { type: 'PLANNER_RESPONSE', source: 'MODEL', step_index: 3, created_at: '2026-12-19T06:00:01Z', thinking: '숨긴 생각', tool_calls: [{ name: 'run_command', args: { CommandLine: '비밀 명령' } }] },
      { type: 'GENERIC', source: 'MODEL', step_index: 4, created_at: '2026-12-19T06:00:02Z', exit_code: 0, content: '비밀 출력' },
      { type: 'PLANNER_RESPONSE', source: 'MODEL', step_index: 5, created_at: '2026-12-19T06:00:03Z', thinking: '숨긴 생각2', content: 'Agy 답' },
    ]);
    const agyRes = (await request(port, 'GET', agyRoute, { headers })).json;
    check('채팅: Antigravity PreInvocation 훅 연결·기록 표시·생각/원문/시스템 제외', agyExit === 0 && agyOut.trim() === '{}' && S.get(agy.id).chatBound &&
      agyRes.messages?.map((m) => m.text).join('|') === 'Agy 첫 질문|run_command 실행|명령 실행 · 종료코드 0|Agy 답' &&
      !/숨긴|비밀/.test(JSON.stringify(agyRes.messages)));
    check('채팅: Antigravity 추정 번호 거부 및 transcript 경로 번호 추출', chat.read({ ...S.get(agy.id), id: 'agy-guess', args: [], chatBound: false }).waiting &&
      conversationId({ conversationId: agyId }) === agyId && conversationId({ transcriptPath: agyFile }) === agyId);
    S.kill(agy.id); S.restart(agy.id);
    check('채팅: 새 Antigravity 실행에는 이전 대화 번호를 남기지 않음', S.get(agy.id).convId === null);
  } finally { await new Promise((r) => server.close(r)); }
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
  const cd2 = S.create({ engine: 'codex', cwd: path.join(TMP, 'worker-cd2') }); const cap2 = ptys[ptys.length - 1].opts.env.AK_SERVE_SPAWN;
  check('열쇠: 지휘자마다 다름', cap2 && cap2 !== cap && S.byCap(cap2).id === cd2.id);
  const wk = S.create({ kind: 'worker', parent: cd.id, engine: 'agy', runner: '/p/.agents/runs/001-x-implementer.out.md.run.sh', title: '001-x · 구현 · agy', cwd: TMP, baseEnv: { PATH: 'p', AK_SERVE_SPAWN: cap, HERDR_PANE_ID: 'w1:p1' } });
  const wp = ptys[ptys.length - 1];
  check('작업자: runner 를 bash 로 실행', wp.args.join(' ') === '/p/.agents/runs/001-x-implementer.out.md.run.sh' && wp.file === 'bash');
  check('작업자: 열쇠를 받지 않음 (AK_SERVE_WORKER=1)', wp.opts.env.AK_SERVE_SPAWN === undefined && wp.opts.env.AK_SERVE_WORKER === '1' && wp.opts.env.AK_SERVE_SESSION === wk.id);
  check('agy 상태 알림: 지휘자 칸은 AGY_CLI_OSC7501=on, 작업자는 안 켬', cdPty.opts.env.AGY_CLI_OSC7501 === 'on' && wp.opts.env.AGY_CLI_OSC7501 === undefined);
  const cdx = S.create({ engine: 'agy', cwd: path.join(TMP, 'worker-cdx'), baseEnv: { PATH: 'p', AGY_CLI_OSC7501: 'off' } });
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
  const memHist = S.listWorkerHistory({ ws: TMP });
  check('작업자 기록: 닫힌 작업자 화면을 메모리 기록에 보관', memHist.some((h) => h.id === `mem:${wk.id}` && h.source === 'memory'));
  const runsDir = path.join(TMP, '.agents', 'runs');
  fs.mkdirSync(runsDir, { recursive: true });
  fs.writeFileSync(path.join(runsDir, '001-demo-reviewer.out.md.screen'), '\x1b[32m리뷰 통과\x1b[0m\n');
  const withDisk = S.listWorkerHistory({ wsPaths: [TMP], ws: TMP });
  const diskItem = withDisk.find((h) => h.source === 'disk' && h.title === '001-demo-reviewer');
  const diskFull = diskItem && S.readWorkerHistory(diskItem.id);
  check('작업자 기록: .agents/runs 위임 로그 파일도 함께 읽고 ANSI 제거', !!diskFull && diskFull.text === '리뷰 통과');

  // HTTP: /local/workers
  const LOCAL = 'L'.repeat(43);
  const auth = new Auth({ dir: path.join(TMP, 'wk') });
  const proj = projectStore(path.join(TMP, 'wk'), TMP);
  const server = createServer({ sessions: S, auth, WebSocketServer: StubWss, webDir: path.join(APP, 'web'), vendor: {}, projects: proj, version: 't',
    local: { token: LOCAL, status: () => ({ pid: 1 }), stop: () => {} } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const J = { 'Content-Type': 'application/json' };
  const lh = await request(port, 'GET', `/local/history/${encodeURIComponent(diskItem.id)}`, { headers: { 'x-ak-local': LOCAL } });
  check('작업자 기록 HTTP: /local/history URL 인코딩(%3A) ID 조회 성공', lh.status === 200 && lh.json?.item?.text === '리뷰 통과', JSON.stringify(lh));
  const whToken = 'worker-hist-dev-'.repeat(4);
  auth.devices.push({ name: '기록기기', hash: sha(whToken) });
  const wh = await request(port, 'GET', `/api/workers/history/${encodeURIComponent(diskItem.id)}`, { headers: { Cookie: `ak_dev=${whToken}` } });
  check('작업자 기록 HTTP: /api/workers/history URL 인코딩(%3A) ID 조회 성공', wh.status === 200 && wh.json?.item?.text === '리뷰 통과', JSON.stringify(wh));
  const whDel = await request(port, 'DELETE', `/local/history/${encodeURIComponent(diskItem.id)}`, { headers: { 'x-ak-local': LOCAL } });
  check('작업자 기록 HTTP: /local/history DELETE 로 위임 로그 파일 삭제', whDel.status === 200 && whDel.json?.ok === true && !fs.existsSync(path.join(runsDir, '001-demo-reviewer.out.md.screen')));
  const memItem = memHist.find((h) => h.id === `mem:${wk.id}`);
  const memDel = await request(port, 'DELETE', `/api/workers/history/${encodeURIComponent(memItem.id)}`, { headers: { Cookie: `ak_dev=${whToken}`, Origin: `http://127.0.0.1:${port}` } });
  check('작업자 기록 HTTP: /api/workers/history DELETE 로 메모리 기록 삭제', memDel.status === 200 && memDel.json?.ok === true && !S.readWorkerHistory(memItem.id));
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
  const { startupWait } = require(path.join(APP, 'startup-state.js'));
  const copilotTrust = ['│ Confirm folder trust │', '│ Do you trust the files in this folder? │', '│ 1. Yes │',
    '│ 2. Yes, and remember this folder for future sessions │', '│ 3. No (Esc) │', '│ ↑/↓ to navigate · enter to select · esc to cancel │'];
  const codexTrust = ['Folder access', 'Trust this folder?', '1. Trust and continue', '2. Back to Agent Command Center', 'enter continue · esc back · ^c quit'];
  const codexOld = ['Do you trust the contents of this directory?', '1. Yes, continue', '2. No, quit', 'Press enter to continue'];
  const codexLogin = ['Welcome to Codex', '1. Sign in with ChatGPT', '2. Sign in with Device Code', '3. Sign in another way', 'Press enter to continue'];
  check('시작 화면: Copilot 폴더 신뢰', startupWait('copilot', copilotTrust) === '폴더 신뢰 확인');
  check('시작 화면: Codex 새·이전 폴더 신뢰', startupWait('codex', codexTrust) === '폴더 신뢰 확인' && startupWait('codex', codexOld) === '폴더 신뢰 확인');
  check('시작 화면: Codex 로그인', startupWait('codex', codexLogin) === '로그인 필요');
  check('시작 화면: 제목만·다른 엔진·지나간 메뉴는 무시', !startupWait('copilot', copilotTrust.slice(0, 2)) &&
    !startupWait('claude', copilotTrust) && !startupWait('copilot', [...copilotTrust, '새 작업을 입력하세요']));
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
  p.emit('\x1b'); p.emit(']7501;state=blocked:app=codex:kind=question\x1b'); p.emit('\\');
  check('작업 상태: ESC 와 OSC 시작·끝이 따로 와도 읽음', S.list().find((x) => x.id === s.id).agent?.state === 'blocked');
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
  check('작업 상태: 다른 대화상자 종료는 무시', parseAgent('state=clear:app=codex:id=startup/other', dlg) === dlg);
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
  p3.emit('\x1b[?1000;1006h');
  const B2 = client('B2'); S3.attach(r3.id, B2, 50, 6);
  for (let i = 0; i < 40 && !B2.got.some((m) => m.snap); i++) await wait(25);
  const snapMouse = B2.got.find((m) => m.snap);
  check('진짜 화면 상태: 스냅숏이 SGR 마우스 확장(?1006h)을 복원', snapMouse && snapMouse.d.includes('\x1b[?1000h') && snapMouse.d.includes('\x1b[?1006h'), JSON.stringify(snapMouse?.d?.slice(-40)));
  S3.detach(r3.id, 'B2');
  // 실제 headless 화면의 현재 줄로만 판단하며 엔진 자체 신호와 중복되지 않는다.
  const c = S3.create({ engine: 'copilot', cwd: path.join(TMP, 'sc-cp'), cols: 100, rows: 30 });
  const cp = ptys[ptys.length - 1];
  const current = () => S3.list().find((x) => x.id === c.id).agent;
  const draw = (rows) => '\x1b[2J\x1b[H' + rows.join('\r\n');
  const cardSession = S3.create({ engine: 'codex', cwd: path.join(TMP, 'sc-card'), cols: 100, rows: 30 });
  const cardPty = ptys.at(-1);
  cardPty.emit('\x1b]7501;state=blocked:app=codex:kind=permission\x07' + draw(['Would you like to run the following command?', '$ echo example', '› 1. Yes, proceed (y)', '  2. No, continue without running it', 'Press enter to confirm or esc to cancel']));
  const actualCard = await S3.readPrompt(cardSession.id);
  check('진짜 화면 상태: 현재 권한 카드와 선택 표시 확인', actualCard?.selected === 1 && actualCard?.detail.includes('echo example'));
  cardPty.emit(draw(['Working', '']));
  check('진짜 화면 상태: 화면에서 사라진 선택지는 제출 불가', await S3.readPrompt(cardSession.id) === null);
  cp.emit('\x1b]7501;state=idle:app=copilot\x07');
  cp.emit(draw(copilotTrust)); await wait(250);
  check('시작 화면: idle 신호여도 실제 화면은 사람 필요', current()?.state === 'blocked' && current().msg === '폴더 신뢰 확인' && current().from === 'kit', JSON.stringify(current()));
  const first = current(); cp.emit('\x1b]7501;state=idle:app=copilot\x07'); await wait(250);
  check('시작 화면: 같은 대기 상태는 유지 (중복 알림 없음)', current() === first);
  cp.emit('\r\nCopilot ready\r\nType your request'); await wait(250);
  check('시작 화면: 메뉴가 사라지면 원래 idle 로', current()?.state === 'idle');
  cp.emit('\x1b]7501;state=working:app=copilot\x07' + draw(copilotTrust)); await wait(250);
  check('시작 화면: 작업 중에는 메뉴를 인용해도 working 유지', current()?.state === 'working');
  cp.emit('\x1b]7501;state=done:app=copilot\x07'); cp.emit(draw(copilotTrust)); await wait(250);
  check('시작 화면: 실제 작업 후 화면 글로 다시 막히지 않음', current()?.state === 'done');
  cp.end(0); S3.restart(c.id);
  const cp2 = ptys[ptys.length - 1]; cp2.emit(draw(copilotTrust)); await wait(250);
  check('시작 화면: 다시 시작하면 새로 감지', current()?.state === 'blocked');
  cp2.emit('\x1b]7501;state=blocked:app=copilot:kind=permission\x07'); await wait(250);
  check('시작 화면: 엔진 자체 질문 신호가 우선', current()?.msg === '권한 확인');
  const cdLogin = S3.create({ engine: 'codex', cwd: path.join(TMP, 'sc-login'), cols: 100, rows: 30 });
  ptys[ptys.length - 1].emit(draw(codexLogin)); await wait(250);
  check('시작 화면: 상태 신호 없는 Codex 로그인 감지', S3.list().find((x) => x.id === cdLogin.id).agent?.msg === '로그인 필요');
  const shell = S3.create({ engine: 'shell', run: 'shell', cwd: TMP, cols: 100, rows: 30 });
  ptys[ptys.length - 1].emit('\x1b]7501;state=idle:app=copilot\x07' + draw(copilotTrust)); await wait(250);
  check('시작 화면: 셸에서 엔진을 알린 경우도 감지', S3.list().find((x) => x.id === shell.id).agent?.msg === '폴더 신뢰 확인');
  const handle = { onData() {}, onExit() {}, write() {}, resize() {}, kill() {} };
  let recoveredId = null;
  const unsubscribe = S3.subscribe((id) => { if (id) recoveredId = id; });
  const adopted = S3.adopt({ id: '112233445566', engine: 'copilot', cwd: TMP, args: [], cols: 100, rows: 30 },
    { handle, buffer: '\x1b]7501;state=idle:app=copilot\x07' + draw(copilotTrust) });
  await wait(250);
  check('시작 화면: 서버 재연결 뒤에도 현재 신뢰 화면 감지', S3.list().find((x) => x.id === adopted.id).agent?.msg === '폴더 신뢰 확인');
  check('시작 화면: 복구한 대기는 푸시 중복 방지 표시', recoveredId === adopted.id);
  unsubscribe();
  const adoptedWork = S3.adopt({ id: '665544332211', engine: 'copilot', cwd: TMP, args: [], cols: 100, rows: 30 },
    { handle, buffer: '\x1b]7501;state=working:app=copilot\x07\x1b]7501;state=idle:app=copilot\x07' + draw(copilotTrust) });
  await wait(250);
  check('시작 화면: 재연결 기록에 이미 작업 신호가 있으면 화면 추정 안 함', S3.list().find((x) => x.id === adoptedWork.id).agent?.state === 'idle');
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
  check('셸: 경로(빈칸 따옴표)+인자 그대로', c.file === 'C:\\Program Files\\Git\\bin\\bash.exe' && c.name === 'bash' && c.args.join(' ') === '--login -i', JSON.stringify(c));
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
  threw = false; try { S.create({ engine: 'codex', cwd: path.join(TMP, 'projA', 'sub2'), run: 'kit', from: 'web' }); } catch (e) { threw = e.status === 409 && e.existing && e.existing.id === k.id; }
  check('지휘자 1개 제한: 같은 작업 공간에 키트 지휘자 중복 생성 거부 (409)', threw);
  const kReuse = S.create({ engine: 'codex', cwd: path.join(TMP, 'projA', 'sub2'), run: 'kit', from: 'terminal', reuse: true });
  check('지휘자 1개 제한: reuse=true 면 엔진이 달라도 기존 키트 지휘자 반환', kReuse.existing === true && kReuse.id === k.id && ptys.length === 1, JSON.stringify(kReuse));
  const pl = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: ['--model', 'x'], reuse: true });
  check('실행 종류: plain 은 agb __exec <엔진> (키트 없이), 같은 폴더에 키트 지휘자가 있어도 새 칸', !pl.existing && pl.run === 'plain' && ptys[1].args.join(' ') === 'agb __exec claude --model x' && ptys.length === 2, JSON.stringify(pl));
  check('실행 종류: plain 도 작업자 열쇠를 받음 (상태 알리기용)', !!ptys[1].opts.env.AK_SERVE_SPAWN && !ptys[1].opts.env.AK_SERVE_WORKER);
  const again = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: ['--model', 'x'], reuse: true });
  check('같은 명령: 같은 폴더·종류·엔진·인자면 새로 안 만들고 그 칸 (existing)', again.existing === true && again.id === pl.id && ptys.length === 2, JSON.stringify(again));
  const other = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: [], reuse: true });
  check('같은 명령: 인자가 다르면 새 칸', !other.existing && other.id !== pl.id && ptys.length === 3);
  const noReuse = S.create({ engine: 'claude', cwd: dirA, run: 'plain', from: 'terminal', args: ['--model', 'x'] });
  check('같은 명령: plain 은 reuse 없이 부르면 새 칸', !noReuse.existing && ptys.length === 4);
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
  const kitId = r.json && r.json.session.id;
  check('local: run 없으면 예전처럼 키트 지휘자', r.status === 200 && r.json.session.run === 'kit');
  r = await request(port, 'POST', '/local/sessions', { headers: L, body: { engine: 'codex', cwd: TMP, reuse: true } });
  check('local: 같은 작업 공간 키트 지휘자 reuse=true 면 기존 칸 반환', r.status === 200 && r.json.existing === true && r.json.session.id === kitId);
  auth.decide(auth.startPairing({ name: 'p' }).pairId, true);
  const dev = auth.listDevices ? null : null; void dev;
  const pr = auth.startPairing({ name: '폰2' }); auth.decide(pr.pairId, true);
  const origin = { Origin: `http://127.0.0.1:${port}`, 'Content-Type': 'application/json' };
  r = await request(port, 'GET', `/api/pair/${pr.pairId}`);
  const cookie = String((r.headers['set-cookie'] || [''])[0]).split(';')[0];
  const authed = { ...origin, Cookie: cookie };
  r = await request(port, 'POST', '/api/sessions', { headers: authed, body: { engine: 'codex', cwd: TMP } });
  check('웹: 같은 작업 공간에 키트 지휘자 이미 실행 중이면 409 거부', r.status === 409 && /이미 키트 지휘자/.test(r.json && r.json.error));
  const webDir2 = path.join(TMP, 'web-kit-only'); fs.mkdirSync(webDir2, { recursive: true });
  r = await request(port, 'POST', '/api/sessions', { headers: authed, body: { run: 'shell', engine: 'claude', cwd: webDir2 } });
  check('웹: run 을 보내도 키트 지휘자만 (셸·plain 은 못 만듦)', r.status === 200 && r.json.session.run === 'kit' && hp[hp.length - 1].args[0] === 'kit', JSON.stringify(r.json && r.json.session));
  hp[2].end(0);
  const kNext = HS.create({ engine: 'codex', cwd: TMP, run: 'kit' });
  check('지휘자 1개 제한: 기존 키트 지휘자가 끝나면 새 키트 지휘자 생성 가능', kNext.id !== kitId && kNext.status === 'running');
  r = await request(port, 'POST', `/api/sessions/${kitId}/restart`, { headers: authed });
  check('지휘자 1개 제한: 다른 키트 지휘자가 돌고 있으면 끝난 지휘자 다시 시작 거부 (409)', r.status === 409);
  hp[1].end(0);
  r = await request(port, 'POST', `/api/sessions/${shid}/restart`, { headers: authed });
  check('웹: 끝난 셸 칸 다시 시작 거부', r.status === 403 && HS.get(shid).status === 'exited', String(r.status));
  await new Promise((r2) => server.close(r2));
}

(async () => {
  try { await runChecks(); await httpChecks(); await restoreStatusChecks(); await pushChecks(); await chatChecks(); await promptChecks(); await persistChecks(); await screenChecks(); await workerChecks(); await ptyCheck(); await tailscaleChecks(); } catch (e) { fail('예외', e.stack); }
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {}
  process.exit(failed ? 1 : 0);
})();
