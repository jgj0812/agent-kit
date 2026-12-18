#!/usr/bin/env node
// agb serve 아래 지휘자 세션의 작업 상태를 서버에 알린다 → 칸 제목·폰·웹 목록에 "작업 중·사람 필요·끝냄".
// Claude 지휘자 훅이 부른다 (conductor-launch.js 가 agb serve 아래일 때만 건다). 사람이 직접 쓰는 명령이 아니다.
//   serve-state.js <working|blocked|done|idle|clear> [메시지]
//   stdin 의 훅 JSON 을 보고 메시지를 정한다: Notification → 알림 글, PermissionRequest → "권한 확인: <도구>", AskUserQuestion → 질문
// 열쇠: 지휘자 세션의 AK_SERVE_SPAWN (자기 작업 상태 알리기·자기 작업자 띄우기만 됨). 없거나 서버가 꺼져 있으면 조용히 끝.
// 엔진을 멈추게 하지 않도록 늘 종료코드 0, 아무것도 출력하지 않는다.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const cap = process.env.AK_SERVE_SPAWN || '', sid = process.env.AK_SERVE_SESSION || '';
const done = () => process.exit(0);
if (!cap || !/^[0-9a-f]{12}$/.test(sid) || process.env.AK_SERVE_WORKER) done();
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit');
const state = String(process.argv[2] || '');
let msg = String(process.argv[3] || '');
setTimeout(done, 3000).unref();

function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve('');
    let d = '';
    const t = setTimeout(() => resolve(d), 400);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { d += c; if (d.length > 65536) { clearTimeout(t); resolve(d); } });
    process.stdin.on('end', () => { clearTimeout(t); resolve(d); });
    process.stdin.on('error', () => { clearTimeout(t); resolve(d); });
  });
}

(async () => {
  let j = {};
  try { j = JSON.parse(await readStdin()) || {}; } catch (_) {}
  const ev = j.hook_event_name;
  if (ev === 'Notification' && j.message) msg = String(j.message);
  else if (ev === 'PermissionRequest') msg = `권한 확인: ${j.tool_name || ''}`.trim();
  else if (ev === 'PreToolUse' && j.tool_name === 'AskUserQuestion') msg = '질문에 답해 주세요';
  // 같은 상태를 거듭 알리지 않는다 (도구를 쓸 때마다 부르는 "작업 중")
  const last = path.join(os.tmpdir(), `ak-serve-state-${sid}`);
  const key = `${state}\t${msg}`;
  try { if (state === 'working' && fs.readFileSync(last, 'utf8') === key) done(); } catch (_) {}
  let info = null; try { info = JSON.parse(fs.readFileSync(path.join(KIT, 'state', 'serve', 'daemon.json'), 'utf8')); } catch (_) {}
  if (!info || !info.port) done();
  const data = Buffer.from(JSON.stringify({ state, msg }));
  const req = http.request({ host: '127.0.0.1', port: info.port, method: 'POST', path: '/local/self/state', timeout: 2000,
    headers: { Host: `127.0.0.1:${info.port}`, 'x-ak-spawn': cap, 'Content-Type': 'application/json', 'Content-Length': data.length } }, (res) => {
    res.resume();
    res.on('end', () => { if (res.statusCode === 200) { try { fs.writeFileSync(last, key); } catch (_) {} } done(); });
  });
  req.on('timeout', () => req.destroy());
  req.on('error', done);
  req.end(data);
})().catch(done);
