#!/usr/bin/env node
// Codex 상태줄 제공자 (MCP stdio 서버) — Claude Code·Antigravity 상태줄과 같은 공통 코어(usage-bar.js)를 쓴다.
//   ✈ autopilot ~07:30 │ GPT-6.2 high · ctx 22% │ Codex 5h 39% · 7d 15% │ Claude 5h 34% · 7d 12% │ Agy 5h 3% · 7d 8%
// 등록: ak codex 가 세션 전용으로 연결 (켜기·끄기: ak statusline on|off codex)
// 형식: openai/codex 의 create-statusline 스킬 (resources/read 로 UI 트리 JSON 을 돌려준다)
'use strict';
const { buildStatusData, levelOf } = require('./usage-bar');

const URI = 'ui://agent-kit/footer';
const TOOL = {
  name: 'statusline',
  title: 'agent-kit (Claude·Codex·Agy 사용량)',
  description: 'agent-kit 상태줄: 자리 비움, 모델, 컨텍스트, Codex·Claude·Agy 사용량.',
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: URI }] } },
};

const T = (s, color) => (color ? { type: 'text', props: { color }, children: [s] } : { type: 'text', children: [s] });
const SEP = T('│', 'status-metadata');

function render(state) {
  const data = buildStatusData('codex', state);
  const groups = [];
  if (data.autopilot) groups.push([T(data.autopilot, 'cyan')]);
  const head = [T(data.head.model, 'status-model')];
  if (data.head.ctx != null) head.push(T(`ctx ${data.head.ctx}%`, 'status-usage'));
  if (data.head.state) head.push(T(data.head.state, 'status-state'));
  groups.push(head);
  for (const seg of data.usages) {
    const nodes = [T(seg.label, 'status-limit')];
    for (const it of seg.items) nodes.push(T(it.text, levelOf(it.pct, data.warn)));
    if (seg.note) nodes.push(T(seg.note, 'status-metadata'));
    groups.push(nodes);
  }
  if (data.delegate) groups.push([T(data.delegate.text, data.delegate.stale ? 'yellow' : 'cyan')]);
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
      let tree; try { tree = render(state); } catch (_) { tree = T('agent-kit'); }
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
    if (!('id' in req)) return;
    let reply;
    try { reply = { jsonrpc: '2.0', id: req.id, result: respond(req.method, req.params || {}) }; }
    catch (e) { reply = { jsonrpc: '2.0', id: req.id, error: { code: e.code || -32603, message: e.message } }; }
    process.stdout.write(JSON.stringify(reply) + '\n');
  });
}
module.exports = { render };
