'use strict';
// 뒤에서 도는 agb serve(데몬)와 이야기하는 도구. serve.js(시작·상태·끝내기·기기 허락)와 serve-attach.js(터미널 창)가 쓴다.
//   state/serve/daemon.json   { pid, port, version, https, startedAt }
//   state/serve/local.token   이 PC 의 터미널 창이 쓰는 열쇠 (데몬을 켤 때마다 새로 만듦)
// /local/* 요청은 루프백 + 열쇠 머리말(x-ak-local)이 있어야 한다. 브라우저는 이 머리말을 다른 사이트에서 붙일 수 없다.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');

function paths(kit) {
  const state = path.join(kit, 'state', 'serve');
  return { kit, state, info: path.join(state, 'daemon.json'), token: path.join(state, 'local.token'), log: path.join(state, 'daemon.log'),
    cache: path.join(kit, 'cache', 'serve'), script: path.join(kit, 'bin', 'serve.js') };
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const readToken = (p) => { try { return fs.readFileSync(p.token, 'utf8').trim(); } catch (_) { return ''; } };

function request(port, method, url, { token, body, timeout = 4000 } = {}) {
  return new Promise((resolve) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port, method, path: url, timeout,
      headers: { Host: `127.0.0.1:${port}`, ...(token ? { 'x-ak-local': token } : {}), ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) } }, (res) => {
      let d = ''; res.setEncoding('utf8'); res.on('data', (c) => (d += c));
      res.on('end', () => { let json = null; try { json = JSON.parse(d); } catch (_) {} resolve({ status: res.statusCode, json }); });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve({ status: 0, error: e.code || e.message }));
    if (data) req.write(data);
    req.end();
  });
}

// 데몬이 살아 있으면 { port, token, info, status }
async function find(kit) {
  const p = paths(kit);
  const info = readJson(p.info); const token = readToken(p);
  if (!info || !info.port || !token) return null;
  const r = await request(info.port, 'GET', '/local/status', { token, timeout: 2000 });
  if (r.status !== 200 || !r.json) return null;
  return { port: info.port, token, info, status: r.json };
}

// 서버 자체는 먼저 뜨지만, 세션을 확인하는 동안에는 목록이 아직 완성되지 않았다.
async function waitForRestore(d) {
  while (d.status.restoring > 0) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const result = await request(d.port, 'GET', '/local/status', { token: d.token, timeout: 2000 });
    if (result.status !== 200 || !result.json) throw new Error('세션을 확인하는 중 서버 연결이 끊겼습니다.');
    d = { ...d, status: result.json };
  }
  return d;
}

// 오래 살아 있을 node 경로. fnm 의 fnm_multishells\<번호>\node.exe 는 터미널 창마다 잠깐 생기는 링크라
// 그 창을 닫거나 재부팅하면 사라진다 → fnm 기본 버전 링크(aliases\default)나 실제 설치 경로로 바꾼다.
function stableNode(exe = process.execPath, env = process.env) {
  if (!/[\\/]fnm_multishells[\\/]/i.test(exe)) return exe;
  const roots = [env.FNM_DIR, env.APPDATA && path.join(env.APPDATA, 'fnm'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'fnm')].filter(Boolean);
  for (const r of roots) { const d = path.join(r, 'aliases', 'default', path.basename(exe)); if (fs.existsSync(d)) return d; }
  try { return fs.realpathSync(exe); } catch (_) { return exe; }
}

// 데몬을 뒤에서 띄우고(창 없이) 준비될 때까지 기다린다
async function start(kit, extraArgs = [], waitMs = 15000) {
  const p = paths(kit);
  fs.mkdirSync(p.state, { recursive: true });
  const fd = fs.openSync(p.log, 'a');
  const child = cp.spawn(stableNode(), [p.script, '--daemon', ...extraArgs], {
    detached: true, windowsHide: true, stdio: ['ignore', fd, fd], cwd: os.homedir(), env: cleanEnv(process.env) });
  child.unref(); fs.closeSync(fd);
  const t0 = Date.now();
  let exited = null; child.on('exit', (c) => { exited = c; });
  while (Date.now() - t0 < waitMs) {
    await new Promise((r) => setTimeout(r, 300));
    const d = await find(kit); if (d) return d;
    if (exited !== null && exited !== 0) break;
  }
  return null;
}

// 데몬에 물려주지 않는 값 (지휘자·Herdr 세션 정보)
const AGENT_VARS = ['AK_CONDUCTOR', 'AK_ENGINE', 'AK_SERVE_SESSION', 'CLAUDECODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED', 'ANTIGRAVITY_AGENT'];
const DROP_VARS = [...AGENT_VARS, 'AK_SERVE_SPAWN', 'AK_SERVE_WORKER', 'HERDR_PANE_ID', 'HERDR_ENV', 'HC_TERMINAL_ID', 'CLAUDE_CODE_ENTRYPOINT'];
function cleanEnv(env) { const x = { ...env }; for (const v of DROP_VARS) delete x[v]; return x; }
function agentVars(env = process.env) { return AGENT_VARS.filter((v) => env[v]); }

// 창 떼기 키(Ctrl+]) 찾기. Windows 의 ConPTY 는 바깥 터미널에 Win32 키 입력 모드(ESC[?9001h)를 켜 달라고 하므로
// 키가 0x1d 대신 ESC[Vk;Sc;Uc;Kd;Cs;Rc_ 모양으로 올 수 있다 (Vk 221 = ']' 키, Uc 29 = 0x1d, Kd 1 = 누름, Cs 의 4·8 = Ctrl).
// 돌려줌: 떼기 키 앞까지의 입력 (없으면 null)
// Claude Code 처럼 kitty 키보드 방식(CSI > … u)을 켜는 엔진 아래에서는 ESC[93;5u 로 온다 (93 = ']', 수식키값-1 의 4 = Ctrl, :3 = 뗌).
const W32_KEY = /\x1b\[(\d*);(\d*);(\d*);(\d*);(\d*);(\d*)_/g;
const KITTY_KEY = /\x1b\[93(?::\d*)*;(\d+)(?::(\d+))?u/g;
function findDetach(s) {
  const plain = s.indexOf('\x1d');
  let w = -1;
  for (const m of s.matchAll(W32_KEY)) {
    const vk = +m[1], uc = +m[3], down = m[4] === '1', cs = +m[5] || 0;
    if (down && (uc === 29 || (vk === 221 && (cs & 0x0c)))) { w = m.index; break; }
  }
  for (const m of s.matchAll(KITTY_KEY)) {
    if (((+m[1] - 1) & 4) && (!m[2] || m[2] === '1')) { if (w < 0 || m.index < w) w = m.index; break; }
  }
  const i = plain < 0 ? w : w < 0 ? plain : Math.min(plain, w);
  return i < 0 ? null : s.slice(0, i);
}

// 알림을 하루 한 번만: 마지막으로 알린 때를 state/serve/hint-<이름> 에 남긴다. 알릴 차례면 true.
function hintDue(kit, name, now = Date.now(), everyMs = 24 * 3600 * 1000) {
  const f = path.join(paths(kit).state, `hint-${name}`);
  try { if (now - fs.statSync(f).mtimeMs < everyMs) return false; } catch (_) {}
  try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); const t = new Date(now); fs.utimesSync(f, t, t); } catch (_) {}
  return true;
}

module.exports = { stableNode, hintDue, findDetach, paths, request, find, waitForRestore, start, readJson, readToken, cleanEnv, agentVars, AGENT_VARS, DROP_VARS };
