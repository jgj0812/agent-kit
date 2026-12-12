#!/usr/bin/env node
// Claude Code 플러그인 UserPromptExpansion 훅 — 사용자가 직접 "/ak:approve <id>" (또는 "/approve"·"/agent-kit:approve") 를 입력했을 때만 승인 토큰을 만든다.
// "/ak:push"·"/ak:merge [방식]" 도 같은 방식 → <메인 체크아웃>/.agents/approvals/<push|merge>/main.
// 프로젝트 .claude/settings.json 의 record-approval.sh 와 같은 역할로, 아직 /upgrade-project 를 돌리지 않은 기존 프로젝트에서도 /ak:* 승인이 바로 동작하게 한다.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
let buf = '';
const done = () => process.exit(0);
process.stdin.on('data', (d) => (buf += d));
process.stdin.on('end', () => { try { main(); } catch (_) {} done(); });
setTimeout(done, 5000).unref();

function main() {
  const h = JSON.parse(buf.replace(/^\uFEFF/, '') || '{}');
  if (h.expansion_type !== 'slash_command') return;
  const rawName = String(h.command_name || '');
  const cmd = rawName.includes(':') ? rawName.slice(rawName.lastIndexOf(':') + 1) : rawName;
  if (!['approve', 'push', 'merge'].includes(cmd)) return;
  const args = String(h.command_args || '');
  const firstArg = args.trim().split(/\s+/)[0] || '';
  const id = cmd === 'approve' ? firstArg : 'main';
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id) || id === '.' || id === '..') return;
  const cwd = process.env.CLAUDE_PROJECT_DIR || h.cwd || process.cwd();
  let root;
  try {
    const common = execFileSync('git', ['-C', cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
      windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    root = path.dirname(common);
  } catch (_) { return; }
  if (!fs.existsSync(path.join(root, '.agents'))) return;
  const dir = path.join(root, '.agents', 'approvals', ...(cmd === 'approve' ? [] : [cmd]));
  fs.mkdirSync(dir, { recursive: true });
  const at = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
  fs.writeFileSync(path.join(dir, id), [
    'approved-by=user', `cmd=${cmd}`, `at=${stamp}`, `args=${args.trim()}`, '',
  ].join('\n'));
}
