'use strict';
// AI공방 칸 셸 고르기 — "그 OS 에서 새 터미널을 열면 나오는 셸"
//   macOS·Linux: 로그인 셸 $SHELL -l (PATH·.zshrc 등 적용). 없으면 /bin/sh -l
//   Windows    : pwsh(PowerShell 7) → 없으면 powershell(5.1)
//   바꾸기     : agents.conf 의 SERVE_SHELL = 이름(pwsh·powershell·cmd·bash·zsh·fish …) 또는 실행 파일 경로, 뒤에 인자
//                (경로에 빈칸이 있으면 큰따옴표). Windows 의 bash 는 Git Bash (WSL 아님)
// shellCommand({ conf, platform, env, exists, gitbash }) → { file, args, name }  — 못 찾으면 Error
const fs = require('fs'), path = require('path');

function splitArgs(s) {
  const out = []; let cur = '', q = false, any = false;
  for (const ch of String(s)) {
    if (ch === '"') { q = !q; any = true; continue; }
    if (!q && /\s/.test(ch)) { if (any) { out.push(cur); cur = ''; any = false; } continue; }
    cur += ch; any = true;
  }
  if (any) out.push(cur);
  return out;
}

function which(name, { platform = process.platform, env = process.env, exists = fs.existsSync } = {}) {
  if (/[\\/]/.test(name)) return exists(name) ? name : null;
  const pk = Object.keys(env).find((k) => /^path$/i.test(k)) || 'PATH';
  const sep = platform === 'win32' ? ';' : ':';
  const exts = platform === 'win32' ? (/\.[a-z0-9]+$/i.test(name) ? [''] : String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)) : [''];
  for (const raw of String(env[pk] || '').split(sep)) {
    const d = raw.trim().replace(/^"(.*)"$/, '$1'); if (!d) continue;
    for (const e of exts) { const f = (platform === 'win32' ? path.win32 : path.posix).join(d, name + e); try { if (exists(f)) return f; } catch (_) {} }
  }
  return null;
}

const LOGIN = new Set(['bash', 'zsh', 'sh', 'fish', 'ksh', 'dash']);

function shellCommand({ conf = '', platform = process.platform, env = process.env, exists = fs.existsSync, gitbash = () => require('../gitbash')() } = {}) {
  const o = { platform, env, exists };
  const parts = splitArgs(conf);
  let [want, ...args] = parts;
  const given = parts.length > 1;
  let file = null;
  if (!want) {
    if (platform === 'win32') {
      file = which('pwsh', o) || which('powershell', o) || (env.SystemRoot ? path.win32.join(env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell.exe');
    } else {
      file = env.SHELL && exists(env.SHELL) ? env.SHELL : '/bin/sh';
    }
  } else if (platform === 'win32' && /^bash(\.exe)?$/i.test(want)) {
    file = gitbash();
  } else if (platform === 'win32' && /^cmd(\.exe)?$/i.test(want)) {
    file = which('cmd', o) || env.ComSpec || 'cmd.exe';
  } else {
    file = which(want, o);
    if (!file) throw Object.assign(new Error(`셸을 찾지 못했습니다: ${want} (agents.conf 의 SERVE_SHELL)`), { status: 400 });
  }
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const name = paths.basename(file).replace(/\.exe$/i, '').toLowerCase();
  if (!given) {
    if (name === 'pwsh' || name === 'powershell') args = ['-NoLogo'];
    else if (LOGIN.has(name)) args = ['-l'];
    else args = [];
  }
  return { file, args, name: name === 'powershell' ? 'powershell' : name };
}

module.exports = { shellCommand, which, splitArgs };
