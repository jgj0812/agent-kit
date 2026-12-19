'use strict';
// 가짜 터미널과 임시 HTTP 서버로 모바일 작업 공간 화면을 확인한다.
// node tests/serve-web-check.js <serve 준비물 폴더> <Playwright 준비물 폴더> [Chrome 실행 파일]
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { createRequire } = require('module');
const APP = path.resolve(__dirname, '../kit/bin/serve-app');
const { Sessions } = require(path.join(APP, 'sessions'));
const { createServer, projectStore } = require(path.join(APP, 'server'));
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
const a = sessions.create({ engine: 'codex', cwd: apiDir });
ptys[0].emit('\x1b]0;API 작업\x07');
const b = sessions.create({ engine: 'claude', cwd: webDir });
ptys[1].emit('\x1b]0;웹 작업\x07');
const workerDir = path.join(apiDir, 'worktree'); fs.mkdirSync(workerDir);
const worker = sessions.create({ kind: 'worker', engine: 'agy', parent: a.id, cwd: workerDir, runner: 'fake', title: '위임 작업' });
sessions.setAgent(a.id, 'working'); sessions.setAgent(b.id, 'idle'); sessions.setAgent(worker.id, 'blocked', '권한 확인');
// 시험 전용 기기. 실제 짝짓기나 설치된 서버 상태는 사용하지 않는다.
const auth = { device: () => ({ name: '화면 시험', hash: 'fixture' }) };
const server = createServer({ sessions, auth, WebSocketServer, webDir: path.join(APP, 'web'), vendor, projects: projectStore(tmp, apiDir), version: 'test' });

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
    assert.match(await page.locator('#heading-context').textContent(), /api · 작업 중/);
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
    await page.locator('#back').click(); await cards.first().waitFor();
    // 사람이 필요한 작업 공간이 바뀌면 실시간으로 순서와 집계가 바뀐다.
    sessions.setAgent(worker.id, 'done'); sessions.setAgent(b.id, 'blocked', '질문');
    await page.waitForFunction(() => document.querySelector('.workspace-card h2')?.textContent === 'web');
    assert.match(await cards.first().textContent(), /사람 필요 1/);
    await cards.first().locator('.workspace-add').click();
    await page.locator('#new-session').waitFor();
    assert.equal(await page.locator('#ns-project').inputValue(), webDir.replace(/\\/g, '/'));
    await page.locator('#ns-cancel').click();
    assert.equal(await page.locator('#new-session').isVisible(), false);
    await cards.first().locator('.workspace-add').click();
    await page.locator('#new-session button[type=submit]').click();
    await page.locator('#view-term').waitFor();
    assert.equal(sessions.list().length, 4);
    assert.equal(sessions.list().at(-1).ws, webDir.replace(/\\/g, '/'));
    await page.locator('#back').click(); await cards.first().waitFor();
    await page.locator('#device-settings summary').click();
    assert.match(await page.locator('#push-msg').textContent(), /HTTPS/);
    assert.deepEqual(errors, []);
    // 좁은 폰에서 가로 넘침이 없고 넓은 화면에서는 카드가 두 열로 배치된다.
    await page.setViewportSize({ width: 320, height: 740 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.setViewportSize({ width: 1000, height: 800 });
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
    await page.locator('#back').click(); await cards.last().waitFor();
    await page.waitForFunction((top) => Math.abs(document.getElementById('view-home').scrollTop - top) < 8, scrollTop);
    console.log('ok 모바일 작업 공간: 그룹·상태·실시간 정렬·세션 진입·새 칸·알림 설정·반응형');
  } finally {
    if (browser) await browser.close();
    for (const ws of server.wss.clients) ws.terminate();
    await new Promise((resolve) => server.close(resolve));
    for (const s of sessions.list()) sessions.remove(s.id);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
