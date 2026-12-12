#!/usr/bin/env node
// Codex 상태줄 제공자 (MCP stdio 서버) — Codex 가 지휘자일 때 Claude Code 상태줄과 같은 정보를 보여 준다.
//   ✈ autopilot ~07:30 │ GPT-6.2 high · ctx 22% │ Codex 5h 39% · 7d 15% │ Claude 5h 34% · 7d 12% │ Agy 5h 3% · 7d 8%
// Codex 사용량은 Codex 가 넘겨 주는 상태(snapshot)에서 바로 읽고, 키트 캐시(cache/codex-usage.json)에도 남긴다.
// Claude·Agy 는 키트 캐시를 읽는다 (Agy 는 오래되면 뒤에서 usage.js 로 갱신, Claude 는 Claude Code 가 마지막으로 기록한 값).
// 등록: node ~/.agent-kit/bin/conductor-setup.js codex --statusline   (Codex 의 /statusline 에서 제공자로 고른다)
// 형식: openai/codex 의 create-statusline 스킬 (resources/read 로 UI 트리 JSON 을 돌려준다)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit');
const CACHE = path.join(KIT, 'cache');
const WARN = Number(process.env.USAGE_WARN_PERCENT || 90);
const URI = 'ui://agent-kit/footer';
const TOOL = {
  name: 'statusline',
  title: 'agent-kit (Claude·Codex·Agy 사용량)',
  description: 'agent-kit 상태줄: 자리 비움, 모델, 컨텍스트, Codex·Claude·Agy 사용량.',
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: URI }] } },
};

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const T = (s, color) => (color ? { type: 'text', props: { color }, children: [s] } : { type: 'text', children: [s] });
const lvl = (p) => (p >= WARN ? 'red' : p >= 70 ? 'yellow' : 'green');
const SEP = T('│', 'status-metadata');

function seg(label, a, b, note) {   // [라벨, 5h, 7d] → 노드들 (값이 없으면 null)
  if (a == null && b == null) return null;
  const k = [T(label, 'status-limit')];
  if (a != null) k.push(T(`5h ${a}%`, lvl(a)));
  if (b != null) k.push(T(`7d ${b}%`, lvl(b)));
  if (note) k.push(T(note, 'status-metadata'));
  return k;
}
const winPct = (w) => (w && w.used_percent != null ? Math.round(w.used_percent) : null);
let lastCodexSave = 0;
function codexFromSnapshot(state) {
  const rls = (state.account && state.account.rate_limits) || [];
  const r = rls.find((x) => /codex/i.test(x.limit_id || '')) || rls[0];
  if (!r) return null;
  // 5시간 창·주간 창을 window_minutes 로 구분 (없으면 primary=5h, secondary=7d)
  const ws = [r.primary_limit, r.secondary_limit].filter(Boolean);
  const five = ws.find((w) => w.window_minutes && w.window_minutes <= 600) || r.primary_limit;
  const week = ws.find((w) => w.window_minutes && w.window_minutes >= 1440) || r.secondary_limit;
  const a = winPct(five), b = winPct(week === five ? null : week);
  // 키트 캐시에도 남긴다 (Claude Code 상태줄·usage.sh·자리 비움 한도 대기가 함께 씀) — 1분에 한 번만
  if (Date.now() - lastCodexSave > 60e3 && (a != null || b != null)) {
    lastCodexSave = Date.now();
    try {
      fs.mkdirSync(CACHE, { recursive: true });
      const windows = [];
      if (a != null) windows.push({ label: '5시간', kind: '5시간', used: a, resetsAt: five && five.resets_at ? five.resets_at * 1000 : null });
      if (b != null) windows.push({ label: '주간', kind: '주간', used: b, resetsAt: week && week.resets_at ? week.resets_at * 1000 : null });
      fs.writeFileSync(path.join(CACHE, 'codex-usage.json'), JSON.stringify({ key: 'codex', name: 'Codex', ok: true, source: 'codex-statusline', windows, saved_ms: Date.now() }));
    } catch (_) {}
  }
  return seg('Codex', a, b);
}
function claudeFromCache() {
  const x = readJson(path.join(CACHE, 'claude-usage.json')); if (!x) return null;
  const nowMs = Date.now();
  const toMs = (v) => (v == null ? null : typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v));
  const p = (w) => {
    if (!w || w.used_percentage == null) return null;
    const rs = toMs(w.resets_at);
    if (rs && !isNaN(rs) && rs < nowMs) return 0;
    return Math.round(w.used_percentage);
  };
  const a = p(x.five_hour), b = p(x.seven_day);
  const ageMin = Math.round((Date.now() - (x.saved_ms || 0)) / 60e3);
  if (ageMin > 7 * 24 * 60) return null;
  return seg('Claude', a, b, ageMin >= 60 ? `(${ageMin >= 1440 ? Math.round(ageMin / 1440) + '일' : Math.round(ageMin / 60) + '시간'} 전)` : null);
}
let agyRefreshTried = 0;
function agyFromCache() {
  const x = readJson(path.join(CACHE, 'agy-usage.json'));
  if (!process.env.AK_STATUSLINE_CHECK && (!x || Date.now() - x.saved_ms > 15 * 60e3) && Date.now() - agyRefreshTried > 3 * 60e3) {   // 뒤에서 갱신 (기다리지 않음)
    agyRefreshTried = Date.now();
    try { const { spawn } = require('child_process'); spawn(process.execPath, [path.join(__dirname, 'usage.js'), '--engine', 'agy', '--json'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch (_) {}
  }
  if (!x || !x.windows || Date.now() - x.saved_ms > 6 * 3600e3) return null;
  const ws = x.windows.filter((w) => w.used != null);
  const kmax = (k) => { const xs = ws.filter((w) => (w.kind || w.label) === k); return xs.length ? Math.round(Math.max(...xs.map((w) => w.used))) : null; };
  return seg('Agy', kmax('5시간'), kmax('주간'));
}
function autopilot(cwd) {
  let d = cwd;
  for (let i = 0; i < 6 && d; i++) {
    const f = path.join(d, '.agents', 'autopilot', 'current.env');
    if (fs.existsSync(f)) {
      const t = fs.readFileSync(f, 'utf8'); const dl = Number((t.match(/^DEADLINE=(\d+)/m) || [])[1]);
      const stop = fs.existsSync(path.join(d, '.agents', 'autopilot', 'stop'));
      return [T(`✈ autopilot${dl ? ' ~' + new Date(dl * 1000).toTimeString().slice(0, 5) : ''}${stop ? ' (멈추는 중)' : ''}`, 'cyan')];
    }
    const up = path.dirname(d); if (up === d) break; d = up;
  }
  return null;
}
function render(state) {
  const th = state.thread || {}, model = th.model || {};
  const groups = [];
  try { const ap = autopilot((th.workspace && th.workspace.cwd) || process.cwd()); if (ap) groups.push(ap); } catch (_) {}
  const m = [T([model.display_name || 'Codex', model.reasoning_level].filter(Boolean).join(' '), 'status-model')];
  const ctx = th.usage && th.usage.context && th.usage.context.used_percentage;
  if (ctx != null) m.push(T(`ctx ${Math.round(ctx)}%`, 'status-usage'));
  if (th.agent && th.agent.state && th.agent.state !== 'ready') m.push(T(th.agent.state, 'status-state'));
  groups.push(m);
  for (const f of [() => codexFromSnapshot(state), claudeFromCache, agyFromCache]) { try { const g = f(); if (g) groups.push(g); } catch (_) {} }
  const children = [];
  groups.forEach((g, i) => { if (i) children.push(SEP); children.push(...g); });
  return { type: 'row', props: { gap: 1, rowGap: 0, wrap: 'wrap' }, children };
}

function respond(method, params) {
  switch (method) {
    case 'initialize': return { protocolVersion: (params && params.protocolVersion) || '2025-06-18', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'agent-kit-statusline', version: '1.0' } };
    case 'ping': return {};
    case 'tools/list': return { tools: [TOOL] };
    case 'tools/call':
      if (!params || params.name !== TOOL.name) throw Object.assign(new Error('Unknown tool'), { code: -32602 });
      return { content: [{ type: 'text', text: `agent-kit 상태줄입니다. Codex 의 /statusline 에서 제공자로 고르세요 (${URI}).` }] };
    case 'resources/list': return { resources: [{ name: 'footer', uri: URI, mimeType: 'application/json' }] };
    case 'resources/templates/list': return { resourceTemplates: [] };
    case 'resources/read': {
      if (!params || params.uri !== URI) throw Object.assign(new Error('Unknown resource URI'), { code: -32602 });
      const state = (params._meta && params._meta['com.openai/codex-statusline-state']) || {};
      let tree; try { tree = render(state); } catch (_) { tree = T('agent-kit'); }   // 무슨 일이 있어도 올바른 응답을 돌려준다 (오류면 Codex 가 갱신을 멈춤)
      return { contents: [{ uri: URI, mimeType: 'application/json', text: JSON.stringify(tree) }] };
    }
    default: throw Object.assign(new Error('Method not found'), { code: -32601 });
  }
}

if (require.main === module) {
  const rl = require('readline').createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let req; try { req = JSON.parse(line); } catch (_) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'); return; }
    if (!req || typeof req.method !== 'string') { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req && req.id != null ? req.id : null, error: { code: -32600, message: 'Invalid request' } }) + '\n'); return; }
    if (!('id' in req)) return;   // 알림(notifications/initialized 등)
    let reply;
    try { reply = { jsonrpc: '2.0', id: req.id, result: respond(req.method, req.params || {}) }; }
    catch (e) { reply = { jsonrpc: '2.0', id: req.id, error: { code: e.code || -32603, message: e.message } }; }
    process.stdout.write(JSON.stringify(reply) + '\n');
  });
}
module.exports = { render };
