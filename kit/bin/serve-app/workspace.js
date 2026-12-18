'use strict';
// AI공방 작업 공간 = 프로젝트 뿌리 폴더. git 저장소면 메인 체크아웃(worktree 에서 연 칸도 같은 곳으로), 아니면 그 폴더.
//   workspaceOf(cwd)  → 'C:/Users/me/proj' 처럼 / 로 쓴 절대 경로
//   wsKey(ws)         → 비교용 (Windows 는 대소문자 무시)
//   wsNames(list)     → ws → 화면 이름 (폴더 이름, 같은 이름이 둘 이상이면 "부모/폴더")
const path = require('path'), cp = require('child_process');

const norm = (p) => path.resolve(String(p)).replace(/\\/g, '/');
const wsKey = (ws, platform = process.platform) => (platform === 'win32' ? norm(ws).toLowerCase() : norm(ws));

const cache = new Map();
function workspaceOf(cwd, { git = 'git', exec = cp.execFileSync } = {}) {
  const dir = norm(cwd);
  if (cache.has(dir)) return cache.get(dir);
  let ws = dir;
  try {
    const common = String(exec(git, ['-C', dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000, windowsHide: true })).trim();
    // 메인 체크아웃의 .git → 그 부모. bare 저장소 등 .git 이 아니면 그 폴더 그대로
    if (common && path.basename(common) === '.git') ws = norm(path.dirname(common));
  } catch (_) { /* git 저장소가 아님·git 없음 */ }
  if (cache.size > 500) cache.clear();
  cache.set(dir, ws);
  return ws;
}

function wsNames(list) {
  const by = new Map();
  for (const ws of list) { if (!ws) continue; const b = path.posix.basename(ws) || ws; if (!by.has(b)) by.set(b, new Set()); by.get(b).add(wsKey(ws)); }
  const out = new Map();
  for (const ws of list) {
    if (!ws) continue;
    const b = path.posix.basename(ws) || ws;
    out.set(ws, by.get(b).size > 1 ? `${path.posix.basename(path.posix.dirname(ws))}/${b}` : b);
  }
  return out;
}

module.exports = { workspaceOf, wsKey, wsNames, norm };
