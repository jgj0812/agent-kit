#!/usr/bin/env node
// 위임 작업자를 agb serve 세션으로 띄운다 (Herdr 칸 대신). delegate.sh 가 부른다 — 사람이 직접 쓰는 명령이 아니다.
//   serve-worker.js start --runner <runner.sh> --cwd <작업 폴더> --engine <이름> [--title <제목>]   → 작업자 세션 id 출력
//   serve-worker.js status <id>                                                                    → {"status","exitCode","agent"} 출력
// 열쇠: 지휘자 세션이 받은 환경변수 AK_SERVE_SPAWN (이 열쇠로는 자기 아래 작업자 띄우기·상태 보기만 된다)
// 종료코드: 0 됨, 99 띄우지 못함(→ delegate.sh 가 백그라운드로), 3 서버에 닿지 못함, 4 그런 작업자 없음, 2 사용법
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.aigongbang');
const INFO = path.join(KIT, 'state', 'serve', 'daemon.json');
const say = (m) => process.stderr.write(m + '\n');

const argv = process.argv.slice(2);
const cmd = argv[0];
const opt = {};
for (let i = 1; i < argv.length; i++) {
  const m = argv[i].match(/^--(runner|cwd|engine|title)$/);
  if (m) opt[m[1]] = argv[++i]; else opt._ = argv[i];
}

function request(port, method, url, cap, body) {
  return new Promise((resolve) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port, method, path: url, timeout: 8000,
      headers: { Host: `127.0.0.1:${port}`, 'x-ak-spawn': cap, ...(data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {}) } }, (res) => {
      let d = ''; res.setEncoding('utf8'); res.on('data', (c) => (d += c));
      res.on('end', () => { let json = null; try { json = JSON.parse(d); } catch (_) {} resolve({ status: res.statusCode, json }); });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve({ status: 0, error: e.code || e.message }));
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  const cap = process.env.AK_SERVE_SPAWN || '';
  const fail = (m, code) => { say(m); process.exit(code); };
  if (cmd !== 'start' && cmd !== 'status') fail('사용법: serve-worker.js start --runner <파일> --cwd <폴더> --engine <이름> [--title <제목>] | status <id>', 2);
  const id = String(opt._ || '');
  if (cmd === 'status' && !/^[0-9a-f]{12}$/.test(id)) fail('작업자 id 가 필요합니다', 2);
  if (cmd === 'start' && (!opt.runner || !opt.cwd || !opt.engine)) fail('--runner·--cwd·--engine 이 필요합니다', 2);
  if (!cap) fail('agb serve 지휘자 세션이 아닙니다 (AK_SERVE_SPAWN 없음)', cmd === 'start' ? 99 : 3);
  let info = null; try { info = JSON.parse(fs.readFileSync(INFO, 'utf8')); } catch (_) {}
  if (!info || !info.port) fail('agb serve 가 꺼져 있습니다', cmd === 'start' ? 99 : 3);

  if (cmd === 'start') {
    // 작업자는 지휘자와 같은 환경으로 (엔진 로그인 정보 위치 등). 요청 본문으로만 보낸다 — 디스크에 쓰지 않는다
    // 열쇠·Herdr 칸 정보는 빼고 보낸다 (작업자는 열쇠를 받지 않고, Herdr 칸 안도 아니다. 서버도 한 번 더 뺀다)
    const skip = new Set(['AK_SERVE_SPAWN', 'AK_SERVE_WORKER', 'HERDR_PANE_ID', 'HERDR_ENV', 'HC_TERMINAL_ID']);
    const env = {};
    for (const [k, v] of Object.entries(process.env)) if (typeof v === 'string' && !skip.has(k)) env[k] = v;
    const r = await request(info.port, 'POST', '/local/workers', cap, { runner: opt.runner, cwd: opt.cwd, engine: opt.engine, title: opt.title || '', env });
    if (r.status !== 200 || !r.json || !r.json.session) fail(`작업자를 띄우지 못했습니다: ${(r.json && r.json.error) || r.error || r.status}`, 99);
    process.stdout.write(r.json.session.id + '\n');
    process.exit(0);
  }
  const r = await request(info.port, 'GET', `/local/workers/${id}`, cap);
  if (r.status === 404) fail('그런 작업자가 없습니다', 4);
  if (r.status !== 200 || !r.json) fail(`서버에 닿지 못했습니다: ${(r.json && r.json.error) || r.error || r.status}`, 3);
  process.stdout.write(JSON.stringify(r.json) + '\n');
})();
