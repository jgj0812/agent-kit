#!/usr/bin/env node
// Codex UserPromptSubmit 훅 — 사용자가 직접 "$ak:approve <id>" (또는 "$approve"·"/ak:approve"·"/approve") 를 입력했을 때만 승인 토큰을 만든다.
// "$ak:push"·"$ak:merge [방식]" 도 같은 방식 (대상은 늘 main — 뒤의 낱말은 옵션으로 args 에만 남긴다). Claude Code 의 record-approval.sh 와 같은 역할.
// 토큰: <메인 체크아웃>/.agents/approvals/<id>, push·merge 는 .agents/approvals/<push|merge>/<대상>
// 토큰에 이 Codex 세션 기록 경로를 남기고, 커밋 훅(pre-commit)이 그 기록에 실제 사용자 입력이 있는지 대조한다
// (에이전트가 토큰 파일을 직접 만들어도 세션 기록에 사용자 입력이 없으면 거부됨).
// 출력·실패로 Codex 동작을 막지 않는다 (항상 종료코드 0).
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
let buf = '';
process.stdin.on('data', (d) => (buf += d));
process.stdin.on('end', async () => {
  let h;
  try { h = JSON.parse(buf.replace(/^\uFEFF/, '') || '{}'); main(h); } catch (_) {}
  // 이미 열린 AI공방 칸도 사용자가 실제 입력한 훅의 대화 번호를 알 수 있다. 승인 토큰 처리와 별개다.
  if (process.env.AK_SERVE_SPAWN && h && (h.hook_event_name === 'UserPromptSubmit' || typeof h.prompt === 'string')) {
    try {
      const report = require('./serve-report'), convId = report.conversationId(h);
      if (convId) await report.postSelfState({ state: 'conversation', app: 'codex', convId }, 400);
    } catch (_) {}
  }
  process.exit(0);
});
setTimeout(() => process.exit(0), 5000).unref();

function main(h) {
  const prompt = String(h.prompt || '');
  // 첫 줄에서만 인정 (붙여 넣은 긴 글 중간의 "$ak:approve"·"$approve"·오탐 명령 "$pushfoo" 는 무시)
  const first = prompt.trimStart().split(/\r?\n/)[0].trim();
  const m = first.match(/^(?:[/$]ak:|[/$])(approve|push|merge)(?:$|\s+(?:(\S+)(.*))?)$/);
  if (!m) return;
  const cmd = m[1];
  if (cmd === 'approve' && !m[2]) return;
  const id = cmd === 'approve' ? m[2] : 'main';
  if (!/^[A-Za-z0-9._-]+$/.test(id) || id === '.' || id === '..') return;
  const cwd = h.cwd || process.cwd();
  let root;
  try {
    const common = execFileSync('git', ['-C', cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    root = path.dirname(common);
  } catch (e) { return; }
  if (!fs.existsSync(path.join(root, '.agents'))) return;
  const dir = path.join(root, '.agents', 'approvals', ...(cmd === 'approve' ? [] : [cmd]));
  fs.mkdirSync(dir, { recursive: true });
  const at = new Date(); const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
  fs.writeFileSync(path.join(dir, id), [
    'approved-by=user', 'engine=codex', `cmd=${cmd}`, `at=${stamp}`, `args=${((m[2] || '') + (m[3] || '')).trim()}`,
    `session=${h.session_id || ''}`, `turn=${h.turn_id || ''}`, `transcript=${h.transcript_path || ''}`, '',
  ].join('\n'));
}
