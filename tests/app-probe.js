'use strict';
// 앱의 서버 선택 화면을 임시 DOM과 가짜 Tauri 응답으로 실행한다.
const assert = require('assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const elements = new Map(), buttons = [];
function element() {
  return { append() {}, replaceChildren() {} };
}
const document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  },
  createElement(tag) {
    const el = element();
    if (tag === 'button') buttons.push(el);
    return el;
  },
  addEventListener() {},
};
const profile = { id: 'pc', name: '집 PC', url: 'http://localhost:7317' };
let response;
async function invoke(cmd, args) {
  if (cmd === 'list_profiles') return { profiles: [profile], auto_connect: false };
  assert.equal(cmd, 'probe_server');
  assert.equal(args.url, profile.url);
  return response;
}
const source = fs.readFileSync(path.join(__dirname, '../apps/aigongbang/ui/app.js'), 'utf8');
vm.runInNewContext(source, {
  document, window: { __TAURI__: { core: { invoke } } }, location: { search: '', hash: '' }, URLSearchParams,
});
setImmediate(async () => {
  const button = buttons.find(b => b.textContent === '연결 확인');
  const status = document.getElementById('status');
  for (const paired of [false, true, undefined]) {
    response = { ok: true, version: '1.110.0', paired };
    await button.onclick();
    assert.equal(status.textContent, '집 PC 서버 응답 확인 · AI공방 1.110.0');
    assert.equal(button.disabled, false);
  }
  response = { ok: false, error: '서버 응답 오류' };
  await button.onclick();
  assert.equal(status.textContent, response.error);
  assert.equal(status.className, 'status err');
  assert.equal(button.disabled, false);
});
