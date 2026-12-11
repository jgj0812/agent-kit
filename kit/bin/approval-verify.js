#!/usr/bin/env node
// 승인 토큰 대조 (pre-commit 이 부른다): Codex·Antigravity 지휘자 토큰(engine=codex|agy)이면
// 토큰에 적힌 세션 기록에서 "사용자가 직접 입력한 $approve <id>"(agy 는 /approve 도) 를 찾고, 그 입력 시각이 토큰을 만든 시각과 2분 안이어야 한다.
//   approval-verify.js <토큰 파일> <id> [명령]   → 종료코드 0 통과 / 1 거부 (이유는 stdout 한 줄)
//   명령: approve(기본) | push | merge — push·merge 는 대상이 늘 main 이라 뒤의 낱말(옵션)은 보지 않는다
// Claude Code 토큰(engine 줄 없음)은 Claude 의 권한 목록이 토큰 파일을 보호하므로 여기서는 통과시킨다.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const [tokenFile, id, cmdArg] = process.argv.slice(2);
const CMD = /^(approve|push|merge)$/.test(cmdArg || '') ? cmdArg : 'approve';
const out = (msg, rc) => { if (msg) console.log(msg); process.exit(rc); };
let tok; try { tok = fs.readFileSync(tokenFile, 'utf8'); } catch (e) { out('토큰 없음', 1); }
const kv = Object.fromEntries(tok.split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const engine = kv.engine || '';
if (engine !== 'codex' && engine !== 'agy') out('', 0);
const NAME = engine === 'agy' ? 'Antigravity' : 'Codex';
let tr = kv.transcript || '';
if (!tr) out(`토큰에 ${NAME} 세션 기록 경로가 없음`, 1);
if (!fs.existsSync(tr) && /^\/[a-z]\//i.test(tr)) tr = tr.replace(/^\/([a-z])\//i, '$1:/');   // /c/Users → C:/Users
const mtime = fs.statSync(tokenFile).mtimeMs;
const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ARG = CMD === 'approve' ? `\\s+${esc}` : '';   // /merge squash 도 /merge
let best = Infinity, seen = 0;
const near = (ts) => { if (!isNaN(ts)) best = Math.min(best, Math.abs(ts - mtime)); else best = Math.min(best, 0); };   // 시각이 없는 형식이면 입력이 있는 것만 확인

if (engine === 'agy') {
  // agy 세션 기록은 agy 자료 폴더(~/.gemini/antigravity*) 안에 있다. agy 는 이 폴더에 에이전트가 쓰는 것을 막으므로,
  // 다른 곳을 가리키는 토큰(에이전트가 만든 가짜 기록)은 거부한다.
  let real; try { real = fs.realpathSync(tr); } catch (e) { out(`Antigravity 세션 기록을 읽지 못함: ${tr}`, 1); }
  const base = path.join(os.homedir(), '.gemini');
  const rel = path.relative(base, real);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !/^antigravity[^\\/]*[\\/]/.test(rel)) out(`Antigravity 세션 기록이 agy 자료 폴더(${base}\\antigravity*) 밖에 있음: ${real}`, 1);
  let txt; try { txt = fs.readFileSync(real, 'utf8'); } catch (e) { out(`Antigravity 세션 기록을 읽지 못함: ${real}`, 1); }
  const re = new RegExp(`^[/$]${CMD}${ARG}(\\s|$)`);
  for (const line of txt.split('\n')) {
    if (!line.includes(CMD)) continue;
    let o; try { o = JSON.parse(line); } catch (e) { continue; }
    if (o.source !== 'USER_EXPLICIT' || o.type !== 'USER_INPUT') continue;   // 사용자가 직접 입력한 줄만
    const c = String(o.content || '');
    const m = c.match(/<USER_REQUEST>\r?\n?([\s\S]*?)\r?\n?<\/USER_REQUEST>/);
    const first = (m ? m[1] : c).trimStart().split(/\r?\n/)[0].trim();
    if (!re.test(first)) continue;
    seen++; near(Date.parse(o.created_at || ''));
  }
  if (!seen) out(`Antigravity 세션 기록에 사용자가 입력한 "/${CMD}${CMD === 'approve' ? ' ' + id : ''}" 가 없음`, 1);
} else {
  let txt; try { txt = fs.readFileSync(tr, 'utf8'); } catch (e) { out(`Codex 세션 기록을 읽지 못함: ${tr}`, 1); }
  const re = new RegExp(`^\\s*[/$]${CMD}${ARG}(\\s|$)`);
  // 세션 기록의 줄 형식이 바뀌어도 찾을 수 있게: 사용자 쪽 줄의 모든 문자열 값을 훑는다
  const strings = (o, acc) => { if (typeof o === 'string') acc.push(o); else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, acc); return acc; };
  for (const line of txt.split('\n')) {
    if (!line.includes(CMD)) continue;
    let o; try { o = JSON.parse(line); } catch (e) { continue; }
    const s = JSON.stringify(o);
    if (!/"role"\s*:\s*"user"|user_message|"type"\s*:\s*"user"/.test(s)) continue;
    if (!strings(o, []).some((v) => re.test(v))) continue;
    seen++; near(Date.parse(o.timestamp || (o.payload && o.payload.timestamp) || ''));
  }
  if (!seen) out(`Codex 세션 기록에 사용자가 입력한 "$${CMD}${CMD === 'approve' ? ' ' + id : ''}" 가 없음`, 1);
}
if (best > 120e3) out(`토큰 시각이 사용자 입력 시각과 맞지 않음 (${Math.round(best / 1000)}초 차이)`, 1);
out('', 0);
