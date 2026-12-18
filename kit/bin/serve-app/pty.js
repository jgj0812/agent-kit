'use strict';
// 터미널(PTY)을 만드는 유일한 곳. 세션 관리(sessions.js)는 여기서 돌려주는 모양만 안다:
//   { pid, write(글), resize(열, 줄), kill(), onData(cb), onExit(cb({exitCode})), detach() }
// 나중에 다른 구현(예: Rust portable-pty 도우미)으로 바꿀 때 이 파일만 바꾼다.
// Windows 는 ConPTY(node-pty 기본값). node-pty 의 useConptyDll 은 실험 기능이라 쓰지 않는다.
//
// 두 가지:
//   nodePtySpawner : 이 프로세스 안에서 바로 만든다 (서버가 끝나면 터미널도 끝남 — 시험용)
//   hostSpawner    : 세션마다 지킴이(host.js)를 따로 띄워 그 안에서 만든다 → 서버를 다시 켜도 엔진이 계속 돈다
const fs = require('fs'), path = require('path'), net = require('net'), cp = require('child_process');

function nodePtySpawner(nodePty) {
  return function startPty(file, args, { cwd, env, cols = 100, rows = 30 }) {
    // windowsHide: node-pty 는 이 옵션을 쓰지 않지만(ConPTY 는 창을 띄우지 않음) 창 검사(no-window-check)를 위해 적어 둔다
    const p = nodePty.spawn(file, args, { name: 'xterm-256color', cols, rows, cwd, env, windowsHide: true });
    let dead = false;
    const exitCbs = [];
    p.onExit((e) => { dead = true; for (const cb of exitCbs) cb({ exitCode: e && e.exitCode }); });
    return {
      pid: p.pid,
      write(d) { if (!dead) p.write(d); },
      // 끝난 터미널의 크기를 바꾸면 node-pty 가 예외를 던진다 (Windows)
      resize(c, r) { if (!dead) { try { p.resize(c, r); } catch (_) {} } },
      kill() { if (!dead) { try { p.kill(); } catch (_) {} } },
      onData(cb) { p.onData(cb); },
      onExit(cb) { exitCbs.push(cb); },
      detach() {},
    };
  };
}

// 지킴이에 붙은 터미널. 연결 전에 들어온 입력은 모았다가 붙으면 보낸다.
// 연결이 끊기면(지킴이가 죽음) 끝난 것으로 본다 — 서버가 일부러 뗀 경우(detach)는 빼고.
function hostHandle() {
  const dataCbs = [], exitCbs = [];
  let sock = null, pending = [], ended = false, detached = false, buf = '';
  const h = {
    pid: null,
    write(d) { h._send({ t: 'in', d: String(d) }); },
    resize(cols, rows) { h._send({ t: 'size', cols, rows }); },
    kill() { if (sock) h._send({ t: 'kill' }); else h._end(null); },
    onData(cb) { dataCbs.push(cb); },
    onExit(cb) { exitCbs.push(cb); },
    detach() { detached = true; if (sock) { try { sock.end(); } catch (_) {} } },
    _send(m) { if (ended || detached) return; const line = JSON.stringify(m) + '\n'; if (sock) sock.write(line); else pending.push(line); },
    _end(code) { if (ended || detached) return; ended = true; for (const cb of exitCbs) cb({ exitCode: code }); },
    // port·token 으로 붙는다 → Promise(첫 화면 { status, exitCode })
    _connect(port, token, timeout = 5000) {
      return new Promise((resolve, reject) => {
        const s = net.connect(port, '127.0.0.1');
        s.setEncoding('utf8');
        let first = true;
        const t = setTimeout(() => { s.destroy(); reject(new Error('지킴이가 답하지 않습니다')); }, timeout);
        s.on('connect', () => s.write(JSON.stringify({ t: 'hello', token }) + '\n'));
        s.on('data', (chunk) => {
          buf += chunk; let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i); buf = buf.slice(i + 1);
            let m; try { m = JSON.parse(line); } catch (_) { continue; }
            if (m.t === 'buf' && first) {
              first = false; clearTimeout(t); sock = s; h.pid = m.ptyPid || h.pid;
              for (const l of pending) s.write(l); pending = [];
              // 그동안의 화면: 이미 듣는 쪽이 있으면(새로 띄운 경우) 바로 넘기고, 아니면(다시 붙는 경우) 돌려준다
              if (m.d && dataCbs.length) for (const cb of dataCbs) cb(m.d);
              resolve({ status: m.status, exitCode: m.exitCode, buffer: dataCbs.length ? '' : (m.d || '') });
              if (m.status === 'exited') h._end(m.exitCode);
            } else if (m.t === 'out') { for (const cb of dataCbs) cb(m.d); }
            else if (m.t === 'exit') h._end(m.code);
          }
        });
        s.on('error', (e) => { if (first) { clearTimeout(t); reject(e); } });
        s.on('close', () => { if (first) { clearTimeout(t); reject(new Error('지킴이가 연결을 끊었습니다')); } else h._end(null); });
      });
    },
  };
  return h;
}

// opts: { stateDir, ptyModule(node-pty 경로), node(실행 파일), bufferChars, log }
function hostSpawner(opts) {
  const hostScript = path.join(__dirname, 'host.js');
  const recOf = (id) => { try { return JSON.parse(fs.readFileSync(path.join(opts.stateDir, 'sessions', `${id}.host.json`), 'utf8')); } catch (_) { return null; } };

  // 새 지킴이를 띄우고 붙는다 (startPty 와 같은 모양, 바로 돌려주고 뒤에서 붙음)
  function startPty(file, args, { cwd, env, cols = 100, rows = 30, id }) {
    const h = hostHandle();
    const child = cp.spawn(opts.node || process.execPath, [hostScript], {
      detached: true, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], cwd: cwd || undefined });
    child.on('error', (e) => { opts.log && opts.log(`지킴이 시작 실패: ${e.message}`); h._end(-1); });
    child.once('message', (m) => {
      if (!m || m.t !== 'ready') { opts.log && opts.log(`지킴이 시작 실패: ${(m && m.error) || '알 수 없음'}`); h._end(-1); return; }
      child.unref();
      h._connect(m.port, m.token).catch((e) => { opts.log && opts.log(`지킴이 연결 실패: ${e.message}`); h._end(-1); });
    });
    child.on('exit', (code) => { if (!h.pid && code) h._end(-1); });
    child.send({ t: 'spec', id, stateDir: opts.stateDir, ptyModule: opts.ptyModule, file, args, cwd, env, cols, rows, bufferChars: opts.bufferChars });
    return h;
  }

  // 이미 떠 있는 지킴이에 다시 붙는다 → Promise({ handle, status, exitCode, buffer(그동안의 화면) } | null)
  async function attach(id) {
    const rec = recOf(id);
    if (!rec || !rec.port || !rec.token) return null;
    if (rec.status === 'exited') return { handle: null, status: 'exited', exitCode: rec.exitCode };
    const h = hostHandle();
    try { const r = await h._connect(rec.port, rec.token, 3000); return { handle: h, status: r.status, exitCode: r.exitCode, buffer: r.buffer }; } catch (_) { return null; }
  }

  function forget(id) { for (const f of [`${id}.host.json`, `${id}.host.json.tmp`]) { try { fs.rmSync(path.join(opts.stateDir, 'sessions', f), { force: true }); } catch (_) {} } }

  return { startPty, attach, forget, record: recOf };
}

module.exports = { nodePtySpawner, hostSpawner, hostHandle };
