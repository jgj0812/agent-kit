'use strict';
// 세션 지킴이 — 세션 하나의 터미널(PTY)과 화면 기록을 쥐고 있는 작은 프로세스.
// agb serve(서버)가 꺼지거나 새 버전으로 다시 떠도 이 프로세스는 살아 있어 엔진이 하던 일을 계속한다 (tmux 의 서버 쪽과 같은 역할).
//
// 시작: 서버가 detached + IPC 로 띄우고 설정을 IPC 로 한 번 보낸다 (환경변수를 디스크에 쓰지 않으려고)
//   { id, stateDir, ptyModule, file, args, cwd, env, cols, rows, bufferChars }
//   → 준비되면 IPC 로 { t:'ready', port, token, pid } 를 보내고 IPC 를 끊는다.
// 연결: 127.0.0.1:<port> TCP, 줄마다 JSON. 첫 줄은 { t:'hello', token }. 연결은 하나만 (새로 붙으면 이전 것을 끊는다).
//   받음: in{d}, size{cols,rows}, kill{}
//   보냄: buf{d,status,exitCode} (붙자마자 그동안의 화면), out{d}, exit{code}
// 기록: <stateDir>/sessions/<id>.host.json { id, pid, ptyPid, port, token, status, exitCode, startedAt, protocol }
//   엔진이 끝나면 status 를 exited 로 적고 잠시 뒤 끝난다 (서버가 없을 때 끝나도 서버가 나중에 알 수 있게).
const fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto');
const { Ring } = require('./sessions.js');

const PROTOCOL = 1;

process.on('message', (spec) => {
  if (!spec || spec.t !== 'spec') return;
  process.removeAllListeners('message');
  try { run(spec); } catch (e) {
    try { process.send({ t: 'error', error: e.message }); } catch (_) {}
    process.exit(1);
  }
});
// 설정을 못 받으면 끝낸다
setTimeout(() => { if (!started) process.exit(1); }, 15000).unref();
let started = false;

function run(spec) {
  started = true;
  const dir = path.join(spec.stateDir, 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const recFile = path.join(dir, `${spec.id}.host.json`);
  const token = crypto.randomBytes(24).toString('base64url');
  const ring = new Ring(spec.bufferChars || 2 * 1024 * 1024);
  const rec = { id: spec.id, pid: process.pid, ptyPid: null, port: 0, token, status: 'running', exitCode: null, startedAt: Date.now(), protocol: PROTOCOL };
  const save = () => { const tmp = recFile + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(rec) + '\n', { mode: 0o600 }); fs.renameSync(tmp, recFile); };

  const nodePty = require(spec.ptyModule);
  // windowsHide: node-pty 는 쓰지 않지만 창 검사(no-window-check)를 위해 적어 둔다
  const pty = nodePty.spawn(spec.file, spec.args, { name: 'xterm-256color', cols: spec.cols || 100, rows: spec.rows || 30, cwd: spec.cwd, env: spec.env, windowsHide: true });
  rec.ptyPid = pty.pid;
  let dead = false, client = null;
  const send = (m) => { if (client && !client.destroyed) client.write(JSON.stringify(m) + '\n'); };

  pty.onData((d) => { d = String(d); ring.push(d); send({ t: 'out', d }); });
  pty.onExit((e) => {
    dead = true;
    rec.status = 'exited'; rec.exitCode = e && typeof e.exitCode === 'number' ? e.exitCode : null;
    try { save(); } catch (_) {}
    send({ t: 'exit', code: rec.exitCode });
    setTimeout(() => process.exit(0), 500);
  });

  const server = net.createServer((sock) => {
    sock.setEncoding('utf8');
    let buf = '', authed = false;
    const t = setTimeout(() => { if (!authed) sock.destroy(); }, 5000);
    sock.on('data', (chunk) => {
      buf += chunk;
      if (buf.length > 4 * 1024 * 1024) { sock.destroy(); return; }
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m; try { m = JSON.parse(line); } catch (_) { continue; }
        if (!authed) {
          const x = Buffer.from(String(m.token || '')), y = Buffer.from(token);
          if (m.t !== 'hello' || x.length !== y.length || !crypto.timingSafeEqual(x, y)) { sock.destroy(); return; }
          authed = true; clearTimeout(t);
          if (client && client !== sock) { try { client.destroy(); } catch (_) {} }
          client = sock;
          send({ t: 'buf', d: ring.text(), status: rec.status, exitCode: rec.exitCode, ptyPid: rec.ptyPid });
          continue;
        }
        if (m.t === 'in' && typeof m.d === 'string' && !dead) pty.write(m.d);
        else if (m.t === 'size' && !dead) { try { pty.resize(clamp(m.cols, 10, 500), clamp(m.rows, 4, 300)); } catch (_) {} }
        else if (m.t === 'kill' && !dead) { try { pty.kill(); } catch (_) {} }
      }
    });
    sock.on('error', () => {});
    sock.on('close', () => { if (client === sock) client = null; });
  });
  server.listen(0, '127.0.0.1', () => {
    rec.port = server.address().port;
    save();
    try { process.send({ t: 'ready', port: rec.port, token, pid: process.pid, ptyPid: rec.ptyPid }); } catch (_) {}
    try { process.disconnect(); } catch (_) {}
  });
}

function clamp(n, lo, hi) { n = Math.floor(Number(n) || 0); return Math.max(lo, Math.min(hi, n)); }
