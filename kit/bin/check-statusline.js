'use strict';
const { execFileSync } = require('child_process');
const path = require('path');

function check(engine) {
  const claude = engine === 'claude';
  const input = claude
    ? { model: { display_name: 'AK-check' }, context_window: { used_percentage: 37 } }
    : { jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: 'ui://agent-kit/footer' } };
  const script = path.join(__dirname, claude ? 'statusline.sh' : 'codex-statusline.js');
  const output = execFileSync(claude ? require('./gitbash')() : process.execPath, [script], {
    windowsHide: true, timeout: 5000, encoding: 'utf8', input: JSON.stringify(input) + '\n',
    env: { ...process.env, AK_STATUSLINE_CHECK: '1' }
  }).trim();
  if (claude) return !/[\r\n]/.test(output) && output.includes('AK-check · ctx 37%');
  const reply = JSON.parse(output);
  const item = reply.result.contents[0];
  const row = JSON.parse(item.text);
  return reply.id === input.id && item.uri === input.params.uri && row.type === 'row' &&
    row.children.some(c => c.type === 'text' && c.children.includes('Codex'));
}

try {
  if (!['claude', 'codex'].includes(process.argv[2])) throw new Error('사용법: check-statusline.js claude 또는 codex');
  if (!check(process.argv[2])) throw new Error('상태줄 출력이 예상한 형식과 다릅니다.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
