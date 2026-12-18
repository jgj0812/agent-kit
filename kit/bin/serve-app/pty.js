'use strict';
// 터미널(PTY)을 만드는 유일한 곳. 세션 관리(sessions.js)는 여기서 돌려주는 모양만 안다:
//   { pid, write(글), resize(열, 줄), kill(), onData(cb), onExit(cb({exitCode})) }
// 나중에 다른 구현(예: Rust portable-pty 도우미)으로 바꿀 때 이 파일만 바꾼다.
// Windows 는 ConPTY(node-pty 기본값). node-pty 의 useConptyDll 은 실험 기능이라 쓰지 않는다.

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
    };
  };
}

module.exports = { nodePtySpawner };
