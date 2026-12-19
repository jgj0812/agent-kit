#!/usr/bin/env node
// agb serve — 지휘자 세션을 뒤에서 쥐고 있는 서버. 터미널(ak claude 등)·폰·다른 PC 브라우저가 같은 세션에 붙는다 (Herdr 처럼).
//   agb serve [--port N] [--https]   (터미널에서) 서버가 없으면 뒤에서 띄우고, 접속 주소를 보여 주고, 기기 연결 요청을 묻는다
//                                    Ctrl+C 로 이 창을 닫아도 서버는 뒤에서 계속 돈다
//   agb serve status                  서버 상태·열린 세션
//   agb serve stop [--all]            서버만 끄기 (세션은 계속 돌고 다음 서버가 다시 붙음). --all: 열린 세션도 모두 끝냄
// 세션은 세션마다 지킴이(serve-app/host.js)가 쥐고 있어 서버를 다시 켜도 계속 돈다. 재부팅 뒤에는 같은 대화로 다시 연다.
//   agb serve autostart on|off|status Windows·macOS·Linux(systemd) 로그인 때 서버 자동 시작
//   agb serve devices                 연결된 기기 목록
//   agb serve revoke <이름>           기기 연결 해제
//   agb serve --setup                 준비물만 설치 (~/.agent-kit/cache/serve)
//   agb attach [세션]                  (터미널에서) 열린 세션에 다시 붙기
// 터미널에서 친 ak claude·ak codex·ak agy·ak copilot 은 이 서버 아래에서 뜬다 (serve-attach.js). Ctrl+] 로 창만 떼기.
// 설정(agents.conf): SERVE_PORT(기본 7317), SERVE_BIND(예: WireGuard 주소만), SERVE_HOSTS(주소창에 쓸 이름, 쉼표),
//   SERVE_HTTPS="on"(Tailscale HTTPS 로 띄우기), SERVE_ATTACH="off"(ak <엔진> 을 예전처럼 터미널에서 바로 실행),
//   SERVE_SHELL(칸 셸 — 비우면 OS 기본: macOS·Linux 로그인 셸, Windows pwsh→powershell. 칸을 열 때마다 읽음)
// 종료코드: 0 정상, 1 서버 없음(status·stop), 2 사용법, 3 열 수 없음(에이전트 안·터미널 아님·준비물 없음·Tailscale 없음)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit');
const APP = path.join(KIT, 'bin', 'serve-app');   // 웹앱·서버 (bin 아래: 예전 ak update 가 아는 설치 경로)
const D = require(path.join(APP, 'daemon.js'));
const P = D.paths(KIT);
const STATE = P.state, CACHE = P.cache;
const say = (m) => process.stderr.write(m + '\n');
const stop = (m, code = 3) => { say(m); process.exit(code); };

// ---- 인자 ----
const argv = process.argv.slice(2);
const opt = { port: null, https: false, setup: false, daemon: false, all: false, cmd: null, rest: [] };
const CMDS = ['devices', 'revoke', 'status', 'stop', 'autostart', 'pair'];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--port') opt.port = argv[++i] || '';
  else if (a.startsWith('--port=')) opt.port = a.slice(7);
  else if (a === '--https') opt.https = true;
  else if (a === '--setup') opt.setup = true;
  else if (a === '--daemon') opt.daemon = true;
  else if (a === '--all' && opt.cmd === 'stop') opt.all = true;
  else if (a === '-h' || a === '--help' || a === 'help') opt.cmd = 'help';
  else if (!opt.cmd && CMDS.includes(a)) opt.cmd = a;
  else opt.rest.push(a);
}
if (opt.cmd === 'help') {
  const src = fs.readFileSync(__filename, 'utf8').split('\n');
  console.log(src.slice(1, src.findIndex((l) => l.startsWith("'use strict'"))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}

// ---- 설정 ----
// 값: '…' 이나 "…" 로 감쌌으면 바깥 따옴표만 벗긴다 (안의 따옴표는 그대로 — SERVE_SHELL='"C:\Program Files\…\bash.exe" -l'). 아니면 # 뒤는 주석
function confValue(v) {
  v = v.trim();
  const q = v[0];
  if ((q === "'" || q === '"') && v.lastIndexOf(q) > 0) return v.slice(1, v.lastIndexOf(q)).trim();
  return v.replace(/\s+#.*$/, '').trim();
}
function readConf() {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(KIT, 'agents.conf'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(SERVE_[A-Z_]+)=(.*)$/);
      if (m) out[m[1]] = confValue(m[2]);
    }
  } catch (_) {}
  return out;
}
const conf = readConf();
const port = Number(opt.port || conf.SERVE_PORT || 7317);
if (!Number.isInteger(port) || port < 1 || port > 65535) stop(`포트가 올바르지 않습니다: ${opt.port || conf.SERVE_PORT}`, 2);
const wantHttps = opt.https || /^(on|1|true|yes)$/i.test(conf.SERVE_HTTPS || '');

// ---- 기기 목록·해제 (준비물·서버 없이) ----
const { Auth } = require(path.join(APP, 'auth.js'));
if (opt.cmd === 'devices') {
  const list = new Auth({ dir: STATE }).list();
  if (!list.length) { console.log('연결된 기기가 없습니다.'); process.exit(0); }
  const t = (ms) => (ms ? new Date(ms).toLocaleString() : '-');
  for (const d of list) console.log(`${d.name}\t연결 ${t(d.created)}\t마지막 접속 ${t(d.lastSeen)}\t${d.ip || ''}`);
  process.exit(0);
}
if (opt.cmd === 'revoke') {
  opt.name = opt.rest.join(' ').trim(); opt.rest = [];
  if (!opt.name) stop('사용법: agb serve revoke <기기 이름>   (이름은 agb serve devices 로 확인)', 2);
}
if (opt.cmd === 'autostart') {
  const sub = opt.rest[0] || 'status';
  if (!['on', 'off', 'status'].includes(sub) || opt.rest.length > 1) stop('사용법: agb serve autostart on|off|status', 2);
  opt.rest = [];
}
if (opt.rest.length) stop(`모르는 인자: ${opt.rest.join(' ')}  (agb serve --help)`, 2);

// ---- 에이전트 안에서는 열지 않는다 (승인 잠금 보호) ----
const inside = D.agentVars();
if (inside.length && opt.cmd !== 'status') {
  stop(`agb serve 는 에이전트 세션 안에서 쓸 수 없습니다 (${inside.join(', ')}).\n` +
    '  기기 연결과 /ak:approve 를 사람만 할 수 있게 하려는 것입니다. 새 터미널(PowerShell·Windows Terminal)에서 직접 실행하세요.');
}
const tty = process.stdin.isTTY && process.stdout.isTTY;
const needTty = () => {
  if (!tty) stop('이 명령은 사람이 직접 보는 터미널에서만 쓸 수 있습니다 (기기 연결을 그 터미널에서 허락합니다).\n' +
    '  PowerShell 이나 Windows Terminal 에서 실행하세요. (mintty 창이면 Windows Terminal 의 Git Bash 를 쓰세요)');
};

// ---- 묻기 ----
let onInterrupt = () => process.exit(130);
const ask = (q) => new Promise((resolve) => {
  const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', () => { rl.close(); onInterrupt(); });   // 질문 중 Ctrl+C
  rl.question(q, (a) => { rl.close(); resolve(String(a || '').trim()); });
});
const yes = (a) => /^y(es)?$/i.test(a);

// ---- 준비물 (node-pty·ws·xterm) ----
const stampOf = () => crypto.createHash('sha256').update(fs.readFileSync(path.join(APP, 'package-lock.json'))).digest('hex');
function depsReady() {
  try { return fs.readFileSync(path.join(CACHE, '.stamp'), 'utf8').trim() === stampOf() && fs.existsSync(path.join(CACHE, 'node_modules', 'node-pty')); } catch (_) { return false; }
}
// 서버를 띄우는 데 꼭 필요한 것. 키트를 올려 준비물 목록이 바뀌어도 이것만 있으면 뜬다 (새 준비물이 필요한 기능만 꺼짐 — agb serve --setup 뒤 켜짐)
function coreReady() { return ['node-pty', 'ws', '@xterm/xterm'].every((m) => fs.existsSync(path.join(CACHE, 'node_modules', ...m.split('/')))); }
function installDeps() {
  fs.mkdirSync(CACHE, { recursive: true });
  for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(APP, f), path.join(CACHE, f));
  // 이미 깔려 있으면 바뀐 것만 받는다(npm install): 세션 지킴이가 node-pty 를 쥐고 있어 통째로 지우는 npm ci 는 Windows 에서 실패한다
  // (node-pty 자체 버전을 올릴 때는 열린 세션을 모두 끝낸 뒤 설치해야 한다)
  const fresh = !fs.existsSync(path.join(CACHE, 'node_modules', 'node-pty'));
  say(`준비물 설치 중 (npm ${fresh ? 'ci' : 'install'}) …`);
  // 설치 스크립트는 돌리지 않는다: node-pty 는 미리 빌드된 파일(prebuilds)을 바로 쓴다 (빌드 도구 불필요)
  const r = cp.spawnSync('npm', [fresh ? 'ci' : 'install', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'],
    { cwd: CACHE, stdio: 'inherit', shell: process.platform === 'win32', windowsHide: true });
  if (r.status !== 0) stop('준비물 설치에 실패했습니다. 인터넷 연결을 확인하고 다시 실행하세요.');
  fs.writeFileSync(path.join(CACHE, '.stamp'), stampOf() + '\n');
  say('준비물 설치 끝.');
}
async function ensureDeps() {
  if (depsReady()) return;
  if (coreReady()) say('키트가 새 버전이라 agb serve 준비물을 다시 받아야 합니다 (서버 쪽 화면 상태·휴대폰 알림 등 새 기능용).');
  else say('agb serve 는 준비물(node-pty·ws·xterm·web-push 등, 약 70MB)이 필요합니다.');
  say(`  설치 위치: ${CACHE}`);
  if (!opt.setup && !yes(await ask('지금 설치할까요? [y/N] '))) stop('설치하지 않았습니다. 나중에: agb serve --setup', 3);
  installDeps();
}

// ---- 로그인 때 자동 시작 ----
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', RUN_NAME = 'agent-kit-serve';
const reg = (args) => cp.spawnSync('reg.exe', args, { encoding: 'utf8', windowsHide: true });
function autostart(sub) {
  if (process.platform !== 'win32') {
    const { register } = require(path.join(APP, 'autostart.js'));
    console.log(register(sub, { kit: path.resolve(KIT), node: D.stableNode() }));
    return;
  }
  const vbs = path.join(STATE, 'autostart.vbs');
  const q = reg(['query', RUN_KEY, '/v', RUN_NAME]);
  const on = q.status === 0;
  if (sub === 'status') { console.log(on ? `켜짐 — 로그인 때 agb serve 를 뒤에서 띄웁니다 (${vbs})` : '꺼짐'); process.exit(0); }
  if (sub === 'off') {
    if (on) reg(['delete', RUN_KEY, '/v', RUN_NAME, '/f']);
    try { fs.rmSync(vbs, { force: true }); } catch (_) {}
    console.log('자동 시작을 껐습니다. (지금 도는 서버는 그대로 — 끄려면 agb serve stop)'); process.exit(0);
  }
  // 창 없이 node 를 띄우는 VBScript (유니코드 경로도 되게 UTF-16 으로 저장)
  fs.mkdirSync(STATE, { recursive: true });
  const qv = (s) => s.replace(/"/g, '""');
  const lines = ['Set sh = CreateObject("WScript.Shell")'];
  if (process.env.AGENT_KIT_HOME) lines.push(`sh.Environment("PROCESS")("AGENT_KIT_HOME") = "${qv(process.env.AGENT_KIT_HOME)}"`);
  const node = D.stableNode();
  lines.push(`sh.Run """${qv(node)}"" ""${qv(path.join(KIT, 'bin', 'serve.js'))}"" --daemon", 0, False`);
  fs.writeFileSync(vbs, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(lines.join('\r\n') + '\r\n', 'utf16le')]));
  const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe');
  const r = reg(['add', RUN_KEY, '/v', RUN_NAME, '/t', 'REG_SZ', '/d', `"${wscript}" "${vbs}"`, '/f']);
  if (r.status !== 0) stop(`자동 시작 등록 실패: ${(r.stderr || r.stdout || '').trim()}`);
  console.log('자동 시작을 켰습니다 — 다음 로그인부터 agb serve 가 뒤에서 뜹니다.');
  console.log(`  (node: ${node} — Node 를 옮기면 agb serve autostart on 을 다시 하세요)`);
  process.exit(0);
}

// ---- 상태·끝내기 ----
async function printStatus(d) {
  if (d.status.restoring > 0) {
    say('  지난 세션을 확인하는 중 …');
    d = await D.waitForRestore(d);
  }
  const s = d.status;
  say(`agent-kit ${s.version} — agb serve 실행 중 (pid ${s.pid}, 포트 ${d.port}${s.https ? ', Tailscale HTTPS' : ''})`);
  if (s.url) say(`  주소: ${s.url}   (Tailscale HTTPS — 내 Tailscale 기기에서만)`);
  else {
    say(`  이 PC: http://localhost:${d.port}`);
    for (const a of s.addresses || []) say(`  ${a.name}: http://${a.address}:${d.port}`);
  }
  const list = s.sessions || [];
  say(list.length ? `  열린 세션 ${list.length}개:` : '  열린 세션 없음');
  const order = [...list.filter((x) => x.kind !== 'worker' || !list.some((p) => p.id === x.parent))];
  for (const x of [...order]) order.splice(order.indexOf(x) + 1, 0, ...list.filter((w) => w.kind === 'worker' && w.parent === x.id));
  for (const x of order) say(`    ${x.kind === 'worker' ? '└ ' : ''}${x.id}  ${(x.run === 'plain' ? x.engine + '(키트X)' : x.engine).padEnd(11)} ${x.status === 'exited' ? '끝남' : '실행 중'}  ${path.basename(x.cwd)}  ${x.title || ''}  (보는 곳 ${x.clients})`);
  const mine = fs.readFileSync(path.join(KIT, 'VERSION'), 'utf8').trim();
  if (s.needSetup) say('  ⚠ 준비물이 예전 것입니다 — agb serve --setup 뒤 agb serve stop → agb serve 하면 새 기능(서버 쪽 화면 상태)이 켜집니다.');
  if (s.version !== mine) say(`  ⚠ 서버가 예전 버전(${s.version})입니다. agb serve stop 뒤 다시 agb serve (설치 ${mine}). 열린 세션은 그대로 이어집니다.`);
}

async function stopDaemon(d) {
  if (d.status.restoring > 0) {
    say('  지난 세션을 확인하는 중 …');
    d = await D.waitForRestore(d);
  }
  const running = (d.status.sessions || []).filter((x) => x.status === 'running');
  if (opt.all && running.length && tty) {
    if (!yes(await ask(`열린 세션 ${running.length}개를 모두 끝냅니다. 끌까요? [y/N] `))) stop('그대로 둡니다.', 0);
  }
  await D.request(d.port, 'POST', '/local/stop', { token: d.token, body: { all: opt.all } });
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 200));
    if (!(await D.find(KIT))) {
      say(opt.all || !running.length ? 'agb serve 를 껐습니다.' : `agb serve 를 껐습니다. 열린 세션 ${running.length}개는 계속 돌고, 다음에 agb serve(또는 ak claude)로 서버가 뜨면 다시 붙습니다. 세션까지 끄려면: agb serve stop --all`);
      return;
    }
  }
  stop('agb serve 가 끝나지 않습니다. 작업 관리자에서 node(serve.js) 를 끝내세요.', 1);
}

// ---- 기기 연결 묻기 (터미널) ----
async function pairLoop(d) {
  say('  처음 접속한 기기는 여기서 허락합니다. 이 창을 닫거나 Ctrl+C 해도 서버는 뒤에서 계속 돕니다 (끄기: agb serve stop).');
  let closing = false;
  onInterrupt = () => { closing = true; say('\n이 창만 닫습니다 — agb serve 는 계속 돕니다.'); process.exit(0); };
  process.on('SIGINT', onInterrupt);
  const seen = new Set();
  while (!closing) {
    const r = await D.request(d.port, 'GET', '/local/pairs', { token: d.token });
    if (r.status !== 200) { say('agb serve 가 끝났습니다.'); process.exit(1); }
    for (const p of r.json.pairs) {
      if (seen.has(p.pairId)) continue;
      seen.add(p.pairId);
      say(`\n[연결 요청] '${p.name}' (${String(p.ip).replace(/^::ffff:/, '')})  브라우저에 보이는 코드: ${p.code}`);
      const a = await ask('  이 기기를 허락할까요? 브라우저의 코드와 같은지 확인하세요 [y/N] ');
      const x = await D.request(d.port, 'POST', `/local/pairs/${p.pairId}`, { token: d.token, body: { allow: yes(a) } });
      say(x.status === 200 ? (yes(a) ? '  → 허락했습니다.' : '  → 거절했습니다.') : '  → 요청이 만료됐습니다 (2분). 브라우저에서 다시 시도하세요.');
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// ---- 서버 본체 (--daemon) ----
async function runDaemon() {
  if (await D.find(KIT)) process.exit(0);   // 이미 돌고 있으면 하나만
  // 웹에서 연 세션은 이 서버의 환경을 물려받는다. 로그인 때 자동으로 뜬 서버엔 fnm 의 node·npm 전역 폴더가 PATH 에 없으니 더한다
  const nodeDir = path.dirname(D.stableNode(process.execPath));
  const pk = Object.keys(process.env).find((k) => /^path$/i.test(k)) || 'PATH';
  if (!String(process.env[pk] || '').split(path.delimiter).some((x) => x.toLowerCase() === nodeDir.toLowerCase())) process.env[pk] = nodeDir + path.delimiter + (process.env[pk] || '');
  if (!coreReady()) stop(`준비물이 없습니다 — 터미널에서 agb serve --setup (${CACHE})`);
  const needSetup = !depsReady();
  const logLine = (m) => { try { fs.appendFileSync(P.log, `[${new Date().toISOString()}] ${m}\n`); } catch (_) {} };
  fs.mkdirSync(STATE, { recursive: true });
  try { if (fs.statSync(P.log).size > 2 * 1024 * 1024) fs.renameSync(P.log, P.log + '.old'); } catch (_) {}
  const req = require('module').createRequire(path.join(CACHE, 'package.json'));
  let nodePty; try { nodePty = req('node-pty'); } catch (e) { logLine(`node-pty 불러오기 실패: ${e.message}`); stop(`node-pty 를 불러오지 못했습니다: ${e.message.split('\n')[0]}`); }
  const ws = req('ws');
  const nm = path.join(CACHE, 'node_modules');
  const vendor = { xtermJs: path.join(nm, '@xterm', 'xterm', 'lib', 'xterm.js'), xtermCss: path.join(nm, '@xterm', 'xterm', 'css', 'xterm.css'),
    fitJs: path.join(nm, '@xterm', 'addon-fit', 'lib', 'addon-fit.js'), unicode11Js: path.join(nm, '@xterm', 'addon-unicode11', 'lib', 'addon-unicode11.js') };
  // 세션 화면 상태 (없으면 예전처럼 출력 기록을 다시 보냄)
  const scr = require(path.join(APP, 'screen.js')).loadScreen(req);
  if (needSetup || !scr.make) logLine(`준비물이 예전 것 — agb serve --setup 하면 새 기능이 켜짐${scr.make ? '' : ` (화면 상태 없음: ${scr.why})`}`);
  const { createServer, projectStore } = require(path.join(APP, 'server.js'));
  const { Sessions } = require(path.join(APP, 'sessions.js'));
  const { hostSpawner } = require(path.join(APP, 'pty.js'));
  const conv = require(path.join(APP, 'conv.js'));
  const { isAllowedAddress } = require(path.join(APP, 'auth.js'));
  const { findTailscale, startTailscale } = require(path.join(APP, 'tailscale.js'));
  const bash = require('./gitbash')();
  const akScript = path.join(KIT, 'bin', 'ak').replace(/\\/g, '/');
  const agbScript = path.join(KIT, 'bin', 'agb').replace(/\\/g, '/');
  const { shellCommand } = require(path.join(APP, 'shell.js'));
  const { workspaceOf } = require(path.join(APP, 'workspace.js'));
  const version = fs.readFileSync(path.join(KIT, 'VERSION'), 'utf8').trim();
  const hosts = String(conf.SERVE_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean);

  const auth = new Auth({ dir: STATE, secure: wantHttps, onPair: (p) => logLine(`연결 요청: ${p.name} (${p.ip})`) });
  const drop = D.DROP_VARS.filter((v) => v !== 'AK_SERVE_SESSION');
  // 세션 기록: state/serve/sessions/<id>.json (엔진·폴더·인자·대화 번호. 환경변수는 비밀이 있을 수 있어 쓰지 않는다)
  const SDIR = path.join(STATE, 'sessions');
  const store = {
    save(m) { fs.mkdirSync(SDIR, { recursive: true }); const f = path.join(SDIR, `${m.id}.json`); fs.writeFileSync(f + '.tmp', JSON.stringify(m) + '\n', { mode: 0o600 }); fs.renameSync(f + '.tmp', f); },
    remove(id) { try { fs.rmSync(path.join(SDIR, `${id}.json`), { force: true }); } catch (_) {} },
    list() {
      let names = []; try { names = fs.readdirSync(SDIR); } catch (_) {}
      return names.filter((n) => /^[0-9a-f]{12}\.json$/.test(n)).map((n) => D.readJson(path.join(SDIR, n))).filter((m) => m && m.id && m.engine && m.cwd);
    },
  };
  void nodePty;   // 준비물 확인용 (터미널은 지킴이가 만든다)
  const hs = hostSpawner({ stateDir: STATE, ptyModule: path.join(CACHE, 'node_modules', 'node-pty'), node: process.execPath, log: logLine });
  const sessions = new Sessions({
    startPty: hs.startPty, forget: hs.forget, store, conv, log: logLine, screen: scr.make,
    // kit: 키트 지휘자(ak <엔진>) · plain: 키트 없는 엔진 (agb 가 실행 파일을 찾아 바로 실행) · shell: OS 기본 셸 (SERVE_SHELL)
    command: (engine, args, run) => run === 'shell' ? shellCommand({ conf: readConf().SERVE_SHELL || '' })
      : run === 'plain' ? { file: bash, args: [agbScript, '__exec', engine, ...(args || [])] }
      : { file: bash, args: [akScript, engine, ...(args || [])] },
    workspace: (cwd) => workspaceOf(cwd),
    workerCommand: (runner) => ({ file: bash, args: [runner] }),   // 위임 작업자: delegate.sh 가 쓴 runner
    env: (e) => { const x = { ...e, TERM: 'xterm-256color', COLORTERM: 'truecolor' }; for (const v of drop) delete x[v]; return x; },
  });
  const projects = projectStore(STATE, null);
  const previousSessions = store.list();
  let restoring = previousSessions.length;
  const token = crypto.randomBytes(32).toString('base64url');
  let tsInfo = null, closing = false, pushReady = false, push = null;
  const { createDesktopNotify } = require(path.join(APP, 'desktop-notify.js'));
  const desktopNotifyEnabled = !/^(?:0|false|off|no)$/i.test(String(conf.SERVE_DESKTOP_NOTIFY ?? process.env.SERVE_DESKTOP_NOTIFY ?? '1').trim());
  const desktopNotify = createDesktopNotify({ enabled: desktopNotifyEnabled, log: logLine });
  if (wantHttps) {
    try {
      const { createPush } = require(path.join(APP, 'push.js'));
      push = createPush({ dir: STATE, webPush: req('web-push'), subject: () => tsInfo.url, auth, log: logLine });
    } catch (_) { logLine('휴대폰 알림 준비 실패 — agb serve --setup 뒤 다시 켜세요'); }
  }
  const addresses = () => {
    const out = [];
    if (conf.SERVE_BIND) return [{ name: 'SERVE_BIND', address: conf.SERVE_BIND }];
    for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal && isAllowedAddress(a.address)) out.push({ name, address: a.address });
    return out;
  };
  let loop = null;
  // all: 세션도 끝낸다 (agb serve stop --all). 아니면 세션(지킴이)은 두고 서버만 끝낸다
  const shutdown = (why, all = false) => {
    if (closing) return; closing = true;
    logLine(`끝냄: ${why}${all ? ' (세션도)' : ''}`);
    if (all) sessions.killAll(); else sessions.detachAll();
    if (tsInfo) { try { tsInfo.child.kill(); } catch (_) {} }
    for (const c of server.wss.clients) { try { c.terminate(); } catch (_) {} }
    server.close(); if (loop) loop.close();
    try { const i = D.readJson(P.info); if (i && i.pid === process.pid) { fs.rmSync(P.info, { force: true }); fs.rmSync(P.token, { force: true }); } } catch (_) {}
    setTimeout(() => process.exit(0), 800).unref();
  };
  const server = createServer({ sessions, auth, WebSocketServer: ws.WebSocketServer, webDir: path.join(APP, 'web'), vendor,
    secure: wantHttps, hosts, projects, version, log: logLine, push, desktopNotify, pushReady: () => pushReady,
    local: { token, status: () => ({ pid: process.pid, https: wantHttps, url: tsInfo && tsInfo.url, addresses: tsInfo ? [] : addresses(), needSetup: needSetup || !scr.make, restoring }), stop: (all) => shutdown(all ? 'agb serve stop --all' : 'agb serve stop', all) } });

  const bind = wantHttps ? '127.0.0.1' : (conf.SERVE_BIND || '');
  await new Promise((resolve) => {
    server.once('error', (e) => { logLine(`열기 실패: ${e.message}`); stop(e.code === 'EADDRINUSE' ? `포트 ${port} 를 이미 쓰고 있습니다 (다른 agb serve?)` : `서버를 열지 못했습니다: ${e.message}`); });
    if (bind) server.listen(port, bind, resolve); else server.listen(port, resolve);
  });
  // SERVE_BIND 로 한 주소에만 열면 이 PC 의 ak 명령(127.0.0.1)이 못 붙는다 → 127.0.0.1 에도 같은 서버를 연다
  if (bind && !/^(127\.0\.0\.1|localhost|0\.0\.0\.0|::|::1)$/i.test(bind)) {
    loop = require('http').createServer();
    for (const ev of ['request', 'upgrade']) for (const l of server.listeners(ev)) loop.on(ev, l);
    loop.on('error', (e) => logLine(`127.0.0.1 열기 실패: ${e.message}`));
    loop.listen(port, '127.0.0.1');
  }
  process.on('uncaughtException', (e) => logLine(`예외(계속 돎): ${e && e.stack || e}`));
  if (wantHttps) {
    const bin = findTailscale();
    if (!bin) { logLine('Tailscale 없음'); server.close(); stop('Tailscale 을 찾지 못했습니다 (https://tailscale.com/download). HTTPS 없이: SERVE_HTTPS 를 지우고 agb serve'); }
    try { tsInfo = await startTailscale([bin], port); } catch (e) {
      logLine(`Tailscale 실패: ${e.message}`); server.close();
      stop(`Tailscale HTTPS 를 켜지 못했습니다: ${e.message}\n  Tailscale 관리 화면(DNS)에서 MagicDNS 와 HTTPS Certificates 를 켰는지 확인하세요.`);
    }
    tsInfo.child.on('exit', () => { if (!closing) { logLine('Tailscale serve 가 끝남'); shutdown('tailscale 끝남'); } });
  }
  // 열쇠는 이 사용자만 읽게 (Windows 는 사용자 폴더 권한을 따른다)
  fs.writeFileSync(P.token, token + '\n', { mode: 0o600 });
  fs.writeFileSync(P.info, JSON.stringify({ pid: process.pid, port, version, https: wantHttps, startedAt: Date.now() }, null, 2) + '\n');
  logLine(`시작: 포트 ${port}${tsInfo ? ' · ' + tsInfo.url : ''} (pid ${process.pid})`);
  // 지난 세션: 살아 있는 지킴이에는 다시 붙고, 없으면(재부팅) 같은 대화로 다시 연다
  for (const m of previousSessions) {
    try {
      const got = await hs.attach(m.id);
      if (got && got.handle) { sessions.adopt(m, got); logLine(`세션 다시 붙음: ${m.engine} ${m.id}`); }
      else if (got && got.status === 'exited') { store.remove(m.id); hs.forget(m.id); }
      else if (m.kind === 'worker' || m.run === 'shell') { hs.forget(m.id); store.remove(m.id); }   // 작업자(기다리던 delegate.sh 도 없음)·셸은 다시 열지 않는다
      else { hs.forget(m.id); store.remove(m.id); sessions.restore(m); logLine(`세션 이어 엶: ${m.engine} ${m.id}${m.convId ? ' 대화 ' + m.convId : ' (가장 최근 대화)'}`); }
    } catch (e) { logLine(`세션 되살리기 실패 ${m.id}: ${e.message}`); }
    finally { restoring--; }
  }
  pushReady = true;
  process.on('SIGTERM', () => shutdown('SIGTERM')); process.on('SIGINT', () => shutdown('SIGINT')); process.on('SIGHUP', () => shutdown('SIGHUP'));
}

// ---- 실행 ----
// 기기 연결 해제: 서버가 돌면 서버에게 (서버는 기기 목록을 메모리에 들고 있어 파일만 고치면 되살아난다), 아니면 파일에서
async function revoke(name) {
  const d = await D.find(KIT);
  let ok;
  if (d) {
    const r = await D.request(d.port, 'POST', '/local/devices/revoke', { token: d.token, body: { name } });
    if (r.status !== 200 && r.status !== 404) stop(`연결 해제 실패: ${(r.json && r.json.error) || r.error || r.status}`, 1);
    ok = r.status === 200;
  } else ok = !!new Auth({ dir: STATE }).revoke(name);
  if (!ok) stop(`그런 기기가 없습니다: ${name}`, 2);
  console.log(`연결 해제: ${name} — 그 기기는 바로 끊기고, 다시 짝지어야 쓸 수 있습니다.`); process.exit(0);
}

(async () => {
  if (opt.cmd === 'revoke') return revoke(opt.name);
  if (opt.cmd === 'autostart') return autostart(argv[argv.indexOf('autostart') + 1] || 'status');
  if (opt.daemon) return runDaemon();
  if (opt.cmd === 'status') {
    const d = await D.find(KIT);
    if (!d) { say('agb serve 가 꺼져 있습니다. 켜기: agb serve'); process.exit(1); }
    await printStatus(d); process.exit(0);
  }
  if (opt.cmd === 'stop') {
    const d = await D.find(KIT);
    if (!d) { say('agb serve 가 꺼져 있습니다.'); process.exit(1); }
    return stopDaemon(d);
  }
  // agb serve / agb serve pair / --setup: 사람이 보는 터미널에서
  needTty();
  await ensureDeps();
  if (opt.setup) { say('준비 끝. 이제 agb serve 로 시작하세요.'); process.exit(0); }
  let d = await D.find(KIT);
  if (d && wantHttps && !d.status.https) say('⚠ 서버가 HTTPS 없이 돌고 있습니다. HTTPS 로 바꾸려면 agb serve stop 뒤 agb serve --https');
  if (!d) {
    say('agb serve 를 뒤에서 띄웁니다 …');
    d = await D.start(KIT, [...(opt.port ? ['--port', String(port)] : []), ...(opt.https ? ['--https'] : [])]);
    if (!d) {
      let tail = ''; try { tail = fs.readFileSync(P.log, 'utf8').trim().split('\n').slice(-5).join('\n'); } catch (_) {}
      stop(`agb serve 를 띄우지 못했습니다. 기록: ${P.log}\n${tail}`);
    }
  }
  say('');
  await printStatus(d);
  if (!d.status.url) say('  밖에서는 VPN(WireGuard·Tailscale)을 켠 기기로 위 주소에 접속하세요. 처음 열면 Windows 방화벽 허용 창이 뜰 수 있습니다 (개인 네트워크만 허용).');
  await pairLoop(d);
})().catch((e) => stop(`agb serve 오류: ${e.message}`));
