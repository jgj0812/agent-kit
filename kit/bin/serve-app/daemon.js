'use strict';
// 뒤에서 도는 ak serve(데몬)와 이야기하는 도구. serve.js(시작·상태·끝내기·기기 허락)와 serve-attach.js(터미널 창)가 쓴다.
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

// 데몬을 뒤에서 띄우고(창 없이) 준비될 때까지 기다린다
async function start(kit, extraArgs = [], waitMs = 15000) {
  const p = paths(kit);
  fs.mkdirSync(p.state, { recursive: true });
  const fd = fs.openSync(p.log, 'a');
  const child = cp.spawn(process.execPath, [p.script, '--daemon', ...extraArgs], {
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
const DROP_VARS = [...AGENT_VARS, 'HERDR_PANE_ID', 'HERDR_ENV', 'HC_TERMINAL_ID', 'CLAUDE_CODE_ENTRYPOINT'];
function cleanEnv(env) { const x = { ...env }; for (const v of DROP_VARS) delete x[v]; return x; }
function agentVars(env = process.env) { return AGENT_VARS.filter((v) => env[v]); }

module.exports = { paths, request, find, start, readJson, readToken, cleanEnv, agentVars, AGENT_VARS, DROP_VARS };
