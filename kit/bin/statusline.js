#!/usr/bin/env node
// Claude Code · Antigravity(agy) · GitHub Copilot 공용 상태줄: stdin JSON 을 받아 한 줄 ANSI 로 출력한다.
//   statusline.js [--engine claude|agy|copilot]
//   출력 예: Opus 5.5 · ctx 22% │ Claude 5h 34% · 7d 12% │ Codex 5h 39% · 7d 15% │ Agy 5h 3% · 7d 8%
//   agy 예:  Gemini 4 Neon · ctx 14% │ Agy 5h 2% · 7d 6% │ Claude 5h 34% · 7d 12% │ Codex 5h 39% · 7d 15%
//   copilot: ak copilot(AK_CONDUCTOR=copilot) 세션에서만 출력, 일반 copilot 및 off 상태에서는 빈 출력으로 종료
'use strict';
const fs = require('fs'), path = require('path');
const { buildStatusData, getKit, levelOf } = require('./usage-bar');

const args = process.argv.slice(2);
const ei = args.indexOf('--engine');
const engineArg = ei >= 0 ? args[ei + 1] : null;
const ANSI = { red: '\x1b[31m', yellow: '\x1b[33m', green: '\x1b[32m' };

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  let j = {};
  try { j = JSON.parse(input.replace(/^\uFEFF/, '') || '{}'); } catch (_) {}
  const engine = ['agy', 'claude', 'copilot'].includes(engineArg)
    ? engineArg
    : (process.env.AK_CONDUCTOR === 'copilot' ? 'copilot'
      : (process.env.AK_CONDUCTOR === 'agy' || (j && 'quota' in j && !('rate_limits' in j)) ? 'agy' : 'claude'));
  if (engine === 'copilot' && !process.env.AK_STATUSLINE_CHECK) {
    if (process.env.AK_CONDUCTOR !== 'copilot' || fs.existsSync(path.join(getKit(), 'state', 'copilot-statusline.off'))) {
      process.exit(0);
    }
  }
  const data = buildStatusData(engine, j);
  const out = [];
  if (data.autopilot) out.push(`\x1b[36m${data.autopilot}\x1b[0m`);
  out.push([data.head.model, data.head.ctx != null ? `ctx ${data.head.ctx}%` : null, data.head.state].filter(Boolean).join(' · '));
  for (const seg of data.usages) {
    const items = seg.items.map((it) => `${ANSI[levelOf(it.pct, data.warn)]}${it.text}\x1b[0m`).join(' · ');
    out.push(`${seg.label} ${items}${seg.note ? ` \x1b[2m${seg.note}\x1b[0m` : ''}`);
  }
  if (data.delegate) out.push(`${data.delegate.stale ? '\x1b[33m' : '\x1b[36m'}${data.delegate.text}\x1b[0m`);
  if (data.subagent) out.push(`${data.subagent.stale ? '\x1b[33m' : '\x1b[36m'}${data.subagent.text}\x1b[0m`);
  process.stdout.write(out.join(' \x1b[2m│\x1b[0m '));
});
