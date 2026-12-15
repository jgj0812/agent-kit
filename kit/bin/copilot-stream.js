#!/usr/bin/env node
// copilot -p --output-format json 의 JSONL 이벤트를 사람이 읽는 진행 화면으로 바꾼다 (delegate.sh 의 copilot 엔진).
//   화면(stdout): 도구 실행(▶), 응답 텍스트, 오류  /  --log: 진행 요약  /  --out: 최종 응답  /  --err: 오류·거부  /  --raw: 원본
// 이벤트 모양: { "type": "assistant.message", "data": { "content": ... } } (Copilot SDK 세션 이벤트와 같은 이름)
//   assistant.message(content) · tool.execution_start(toolName, arguments) · tool.execution_complete(success, result, error)
//   session.error(errorType, message) · session.shutdown · result
// JSON 이 아닌 줄(예전 버전이나 text 출력)은 그대로 화면에 보이고, JSON 응답이 하나도 없으면 그 글을 최종 응답으로 쓴다.
// 종료코드: 응답을 받았고 session.error 가 없으면 0, 아니면 1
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

const text = (v) => (typeof v === 'string' ? v : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : x && (x.text || x.content) || '')).join('\n') : v && typeof v === 'object' ? (v.text || v.content || v.message || JSON.stringify(v)) : String(v ?? ''));
function toolSummary(name, a) {
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch (_) { return `${name} — ${short(a, 140)}`; } }
  a = a || {};
  const v = a.command ?? a.path ?? a.file_path ?? a.pattern ?? a.query ?? a.url ?? a.description ?? Object.values(a).find((x) => typeof x === 'string');
  return v ? `${name} — ${short(v, 140)}` : name;
}

let last = null, sawJson = false, failed = false, tools = 0;
const plain = [];
const names = new Map();
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const {event}=require('./evidence');
rl.on('line', (line) => {
  line=event(line);
  if (!line.trim()) return;
  app(RAW, line + '\n');
  let o; try { o = JSON.parse(line); } catch (_) { o = null; }
  if (!o || typeof o !== 'object' || typeof o.type !== 'string') { plain.push(line); process.stdout.write(line + '\n'); return; }
  sawJson = true;
  const d = (o.data && typeof o.data === 'object') ? o.data : o;
  switch (o.type) {
    case 'session.start': case 'session.started':
      log(`세션 시작${d.model || d.selectedModel ? ` (모델 ${d.model || d.selectedModel})` : ''}`); break;
    case 'assistant.message': {
      const t = text(d.content).trim();
      if (t) { last = t; process.stdout.write(t + '\n'); log(`💬 ${short(t, 200)}`); }
      break;
    }
    case 'tool.execution_start': {
      tools++; const n = d.toolName || d.name || '?'; names.set(d.toolCallId, n);
      const s = toolSummary(n, d.arguments ?? d.args); process.stdout.write(`${C.cyan}▶ ${s}${C.reset}\n`); log(`▶ ${s}`); status7501('working', s);
      break;
    }
    case 'tool.execution_complete':
      if (d.success === false || d.error) {
        const m = short(text(d.error || d.result), 300);
        process.stdout.write(`${C.red}  └ ✖ ${short(m, 200)}${C.reset}\n`); log(`  └ ✖ ${short(m, 160)}`);
        // 권한 거부는 delegate.sh 가 종료코드 4 로 알릴 수 있게 err 에 남긴다
        app(ERR, `tool error (${names.get(d.toolCallId) || d.toolName || '?'}): ${m}\n`);
      }
      break;
    case 'session.error': case 'error':
      failed = true;
      log(`✖ 오류: ${short(`${d.errorType ? d.errorType + ': ' : ''}${d.message || text(d)}`, 200)}`);
      app(ERR, `copilot error: ${d.errorType || ''} ${short(d.message || text(d), 300)}\n`);
      process.stdout.write(`${C.red}✖ ${short(d.message || text(d), 200)}${C.reset}\n`);
      break;
    case 'result': {
      const t = text(d.result ?? d.content).trim(); if (t) last = t;
      if (d.is_error || d.isError || d.success === false) failed = true;
      break;
    }
    case 'session.shutdown':
      log(`✔ 끝 (도구 ${tools}회${d.totalPremiumRequests != null ? `, 프리미엄 요청 ${d.totalPremiumRequests}` : ''})`); break;
  }
});
rl.on('close', () => {
  if (last === null && !sawJson && plain.length) last = plain.join('\n').trim() || null;   // JSON 이 아닌 출력: 글 전체가 응답
  if (last !== null && OUT) try { fs.writeFileSync(OUT, last + '\n'); } catch (_) {}
  if (last === null) { log('✖ 응답 없이 끝남'); app(ERR, 'copilot stream ended without an assistant message\n'); }
  const ok = last !== null && !failed;
  status7501(ok ? 'done' : 'error', ok ? '완료' : '실패');
  process.exit(ok ? 0 : 1);
});
