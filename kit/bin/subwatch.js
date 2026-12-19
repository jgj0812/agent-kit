#!/usr/bin/env node
// Claude 서브에이전트 진행 보기 — subagent-hook.js 가 남긴 기록과 서브에이전트 대화 기록(jsonl)을 읽는다.
//   subwatch.js list [--root R] [--json] [--all]     진행 중(과 최근 끝난) 서브에이전트 목록
//   subwatch.js follow [id|역할|latest] [--root R]   실시간으로 따라가며 보기 (끝나면 요약을 보이고 종료)
//   subwatch.js show <id|역할|latest> [--root R]      지금까지의 기록을 한 번에
//   subwatch.js status [--root R]                    상태줄용 한 줄 (진행 중인 것이 없으면 빈 출력)
// id 는 앞 몇 글자만 줘도 된다. 역할 이름(implementer 등)을 주면 그 역할의 가장 최근 것.
'use strict';
const fs = require('fs'), path = require('path'), { StringDecoder } = require('string_decoder');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const has = (k) => argv.includes(k);
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1] === '--root'));
const sub = pos[0] || 'list', target = pos[1] || 'latest';
const STALE_MS = 30 * 60e3;   // 대화 기록이 30분 넘게 그대로면 끝난 것으로 본다 (Claude Code 가 닫혀 Stop 훅이 안 온 경우)

function findRoot() {
  let d = path.resolve(opt('--root', process.cwd()));
  for (let i = 0; i < 30; i++) { if (fs.existsSync(path.join(d, '.agents', 'runs'))) return d; const p = path.dirname(d); if (p === d) break; d = p; }
  return null;
}
const ROOT = findRoot();
const DIR = ROOT ? path.join(ROOT, '.agents', 'runs', 'subagents') : null;
function load() {
  if (!DIR || !fs.existsSync(DIR)) return [];
  const out = [];
  for (const f of fs.readdirSync(DIR)) {
    if (!f.endsWith('.json')) continue;
    try {
      const m = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
      let mt = m.start; try { mt = fs.statSync(m.transcript).mtimeMs; } catch (e) {}
      m.lastActivity = Math.max(mt || 0, m.start || 0);
      if (m.status === 'running' && Date.now() - m.lastActivity > STALE_MS) m.status = 'stale';
      out.push(m);
    } catch (e) {}
  }
  return out.sort((a, b) => b.start - a.start);
}
function pick(list, t) {
  if (!list.length) return null;
  if (t === 'latest') return list.find((m) => m.status === 'running') || list[0];
  return list.find((m) => m.id === t) || list.find((m) => typeof m.id === 'string' && m.id.startsWith(t)) || list.find((m) => m.type === t || m.label === t) || null;
}
const ago = (ms) => { const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 60 ? `${s}초 전` : s < 3600 ? `${Math.floor(s / 60)}분 전` : `${Math.floor(s / 3600)}시간 전`; };
const dur = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분 ${s % 60}초`; };
const hm = (t) => { const d = t ? new Date(t) : new Date(); return d.toTimeString().slice(0, 8); };
const one = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const C = process.stdout.isTTY || has('--color') ? { dim: '\x1b[2m', cy: '\x1b[36m', gr: '\x1b[32m', rd: '\x1b[31m', yl: '\x1b[33m', b: '\x1b[1m', x: '\x1b[0m' } : { dim: '', cy: '', gr: '', rd: '', yl: '', b: '', x: '' };

function rel(p) { if (!p) return ''; try { const r = path.relative(ROOT || '', p); return r && !r.startsWith('..') ? r.replace(/\\/g, '/') : p; } catch (e) { return p; } }
function toolSummary(name, inp) {
  inp = inp || {};
  switch (name) {
    case 'Bash': return `$ ${one(inp.command, 140)}`;
    case 'Read': return `읽기 ${rel(inp.file_path)}`;
    case 'Edit': case 'MultiEdit': return `✎ 수정 ${rel(inp.file_path)}`;
    case 'Write': return `✎ 새 파일 ${rel(inp.file_path)}`;
    case 'Grep': return `찾기 "${one(inp.pattern, 60)}"${inp.path ? ' in ' + rel(inp.path) : ''}`;
    case 'Glob': return `파일 목록 ${one(inp.pattern, 60)}`;
    case 'Agent': case 'Task': return `하위 작업: ${one(inp.description || inp.prompt, 80)}`;
    case 'TodoWrite': return '할 일 목록 갱신';
    case 'WebFetch': return `웹 ${one(inp.url, 80)}`;
    case 'WebSearch': return `검색 "${one(inp.query, 60)}"`;
    default: return `${name} ${one(JSON.stringify(inp), 100)}`;
  }
}
// 대화 기록 한 줄 → 화면 줄들. 형식이 바뀌어도 죽지 않게 모르는 줄은 건너뛴다
const pending = new Map();   // tool_use_id → 이름
let firstTask = null;
function render(line) {
  let o; try { o = JSON.parse(line); } catch (e) { return []; }
  const msg = o.message || {}, t = o.timestamp ? hm(o.timestamp) : '        ', out = [];
  const content = Array.isArray(msg.content) ? msg.content : typeof msg.content === 'string' ? [{ type: 'text', text: msg.content }] : [];
  if (o.type === 'user' || msg.role === 'user') {
    for (const c of content) {
      if (c.type === 'text' && typeof c.text === 'string' && firstTask === null) { firstTask = c.text; out.push(`${C.dim}${t}${C.x} ${C.b}작업:${C.x} ${one(c.text.split('\n').find((l) => l.trim() && !/^ROLE:/.test(l)) || c.text, 160)}`); }
      else if (c.type === 'tool_result') {
        const txt = Array.isArray(c.content) ? c.content.map((x) => x.text || '').join('\n') : String(c.content || '');
        const n = txt.split('\n').filter(Boolean).length;
        if (c.is_error) out.push(`${C.dim}${t}${C.x}   ${C.rd}└ ✖ ${one(txt, 160)}${C.x}`);
        else if (pending.get(c.tool_use_id) === 'Bash') { const last = txt.trim().split('\n').slice(-1)[0] || ''; out.push(`${C.dim}${t}   └ ${n}줄${last ? ' · ' + one(last, 120) : ''}${C.x}`); }
      }
    }
  } else if (o.type === 'assistant' || msg.role === 'assistant') {
    for (const c of content) {
      if (c.type === 'text' && typeof c.text === 'string' && c.text.trim()) out.push(`${C.dim}${t}${C.x} 💬 ${one(c.text, 220)}`);
      else if (c.type === 'tool_use') { pending.set(c.id, c.name); out.push(`${C.dim}${t}${C.x} ${C.cy}▶${C.x} ${toolSummary(c.name, c.input)}`); }
    }
  }
  return out;
}
function setTitle(m) {
  if (!process.stdout.isTTY) return;
  const fid = (firstTask || '').match(/\b\d{3}-[a-z0-9][a-z0-9-]*/);
  process.stdout.write(`\x1b]0;${fid ? fid[0] + ' · ' : ''}${m.label} · claude\x07`);
}
function readAll(file) { try { return fs.readFileSync(file, 'utf8'); } catch (e) { return null; } }
function summary(m) {
  const lines = [];
  const st = m.status === 'done' ? `${C.gr}완료${C.x}` : m.status === 'stale' ? `${C.yl}응답 없음 (Claude Code 가 닫혔을 수 있음)${C.x}` : '진행 중';
  lines.push(`\n${C.b}━━ ${m.label} (${m.type}) — ${st}${m.end ? ', 소요 ' + dur(m.end - m.start) : ''} ━━${C.x}`);
  if (m.last) { lines.push('마지막 보고:'); for (const l of m.last.split('\n').slice(0, 15)) lines.push('  ' + l); if (m.last.split('\n').length > 15) lines.push('  …'); }
  return lines.join('\n');
}

if (sub === 'list') {
  const list = load().filter((m) => has('--all') || m.status === 'running' || Date.now() - (m.end || m.lastActivity) < 3600e3);
  if (has('--json')) { console.log(JSON.stringify(list)); process.exit(0); }
  if (!list.length) { console.log('진행 중이거나 최근 1시간 안에 끝난 서브에이전트가 없습니다 (--all 로 전부)'); process.exit(0); }
  for (const m of list) {
    const st = m.status === 'running' ? `${C.cy}진행 중${C.x} · 마지막 활동 ${ago(m.lastActivity)}${Date.now() - m.lastActivity > 5 * 60e3 ? ` ${C.yl}(멈췄을 수 있음)${C.x}` : ''}` : m.status === 'stale' ? `${C.yl}응답 없음${C.x}` : `완료 (${dur((m.end || m.lastActivity) - m.start)}, ${ago(m.end || m.lastActivity)})`;
    console.log(`${String(m.id || '').slice(0, 8)}  ${String(m.label || m.type || '?').padEnd(5)} ${hm(m.start).slice(0, 5)} 시작  ${st}`);
  }
  console.log(`${C.dim}보기: bash ~/.aigongbang/bin/runs.sh sub <id|역할> [--follow]${C.x}`);
  process.exit(0);
}
if (sub === 'status') {
  const run = load().filter((m) => m.status === 'running');
  if (!run.length) process.exit(0);
  const last = Math.max(...run.map((m) => m.lastActivity));
  const names = [...new Set(run.map((m) => m.label))].join('·');
  process.stdout.write(`🧩 ${names}${run.length > 1 ? ' ' + run.length + '개' : ''} ${ago(last)}${Date.now() - last > 5 * 60e3 ? ' ⚠' : ''}`);
  process.exit(0);
}
if (sub === 'show' || sub === 'follow') {
  if (!ROOT) { console.error('키트 프로젝트(.agents/runs) 안에서 실행하세요'); process.exit(2); }
  let m = pick(load(), target);
  // follow 로 막 시작한 경우: 훅이 기록을 쓰기 전일 수 있다
  for (let i = 0; !m && sub === 'follow' && i < 20; i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); m = pick(load(), target); }
  if (!m) { console.error(`서브에이전트를 찾지 못함: ${target} (subwatch.js list --all)`); process.exit(1); }
  const id = m.id;
  console.log(`${C.b}${m.label}${C.x} (${m.type}, ${id.slice(0, 8)}) — 시작 ${hm(m.start)}`);
  if (sub === 'show') {
    const txt = readAll(m.transcript);
    if (txt === null) console.log(`${C.dim}(대화 기록 파일 없음: ${m.transcript})${C.x}`);
    else for (const l of txt.split('\n')) for (const r of render(l)) console.log(r);
    console.log(summary(m)); process.exit(0);
  }
  // follow: 0.7초마다 새 줄을 읽는다
  let pos = 0, rest = '', quietSince = Date.now(), warned = false, titled = false;
  const dec = new StringDecoder('utf8');
  const tick = () => {
    let st = null; try { st = fs.statSync(m.transcript); } catch (e) {}
    if (st && st.size < pos) { pos = 0; rest = ''; }
    if (st && st.size > pos) {
      try {
        const fd = fs.openSync(m.transcript, 'r');
        const b = Buffer.alloc(st.size - pos);
        const n = fs.readSync(fd, b, 0, b.length, pos);
        fs.closeSync(fd);
        pos += n;
        const lines = (rest + dec.write(b.subarray(0, n))).split('\n'); rest = lines.pop();
        for (const l of lines) for (const r of render(l)) console.log(r);
        if (!titled && firstTask !== null) { setTitle(m); titled = true; }
        quietSince = Date.now(); warned = false;
      } catch (_) {}
    } else if (!warned && Date.now() - quietSince > 5 * 60e3) { console.log(`${C.yl}⏳ 5분째 새 활동이 없습니다 (긴 명령을 기다리는 중이거나 멈췄을 수 있음)${C.x}`); warned = true; }
    try { m = { ...m, ...JSON.parse(fs.readFileSync(path.join(DIR, `${id}.json`), 'utf8')) }; } catch (e) {}
    const stale = m.status === 'running' && Date.now() - Math.max(quietSince, m.start) > STALE_MS;
    if (m.status === 'done' || stale) {
      if (stale) m.status = 'stale';
      rest += dec.end();
      if (rest) { for (const r of render(rest)) console.log(r); }
      console.log(summary(m)); process.exit(m.status === 'done' ? 0 : 1);
    }
    setTimeout(tick, 700);
  };
  tick();
} else if (!['list', 'status'].includes(sub)) {
  console.error('사용법: subwatch.js list|follow|show|status [id|역할|latest] [--root 폴더]'); process.exit(2);
}
