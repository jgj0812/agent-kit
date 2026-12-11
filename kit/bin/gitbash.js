'use strict';
// Windows 에서 node 가 'bash' 를 부르면 WSL 의 bash.exe(System32)나 아무것도 못 찾을 수 있다 → Git Bash 를 직접 찾는다
const fs = require('fs'), path = require('path');
let cached;
module.exports = function bashPath() {
  if (cached) return cached;
  if (process.platform !== 'win32') return (cached = 'bash');
  const env = process.env;
  const cands = [env.AK_GIT_BASH, env.ProgramFiles && path.join(env.ProgramFiles, 'Git', 'bin', 'bash.exe'),
    env['ProgramFiles(x86)'] && path.join(env['ProgramFiles(x86)'], 'Git', 'bin', 'bash.exe'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'Git', 'bin', 'bash.exe')];
  for (const d of (env.PATH || '').split(path.delimiter)) {   // PATH 의 Git 폴더 (…\Git\cmd, …\Git\usr\bin 등)
    const m = d.match(/^(.*\\Git)\\(cmd|bin|usr\\bin|mingw64\\bin)\\?$/i); if (m) cands.push(path.join(m[1], 'bin', 'bash.exe'));
  }
  for (const c of cands) { try { if (c && fs.existsSync(c)) return (cached = c); } catch (_) {} }
  return (cached = 'bash');
};
