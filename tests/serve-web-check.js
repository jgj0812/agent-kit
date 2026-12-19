'use strict';
// 가짜 터미널과 임시 HTTP 서버로 모바일 작업 공간 화면을 확인한다.
// node tests/serve-web-check.js <serve 준비물 폴더> <Playwright 준비물 폴더> [Chrome 실행 파일]
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { createRequire } = require('module');
const APP = path.resolve(__dirname, '../kit/bin/serve-app');
const { Sessions } = require(path.join(APP, 'sessions'));
const { createServer, projectStore } = require(path.join(APP, 'server'));
const conv = require(path.join(APP, 'conv'));
const { createChat } = require(path.join(APP, 'chat'));
const deps = path.resolve(process.argv[2]), browserDeps = path.resolve(process.argv[3]);
const { WebSocketServer } = createRequire(path.join(deps, 'package.json'))('ws');
const { chromium } = createRequire(path.join(browserDeps, 'package.json'))('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ak-serve-web-'));
const nm = path.join(deps, 'node_modules');
const vendor = {
  xtermJs: path.join(nm, '@xterm/xterm/lib/xterm.js'), xtermCss: path.join(nm, '@xterm/xterm/css/xterm.css'),
  fitJs: path.join(nm, '@xterm/addon-fit/lib/addon-fit.js'), unicode11Js: path.join(nm, '@xterm/addon-unicode11/lib/addon-unicode11.js'),
};
const ptys = [];
const sessions = new Sessions({
  conv, discoverAfter: [],
  command: () => ({ file: 'fake', args: [] }),
  startPty() {
    const data = [], exit = [];
    const pty = { written: '', onData: (fn) => data.push(fn), onExit: (fn) => exit.push(fn),
      emit: (text) => data.forEach((fn) => fn(text)), write(text) { this.written += text; }, resize() {}, kill: () => exit.forEach((fn) => fn({ exitCode: 0 })) };
    ptys.push(pty); return pty;
  },
});
const apiDir = path.join(tmp, 'api'), webDir = path.join(tmp, 'web');
fs.mkdirSync(apiDir); fs.mkdirSync(webDir);
const engineEnv = { CODEX_HOME: path.join(tmp, '.codex'), CLAUDE_CONFIG_DIR: path.join(tmp, '.claude'), COPILOT_HOME: path.join(tmp, '.copilot'), AGY_DATA_DIR: path.join(tmp, '.agy') };
const codexId = '01234567-89ab-cdef-0123-456789abcdef';
const a = sessions.create({ engine: 'codex', cwd: apiDir, args: ['resume', codexId], baseEnv: engineEnv });
ptys[0].emit('\x1b]0;API 작업\x07');
const b = sessions.create({ engine: 'claude', cwd: webDir, baseEnv: engineEnv });
ptys[1].emit('\x1b]0;웹 작업\x07');
const workerDir = path.join(apiDir, 'worktree'); fs.mkdirSync(workerDir);
const worker = sessions.create({ kind: 'worker', engine: 'agy', parent: a.id, cwd: workerDir, runner: 'fake', title: '위임 작업' });
sessions.setAgent(a.id, 'working'); sessions.setAgent(b.id, 'idle'); sessions.setAgent(worker.id, 'blocked', '권한 확인');
const rollout = path.join(engineEnv.CODEX_HOME, 'sessions', '2026', '12', '19', `rollout-test-${codexId}.jsonl`);
fs.mkdirSync(path.dirname(rollout), { recursive: true });
fs.writeFileSync(rollout, [
  { type: 'session_meta', payload: { id: codexId, cwd: apiDir } },
  { type: 'event_msg', payload: { type: 'user_message', message: '채팅 질문' } },
  { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'CommandExecution', id: 't1', exit_code: 0 } } },
  { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'FileChange', id: 't2', status: 'completed' } } },
  { type: 'event_msg', payload: { type: 'agent_message', message: '채팅 답변' } },
].map((x) => JSON.stringify(x)).join('\n') + '\n');
// 시험 전용 기기. 실제 짝짓기나 설치된 서버 상태는 사용하지 않는다.
const auth = { device: () => ({ name: '화면 시험', hash: 'fixture' }) };
const server = createServer({ sessions, auth, chat: createChat({ home: tmp }), WebSocketServer, webDir: path.join(APP, 'web'), vendor, projects: projectStore(tmp, apiDir), version: 'test' });

async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true, ...(process.argv[4] ? { executablePath: process.argv[4] } : {}) });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const cards = page.locator('.workspace-card');
    await cards.first().waitFor();
    assert.equal(await cards.count(), 2);
    assert.equal(await cards.first().locator('h2').textContent(), 'api');
    assert.equal(await cards.first().locator('.session-list > li').count(), 2);
    assert.equal(await cards.first().locator('.session-list > li.child .t').textContent(), '위임 작업');
    assert.match(await page.locator('#workspace-summary').textContent(), /사람 필요 1/);
    assert.equal(await page.locator('#new-session').isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await cards.first().locator('.session-open').first().click();
    await page.locator('#view-term').waitFor();
    await page.waitForFunction(() => document.getElementById('heading').textContent === 'API 작업');
    assert.match(await page.locator('#heading-context').textContent(), /api · ak Codex · 작업 중/);
    await page.locator('[data-key="text"]').click();
    await page.locator('#composer-text').fill('API 답변');
    await page.locator('#back').click();
    await cards.first().waitFor();
    await cards.last().locator('.session-open').click(); await page.locator('#view-term').waitFor();
    await page.locator('[data-key="text"]').click();
    assert.equal(await page.locator('#composer-text').inputValue(), '');
    await page.locator('#back').click(); await cards.first().waitFor();
    await cards.first().locator('.session-open').first().click(); await page.locator('#view-term').waitFor();
    await page.locator('[data-key="text"]').click();
    assert.equal(await page.locator('#composer-text').inputValue(), 'API 답변');
    await page.waitForFunction(() => document.getElementById('status').hidden);
    await page.locator('#composer-enter').click();
    await page.waitForFunction(() => document.getElementById('composer').hidden);
    for (let i = 0; i < 50 && !ptys[0].written; i++) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(ptys[0].written, 'API 답변\r');
    assert.equal(ptys[1].written, '');
    await page.locator('#mode-chat').click();
    await page.locator('#chat-view').waitFor();
    await page.waitForFunction(() => document.getElementById('chat-messages').textContent.includes('채팅 답변'));
    assert.equal(await page.locator('.chat-tools summary').textContent(), '도구 활동 2건');
    await page.locator('.chat-tools summary').click();
    assert.equal(await page.locator('#term-wrap').isVisible(), false);
    await page.locator('#chat-text').fill('폰에서 이어 답변');
    assert.equal(await page.locator('#chat-send').isEnabled(), false);
    sessions.setAgent(a.id, 'idle');
    await page.waitForFunction(() => !document.getElementById('chat-send').disabled);
    await page.locator('#chat-send').click();
    await page.waitForFunction(() => document.getElementById('chat-text').value === '');
    assert.equal(ptys[0].written, 'API 답변\r폰에서 이어 답변\r');
    fs.appendFileSync(rollout, JSON.stringify({ type: 'event_msg', payload: { type: 'agent_message', message: '실시간 새 답변' } }) + '\n');
    await page.waitForFunction(() => document.getElementById('chat-messages').textContent.includes('실시간 새 답변'));
    assert.equal(await page.locator('.chat-tools').evaluate((el) => el.open), true);
    sessions.setAgent(a.id, 'blocked', '권한 확인');
    await page.locator('#chat-blocked').waitFor();
    assert.equal(await page.locator('#chat-send').isEnabled(), false);
    await page.locator('#chat-answer').click();
    await page.locator('#term-wrap').waitFor();
    assert.equal(await page.evaluate(() => location.hash), '#s=' + a.id);
    let promptLines = ['Would you like to run the following command?', '$ cat sample.txt', '› 1. Yes, proceed (y)', '  2. No, continue without running it', 'Press enter to confirm or esc to cancel'];
    const current = sessions.get(a.id);
    current.scr = { visibleLines: (cb) => cb(promptLines), write() {}, resize() {}, dispose() {}, snapshot: (cb) => cb('') };
    const originalWrite = ptys[0].write.bind(ptys[0]);
    ptys[0].write = (text) => {
      originalWrite(text);
      if (text === '\x1b[B') promptLines = promptLines.map((line) => line.replace('› 1.', '  1.').replace('  2.', '› 2.'));
      if (text === '\r') sessions.setAgent(a.id, 'working');
    };
    await page.locator('#mode-chat').click();
    await page.locator('#prompt-card').waitFor();
    assert.match(await page.locator('#prompt-detail').textContent(), /cat sample\.txt/);
    const beforePrompt = ptys[0].written;
    await page.locator('#prompt-options button').nth(1).click();
    await page.waitForFunction(() => document.querySelectorAll('#prompt-options button')[1]?.getAttribute('aria-pressed') === 'true' && !document.getElementById('prompt-confirm').disabled);
    assert.equal(ptys[0].written, beforePrompt + '\x1b[B');
    await page.locator('#prompt-confirm').click();
    await page.locator('#prompt-card').waitFor({ state: 'hidden' });
    assert.equal(ptys[0].written, beforePrompt + '\x1b[B\r');
    promptLines = ['Question 1/1 (1 unanswered)', '', 'Which color?', '› 1. Red', '  2. Blue', 'tab to add notes | enter to submit answer | esc to interrupt'];
    sessions.setAgent(a.id, 'blocked', '질문에 답해 주세요');
    await page.locator('#prompt-card').waitFor();
    assert.equal(await page.locator('#prompt-title').textContent(), '질문에 답해 주세요');
    assert.match(await page.locator('#prompt-options').textContent(), /Blue/);
    const beforeCancel = ptys[0].written;
    await page.locator('#prompt-cancel').click();
    await page.waitForFunction(() => document.getElementById('prompt-status').textContent.includes('선택 결과를 확인하는 중'));
    assert.equal(ptys[0].written, beforeCancel + '\x1b');
    ptys[0].write = originalWrite; current.scr = null;
    sessions.setAgent(a.id, 'working');
    await page.locator('#back').click(); await cards.first().waitFor();
    // 사람이 필요한 작업 공간이 바뀌면 실시간으로 순서와 집계가 바뀐다.
    sessions.setAgent(worker.id, 'done'); sessions.setAgent(b.id, 'blocked', '질문');
    await page.waitForFunction(() => document.querySelector('.workspace-card h2')?.textContent === 'web');
    assert.match(await cards.first().textContent(), /사람 필요 1/);
    // 이미 실행 중인 키트 지휘자가 있는 작업 공간은 카드의 '+ 새 칸' 버튼이 비활성화된다.
    assert.equal(await cards.first().locator('.workspace-add').isDisabled(), true);
    // 전역 '+ 새 세션'에서 이미 키트 지휘자가 실행 중인 폴더로 제출하면 409 안내가 뜨고 새 칸이 생기지 않는다.
    await page.locator('#new-session-toggle').click();
    await page.locator('#new-session').waitFor();
    await page.locator('#ns-project').selectOption(webDir.replace(/\\/g, '/'));
    await page.locator('#new-session button[type=submit]').click();
    await page.waitForFunction(() => /이미 키트 지휘자/.test(document.getElementById('ns-msg').textContent));
    assert.equal(sessions.list().length, 3);
    // 새 폴더로 제출하면 정상적으로 키트 지휘자 칸이 열린다.
    const extraDir = path.join(tmp, 'extra'); fs.mkdirSync(extraDir);
    await page.locator('#ns-project').selectOption('');
    await page.locator('#ns-path').fill(extraDir);
    await page.locator('#new-session button[type=submit]').click();
    await page.locator('#view-term').waitFor();
    assert.equal(sessions.list().length, 4);
    const extraSession = sessions.list().at(-1);
    assert.equal(extraSession.ws, extraDir.replace(/\\/g, '/'));
    await page.locator('#back').click(); await cards.first().waitFor();
    sessions.remove(extraSession.id);
    await page.waitForFunction(() => document.querySelectorAll('.workspace-card').length === 2);
    await page.locator('#device-settings summary').click();
    assert.match(await page.locator('#push-msg').textContent(), /HTTPS/);
    assert.deepEqual(errors, []);
    // 좁은 폰에서 가로 넘침이 없고 넓은 화면에서는 카드가 두 열로 배치된다.
    await page.setViewportSize({ width: 320, height: 740 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.waitForFunction(() => {
      const [a, b] = [...document.querySelectorAll('.workspace-card')].map((n) => n.getBoundingClientRect());
      return a && b && a.width > 0 && b.x > a.x && a.y === b.y;
    });
    const boxes = await cards.evaluateAll((nodes) => nodes.map((n) => ({ x: n.getBoundingClientRect().x, y: n.getBoundingClientRect().y })));
    assert.equal(boxes[0].y, boxes[1].y); assert.ok(boxes[1].x > boxes[0].x);
    await page.setViewportSize({ width: 390, height: 600 });
    for (let i = 0; i < 5; i++) {
      const cwd = path.join(tmp, `zz-project-${i}`); fs.mkdirSync(cwd);
      sessions.create({ engine: 'codex', cwd });
    }
    await page.waitForFunction(() => document.querySelectorAll('.workspace-card').length === 7);
    const last = cards.last().locator('.session-open');
    await last.scrollIntoViewIfNeeded();
    const scrollTop = await page.locator('#view-home').evaluate((e) => e.scrollTop);
    assert.ok(scrollTop > 0);
    await last.click(); await page.locator('#view-term').waitFor();
    await page.locator('#mode-chat').click();
    await page.waitForFunction(() => document.getElementById('chat-note').textContent === '메시지를 보내면 대화 기록을 표시합니다.');
    await page.locator('#chat-text').fill('기록 연결 전 질문');
    await page.waitForFunction(() => !document.getElementById('chat-send').disabled);
    await page.locator('#chat-send').click();
    await page.waitForFunction(() => document.getElementById('chat-text').value === '');
    assert.equal(ptys.at(-1).written, '기록 연결 전 질문\r');
    await page.locator('#back').click(); await cards.last().waitFor();
    await page.waitForFunction((top) => Math.abs(document.getElementById('view-home').scrollTop - top) < 8, scrollTop);
    // Copilot 채팅 모드·메시지 전송·권한 확인 카드 확인
    const cpDir = path.join(tmp, 'zz-copilot'); fs.mkdirSync(cpDir);
    const cp = sessions.create({ engine: 'copilot', cwd: cpDir, baseEnv: engineEnv });
    const cpPty = ptys.at(-1), cpSession = sessions.get(cp.id);
    const cpEvents = path.join(engineEnv.COPILOT_HOME, 'session-state', cpSession.convId, 'events.jsonl');
    fs.mkdirSync(path.dirname(cpEvents), { recursive: true });
    fs.writeFileSync(cpEvents, [
      { type: 'session.start', id: 's0', data: { sessionId: cpSession.convId, context: { cwd: cpDir } } },
      { type: 'user.message', id: 'u0', data: { content: 'Copilot 화면 질문' } },
      { type: 'tool.execution_start', id: 't0', data: { toolName: 'bash' } },
      { type: 'tool.execution_complete', id: 't1', data: { toolName: 'bash', success: true } },
      { type: 'assistant.message', id: 'a0', data: { content: 'Copilot 화면 답변' } },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    await page.goto(`http://127.0.0.1:${server.address().port}/#s=${cp.id}`);
    await page.locator('#view-term').waitFor();
    await page.locator('#mode-chat').waitFor();
    await page.locator('#mode-chat').click();
    await page.waitForFunction(() => document.getElementById('chat-messages').textContent.includes('Copilot 화면 답변'));
    assert.equal(await page.locator('.chat-tools summary').textContent(), '도구 활동 2건');
    await page.locator('#chat-text').fill('Copilot 추가 입력');
    await page.waitForFunction(() => !document.getElementById('chat-send').disabled);
    await page.locator('#chat-send').click();
    await page.waitForFunction(() => document.getElementById('chat-text').value === '');
    assert.equal(cpPty.written, 'Copilot 추가 입력\r');
    let cpLines = ['╭──────────────────────────╮', '│ Run shell command        │', '│   git status             │', '│ Do you want to run this command? │', '│ ❯ 1. Yes                 │', '│   2. No (Esc)            │', '│ Confirm with number keys or ↑↓ keys and Enter, Cancel with Esc │', '╰──────────────────────────╯'];
    cpSession.scr = { visibleLines: (cb) => cb(cpLines), write() {}, resize() {}, dispose() {}, snapshot: (cb) => cb('') };
    const cpWrite = cpPty.write.bind(cpPty);
    cpPty.write = (text) => {
      cpWrite(text);
      if (text === '\x1b[B') cpLines = cpLines.map((l) => l.replace('❯ 1.', '  1.').replace('  2.', '❯ 2.'));
      if (text === '\r') sessions.setAgent(cp.id, 'working');
    };
    sessions.setAgent(cp.id, 'blocked', '권한 확인');
    await page.locator('#prompt-card').waitFor();
    assert.match(await page.locator('#prompt-detail').textContent(), /git status/);
    const cpBefore = cpPty.written;
    await page.locator('#prompt-options button').nth(1).click();
    await page.waitForFunction(() => document.querySelectorAll('#prompt-options button')[1]?.getAttribute('aria-pressed') === 'true' && !document.getElementById('prompt-confirm').disabled);
    await page.locator('#prompt-confirm').click();
    await page.locator('#prompt-card').waitFor({ state: 'hidden' });
    assert.equal(cpPty.written, cpBefore + '\x1b[B\r');
    cpPty.write = cpWrite; cpSession.scr = null;
    // Antigravity 채팅 모드·메시지 전송 확인
    const agyDir = path.join(tmp, 'zz-agy'); fs.mkdirSync(agyDir);
    const agyId = '22334455-6677-8899-aabb-ccddeeff0011';
    const agy = sessions.create({ engine: 'agy', cwd: agyDir, args: ['--conversation', agyId], baseEnv: engineEnv });
    const agyPty = ptys.at(-1);
    const agyFile = path.join(engineEnv.AGY_DATA_DIR, 'brain', agyId, '.system_generated', 'logs', 'transcript.jsonl');
    fs.mkdirSync(path.dirname(agyFile), { recursive: true });
    fs.writeFileSync(agyFile, [
      { type: 'USER_INPUT', source: 'USER_EXPLICIT', step_index: 1, content: '<USER_REQUEST>\nAgy 화면 질문\n</USER_REQUEST>' },
      { type: 'PLANNER_RESPONSE', source: 'MODEL', step_index: 2, tool_calls: [{ name: 'read_file', args: {} }] },
      { type: 'GENERIC', source: 'MODEL', step_index: 3, content: '원문' },
      { type: 'PLANNER_RESPONSE', source: 'MODEL', step_index: 4, content: '## 요약\n\n| 항목 | 결과 |\n| --- | --- |\n| AC-1 | **통과** `ok` |\n\n다음: `/ak:approve 002-reverse-text` (직접 입력)' },
    ].map((x) => JSON.stringify(x)).join('\n') + '\n');
    await page.goto(`http://127.0.0.1:${server.address().port}/#s=${agy.id}`);
    await page.locator('#view-term').waitFor();
    await page.locator('#mode-chat').waitFor();
    await page.locator('#mode-chat').click();
    await page.waitForFunction(() => document.getElementById('chat-messages').textContent.includes('AC-1'));
    assert.equal(await page.locator('.chat-tools summary').textContent(), '도구 활동 2건');
    // 마크다운 표·강조 렌더링 및 스킬 팝업·빠른 채우기 칩 확인
    assert.equal(await page.locator('.chat-body.md table.md-table tbody tr').count(), 1);
    assert.equal(await page.locator('.chat-body.md table.md-table strong').textContent(), '통과');
    await page.locator('#chat-suggestions button').first().waitFor();
    assert.equal(await page.locator('#chat-suggestions button').first().textContent(), '/ak:approve 002-reverse-text');
    await page.locator('#chat-suggestions button').first().click();
    assert.equal(await page.locator('#chat-text').inputValue(), '/ak:approve 002-reverse-text');
    assert.equal(agyPty.written, ''); // 칩 클릭은 입력창 채우기만, 자동 전송 안 함
    await page.locator('#chat-skill-btn').click();
    await page.locator('#chat-skills button').first().waitFor();
    await page.locator('#chat-skills button').first().click();
    assert.equal(await page.locator('#chat-text').inputValue(), '/ak:spec ');
    await page.locator('#chat-text').fill('Agy 추가 입력');
    await page.waitForFunction(() => !document.getElementById('chat-send').disabled);
    await page.locator('#chat-send').click();
    await page.waitForFunction(() => document.getElementById('chat-text').value === '');
    assert.equal(agyPty.written, 'Agy 추가 입력\r');
    const agySession = sessions.get(agy.id);
    let agyLines = ['Command', '────────────────────', 'Requesting permission for:', '  npm.cmd test', 'Run this command?', '> 1. Yes, run command', '  2. No, cancel', '  ↑/↓ Navigate · tab Amend · ctrl+g edit/expand command', 'esc to cancel    Gemini Neon'];
    agySession.scr = { visibleLines: (cb) => cb(agyLines), write() {}, resize() {}, dispose() {}, snapshot: (cb) => cb('') };
    const agyWrite = agyPty.write.bind(agyPty);
    agyPty.write = (text) => {
      agyWrite(text);
      if (text === '\x1b[B') agyLines = agyLines.map((l) => l.replace('> 1.', '  1.').replace('  2.', '> 2.'));
      if (text === '\r') sessions.setAgent(agy.id, 'working');
    };
    sessions.setAgent(agy.id, 'blocked', '권한 확인');
    await page.locator('#prompt-card').waitFor();
    assert.match(await page.locator('#prompt-detail').textContent(), /npm\.cmd test/);
    const agyBefore = agyPty.written;
    await page.locator('#prompt-options button').nth(1).click();
    await page.waitForFunction(() => document.querySelectorAll('#prompt-options button')[1]?.getAttribute('aria-pressed') === 'true' && !document.getElementById('prompt-confirm').disabled);
    await page.locator('#prompt-confirm').click();
    await page.locator('#prompt-card').waitFor({ state: 'hidden' });
    assert.equal(agyPty.written, agyBefore + '\x1b[B\r');
    agyPty.write = agyWrite; agySession.scr = null;
    // 채팅 오래된 기록 더 보기 버튼 확인 (165개 메시지 중 최근 160개 표시 → 버튼 클릭 시 최초 5개 불러옴)
    const longDir = path.join(tmp, 'zz-long'); fs.mkdirSync(longDir);
    const longId = '33445566-7788-99aa-bbcc-ddeeff001122';
    const longSess = sessions.create({ engine: 'agy', cwd: longDir, args: ['--conversation', longId], baseEnv: engineEnv });
    const longFile = path.join(engineEnv.AGY_DATA_DIR, 'brain', longId, '.system_generated', 'logs', 'transcript.jsonl');
    fs.mkdirSync(path.dirname(longFile), { recursive: true });
    const longRows = [];
    for (let i = 1; i <= 165; i++) longRows.push({ type: 'USER_INPUT', source: 'USER_EXPLICIT', step_index: i, content: `<USER_REQUEST>\n오래된메시지-${i}\n</USER_REQUEST>` });
    fs.writeFileSync(longFile, longRows.map((x) => JSON.stringify(x)).join('\n') + '\n');
    await page.goto(`http://127.0.0.1:${server.address().port}/#s=${longSess.id}`);
    await page.locator('#view-term').waitFor();
    await page.locator('#mode-chat').click();
    await page.waitForFunction(() => document.getElementById('chat-messages').textContent.includes('오래된메시지-165'));
    assert.equal(await page.locator('#chat-more').isVisible(), true);
    assert.equal(await page.locator('#chat-messages').evaluate((el) => el.textContent.includes('오래된메시지-1\n') || el.textContent.startsWith('나오래된메시지-1')), false);
    await page.locator('#chat-more').click();
    await page.waitForFunction(() => document.getElementById('chat-messages').textContent.includes('오래된메시지-1') && document.getElementById('chat-more').hidden);
    console.log('ok 모바일 작업 공간: 그룹·상태·실시간 정렬·세션 진입·새 칸·알림 설정·반응형·Copilot·Agy 채팅·카드·더보기');
  } finally {
    if (browser) await browser.close();
    for (const ws of server.wss.clients) ws.terminate();
    await new Promise((resolve) => server.close(resolve));
    for (const s of sessions.list()) sessions.remove(s.id);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
