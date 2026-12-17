#!/usr/bin/env node
// AI 남은 사용량 모아 보기: Claude Code / Codex / Antigravity(agy) / GitHub Copilot(CLI)
//   node usage.js            사람이 읽는 표
//   node usage.js --json     기계용 JSON
//   node usage.js --engine codex --check   해당 엔진이 경고 기준 이상이면 종료코드 10 (위임 전 확인용)
// 출처
//   claude : 상태줄 스크립트(statusline.js)가 저장한 캐시  ~/.agent-kit/cache/claude-usage.json
//   codex  : ~/.codex/sessions/**/rollout-*.jsonl 의 마지막 rate_limits 기록 (CODEX_HOME 존중)
//   agy    : `agy usage --json` (실패하면 텍스트 출력 그대로)
//   copilot: ~/.copilot/session-state/*/events.jsonl 의 이번 달(UTC) totalNanoAiu 로컬 합산 (COPILOT_HOME·COPILOT_MONTHLY_AIC 존중)
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const HOME = os.homedir();
const KIT = process.env.AGENT_KIT_HOME || path.join(HOME, '.agent-kit');
const CACHE = path.join(KIT, 'cache');
const WARN = Number(process.env.USAGE_WARN_PERCENT || 90);

const now = Date.now();
const fmtLeft = (ms) => {
  if (ms == null || !isFinite(ms)) return '';
  if (ms <= 0) return '초기화됨';
  const m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d}일 ${h}시간` : h ? `${h}시간 ${mm}분` : `${mm}분`;
};
const fmtAgo = (ms) => { const m = Math.round((now - ms) / 60000); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : `${Math.round(m / 60)}시간 전`; };
const toMs = (v) => (v == null ? null : typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v));
const fmtAic = (v) => (v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : String(Math.round(v)));

function readConf(key) {
  if (process.env[key] != null && String(process.env[key]).trim() !== '') return String(process.env[key]).trim();
  try {
    const conf = fs.readFileSync(path.join(KIT, 'agents.conf'), 'utf8');
    const m = conf.match(new RegExp(`^${key}=(?:"([^"]*)"|'([^']*)'|([^\\s#]+))`, 'm'));
    if (m) return (m[1] ?? m[2] ?? m[3] ?? '').trim();
  } catch (_) {}
  return null;
}

// ---- Claude: 상태줄이 저장한 캐시 ------------------------------------------------
function claude() {
  const f = path.join(CACHE, 'claude-usage.json');
  try {
    const c = JSON.parse(fs.readFileSync(f, 'utf8'));
    const win = (w, label) => w && w.used_percentage != null
      ? { label, used: Number(w.used_percentage), resetsAt: toMs(w.resets_at) } : null;
    const windows = [win(c.five_hour, '5시간'), win(c.seven_day, '주간')].filter(Boolean)
      .filter((w) => !w.resetsAt || w.resetsAt > now);            // 지난 창은 초기화된 것
    return { name: 'Claude Code', ok: true, asOf: c.saved_ms, windows,
             note: windows.length ? null : '창이 초기화되어 현재 사용량 정보 없음 (Claude Code 에서 한 번 응답이 오면 갱신)' };
  } catch (_) {
    return { name: 'Claude Code', ok: false, windows: [],
             note: '아직 기록 없음 — Claude Code 상태줄이 켜져 있어야 하고, 대화에서 응답이 한 번 오면 기록됩니다 (Pro/Max 구독)' };
  }
}

// ---- Codex: 세션 기록의 마지막 rate_limits ----------------------------------------
function newestFiles(dir, limit) {
  const out = [];
  const walk = (d, depth) => {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    ents.sort((a, b) => b.name.localeCompare(a.name));             // 연/월/일 폴더 이름순 역정렬 = 최신 먼저
    for (const e of ents) {
      if (out.length >= limit) return;
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 4) walk(p, depth + 1);
      else if (e.isFile() && /^rollout-.*\.jsonl$/.test(e.name)) out.push(p);
    }
  };
  walk(dir, 0);
  return out.map((p) => { try { return { p, t: fs.statSync(p).mtimeMs }; } catch (_) { return null; } }).filter(Boolean).sort((a, b) => b.t - a.t).map((x) => x.p);
}
function codex() {
  const home = process.env.CODEX_HOME || path.join(HOME, '.codex');
  const files = newestFiles(path.join(home, 'sessions'), 12);
  for (const f of files) {
    let text;
    try {
      const st = fs.statSync(f), fd = fs.openSync(f, 'r'), size = Math.min(st.size, 4 * 1024 * 1024);
      const buf = Buffer.alloc(size); fs.readSync(fd, buf, 0, size, st.size - size); fs.closeSync(fd);
      text = buf.toString('utf8');
    } catch (_) { continue; }
    const lines = text.split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('rate_limits')) continue;
      let ev; try { ev = JSON.parse(lines[i]); } catch (_) { continue; }
      const rl = (ev.payload && (ev.payload.rate_limits || (ev.payload.info && ev.payload.info.rate_limits))) || ev.rate_limits;
      if (!rl) continue;
      const at = toMs(ev.timestamp) || fs.statSync(f).mtimeMs;
      const win = (w, fallback) => {
        if (!w || w.used_percent == null) return null;
        const mins = w.window_minutes ?? w.window_duration_mins ?? w.windowDurationMins;
        const label = mins ? (mins >= 1440 * 6 ? '주간' : mins >= 240 ? '5시간' : `${mins}분`) : fallback;
        const resetsAt = w.resets_at != null ? toMs(w.resets_at) : w.resets_in_seconds != null ? at + w.resets_in_seconds * 1000 : null;
        return { label, used: Number(w.used_percent), resetsAt };
      };
      let windows = [win(rl.primary, '5시간'), win(rl.secondary, '주간')].filter(Boolean);
      // 기록 이후 창이 초기화됐으면 0% 로 본다
      windows = windows.map((w) => (w.resetsAt && w.resetsAt <= now ? { ...w, used: 0, resetsAt: null, reset: true } : w));
      return { name: 'Codex', ok: true, asOf: at, windows, source: path.basename(f) };
    }
  }
  return { name: 'Codex', ok: false, windows: [],
           note: files.length ? '세션 기록에 사용량 정보가 없음 (codex 를 한 번 실행하면 생김)' : `세션 기록 없음 (${path.join(home, 'sessions')})` };
}

// ---- agy: agy usage --json ---------------------------------------------------------
function agy() {
  const bin = process.env.AK_AGY || 'agy';
  let raw;
  const runAgy = (a) => {
    const needShell = process.platform === 'win32' && !/\.exe$/i.test(bin);
    const cmd = needShell && /\s/.test(bin) && !/^".*"$/.test(bin) ? `"${bin}"` : bin;
    // agy 는 실행될 때마다 자체 업데이트 점검기(agy --bg-updater)를 띄우고, 그 점검기가 창을 숨기지 않고
    // agy --version 을 실행해 Windows 에서 터미널 창이 잠깐 떴다 닫힌다 (windowsHide 는 손자 프로세스까지 안 감).
    // 키트가 화면 없이 부를 때는 점검을 끈다. 값은 'true' 여야 한다 ('1' 은 안 먹음, agy 1.5.32 확인)
    return execFileSync(cmd, a, { windowsHide: true, encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'], shell: needShell,
                                  env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' } });
  };
  try {
    raw = runAgy(['usage', '--json']);
  } catch (e) {
    try { raw = runAgy(['usage']); }
    catch (e2) { return { name: 'Antigravity (agy)', ok: false, windows: [], note: `agy usage 실행 실패: ${String(e2.message || e2).split('\n')[0]}` }; }
    return { name: 'Antigravity (agy)', ok: true, asOf: now, windows: [], text: raw.trim() };
  }
  let j; try { j = JSON.parse(raw); } catch (_) { return { name: 'Antigravity (agy)', ok: true, asOf: now, windows: [], text: raw.trim() }; }
  // 확인된 형식 (agy 1.5.x): command.data.groups[] = { name, buckets: [{ window: "5h"|"weekly", remaining_fraction, reset_time }] }
  //   그룹마다 할당량이 따로다 (예: "Gemini Models", "Claude and GPT models"). 같은 그룹의 모델은 5시간·주간 한도를 함께 쓴다.
  const groups = j && j.command && j.command.data && Array.isArray(j.command.data.groups) ? j.command.data.groups : null;
  if (groups) {
    const short = (n) => String(n || '').replace(/\s*models?$/i, '').replace(/\s+and\s+/i, '·').trim() || '모델';
    const kindOfWin = (w) => (/week|7d/i.test(w) ? '주간' : /5h|hour/i.test(w) ? '5시간' : null);
    const windows = [];
    for (const g of groups) for (const b of g.buckets || []) {
      const f = Number(b.remaining_fraction);
      if (isNaN(f)) continue;
      const kind = kindOfWin(b.window || b.id || b.name || '');
      const resetsAt = b.reset_time ? toMs(b.reset_time) : null;
      windows.push({ label: `${short(g.name)} ${kind || b.name || ''}`.trim(), kind, group: short(g.name),
                     used: Math.max(0, Math.min(100, (1 - f) * 100)), resetsAt,
                     idle: f >= 1 && !resetsAt });   // 한 번도 안 쓴 그룹
    }
    // 그룹 순서는 그대로, 그룹 안에서는 5시간 → 주간 (Claude·Codex 표와 같은 순서). 안 쓴 그룹은 표에서 표시만
    const rank = (w) => (w.kind === '5시간' ? 0 : w.kind === '주간' ? 1 : 2);
    const order = [...new Set(windows.map((w) => w.group))];
    windows.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || rank(a) - rank(b));
    for (const w of windows) if (w.idle) w.label += ' (아직 안 씀)';
    if (windows.length) return { name: 'Antigravity (agy)', ok: true, asOf: now, windows, text: null };
  }
  // 그 밖의 형식: 사용률·남은 양·초기화 시각·창 길이처럼 보이는 필드를 찾아 모은다
  const GENERIC = /^(remaining|used|usage|quota|limit|limits|percent|rate.?limits?|buckets?|windows?|quotas?|models?|five.?hour|weekly|daily|data|result|할당량)$/i;
  const raw0 = [];
  const visit = (o, trail) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((x) => visit(x, trail)); return; }
    const keys = Object.keys(o);
    const pctKey = keys.find((k) => /used.?percent|usage.?percent|utilization|percent.?used/i.test(k));
    const remKey = keys.find((k) => /remaining.?(percent|fraction)|percent.?remaining|remaining_fraction/i.test(k));
    const resetKey = keys.find((k) => /reset/i.test(k));
    const winKey = keys.find((k) => /window|period|duration|interval/i.test(k) && (typeof o[k] === 'number' || typeof o[k] === 'string'));
    const nameKey = keys.find((k) => /^(model|name|label|display_name|displayName|model_name|tier|type|kind)$/i.test(k));
    if (pctKey || remKey) {
      let used = pctKey ? Number(o[pctKey]) : null;
      if ((used == null || isNaN(used)) && remKey) { let r = Number(o[remKey]); if (r <= 1) r *= 100; used = 100 - r; }
      if (used != null && used <= 1 && pctKey && /fraction/i.test(pctKey)) used *= 100;
      let resetsAt = null;
      if (resetKey) { const v = o[resetKey]; resetsAt = /in.?sec|seconds/i.test(resetKey) ? now + Number(v) * 1000 : toMs(v); }
      let winMin = null;
      if (winKey) {
        const v = o[winKey];
        if (typeof v === 'number') winMin = /sec/i.test(winKey) ? v / 60 : /hour/i.test(winKey) ? v * 60 : /day/i.test(winKey) ? v * 1440 : v;
        else { const m = String(v).match(/(\d+)\s*(h|d|w|m)/i); if (m) winMin = Number(m[1]) * ({ m: 1, h: 60, d: 1440, w: 10080 })[m[2].toLowerCase()]; else if (/week/i.test(v)) winMin = 10080; }
      }
      const name = nameKey ? String(o[nameKey]) : '';
      raw0.push({ name, trail, used, resetsAt, winMin });
    }
    const nm = nameKey && !GENERIC.test(String(o[nameKey])) ? String(o[nameKey]) : null;
    for (const k of keys) if (o[k] && typeof o[k] === 'object') visit(o[k], nm || k);
  };
  visit(j, '');
  // 5시간/주간 창으로 분류 (이름 → 창 길이 → 초기화까지 남은 시간 순)
  const kindOf = (w) => {
    const t = `${w.name} ${w.trail}`;
    if (/week|7\s*d|seven|weekly|주간/i.test(t)) return '주간';
    if (/5\s*h|five|hour|session|short|5시간/i.test(t)) return '5시간';
    if (w.winMin) return w.winMin <= 24 * 60 ? '5시간' : '주간';
    if (w.resetsAt) return w.resetsAt - now <= 6 * 3600e3 ? '5시간' : '주간';
    return null;
  };
  const windows = [];
  for (const w of raw0) {
    if (w.used == null || isNaN(w.used)) continue;
    if (!w.resetsAt && !w.winMin && w.used === 0) continue;   // 쓰지 않는 빈 묶음
    const kind = kindOf(w);
    const model = [w.name, w.trail].find((x) => x && !GENERIC.test(x)) || '';
    windows.push({ label: kind ? (model ? `${model} ${kind}` : kind) : (model || '할당량'), kind, model, used: w.used, resetsAt: w.resetsAt });
  }
  return { name: 'Antigravity (agy)', ok: true, asOf: now, windows, text: windows.length ? null : JSON.stringify(j).slice(0, 300) };
}

// ---- GitHub Copilot: ~/.copilot/session-state/*/events.jsonl 이번 달 로컬 합산 ----
function copilotSessionDir() {
  const home = process.env.COPILOT_HOME || path.join(HOME, '.copilot');
  return path.join(home, 'session-state');
}
function copilot() {
  const dir = copilotSessionDir();
  const dt = new Date(now);
  const utcY = dt.getUTCFullYear(), utcM = dt.getUTCMonth();
  const monthStartMs = Date.UTC(utcY, utcM, 1);
  const nextMonthMs = Date.UTC(utcY, utcM + 1, 1);
  const monthKey = `${utcY}-${String(utcM + 1).padStart(2, '0')}`;
  const todayStartMs = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const monthlyLimit = Number(readConf('COPILOT_MONTHLY_AIC') || 0);
  const hasLimit = isFinite(monthlyLimit) && monthlyLimit > 0;

  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) {
    return { name: 'GitHub Copilot (CLI)', ok: false, windows: [], note: `세션 기록 없음 (${dir})` };
  }

  let monthNano = 0, todayNano = 0, monthPru = 0, sessions = 0, latestMs = 0;
  for (const e of ents) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const f = path.join(dir, e.name, 'events.jsonl');
    let st;
    try { st = fs.statSync(f); } catch (_) { continue; }
    if (st.mtimeMs < monthStartMs) continue;
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch (_) { continue; }

    // 개별 기록이 없는 지표만 누적 스냅샷의 기간별 증가분으로 보완한다.
    let nano = 0, today = 0, pru = 0, measuredNano = false, measuredPru = false;
    let prevNano = 0, prevPru = 0, deltaNano = 0, deltaToday = 0, deltaPru = 0;
    let last = 0;
    const valid = n => Number.isFinite(n) && n >= 0;
    for (const line of text.split(/\r?\n/)) {
      if (!line.includes('session.usage_') && !line.includes('session.shutdown')) continue;
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      if (!ev?.data) continue;
      const ts = toMs(ev.timestamp);
      if (!Number.isFinite(ts) || ts <= 0 || ts >= nextMonthMs) continue;
      const current = ts >= monthStartMs;
      if (ev.type === 'session.usage_record' && current) {
        const u = ev.data.usage, n = u?.copilotUsage?.totalNanoAiu;
        if (valid(n)) {
          measuredNano = true;
          nano += n;
          if (ts >= todayStartMs) today += n;
        }
        if (valid(u?.cost)) { measuredPru = true; pru += u.cost; }
      } else if (ev.type === 'session.usage_checkpoint' || ev.type === 'session.shutdown') {
        const { totalNanoAiu: n, totalPremiumRequests: p } = ev.data;
        if (valid(n)) {
          const inc = Math.max(0, n - prevNano);
          if (current) deltaNano += inc;
          if (current && ts >= todayStartMs) deltaToday += inc;
          prevNano = Math.max(prevNano, n);
        }
        if (valid(p)) {
          if (current) deltaPru += Math.max(0, p - prevPru);
          prevPru = Math.max(prevPru, p);
        }
      } else continue;
      if (current) last = Math.max(last, ts);
    }
    if (!measuredNano) { nano = deltaNano; today = deltaToday; }
    if (!measuredPru) pru = deltaPru;
    if (!nano && !pru) continue;
    monthNano += nano;
    todayNano += today;
    monthPru += pru;
    latestMs = Math.max(latestMs, last);
    sessions++;
  }

  const monthAic = Number((monthNano / 1e9).toFixed(4));
  const todayAic = Number((todayNano / 1e9).toFixed(4));
  const windows = hasLimit
    ? [{ label: '월간', kind: '월간', used: Math.min(100, (monthAic / monthlyLimit) * 100), resetsAt: nextMonthMs }]
    : [];
  const summary = hasLimit
    ? `이번 달  ${fmtAic(monthAic)} / ${monthlyLimit} AIC (오늘 ${fmtAic(todayAic)} AIC · 세션 ${sessions}개 · CLI 로컬 합산)`
    : monthAic > 0 || sessions > 0
      ? `이번 달  ${fmtAic(monthAic)} AIC (오늘 ${fmtAic(todayAic)} AIC · 세션 ${sessions}개 · CLI 로컬 합산)`
      : null;
  if (!hasLimit && monthAic === 0 && monthPru === 0) {
    return {
      name: 'GitHub Copilot (CLI)', ok: true, asOf: now, windows: [],
      monthKey, monthAic: 0, todayAic: 0, monthPru: 0, sessions: 0, monthlyLimit: null,
      note: '이번 달 CLI 사용 기록 없음 (계정 전체 잔여 한도는 copilot 안에서 /usage)',
    };
  }
  return {
    name: 'GitHub Copilot (CLI)', ok: true, asOf: latestMs || now, windows,
    monthKey, monthAic, todayAic, monthPru, sessions, monthlyLimit: hasLimit ? monthlyLimit : null,
    text: summary,
    note: hasLimit ? null : '월간 한도 % 표시: agents.conf 에 COPILOT_MONTHLY_AIC="200" (Free 200 · Pro 1500) 추가 · 정확한 계정 한도는 /usage',
  };
}

// ---- 실행 ---------------------------------------------------------------------------
const providers = { claude, codex, agy, copilot };
const engineArg = opt('--engine');
const hasCopilot = fs.existsSync(copilotSessionDir()) || Number(readConf('COPILOT_MONTHLY_AIC') || 0) > 0;
const pick = engineArg ? [engineArg === 'agy' ? 'agy' : engineArg] : (hasCopilot ? ['claude', 'codex', 'agy', 'copilot'] : ['claude', 'codex', 'agy']);
const results = pick.filter((k) => providers[k]).map((k) => ({ key: k, ...providers[k]() }));

// 다른 도구(상태줄)가 빠르게 읽을 수 있게 codex·agy 결과를 캐시해 둔다
if (!has("--no-cache")) try { fs.mkdirSync(CACHE, { recursive: true }); for (const r of results) if (r.key !== 'claude' && r.ok) fs.writeFileSync(path.join(CACHE, `${r.key}-usage.json`), JSON.stringify({ ...r, saved_ms: now })); } catch (_) {}

if (has('--check')) {
  const hot = results.flatMap((r) => r.windows.filter((w) => !w.idle && w.used >= WARN).map((w) => `${r.name} ${w.label} ${Math.round(w.used)}% 사용 (초기화까지 ${(w.resetsAt != null && fmtLeft(w.resetsAt - now)) || '알 수 없음'})`));
  if (hot.length) { console.error(`[agent-kit] 사용량 경고: ${hot.join(', ')}`); process.exit(10); }
  process.exit(0);
}
if (has('--json')) { console.log(JSON.stringify(results, null, 2)); process.exit(0); }

const bar = (p) => { const n = Math.max(0, Math.min(10, Math.round(p / 10))); return '█'.repeat(n) + '░'.repeat(10 - n); };
for (const r of results) {
  console.log(`■ ${r.name}${r.asOf ? `  (${fmtAgo(r.asOf)} 기준)` : ''}`);
  for (const w of r.windows) {
    const usedR = Math.round(w.used), left = 100 - usedR;
    const flag = w.used >= WARN ? '  ⚠' : '';
    const reset = w.reset ? '  (기록 이후 초기화됨)' : w.resetsAt ? `  · 초기화까지 ${fmtLeft(w.resetsAt - now)}` : '';
    console.log(`   ${String(w.label).padEnd(8)} ${bar(w.used)} ${String(usedR).padStart(3)}% 사용 · ${left}% 남음${reset}${flag}`);
  }
  if (r.text) console.log(r.text.split('\n').map((l) => '   ' + l).join('\n'));
  if (r.note) console.log(`   ${r.note}`);
}
