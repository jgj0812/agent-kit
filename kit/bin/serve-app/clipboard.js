// 칸 나누기 화면의 클립보드 — 끌어서 고른 글자 복사, 오른쪽 클릭 붙여넣기
//   복사: 이 PC 클립보드(Windows PowerShell·pbcopy·wl-copy·xclip) → 안 되면(원격 접속 등) 터미널 신호 OSC 52
//   읽기: 이 PC 클립보드. 원격 접속(SSH)에서는 읽지 않는다 (상대 PC 클립보드가 아니라서) → 거부(Ctrl+V 안내)
// 글자는 base64 로 주고받아 PowerShell 5.1 의 콘솔 인코딩(한글 깨짐)을 피한다.
'use strict';
const cp = require('child_process');

const remote = (env = process.env) => !!(env.SSH_CONNECTION || env.SSH_TTY || env.SSH_CLIENT);
const PS = ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command']];
const PS_SET = "$b=[Console]::In.ReadToEnd().Trim(); Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)))";
const PS_GET = "$c=Get-Clipboard -Raw; if ($c) { [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($c))) }";

function osc52(text) { return `\x1b]52;c;${Buffer.from(text, 'utf8').toString('base64')}\x07`; }

function run(cmd, args, input, timeout = 4000) {
  return new Promise((resolve, reject) => {
    let out = '', done = false;
    let ch;
    try { ch = cp.spawn(cmd, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); } catch (e) { reject(e); return; }
    const t = setTimeout(() => { if (!done) { done = true; try { ch.kill(); } catch (_) {} reject(new Error('timeout')); } }, timeout);
    t.unref?.();
    ch.on('error', (e) => { if (!done) { done = true; clearTimeout(t); reject(e); } });
    ch.stdout.on('data', (b) => { out += b; });
    ch.on('close', (code) => { if (done) return; done = true; clearTimeout(t); code === 0 ? resolve(out) : reject(new Error(`exit ${code}`)); });
    ch.stdin.on('error', () => {});
    ch.stdin.end(input == null ? '' : input);
  });
}

// 운영체제별 명령 [복사, 읽기]. 없으면 null
function tools(platform = process.platform, env = process.env) {
  if (platform === 'win32') return { set: (t) => run(PS[0], [...PS[1], PS_SET], Buffer.from(t, 'utf8').toString('base64')),
                                     get: () => run(PS[0], [...PS[1], PS_GET], '').then((b) => Buffer.from(b.trim(), 'base64').toString('utf8')) };
  if (platform === 'darwin') return { set: (t) => run('pbcopy', [], t), get: () => run('pbpaste', [], '') };
  if (env.WAYLAND_DISPLAY) return { set: (t) => run('wl-copy', [], t), get: () => run('wl-paste', ['-n'], '') };
  if (env.DISPLAY) return { set: (t) => run('xclip', ['-selection', 'clipboard'], t), get: () => run('xclip', ['-selection', 'clipboard', '-o'], '') };
  return null;
}

// write: 터미널에 쓰는 함수 (OSC 52 용). 돌려주는 값: 'os' | 'osc52'
function makeClipboard({ write, platform = process.platform, env = process.env, impl } = {}) {
  const far = remote(env);
  const t = impl !== undefined ? impl : (far ? null : tools(platform, env));
  const viaOsc = (text) => { if (Buffer.byteLength(text) <= 1e6) write(osc52(text)); return 'osc52'; };
  return {
    copy(text) {
      if (!text) return Promise.resolve(null);
      if (!t) return Promise.resolve(viaOsc(text));
      return t.set(text).then(() => 'os', () => viaOsc(text));
    },
    read() {
      if (!t) return Promise.reject(new Error(far ? '원격 접속' : '클립보드 도구 없음'));
      return t.get();
    },
  };
}

module.exports = { makeClipboard, osc52, remote };
