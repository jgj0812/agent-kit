#!/usr/bin/env node
// 승인 토큰 대조 (pre-commit 이 부른다): Codex 지휘자 토큰(engine=codex)이면
// 토큰에 적힌 Codex 세션 기록에서 "사용자가 직접 입력한 $approve <id>" 를 찾고, 그 입력 시각이 토큰을 만든 시각과 2분 안이어야 한다.
//   approval-verify.js <토큰 파일> <id>   → 종료코드 0 통과 / 1 거부 (이유는 stdout 한 줄)
// Claude Code 토큰(engine 줄 없음)은 Claude 의 권한 목록이 토큰 파일을 보호하므로 여기서는 통과시킨다.
'use strict';
const fs = require('fs');
const [tokenFile, id] = process.argv.slice(2);
const out = (msg, rc) => { if (msg) console.log(msg); process.exit(rc); };
let tok; try { tok = fs.readFileSync(tokenFile, 'utf8'); } catch (e) { out('토큰 없음', 1); }
const kv = Object.fromEntries(tok.split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
if (kv.engine !== 'codex') out('', 0);
let tr = kv.transcript || '';
if (!tr) out('토큰에 Codex 세션 기록 경로가 없음', 1);
if (!fs.existsSync(tr) && /^\/[a-z]\//i.test(tr)) tr = tr.replace(/^\/([a-z])\//i, '$1:/');   // /c/Users → C:/Users
let txt; try { txt = fs.readFileSync(tr, 'utf8'); } catch (e) { out(`Codex 세션 기록을 읽지 못함: ${tr}`, 1); }
const mtime = fs.statSync(tokenFile).mtimeMs;
const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const re = new RegExp(`^\\s*[/$]approve\\s+${esc}(\\s|$)`);
// 세션 기록의 줄 형식이 바뀌어도 찾을 수 있게: 사용자 쪽 줄의 모든 문자열 값을 훑는다
const strings = (o, acc) => { if (typeof o === 'string') acc.push(o); else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, acc); return acc; };
let best = Infinity, seen = 0;
for (const line of txt.split('\n')) {
  if (!line.includes('approve')) continue;
  let o; try { o = JSON.parse(line); } catch (e) { continue; }
  const s = JSON.stringify(o);
  if (!/"role"\s*:\s*"user"|user_message|"type"\s*:\s*"user"/.test(s)) continue;
  if (!strings(o, []).some((v) => re.test(v))) continue;
  seen++;
  const ts = Date.parse(o.timestamp || (o.payload && o.payload.timestamp) || '');
  if (!isNaN(ts)) best = Math.min(best, Math.abs(ts - mtime));
  else best = Math.min(best, 0);   // 시각이 없는 형식이면 입력이 있는 것만 확인
}
if (!seen) out(`Codex 세션 기록에 사용자가 입력한 "$approve ${id}" 가 없음`, 1);
if (best > 120e3) out(`토큰 시각이 사용자 입력 시각과 맞지 않음 (${Math.round(best / 1000)}초 차이)`, 1);
out('', 0);
