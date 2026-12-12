#!/usr/bin/env node
// Claude Code 상태줄: Claude Code 가 화면을 그릴 때마다 JSON 을 stdin 으로 넘긴다.
//  1) rate_limits(5시간·주간 사용률)를 ~/.agent-kit/cache/claude-usage.json 에 저장 → usage.js 가 읽음
//  2) 한 줄 표시:  Opus 5.5 · ctx 22% │ Claude 5h 34% · 7d 12% │ Codex 5h 39% · 7d 15% │ Agy 5h 3% · 7d 8%
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit');
const CACHE = path.join(KIT, 'cache');
const WARN = Number(process.env.USAGE_WARN_PERCENT || 90);
let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  let j = {}; try { j = JSON.parse(input || '{}'); } catch (_) {}
  const rl = j.rate_limits || {};
  if (rl.five_hour || rl.seven_day) {
    try { fs.mkdirSync(CACHE, { recursive: true });
          fs.writeFileSync(path.join(CACHE, 'claude-usage.json'), JSON.stringify({ ...rl, saved_ms: Date.now() })); } catch (_) {}
  }
  const c = (p) => (p >= WARN ? '\x1b[31m' : p >= 70 ? '\x1b[33m' : '\x1b[32m');
  const pct = (w) => (w && w.used_percentage != null ? Math.round(w.used_percentage) : null);
  const seg = (label, a, b) => {
    const parts = [];
    if (a != null) parts.push(`${c(a)}5h ${a}%\x1b[0m`);
    if (b != null) parts.push(`${c(b)}7d ${b}%\x1b[0m`);
    return parts.length ? `${label} ${parts.join(' · ')}` : null;
  };
  const out = [];
  const model = j.model && (j.model.display_name || j.model.id);
  const ctx = j.context_window && j.context_window.used_percentage;
  out.push([model, ctx != null ? `ctx ${Math.round(ctx)}%` : null].filter(Boolean).join(' · ') || 'Claude Code');
  const cl = seg('Claude', pct(rl.five_hour), pct(rl.seven_day)); if (cl) out.push(cl);
  // Codex·Antigravity: usage.js 가 남긴 캐시를 읽고, 오래됐으면 뒤에서 다시 조회해 둔다 (상태줄은 기다리지 않음)
  const readCache = (k) => { try { return JSON.parse(fs.readFileSync(path.join(CACHE, `${k}-usage.json`), 'utf8')); } catch (_) { return null; } };
  const refreshIfStale = (k, x, maxMin) => {
    if (process.env.AK_STATUSLINE_CHECK) return;
    const lock = path.join(CACHE, `${k}-refresh.lock`);
    try {
      if (x && Date.now() - x.saved_ms < maxMin * 60e3) return;
      try { if (Date.now() - fs.statSync(lock).mtimeMs < 3 * 60e3) return; } catch (_) {}   // 3분 안에 이미 시도함
      fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(lock, String(Date.now()));
      const { spawn } = require('child_process');
      const child = spawn(process.execPath, [path.join(__dirname, 'usage.js'), '--engine', k, '--json'],
                          { detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
      child.unref();
    } catch (_) {}
  };
  const usedOf = (x, label) => { const w = x && Array.isArray(x.windows) && x.windows.find((w) => w.label === label); return w ? Math.round(w.used) : null; };
  const fresh = (x) => x && Date.now() - x.saved_ms < 6 * 3600e3;   // 6시간 넘은 값은 표시하지 않음

  const cx = readCache('codex');
  refreshIfStale('codex', cx, Number(process.env.CODEX_USAGE_REFRESH_MIN || 10));
  if (fresh(cx)) { const s = seg('Codex', usedOf(cx, '5시간'), usedOf(cx, '주간')); if (s) out.push(s); }

  const ag = readCache('agy');
  refreshIfStale('agy', ag, Number(process.env.AGY_USAGE_REFRESH_MIN || 15));
  if (fresh(ag) && ag.windows && ag.windows.length) {
    const GENERIC = /^(remaining|used|usage|quota|limit|percent|할당량)$/i;
    const ws = ag.windows.filter((w) => w.used != null);
    const kmax = (k) => { const xs = ws.filter((w) => (w.kind || w.label) === k); return xs.length ? Math.round(Math.max(...xs.map((w) => w.used))) : null; };
    let top = [];
    if (ws.some((w) => w.kind || /^(5시간|주간)$/.test(w.label))) {
      // Claude·Codex와 같은 모양: "Agy 5h 3% · 7d 9%" (모델이 여럿이면 가장 많이 쓴 값)
      const s = seg('Agy', kmax('5시간'), kmax('주간')); if (s) out.push(s);
    } else {
      // 창 구분이 없으면 많이 쓴 순서로 최대 2개, 의미 없는 이름("Remaining")은 빼고 표시
      const short = (l) => String(l).replace(/^gemini[-_ ]?/i, '').replace(/[-_ ]?(preview|latest|exp\S*)$/i, '').split(/[-_ ]/).filter((t) => !/^\d/.test(t)).slice(-1)[0] || String(l);
      top = [...ws].sort((a, b) => b.used - a.used).slice(0, 2)
        .map((w) => `${c(Math.round(w.used))}${ws.length > 1 && !GENERIC.test(w.label) ? short(w.label) + ' ' : ''}${Math.round(w.used)}%\x1b[0m`);
    }
    if (top.length) out.push(`Agy ${top.join(' · ')}`);
  }
  // 자리 비움 실행 중이면 맨 앞에 표시 (프로젝트 메인 체크아웃 또는 worktree 의 .agents/autopilot/current.env)
  try {
    let d = (j.workspace && (j.workspace.project_dir || j.workspace.current_dir)) || j.cwd || process.cwd();
    for (let i = 0; i < 6 && d; i++) {
      const f = path.join(d, '.agents', 'autopilot', 'current.env');
      if (fs.existsSync(f)) {
        const t = fs.readFileSync(f, 'utf8'); const dl = Number((t.match(/^DEADLINE=(\d+)/m) || [])[1]);
        const stop = fs.existsSync(path.join(d, '.agents', 'autopilot', 'stop'));
        const hm = dl ? new Date(dl * 1000).toTimeString().slice(0, 5) : '';
        out.unshift(`\x1b[36m✈ autopilot${hm ? ' ~' + hm : ''}${stop ? ' (멈추는 중)' : ''}\x1b[0m`);
        break;
      }
      const up = path.dirname(d); if (up === d) break; d = up;
    }
  } catch (_) {}
  // 진행 중인 Claude 서브에이전트 (subagent-hook.js 기록): "🧩 구현·리뷰 2개 12초 전" — 5분 넘게 조용하면 노란색 ⚠
  try {
    let d = (j.workspace && (j.workspace.project_dir || j.workspace.current_dir)) || j.cwd || process.cwd();
    for (let i = 0; i < 6 && d; i++) {
      const dir = path.join(d, '.agents', 'runs', 'subagents');
      if (fs.existsSync(dir)) {
        const run = [];
        for (const f of fs.readdirSync(dir)) {
          if (!f.endsWith('.json')) continue;
          try {
            const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); if (m.status !== 'running') continue;
            let mt = m.start; try { mt = Math.max(mt, fs.statSync(m.transcript).mtimeMs); } catch (_) {}
            if (Date.now() - mt < 30 * 60e3) run.push({ label: m.label || m.type, last: mt });
          } catch (_) {}
        }
        if (run.length) {
          const last = Math.max(...run.map((r) => r.last)), s = Math.round((Date.now() - last) / 1000);
          const agoTxt = s < 60 ? `${s}초 전` : `${Math.floor(s / 60)}분 전`;
          const names = [...new Set(run.map((r) => r.label))].join('·');
          out.push(`${s > 300 ? '\x1b[33m' : '\x1b[36m'}🧩 ${names}${run.length > 1 ? ' ' + run.length + '개' : ''} ${agoTxt}${s > 300 ? ' ⚠' : ''}\x1b[0m`);
        }
        break;
      }
      const up = path.dirname(d); if (up === d) break; d = up;
    }
  } catch (_) {}
  process.stdout.write(out.join(' \x1b[2m│\x1b[0m '));
});
