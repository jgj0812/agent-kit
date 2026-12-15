#!/usr/bin/env node
// agy --output-format stream-json 의 NDJSON 이벤트를 사람이 읽는 진행 화면으로 바꾼다.
//   - 화면(stdout): 도구 실행(▶), 응답 텍스트(실시간), 오류
//   - --log <파일>: 진행 요약 한 줄씩 (progress.sh / state.sh 가 읽음)
//   - --out <파일>: 최종 응답(result.response)
//   - --err <파일>: 도구 오류·거부 기록 (delegate.sh 가 권한 거부를 검사)
// 종료코드: result.status 가 SUCCESS 면 0, 아니면 1 (result 이벤트가 없으면 1)
'use strict';
const fs = require('fs');
const readline = require('readline');

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const LOG = opt('--log'), OUT = opt('--out'), ERR = opt('--err'), RAW = opt('--raw');

const ts = () => new Date().toTimeString().slice(0, 8);
const log = (msg) => { if (LOG) try { fs.appendFileSync(LOG, `[${ts()}] ${msg}\n`); } catch (_) {} };
const err = (msg) => { if (ERR) try { fs.appendFileSync(ERR, msg + '\n'); } catch (_) {} };
const short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
// Herdr 에이전트 상태 보고(OSC 7501): runner 가 AK_STATUS_APP 을 넘기면, 도구를 실행할 때마다 진행 메시지를 갱신한다
const STATUS_APP = process.env.AK_STATUS_APP;
const status7501 = (state, msg) => {
  if (!STATUS_APP || !process.stdout.isTTY && process.platform !== 'win32') return;
  const m = msg ? `:msg=${Buffer.from(String(msg).slice(0, 120)).toString('base64')}` : '';
  process.stdout.write(`\x1b]7501;state=${state}:app=${STATUS_APP}${m}\x1b\\`);
};
const C = { cyan: '\x1b[36m', dim: '\x1b[2m', red: '\x1b[31m', reset: '\x1b[0m' };

function toolSummary(info) {
  if (!info) return '';
  const p = info.parameters || {};
  const v = p.CommandLine ?? p.command ?? p.Command ?? p.path ?? p.Path ?? p.file_path ?? p.FilePath ?? p.query ?? p.Query
    ?? Object.values(p).find((x) => typeof x === 'string');
  return v ? `${info.name || 'tool'} — ${short(v, 140)}` : (info.name || 'tool');
}

let inText = false, textBuf = '', allText = '', gotResult = false, status = null, toolCount = 0;
const seenTypes = new Set();
const seenTools = new Set();
const endText = () => {
  if (inText) {
    process.stdout.write('\n');
    if (textBuf.trim()) log(`💬 ${short(textBuf, 200)}`);
    inText = false; textBuf = '';
  }
};

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const {event}=require('./evidence');
rl.on('line', (line) => {
  line=event(line);
  line = line.trim();
  if (!line) return;
  if (RAW) try { fs.appendFileSync(RAW, line + '\n'); } catch (_) {}
  let ev;
  try { ev = JSON.parse(line); } catch (_) { process.stdout.write(line + '\n'); allText += line + '\n'; return; } // JSON 이 아닌 줄은 그대로 표시
  if (!ev || typeof ev !== 'object') return;

  switch (ev.event) {
    case 'init': {
      log('세션 시작');
      process.stdout.write(`${C.dim}세션 시작 (${(ev.init && ev.init.cwd) || ''})${C.reset}\n`);
      break;
    }
    case 'step_update': {
      const s = ev.step_update || {};
      if (s.step_type === 'agent_response') {
        if (s.text_delta) {
          if (!inText) { process.stdout.write(`${C.cyan}💬 ${C.reset}`); inText = true; }
          process.stdout.write(s.text_delta); textBuf += s.text_delta; allText += s.text_delta;
        }
        if (s.state === 'DONE') endText();
      } else if (s.step_type !== 'tool' && s.text_delta) {
        // 문서에 없는 종류의 응답 단계도 텍스트가 있으면 응답으로 취급한다
        if (!seenTypes.has(s.step_type)) { seenTypes.add(s.step_type); log(`· 단계 종류: ${s.step_type}`); }
        if (!inText) { process.stdout.write(`${C.cyan}💬 ${C.reset}`); inText = true; }
        process.stdout.write(s.text_delta); textBuf += s.text_delta; allText += s.text_delta;
        if (s.state === 'DONE') endText();
      } else if (s.step_type === 'tool') {
        const key = s.step_index != null ? `i:${s.step_index}` : `u:${toolCount}:${s.tool_name || (s.tool_info && s.tool_info.name) || ''}:${s.state || ''}`;
        if (!seenTools.has(key)) {           // 같은 단계의 반복 이벤트는 한 번만 표시
          seenTools.add(key); endText(); toolCount++;
          const sum = toolSummary(s.tool_info) || s.tool_name || 'tool';
          process.stdout.write(`${C.cyan}▶ ${sum}${C.reset}\n`);
          status7501('working', sum);
          log(`▶ 명령 실행: ${sum}`);
        }
        const e = s.tool_info && s.tool_info.error;
        if (e && s.state === 'DONE') {
          const m = `${e.type || 'error'}: ${short(e.message, 200)}`;
          process.stdout.write(`${C.red}  └ 오류 ${m}${C.reset}\n`);
          log(`  └ 오류 ${m}`); err(`tool error (${(s.tool_info && s.tool_info.name) || s.tool_name}): ${m}`);
        }
      }
      break;
    }
    case 'result': {
      endText();
      const r = ev.result || {};
      gotResult = true; status = r.status;
      // 최종 응답: 문서상 result.response. 버전에 따라 다른 필드일 수 있어 여러 후보를 본다
      const cand = [r.response, r.text, r.output, r.final_response, r.finalResponse, r.message, r.content,
                    typeof r.result === 'string' ? r.result : null].find((x) => typeof x === 'string' && x.trim());
      const finalText = cand || allText;
      if (!cand && allText.trim()) log('· result 에 응답 필드가 없어 스트림으로 받은 텍스트를 결과로 사용');
      if (OUT) try { fs.writeFileSync(OUT, finalText ?? ''); } catch (_) {}
      if (!String(finalText || '').trim()) {
        const keys = Object.keys(r).join(', ');
        log(`✖ 응답 텍스트를 찾지 못함 (result 필드: ${keys})`); err(`agy result has no response text; result keys: ${keys}`);
        process.stdout.write(`${C.red}✖ 응답 텍스트를 찾지 못했습니다 (result 필드: ${keys}). 원본: ${RAW || '-'}${C.reset}\n`);
        status = 'NO_TEXT';
      }
      const dur = r.duration_seconds != null ? `, ${Math.round(r.duration_seconds)}초` : '';
      log(r.status === 'SUCCESS' ? `✔ 응답 완료 (도구 ${toolCount}회${dur})` : `✖ ${r.status}: ${short(r.error && (r.error.message || r.error), 200)}`);
      if (r.status !== 'SUCCESS') { err(`agy status ${r.status}: ${JSON.stringify(r.error || '')}`); process.stdout.write(`${C.red}✖ ${r.status}${C.reset}\n`); }
      break;
    }
    default: {
      if (ev.event && !seenTypes.has('ev:' + ev.event)) { seenTypes.add('ev:' + ev.event); log(`· 알 수 없는 이벤트: ${ev.event}`); }
      break;
    }
  }
});
rl.on('close', () => {
  endText();
  if (!gotResult) { log('✖ 결과 이벤트 없이 끝남'); err('agy stream ended without a result event'); }
  process.exit(gotResult && status === 'SUCCESS' ? 0 : 1);
});
