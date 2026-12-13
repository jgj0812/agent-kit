'use strict';
// 4개 지휘자(Claude Code · Codex · Antigravity · GitHub Copilot) 상태줄 공통 코어.
// - 각 지휘자가 넘겨 주는 실시간 사용량을 캐시(~/.agent-kit/cache/*-usage.json)에 저장
// - 다른 지휘자 캐시 읽기, 만료 창(0%) 보정, 3분 크로스-프로세스 락으로 백그라운드 usage.js 갱신
// - 자리 비움(autopilot) 배지 및 진행 중 서브에이전트 요약
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');

function getKit() { return process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit'); }
function getCache() { return path.join(getKit(), 'cache'); }
function getWarn() { return Number(process.env.USAGE_WARN_PERCENT || 90); }

const lastWrite = Object.create(null);

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

function toMs(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  const parsed = Date.parse(v);
  return isNaN(parsed) ? null : parsed;
}

function levelOf(pct, warn = getWarn()) {
  if (pct >= warn) return 'red';
  if (pct >= 70) return 'yellow';
  return 'green';
}

function readConfValue(key) {
  if (process.env[key] != null && String(process.env[key]).trim() !== '') return String(process.env[key]).trim();
  try {
    const conf = fs.readFileSync(path.join(getKit(), 'agents.conf'), 'utf8');
    const m = conf.match(new RegExp(`^${key}=(?:"([^"]*)"|'([^']*)'|([^\\s#]+))`, 'm'));
    if (m) return (m[1] ?? m[2] ?? m[3] ?? '').trim();
  } catch (_) {}
  return null;
}

function resolveAgyBin() {
  if (process.env.AK_AGY) return process.env.AK_AGY;
  const fromConf = readConfValue('AGY_BIN');
  if (fromConf) return fromConf;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const exe = path.join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(exe)) return exe;
  }
  return null;
}

function writeCache(name, payload, signature, throttleMs = 60e3) {
  if (process.env.AK_STATUSLINE_CHECK) return;
  const file = path.join(getCache(), `${name}-usage.json`);
  const now = Date.now();
  const prevMem = lastWrite[file];
  if (prevMem && prevMem.sig === signature && now - prevMem.at < throttleMs) return;
  try {
    const st = fs.statSync(file);
    if (now - st.mtimeMs < throttleMs) {
      const existing = readJson(file);
      if (existing && existing._sig === signature) {
        lastWrite[file] = { sig: signature, at: st.mtimeMs };
        return;
      }
    }
  } catch (_) {}
  try {
    fs.mkdirSync(getCache(), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ ...payload, _sig: signature, saved_ms: now }));
    lastWrite[file] = { sig: signature, at: now };
  } catch (_) {}
}

function refreshIfStale(engineKey, cached, maxMin) {
  if (process.env.AK_STATUSLINE_CHECK) return;
  const now = Date.now();
  if (cached && cached.saved_ms && now - cached.saved_ms < maxMin * 60e3) return;
  const cacheDir = getCache();
  const lock = path.join(cacheDir, `${engineKey}-refresh.lock`);
  try {
    try { if (now - fs.statSync(lock).mtimeMs < 3 * 60e3) return; } catch (_) {}
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(lock, String(now));
    const env = { ...process.env };
    if (engineKey === 'agy' && !env.AK_AGY) {
      const bin = resolveAgyBin();
      if (bin) env.AK_AGY = bin;
    }
    const child = spawn(process.execPath, [path.join(__dirname, 'usage.js'), '--engine', engineKey, '--json'], {
      detached: true, stdio: 'ignore', windowsHide: true, env,
    });
    child.unref();
  } catch (_) {}
}

function makeSegment(label, a, b, note = null) {
  const items = [];
  if (a != null) items.push({ text: `5h ${a}%`, pct: a });
  if (b != null) items.push({ text: `7d ${b}%`, pct: b });
  return items.length ? { label, items, note } : null;
}

function claudeUsage(liveRateLimits) {
  const now = Date.now();
  if (liveRateLimits && (liveRateLimits.five_hour || liveRateLimits.seven_day)) {
    const pct = (w) => (w && w.used_percentage != null ? Math.round(Number(w.used_percentage)) : null);
    const a = pct(liveRateLimits.five_hour);
    const b = pct(liveRateLimits.seven_day);
    writeCache('claude', liveRateLimits, `${a}|${b}|${liveRateLimits.five_hour?.resets_at || ''}|${liveRateLimits.seven_day?.resets_at || ''}`);
    return makeSegment('Claude', a, b);
  }
  const x = readJson(path.join(getCache(), 'claude-usage.json'));
  if (!x) return null;
  const ageMin = Math.round((now - (x.saved_ms || 0)) / 60e3);
  if (ageMin > 7 * 24 * 60) return null;
  const pct = (w) => {
    if (!w || w.used_percentage == null) return null;
    const rs = toMs(w.resets_at);
    if (rs && rs < now) return 0;
    return Math.round(Number(w.used_percentage));
  };
  const note = ageMin >= 60
    ? `(${ageMin >= 1440 ? Math.round(ageMin / 1440) + '일' : Math.round(ageMin / 60) + '시간'} 전)`
    : null;
  return makeSegment('Claude', pct(x.five_hour), pct(x.seven_day), note);
}

function codexUsage(liveAccountRateLimits) {
  const now = Date.now();
  if (Array.isArray(liveAccountRateLimits) && liveAccountRateLimits.length) {
    const r = liveAccountRateLimits.find((x) => /codex/i.test(x.limit_id || '')) || liveAccountRateLimits[0];
    if (r) {
      const ws = [r.primary_limit, r.secondary_limit].filter(Boolean);
      const five = ws.find((w) => w.window_minutes && w.window_minutes <= 600) || r.primary_limit;
      const week = ws.find((w) => w.window_minutes && w.window_minutes >= 1440) || r.secondary_limit;
      const pct = (w) => (w && w.used_percent != null ? Math.round(Number(w.used_percent)) : null);
      const a = pct(five), b = pct(week === five ? null : week);
      if (a != null || b != null) {
        const windows = [];
        if (a != null) windows.push({ label: '5시간', kind: '5시간', used: a, resetsAt: five && five.resets_at ? toMs(five.resets_at) : null });
        if (b != null) windows.push({ label: '주간', kind: '주간', used: b, resetsAt: week && week.resets_at ? toMs(week.resets_at) : null });
        writeCache('codex', { key: 'codex', name: 'Codex', ok: true, source: 'codex-statusline', windows }, `${a}|${b}`);
        return makeSegment('Codex', a, b);
      }
    }
  }
  const cx = readJson(path.join(getCache(), 'codex-usage.json'));
  refreshIfStale('codex', cx, Number(process.env.CODEX_USAGE_REFRESH_MIN || 10));
  if (!cx || !cx.saved_ms || now - cx.saved_ms >= 6 * 3600e3 || !Array.isArray(cx.windows)) return null;
  const usedOf = (label) => {
    const w = cx.windows.find((item) => (item.kind || item.label) === label);
    if (!w || w.used == null) return null;
    const rs = toMs(w.resetsAt);
    if (rs && rs < now) return 0;
    return Math.round(Number(w.used));
  };
  return makeSegment('Codex', usedOf('5시간'), usedOf('주간'));
}

function parseAgyQuota(quota) {
  if (!quota || typeof quota !== 'object') return [];
  const now = Date.now();
  const windows = [];
  for (const [key, bucket] of Object.entries(quota)) {
    if (!bucket || typeof bucket !== 'object') continue;
    let used = null;
    if (bucket.remaining_fraction != null && !isNaN(Number(bucket.remaining_fraction))) {
      used = Math.max(0, Math.min(100, (1 - Number(bucket.remaining_fraction)) * 100));
    } else if (bucket.used_percentage != null && !isNaN(Number(bucket.used_percentage))) {
      used = Math.max(0, Math.min(100, Number(bucket.used_percentage)));
    }
    if (used == null) continue;
    const kind = /week|7d|주간/i.test(key) ? '주간' : /5h|hour|5시간/i.test(key) ? '5시간' : null;
    const groupRaw = key.replace(/[-_ ]?(5h|weekly|week|7d|hour|5시간|주간)$/i, '').trim();
    const group = groupRaw ? groupRaw.replace(/^gemini$/i, 'Gemini') : 'Agy';
    const resetsAt = bucket.reset_time != null
      ? toMs(bucket.reset_time)
      : (bucket.reset_in_seconds != null && !isNaN(Number(bucket.reset_in_seconds))
        ? now + Number(bucket.reset_in_seconds) * 1000 : null);
    windows.push({
      label: kind ? `${group} ${kind}` : key,
      kind,
      group,
      used,
      resetsAt,
      idle: false,
    });
  }
  return windows;
}

function formatAgyWindows(windows) {
  const now = Date.now();
  const GENERIC = /^(remaining|used|usage|quota|limit|percent|할당량)$/i;
  const ws = (windows || []).filter((w) => w && w.used != null).map((w) => {
    const rs = toMs(w.resetsAt);
    return { ...w, used: rs && rs < now ? 0 : Number(w.used) };
  });
  if (!ws.length) return null;
  if (ws.some((w) => w.kind || /^(5시간|주간)$/.test(w.label))) {
    const kmax = (k) => {
      const xs = ws.filter((w) => (w.kind || w.label) === k);
      return xs.length ? Math.round(Math.max(...xs.map((w) => w.used))) : null;
    };
    return makeSegment('Agy', kmax('5시간'), kmax('주간'));
  }
  const short = (l) => String(l).replace(/^gemini[-_ ]?/i, '').replace(/[-_ ]?(preview|latest|exp\S*)$/i, '').split(/[-_ ]/).filter((t) => !/^\d/.test(t)).slice(-1)[0] || String(l);
  const items = [...ws].sort((a, b) => b.used - a.used).slice(0, 2).map((w) => {
    const p = Math.round(w.used);
    return { text: `${ws.length > 1 && !GENERIC.test(w.label) ? short(w.label) + ' ' : ''}${p}%`, pct: p };
  });
  return items.length ? { label: 'Agy', items, note: null } : null;
}

function agyUsage(liveQuota) {
  const now = Date.now();
  const liveWindows = parseAgyQuota(liveQuota);
  if (liveWindows.length) {
    const sig = liveWindows.map((w) => `${w.label}:${Math.round(w.used)}`).sort().join(',');
    writeCache('agy', { key: 'agy', name: 'Antigravity (agy)', ok: true, source: 'agy-statusline', asOf: now, windows: liveWindows, text: null }, sig);
    return formatAgyWindows(liveWindows);
  }
  const ag = readJson(path.join(getCache(), 'agy-usage.json'));
  refreshIfStale('agy', ag, Number(process.env.AGY_USAGE_REFRESH_MIN || 15));
  if (!ag || !ag.saved_ms || now - ag.saved_ms >= 6 * 3600e3 || !Array.isArray(ag.windows) || !ag.windows.length) return null;
  return formatAgyWindows(ag.windows);
}

function readAutopilot(cwd) {
  let d = cwd;
  for (let i = 0; i < 6 && d; i++) {
    const f = path.join(d, '.agents', 'autopilot', 'current.env');
    if (fs.existsSync(f)) {
      const t = fs.readFileSync(f, 'utf8');
      const dl = Number((t.match(/^DEADLINE=(\d+)/m) || [])[1]);
      const stop = fs.existsSync(path.join(d, '.agents', 'autopilot', 'stop'));
      const hm = dl ? new Date(dl * 1000).toTimeString().slice(0, 5) : '';
      return `✈ autopilot${hm ? ' ~' + hm : ''}${stop ? ' (멈추는 중)' : ''}`;
    }
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}

function readClaudeSubagents(cwd) {
  let d = cwd;
  for (let i = 0; i < 6 && d; i++) {
    const dir = path.join(d, '.agents', 'runs', 'subagents');
    if (fs.existsSync(dir)) {
      const run = [];
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.json')) continue;
        try {
          const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
          if (m.status !== 'running') continue;
          let mt = m.start;
          try { mt = Math.max(mt, fs.statSync(m.transcript).mtimeMs); } catch (_) {}
          if (Date.now() - mt < 30 * 60e3) run.push({ label: m.label || m.type, last: mt });
        } catch (_) {}
      }
      if (!run.length) return null;
      const last = Math.max(...run.map((r) => r.last));
      const s = Math.round((Date.now() - last) / 1000);
      const agoTxt = s < 60 ? `${s}초 전` : `${Math.floor(s / 60)}분 전`;
      const names = [...new Set(run.map((r) => r.label))].join('·');
      return { text: `🧩 ${names}${run.length > 1 ? ' ' + run.length + '개' : ''} ${agoTxt}${s > 300 ? ' ⚠' : ''}`, stale: s > 300 };
    }
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}

function readAgySubagents(payload) {
  const subs = Array.isArray(payload && payload.subagents) ? payload.subagents : [];
  const active = subs.filter((s) => s && (s.status === 'running' || s.status === 'waiting'));
  if (!active.length) return null;
  const names = [...new Set(active.map((s) => s.role || s.name || s.type || 'subagent'))].slice(0, 2).join('·');
  return { text: `🧩 ${names}${active.length > 1 ? ' ' + active.length + '개' : ''}`, stale: false };
}

const ROLE_LABEL = {
  'test-writer': '테스트', implementer: '구현', reviewer: '리뷰',
  'doc-writer': '문서', 'design-reviewer': '설계검토', 'spec-reader': '되읽기',
  simplifier: '정리', github: 'GitHub', doctor: '점검',
};

function isPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

function readHeadTail(file) {
  const st = fs.statSync(file);
  const fd = fs.openSync(file, 'r');
  try {
    const headLen = Math.min(st.size, 256);
    const headBuf = Buffer.alloc(headLen);
    if (headLen) fs.readSync(fd, headBuf, 0, headLen, 0);
    const tailLen = Math.min(st.size, 512);
    const tailBuf = Buffer.alloc(tailLen);
    if (tailLen) fs.readSync(fd, tailBuf, 0, tailLen, Math.max(0, st.size - tailLen));
    return { head: headBuf.toString('utf8'), tail: tailBuf.toString('utf8'), mtimeMs: st.mtimeMs };
  } finally {
    fs.closeSync(fd);
  }
}

function readActiveDelegates(cwd) {
  const now = Date.now();
  let d = cwd;
  for (let i = 0; i < 6 && d; i++) {
    const dir = path.join(d, '.agents', 'runs');
    if (fs.existsSync(dir)) {
      let logs;
      try {
        logs = fs.readdirSync(dir)
          .filter((f) => f.endsWith('.out.md.log') && !f.startsWith('sub-'))
          .map((f) => {
            const p = path.join(dir, f);
            try { return { p, mtimeMs: fs.statSync(p).mtimeMs }; } catch (_) { return null; }
          })
          .filter((x) => x && now - x.mtimeMs < 60 * 60e3)
          .sort((a, b) => b.mtimeMs - a.mtimeMs)
          .slice(0, 10);
      } catch (_) { return null; }
      const run = [];
      for (const item of logs) {
        const base = item.p.slice(0, -4); // remove .log
        if (fs.existsSync(`${base}.done`)) continue;
        let alive = false;
        for (const pf of [`${base}.pid`, `${base}.runner.pid`]) {
          try {
            const pid = fs.readFileSync(pf, 'utf8').trim();
            if (isPidAlive(pid)) { alive = true; break; }
          } catch (_) {}
        }
        if (!alive) continue;
        let info;
        try { info = readHeadTail(item.p); } catch (_) { continue; }
        if (/\] 종료 \(코드/.test(info.tail)) continue;
        const firstLine = info.head.split(/\r?\n/)[0] || '';
        const role = (firstLine.match(/\brole=([^\s]+)/) || [])[1] || '';
        const eng = (firstLine.match(/\bengine=([^\s]+)/) || [])[1] || '';
        run.push({ label: ROLE_LABEL[role] || role || '위임', engine: eng, last: info.mtimeMs });
      }
      if (!run.length) return null;
      const last = Math.max(...run.map((r) => r.last));
      const s = Math.max(0, Math.round((now - last) / 1000));
      const agoTxt = s < 60 ? `${s}초 전` : `${Math.floor(s / 60)}분 전`;
      const stale = s > 300;
      const text = run.length === 1
        ? `⚙ ${run[0].label}${run[0].engine ? `(${run[0].engine})` : ''} ${agoTxt}${stale ? ' ⚠' : ''}`
        : `⚙ ${[...new Set(run.map((r) => r.label))].join('·')} ${run.length}개 ${agoTxt}${stale ? ' ⚠' : ''}`;
      return { text, stale };
    }
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return null;
}

function fmtAic(v) {
  return v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : String(Math.round(v));
}

function copilotSessionDir() {
  const home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
  return path.join(home, 'session-state');
}

function copilotUsage(p, isCopilotConductor = false) {
  const now = Date.now();
  const dt = new Date(now);
  const currentMonthKey = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
  const cp = readJson(path.join(getCache(), 'copilot-usage.json'));
  if (fs.existsSync(copilotSessionDir())) {
    refreshIfStale('copilot', cp, Number(process.env.COPILOT_USAGE_REFRESH_MIN || 5));
  }
  const sameMonth = !!(cp && cp.ok && (!cp.monthKey || cp.monthKey === currentMonthKey));
  const cachedMonthAic = sameMonth && typeof cp.monthAic === 'number' && isFinite(cp.monthAic) ? cp.monthAic : null;
  const cachedMonthPru = sameMonth && typeof cp.monthPru === 'number' && isFinite(cp.monthPru) ? cp.monthPru : null;
  const confLimit = Number(readConfValue('COPILOT_MONTHLY_AIC') || 0);
  const monthlyLimit = (isFinite(confLimit) && confLimit > 0)
    ? confLimit
    : (sameMonth && cp.monthlyLimit > 0 ? Number(cp.monthlyLimit) : 0);

  if (!isCopilotConductor) {
    if (cachedMonthAic == null && cachedMonthPru == null) return null;
    if (monthlyLimit > 0) {
      const aic = cachedMonthAic || 0;
      const pct = Math.max(0, Math.min(100, Math.round((aic / monthlyLimit) * 100)));
      return { label: 'Copilot', items: [{ text: `월 ${pct}% (${fmtAic(aic)}/${monthlyLimit})`, pct }], note: null };
    }
    if (cachedMonthAic > 0) {
      return { label: 'Copilot', items: [{ text: `월 ${fmtAic(cachedMonthAic)} AIC`, pct: 0 }], note: null };
    }
    if (cachedMonthPru > 0) {
      return { label: 'Copilot', items: [{ text: `월 ${cachedMonthPru} PRU`, pct: 0 }], note: null };
    }
    return null;
  }

  const items = [];
  if (p && typeof p === 'object') {
    const q = p.quota || p.plan || {};
    const usedPct = q.used_percentage ?? q.usedPercent ?? p.quota_used_percentage ?? p.plan_used_percentage;
    if (usedPct != null && !isNaN(Number(usedPct))) {
      const pct = Math.max(0, Math.min(100, Math.round(Number(usedPct))));
      items.push({ text: `Plan ${pct}%`, pct });
    }
    const aiUsed = p.ai_used && typeof p.ai_used === 'object' ? p.ai_used : null;
    const formattedAic = aiUsed && typeof aiUsed.formatted === 'string' && aiUsed.formatted.trim();
    const nanoAiu = (aiUsed && (aiUsed.total_nano_aiu ?? aiUsed.totalNanoAiu)) ?? p.total_nano_aiu ?? p.totalNanoAiu;
    const rawAic = (p.usage && (p.usage.ai_credits ?? p.usage.aiCredits))
      ?? (p.session && (p.session.ai_credits ?? p.session.aiCredits))
      ?? p.ai_credits ?? p.aiCredits
      ?? (nanoAiu != null && !isNaN(Number(nanoAiu)) ? Number(nanoAiu) / 1e9 : null);
    let liveAic = null;
    if (formattedAic) {
      items.push({ text: /AIC$/i.test(formattedAic) ? formattedAic : `${formattedAic} AIC`, pct: 0 });
      const m = formattedAic.match(/[\d.]+/);
      if (m) liveAic = Number(m[0]);
    } else if (rawAic != null && !isNaN(Number(rawAic))) {
      liveAic = Number(rawAic);
      items.push({ text: `${fmtAic(liveAic)} AIC`, pct: 0 });
    }
    const pr = (p.cost && (p.cost.total_premium_requests ?? p.cost.totalPremiumRequests))
      ?? (p.usage && (p.usage.premium_requests ?? p.usage.premiumRequests))
      ?? p.premium_requests ?? p.premiumRequests;
    if (!items.length && pr != null && !isNaN(Number(pr))) {
      items.push({ text: `${Number(pr)} PRU`, pct: 0 });
    }
    const effMonth = cachedMonthAic != null
      ? (liveAic != null ? Math.max(cachedMonthAic, liveAic) : cachedMonthAic)
      : null;
    if (monthlyLimit > 0 && effMonth != null) {
      const pct = Math.max(0, Math.min(100, Math.round((effMonth / monthlyLimit) * 100)));
      items.push({ text: items.length ? `월 ${pct}%` : `월 ${pct}% (${fmtAic(effMonth)}/${monthlyLimit})`, pct });
    } else if (effMonth != null && effMonth > 0 && (liveAic == null || effMonth > liveAic + 0.005)) {
      items.push({ text: items.length ? `월 ${fmtAic(effMonth)}` : `월 ${fmtAic(effMonth)} AIC`, pct: 0 });
    }
  }
  return items.length ? { label: 'Copilot', items, note: null } : null;
}

function buildStatusData(engine, payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const warn = getWarn();
  let cwd = process.cwd();
  let head = { model: 'Agent Kit', ctx: null, state: null };
  let usages = [];
  let subagent = null;

  if (engine === 'codex') {
    const th = p.thread || {}, model = th.model || {};
    cwd = (th.workspace && th.workspace.cwd) || p.cwd || process.cwd();
    head.model = [model.display_name || 'Codex', model.reasoning_level].filter(Boolean).join(' ');
    const ctx = th.usage && th.usage.context && th.usage.context.used_percentage;
    if (ctx != null) head.ctx = Math.round(Number(ctx));
    if (th.agent && th.agent.state && th.agent.state !== 'ready') head.state = th.agent.state;
    // 자기 엔진 우선: Codex → Claude → Agy → Copilot(이번 달 기록 시)
    usages = [
      () => codexUsage(p.account && p.account.rate_limits),
      () => claudeUsage(null),
      () => agyUsage(null),
      () => copilotUsage(null, false),
    ];
  } else if (engine === 'agy') {
    cwd = (p.workspace && (p.workspace.project_dir || p.workspace.current_dir)) || p.cwd || process.cwd();
    const mName = p.model && (p.model.display_name || p.model.id);
    const effort = p.model && p.model.effort;
    const hasEffortInName = !!(mName && effort && new RegExp(`\\b${String(effort).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(mName));
    head.model = [mName || 'Antigravity', effort && !hasEffortInName ? effort : null].filter(Boolean).join(' ');
    const ctx = p.context_window && p.context_window.used_percentage;
    if (ctx != null) head.ctx = Math.round(Number(ctx));
    if (p.agent_state && p.agent_state !== 'idle' && p.agent_state !== 'ready') head.state = p.agent_state;
    // 자기 엔진 우선: Agy → Claude → Codex → Copilot(이번 달 기록 시)
    usages = [
      () => agyUsage(p.quota),
      () => claudeUsage(null),
      () => codexUsage(null),
      () => copilotUsage(null, false),
    ];
    try { subagent = readAgySubagents(p); } catch (_) {}
  } else if (engine === 'copilot') {
    cwd = (p.workspace && (p.workspace.project_dir || p.workspace.current_dir))
      || (p.session && p.session.cwd)
      || p.cwd || p.directory || process.cwd();
    const mName = typeof p.model === 'string'
      ? p.model
      : (p.model && (p.model.display_name || p.model.name || p.model.id));
    head.model = mName || 'Copilot';
    const cw = p.context_window || p.context || {};
    let ctx = cw.used_percentage ?? p.context_percentage;
    if (ctx == null && cw.current_tokens != null && cw.token_limit > 0) {
      ctx = (Number(cw.current_tokens) / Number(cw.token_limit)) * 100;
    }
    if (ctx != null && !isNaN(Number(ctx))) head.ctx = Math.round(Number(ctx));
    // 자기 엔진 우선: Copilot(세션 AIC + 이번 달 합산) → Claude → Codex → Agy
    usages = [
      () => copilotUsage(p, true),
      () => claudeUsage(null),
      () => codexUsage(null),
      () => agyUsage(null),
    ];
  } else {
    cwd = (p.workspace && (p.workspace.project_dir || p.workspace.current_dir)) || p.cwd || process.cwd();
    head.model = (p.model && (p.model.display_name || p.model.id)) || 'Claude Code';
    const ctx = p.context_window && p.context_window.used_percentage;
    if (ctx != null) head.ctx = Math.round(Number(ctx));
    // 자기 엔진 우선: Claude → Codex → Agy → Copilot(이번 달 기록 시)
    usages = [
      () => claudeUsage(p.rate_limits),
      () => codexUsage(null),
      () => agyUsage(null),
      () => copilotUsage(null, false),
    ];
    try { subagent = readClaudeSubagents(cwd); } catch (_) {}
  }

  let autopilot = null;
  try { autopilot = readAutopilot(cwd); } catch (_) {}
  let delegate = null;
  try { delegate = readActiveDelegates(cwd); } catch (_) {}
  const resolvedUsages = [];
  for (const fn of usages) {
    try { const seg = fn(); if (seg) resolvedUsages.push(seg); } catch (_) {}
  }
  return { engine, warn, autopilot, head, usages: resolvedUsages, delegate, subagent };
}

module.exports = {
  buildStatusData,
  getKit,
  levelOf,
  parseAgyQuota,
  resolveAgyBin,
};
