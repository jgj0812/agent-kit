#!/usr/bin/env node
// GitHub Copilot CLI userPromptSubmitted 훅 — 사용자가 직접 "/ak:approve <id>" (또는 "/approve"·"$ak:approve"·"$approve") 를 입력했을 때만 승인 토큰을 만든다.
// "/ak:push"·"/ak:merge [방식]" 도 같은 방식 (대상은 늘 main — 뒤의 낱말은 옵션으로 args 에만 남긴다).
// 토큰에 Copilot 세션 기록 경로(~/.copilot/session-state/<sessionId>/events.jsonl)를 남기고,
// 커밋 훅(pre-commit)·pre-push·github.sh 가 approval-verify.js 로 그 기록의 user.message 와 대조한다.
// 출력·실패로 Copilot 동작을 막지 않는다 (항상 종료코드 0).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
let buf = '';
process.stdin.on('data', (d) => (buf += d));
process.stdin.on('end', async () => {
  let h;
  try { h = JSON.parse(buf.replace(/^\uFEFF/, '') || '{}'); main(h); } catch (e) {}
  // 이미 열린 AI공방 칸(--continue 등)도 사용자가 실제 입력한 훅의 대화 번호를 알 수 있다. 승인 토큰 처리와 별개다.
  if (process.env.AK_SERVE_SPAWN && h && typeof h.prompt === 'string') {
    try {
      const report = require('./serve-report'), convId = report.conversationId(h);
      if (convId) await report.postSelfState({ state: 'conversation', app: 'copilot', convId }, 400);
    } catch (_) {}
  }
  process.exit(0);
});
setTimeout(() => process.exit(0), 5000).unref();

function main(h) {
  const prompt = String(h.prompt || '');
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
    const common = execFileSync('git', ['-C', cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
      { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    root = path.dirname(common);
  } catch (e) { return; }
  if (!fs.existsSync(path.join(root, '.agents'))) return;
  const sid = String(h.sessionId || h.session_id || '').trim();
  const copilotHome = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  let transcript = String(h.transcript_path || h.transcriptPath || '').trim();
  if (!transcript && sid && /^[A-Za-z0-9._-]+$/.test(sid) && sid !== '.' && sid !== '..') {
    const dirFile = path.join(copilotHome, 'session-state', sid, 'events.jsonl');
    const flatFile = path.join(copilotHome, 'session-state', `${sid}.jsonl`);
    transcript = fs.existsSync(dirFile) || !fs.existsSync(flatFile) ? dirFile : flatFile;
  }
  const dir = path.join(root, '.agents', 'approvals', ...(cmd === 'approve' ? [] : [cmd]));
  fs.mkdirSync(dir, { recursive: true });
  const at = new Date(); const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`;
  fs.writeFileSync(path.join(dir, id), [
    'approved-by=user', 'engine=copilot', `cmd=${cmd}`, `at=${stamp}`, `args=${((m[2] || '') + (m[3] || '')).trim()}`,
    `session=${sid}`, `transcript=${transcript}`, '',
  ].join('\n'));
}
