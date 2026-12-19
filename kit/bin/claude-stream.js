#!/usr/bin/env node
// claude -p --output-format stream-json --verbose 의 NDJSON 을 사람이 읽는 진행 화면으로 바꾼다
// (Claude 가 지휘자가 아닐 때 delegate.sh 가 claude 를 외부 엔진으로 실행하는 경우).
//   화면(stdout): 도구 실행(▶), 응답 텍스트, 오류  /  --log: 진행 요약  /  --out: 최종 결과(result)  /  --err: 오류·거부  /  --raw: 원본
// 종료코드: result 이벤트가 있고 is_error 가 아니면 0, 아니면 1
'use strict';
const fs = require('fs'), readline = require('readline');
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const LOG = opt('--log'), OUT = opt('--out'), ERR = opt('--err'), RAW = opt('--raw');
const ts = () => new Date().toTimeString().slice(0, 8);
const app = (f, s) => { if (f) try { fs.appendFileSync(f, s); } catch (_) {} };
const log = (m) => app(LOG, `[${ts()}] ${m}\n`);
const short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
const C = { cyan: '\x1b[36m', dim: '\x1b[2m', red: '\x1b[31m', reset: '\x1b[0m' };
const STATUS_APP = process.env.AK_STATUS_APP;
const status7501 = (state, msg) => { if (!STATUS_APP) return; process.stdout.write(`\x1b]7501;state=${state}:app=${STATUS_APP}${msg ? ':msg=' + Buffer.from(String(msg).slice(0, 120)).toString('base64') : ''}\x1b\\`); };

function toolSummary(name, inp) {
  inp = inp || {};
  const v = inp.command ?? inp.file_path ?? inp.pattern ?? inp.path ?? inp.url ?? inp.query ?? inp.description ?? Object.values(inp).find((x) => typeof x === 'string');
  return v ? `${name} — ${short(v, 140)}` : name;
}
// Claude 사용량: 최근 Claude Code 는 rate_limit_event 에 창별 사용률(utilization 0~1)을 싣는다 → 키트 캐시에 기록
// (Claude Code 상태줄이 쓰는 것과 같은 형식: five_hour/seven_day.used_percentage·resets_at). 사용률이 없는 버전이면 아무것도 안 함
function saveClaudeUsage(info) {
  try {
    const path = require('path'), os = require('os');
    const cache = path.join(process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.aigongbang'), 'cache');
    const sec = (t) => (t == null ? null : t > 1e12 ? Math.round(t / 1000) : t);
    const win = {};
    const uw = info.unifiedWindows || {};
    for (const k of ['five_hour', 'seven_day']) {
      if (uw[k] && uw[k].utilization != null) win[k] = { used_percentage: uw[k].utilization * 100, resets_at: sec(uw[k].resetsAt) };
    }
    if (info.utilization != null && /^(five_hour|seven_day)$/.test(info.rateLimitType || '') && !win[info.rateLimitType]) {
      win[info.rateLimitType] = { used_percentage: info.utilization * 100, resets_at: sec(info.resetsAt) };
    }
    if (!Object.keys(win).length) return;
    const f = path.join(cache, 'claude-usage.json');
    let cur = {}; try { cur = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) {}
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(f, JSON.stringify({ ...cur, ...win, saved_ms: Date.now(), source: 'claude-p' }));
  } catch (_) {}
}
let result = null, isError = true, tools = 0;
const pending = new Map();
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const {event}=require('./evidence');
rl.on('line', (line) => {
  line=event(line);
  if (!line.trim()) return;
  app(RAW, line + '\n');
  let o; try { o = JSON.parse(line); } catch (_) { process.stdout.write(line + '\n'); return; }
  if (!o || typeof o !== 'object') return;
  const content = (o.message && Array.isArray(o.message.content)) ? o.message.content : [];
  if (o.type === 'rate_limit_event') { saveClaudeUsage(o.rate_limit_info || {}); return; }
  if (o.type === 'system' && o.subtype === 'init') { log(`세션 시작 (모델 ${o.model || '?'})`); process.stdout.write(`${C.dim}세션 시작 — 모델 ${o.model || '?'}${C.reset}\n`); }
  else if (o.type === 'assistant') {
    for (const c of content) {
      if (c.type === 'text' && typeof c.text === 'string' && c.text.trim()) { process.stdout.write(c.text.trim() + '\n'); log(`💬 ${short(c.text, 200)}`); }
      else if (c.type === 'tool_use') { tools++; pending.set(c.id, c.name); const s = toolSummary(c.name, c.input); process.stdout.write(`${C.cyan}▶ ${s}${C.reset}\n`); log(`▶ ${s}`); status7501('working', s); }
    }
  } else if (o.type === 'user') {
    for (const c of content) {
      if (c.type !== 'tool_result') continue;
      const txt = Array.isArray(c.content) ? c.content.map((x) => x.text || '').join('\n') : String(c.content || '');
      if (c.is_error) {
        process.stdout.write(`${C.red}  └ ✖ ${short(txt, 200)}${C.reset}\n`); log(`  └ ✖ ${short(txt, 160)}`);
        // 권한 거부는 delegate.sh 가 종료코드 4 로 알릴 수 있게 err 에 남긴다
        app(ERR, `tool error (${pending.get(c.tool_use_id) || '?'}): ${short(txt, 300)}\n`);
      } else if (pending.get(c.tool_use_id) === 'Bash') { const last = txt.trim().split('\n').slice(-1)[0] || ''; process.stdout.write(`${C.dim}  └ ${short(last, 160)}${C.reset}\n`); }
    }
  } else if (o.type === 'result') {
    result = typeof o.result === 'string' ? o.result : '';
    isError = !!o.is_error || (o.subtype && o.subtype !== 'success');
    const cost = o.total_cost_usd != null ? `, $${Number(o.total_cost_usd).toFixed(2)}` : '';
    log(`${isError ? '✖' : '✔'} 완료 (${o.subtype || ''}, 도구 ${tools}회, ${Math.round((o.duration_ms || 0) / 1000)}초${cost})`);
    if (isError) app(ERR, `claude result: ${o.subtype || 'error'} ${short(result, 300)}\n`);
  }
});
rl.on('close', () => {
  if (result !== null && OUT) try { fs.writeFileSync(OUT, result); } catch (_) {}
  if (result === null) { log('✖ 결과(result) 이벤트 없이 끝남'); app(ERR, 'claude stream ended without a result event\n'); }
  status7501(result !== null && !isError ? 'done' : 'error', result !== null && !isError ? '완료' : '실패');
  process.exit(result !== null && !isError ? 0 : 1);
});
