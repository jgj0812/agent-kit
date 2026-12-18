'use strict';
// agb serve --https: Tailscale Serve 로 https://<PC>.<tailnet>.ts.net → http://127.0.0.1:<포트> 를 잇는다.
// 포그라운드 모드(--bg 없이)로 자식 프로세스를 띄운다 → agb serve 가 끝나 이 자식이 끝나면 Tailscale 도 공유를 멈춘다.
const fs = require('fs'), path = require('path'), cp = require('child_process');

function findTailscale(env = process.env) {
  const names = process.platform === 'win32' ? ['tailscale.exe'] : ['tailscale'];
  for (const raw of String(env.PATH || '').split(path.delimiter)) {
    const dir = raw.trim().replace(/^"(.*)"$/, '$1'); if (!dir) continue;
    for (const n of names) { const f = path.join(dir, n); try { if (fs.statSync(f).isFile()) return f; } catch (_) {} }
  }
  const c = [env.ProgramFiles && path.join(env.ProgramFiles, 'Tailscale', 'tailscale.exe'), '/usr/bin/tailscale', '/usr/local/bin/tailscale',
    '/Applications/Tailscale.app/Contents/MacOS/Tailscale'];
  for (const f of c) { try { if (f && fs.statSync(f).isFile()) return f; } catch (_) {} }
  return null;
}

// cmd: [실행 파일, ...앞 인자] (시험에서는 [node, 가짜.js]) → { child, url }
function startTailscale(cmd, localPort, timeoutMs = 20000) {
  const [file, ...pre] = Array.isArray(cmd) ? cmd : [cmd];
  return new Promise((resolve, reject) => {
    const child = cp.spawn(file, [...pre, 'serve', '--https=443', '--yes', `http://127.0.0.1:${localPort}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', done = false;
    const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); fn(v); } };
    const onData = (d) => {
      if (done) return;   // 주소를 받은 뒤에도 출력은 계속 읽어 버린다 (파이프가 막히지 않게)
      out = (out + String(d)).slice(-8000);
      const m = out.match(/https:\/\/[A-Za-z0-9.-]+\.ts\.net\b/);
      if (m) finish(resolve, { child, url: m[0] });
    };
    child.stdout.on('data', onData); child.stderr.on('data', onData);
    child.on('error', (e) => finish(reject, e));
    child.on('exit', (code) => finish(reject, new Error(`tailscale serve 가 끝남 (종료코드 ${code})\n${out.trim()}`)));
    const timer = setTimeout(() => { try { child.kill(); } catch (_) {} finish(reject, new Error(`tailscale serve 가 주소를 알려 주지 않습니다\n${out.trim()}`)); }, timeoutMs);
  });
}

module.exports = { findTailscale, startTailscale };
