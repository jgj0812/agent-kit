#!/usr/bin/env node
// Antigravity(agy) PreInvocation 훅 — 사용자가 직접 "/ak:approve <id>" (또는 "$approve <id>"·"/approve <id>") 를 입력했을 때만 승인 토큰을 만든다.
// "/ak:push"·"/ak:merge [방식]" 도 같은 방식 (대상은 늘 main — 뒤의 낱말은 옵션으로 args 에만 남긴다).
// Claude Code 의 record-approval.sh, Codex 의 codex-approve-hook.js 와 같은 역할. 토큰: <메인 체크아웃>/.agents/approvals/<id>
// (push·merge 는 .agents/approvals/<push|merge>/<대상>)
// 등록: ~/.gemini/config/hooks.json 의 "agent-kit" 훅 (conductor-setup.js agy 가 넣는다)
//
// agy 의 PreInvocation 은 모델을 부를 때마다 실행된다 → 턴의 첫 호출(invocationNum 0)에서만 본다.
// 서브에이전트(conversationId ≠ rootConversationId)의 "사용자 입력"은 부모 에이전트가 쓴 글이므로 무시한다.
// 토큰에 이 대화의 세션 기록(transcriptPath)을 남기고, 커밋 훅(pre-commit → approval-verify.js)이
// 그 기록에 실제 사용자 입력(source USER_EXPLICIT)이 있는지 대조한다 (에이전트가 토큰 파일을 직접 만들어도 거부됨).
// agy 의 훅 출력은 엄격한 JSON 이어야 한다 → 항상 "{}" 를 내고 종료코드 0 (실패해도 agy 동작을 막지 않는다).
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
let buf = '';
const done = () => { try { process.stdout.write('{}'); } catch (e) {} process.exit(0); };
process.stdin.on('data', (d) => (buf += d));
process.stdin.on('end', () => { try { main(); } catch (e) {} done(); });
setTimeout(done, 5000).unref();

function main() {
  const h = JSON.parse(buf.replace(/^﻿/, '') || '{}');
  if (h.hookEventName && h.hookEventName !== 'PreInvocation') return;
  if (Number(h.invocationNum || 0) !== 0) return;
  if (h.rootConversationId && h.conversationId && h.rootConversationId !== h.conversationId) return;
  const prompt = String(h.lastUserInput || '');
  // 첫 줄에서만 인정 (붙여 넣은 긴 글 중간의 "/ak:approve"·"/approve" 는 무시)
  const first = prompt.trimStart().split(/\r?\n/)[0].trim();
  const m = first.match(/^(?:[/$]ak:|[/$])(approve|push|merge)(?:$|\s+(?:(\S+)(.*))?)$/);
  if (!m) return;
  const cmd = m[1];
  if (cmd === 'approve' && !m[2]) return;
  const id = cmd === 'approve' ? m[2] : 'main';
  if (!/^[A-Za-z0-9._-]+$/.test(id) || id === '.' || id === '..') return;
  const cwd = h.cwd || (h.workspacePaths || [])[0] || process.cwd();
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
    'approved-by=user', 'engine=agy', `cmd=${cmd}`, `at=${stamp}`, `args=${((m[2] || '') + (m[3] || '')).trim()}`,
    `session=${h.conversationId || ''}`, `transcript=${h.transcriptPath || ''}`, '',
  ].join('\n'));
}
