#!/usr/bin/env node
// 승인 토큰 대조 (pre-commit·pre-push·github.sh 가 부른다): Codex·Antigravity·Copilot 지휘자 토큰(engine=codex|agy|copilot)이면
// 토큰에 적힌 세션 기록에서 사용자가 직접 입력한 approve/push/merge 를 찾고,
// 세션 기록이 각 엔진의 자료 폴더 안에 있으며 입력 시각이 토큰 시각과 2분 안 + 유효 기간 안이어야 한다.
//   approval-verify.js <토큰 파일> <id> [명령] [기대엔진]   → 종료코드 0 통과 / 1 거부 (이유는 stdout 한 줄)
//   명령: approve(기본) | push | merge. 팀 push·merge는 다섯 번째 인자로 기능 ID를 받는다.
//   기대엔진: codex | agy | copilot (지정되면 토큰의 engine= 이 반드시 일치해야 한다 — engine 줄 생략 우회 차단)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const [tokenFile, id, cmdArg, expectArg, feature] = process.argv.slice(2);
const CMD = /^(approve|push|merge)$/.test(cmdArg || '') ? cmdArg : 'approve';
const out = (msg, rc) => { if (msg) console.log(msg); process.exit(rc); };
if (!tokenFile || !id) out('승인 검증 인자가 부족함', 1);

let tok; try { tok = fs.readFileSync(tokenFile, 'utf8'); } catch (e) { out('토큰 없음', 1); }
const kv = Object.fromEntries(tok.split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const engine = (kv.engine || '').trim();
if (feature && (kv.cmd !== CMD || (kv.args || '').trim().split(/\s+/)[0] !== feature))
  out('승인 대상 불일치 — /ak:' + CMD + ' ' + feature + ' 입력 필요', 1);
const VERIFIED = ['codex', 'agy', 'copilot'];
const LABELS = { codex: 'Codex', agy: 'Antigravity', copilot: 'Copilot' };
const envExpect = (() => {
  if (VERIFIED.includes(expectArg)) return expectArg;
  const ac = (process.env.AK_CONDUCTOR || '').trim();
  if (VERIFIED.includes(ac)) return ac;
  if (ac === 'claude' || process.env.CLAUDECODE === '1') return '';
  if (process.env.ANTIGRAVITY_AGENT === '1') return 'agy';
  if (process.env.CODEX_THREAD_ID) return 'codex';
  return '';
})();
if (envExpect && engine !== envExpect) {
  out(`${LABELS[envExpect]} 환경에서는 engine=${envExpect} 승인 토큰이 필요함 (지금: ${engine || '없음'})`, 1);
}
if (!VERIFIED.includes(engine)) out('', 0);

const NAME = LABELS[engine];
let tr = (kv.transcript || '').trim();
if (!tr) out(`토큰에 ${NAME} 세션 기록 경로가 없음`, 1);
if (!fs.existsSync(tr) && /^\/[a-z]\//i.test(tr)) tr = tr.replace(/^\/([a-z])\//i, '$1:/');   // /c/Users → C:/Users
let real; try { real = fs.realpathSync(tr); } catch (e) { out(`${NAME} 세션 기록을 읽지 못함: ${tr}`, 1); }

const normCmp = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
const isUnder = (baseDir, targetReal) => {
  let baseReal;
  try { baseReal = fs.realpathSync(baseDir); } catch (_) { baseReal = path.resolve(baseDir); }
  const rel = path.relative(normCmp(baseReal), normCmp(targetReal));
  return { ok: !!rel && !rel.startsWith('..') && !path.isAbsolute(rel), rel, baseReal };
};

const mtime = fs.statSync(tokenFile).mtimeMs;
const now = Date.now();
const maxAgeMs = CMD === 'approve' ? 24 * 60 * 60 * 1000 : 30 * 60 * 1000;
const esc = (feature || id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ARG = CMD === 'approve' || feature ? '\\s+' + esc : '';
let best = Infinity, seen = 0, validTs = 0;
const near = (ts) => {
  if (isNaN(ts)) return;
  if (ts > now + 60e3 || now - ts > maxAgeMs + 120e3) return;
  validTs++;
  best = Math.min(best, Math.abs(ts - mtime));
};

if (engine === 'agy') {
  // agy 세션 기록은 agy 자료 폴더(~/.gemini/antigravity*) 안에 있다.
  const base = path.join(os.homedir(), '.gemini');
  const check = isUnder(base, real);
  if (!check.ok || !/^antigravity[^\\/]*[\\/]/.test(check.rel)) {
    out(`Antigravity 세션 기록이 agy 자료 폴더(${base}\\antigravity*) 밖에 있음: ${real}`, 1);
  }
  let txt; try { txt = fs.readFileSync(real, 'utf8'); } catch (e) { out(`Antigravity 세션 기록을 읽지 못함: ${real}`, 1); }
  const re = new RegExp(`^(?:[/$]ak:|[/$])${CMD}${ARG}(\\s|$)`);
  for (const line of txt.split('\n')) {
    if (!line.includes(CMD)) continue;
    let o; try { o = JSON.parse(line); } catch (e) { continue; }
    if (!o || o.source !== 'USER_EXPLICIT' || o.type !== 'USER_INPUT') continue;   // 사용자가 직접 입력한 줄만
    const c = String(o.content || '');
    const m = c.match(/<USER_REQUEST>\r?\n?([\s\S]*?)\r?\n?<\/USER_REQUEST>/);
    const first = (m ? m[1] : c).trimStart().split(/\r?\n/)[0].trim();
    if (!re.test(first)) continue;
    seen++; near(Date.parse(o.created_at || ''));
  }
  if (!seen) out(`Antigravity 세션 기록에 사용자가 입력한 "/ak:${CMD}${CMD === 'approve' ? ' ' + id : ''}" 또는 "$${CMD}${CMD === 'approve' ? ' ' + id : ''}" 가 없음`, 1);
} else if (engine === 'copilot') {
  // Copilot 세션 기록은 COPILOT_HOME/session-state (~/.copilot/session-state) 안에 있어야 한다.
  const copilotHome = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  const sessionBase = path.join(copilotHome, 'session-state');
  const check = isUnder(sessionBase, real);
  if (!check.ok) {
    out(`Copilot 세션 기록이 Copilot 자료 폴더(${sessionBase}) 밖에 있음: ${real}`, 1);
  }
  let txt; try { txt = fs.readFileSync(real, 'utf8'); } catch (e) { out(`Copilot 세션 기록을 읽지 못함: ${real}`, 1); }
  const re = new RegExp(`^(?:[/$]ak:|[/$])${CMD}${ARG}(\\s|$)`);
  for (const line of txt.split('\n')) {
    if (!line.includes(CMD)) continue;
    let o; try { o = JSON.parse(line); } catch (e) { continue; }
    if (!o || o.type !== 'user.message') continue;
    const c = String((o.data && o.data.content) || '');
    const first = c.trimStart().split(/\r?\n/)[0].trim();
    if (!re.test(first)) continue;
    seen++; near(Date.parse(o.timestamp || ''));
  }
  if (!seen) out(`Copilot 세션 기록에 사용자가 입력한 "/ak:${CMD}${CMD === 'approve' ? ' ' + id : ''}" 가 없음`, 1);
} else {
  // Codex 세션 기록은 CODEX_HOME(~/.codex) 안에 있어야 한다 (워크스페이스 내 가짜 기록 차단).
  const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const check = isUnder(codexHome, real);
  if (!check.ok) {
    out(`Codex 세션 기록이 Codex 자료 폴더(${codexHome}) 밖에 있음: ${real}`, 1);
  }
  let txt; try { txt = fs.readFileSync(real, 'utf8'); } catch (e) { out(`Codex 세션 기록을 읽지 못함: ${real}`, 1); }
  const re = new RegExp(`^\\s*(?:[/$]ak:|[/$])${CMD}${ARG}(\\s|$)`);
  const isUserRecord = (o) => {
    if (!o || typeof o !== 'object') return false;
    if (o.role === 'user' || o.type === 'user_message' || o.type === 'user') return true;
    const p = o.payload;
    return !!(p && typeof p === 'object' && (p.role === 'user' || p.type === 'user_message' || p.type === 'user'));
  };
  const collectText = (v, acc) => {
    if (typeof v === 'string') acc.push(v);
    else if (Array.isArray(v)) for (const x of v) collectText(x, acc);
    else if (v && typeof v === 'object') {
      for (const k of ['text', 'message', 'content', 'input_text']) if (k in v) collectText(v[k], acc);
    }
    return acc;
  };
  for (const line of txt.split('\n')) {
    if (!line.includes(CMD)) continue;
    let o; try { o = JSON.parse(line); } catch (e) { continue; }
    if (!isUserRecord(o)) continue;
    const texts = collectText(o.payload || o, []);
    if (!texts.some((v) => re.test(v))) continue;
    seen++; near(Date.parse(o.timestamp || (o.payload && o.payload.timestamp) || ''));
  }
  if (!seen) out(`Codex 세션 기록에 사용자가 입력한 "$ak:${CMD}${CMD === 'approve' ? ' ' + id : ''}" 또는 "$${CMD}${CMD === 'approve' ? ' ' + id : ''}" 가 없음`, 1);
}
if (!validTs) out(`${NAME} 세션 기록에 유효한 입력 시각이 없음`, 1);
if (best > 120e3) out(`토큰 시각이 사용자 입력 시각과 맞지 않음 (${Math.round(best / 1000)}초 차이)`, 1);
out('', 0);
