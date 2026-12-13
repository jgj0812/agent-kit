'use strict';
const { execFileSync } = require('child_process');
const path = require('path');

function check(engine) {
  if (engine === 'claude') {
    const input = { model: { display_name: 'AK-check' }, context_window: { used_percentage: 37 } };
    const output = execFileSync(process.execPath, [path.join(__dirname, 'statusline.js'), '--engine', 'claude'], {
      windowsHide: true, timeout: 5000, encoding: 'utf8', input: JSON.stringify(input) + '\n',
      env: { ...process.env, AK_STATUSLINE_CHECK: '1' }
    }).trim();
    return !/[\r\n]/.test(output) && output.includes('AK-check · ctx 37%');
  }
  if (engine === 'agy') {
    const input = {
      model: { display_name: 'AK-check' },
      context_window: { used_percentage: 37 },
      quota: { 'gemini-5h': { remaining_fraction: 0.85, reset_in_seconds: 3600 } },
    };
    const output = execFileSync(process.execPath, [path.join(__dirname, 'statusline.js'), '--engine', 'agy'], {
      windowsHide: true, timeout: 5000, encoding: 'utf8', input: JSON.stringify(input) + '\n',
      env: { ...process.env, AK_STATUSLINE_CHECK: '1' }
    }).trim();
    return !/[\r\n]/.test(output) && output.includes('AK-check · ctx 37%') && output.includes('Agy') && output.includes('5h 15%');
  }
  if (engine === 'copilot') {
    const input = {
      model: { name: 'AK-check' },
      context_window: { current_tokens: 37000, token_limit: 100000 },
      ai_used: { total_nano_aiu: 630000000 },
    };
    const output = execFileSync(process.execPath, [path.join(__dirname, 'statusline.js'), '--engine', 'copilot'], {
      windowsHide: true, timeout: 5000, encoding: 'utf8', input: JSON.stringify(input) + '\n',
      env: { ...process.env, AK_STATUSLINE_CHECK: '1', AK_CONDUCTOR: 'copilot' }
    }).trim();
    return !/[\r\n]/.test(output) && output.includes('AK-check · ctx 37%') && output.includes('0.63 AIC');
  }
  const input = { jsonrpc: '2.0', id: 1, method: 'resources/read', params: { uri: 'ui://agent-kit/footer' } };
  const output = execFileSync(process.execPath, [path.join(__dirname, 'codex-statusline.js')], {
    windowsHide: true, timeout: 5000, encoding: 'utf8', input: JSON.stringify(input) + '\n',
    env: { ...process.env, AK_STATUSLINE_CHECK: '1' }
  }).trim();
  const reply = JSON.parse(output);
  const item = reply.result.contents[0];
  const row = JSON.parse(item.text);
  return reply.id === input.id && item.uri === input.params.uri && row.type === 'row' &&
    row.children.some(c => c.type === 'text' && c.children.includes('Codex'));
}

try {
  if (!['claude', 'codex', 'agy', 'copilot'].includes(process.argv[2])) throw new Error('사용법: check-statusline.js claude, codex, agy 또는 copilot');
  if (!check(process.argv[2])) throw new Error('상태줄 출력이 예상한 형식과 다릅니다.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
