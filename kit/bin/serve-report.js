'use strict';
// AI공방의 엔진 훅이 자기 칸의 상태·대화 번호를 알리는 공통 통로.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

function conversationId(h) {
  const rawId = [h?.session_id, h?.sessionId, h?.conversationId, h?.conversation_id].find((v) => typeof v === 'string' && v);
  if (rawId && new RegExp(`^${UUID}$`, 'i').test(rawId)) return rawId;
  // 일부 버전은 대화 번호 대신 기록 경로에 번호를 넣는다. 경로를 서버에 보내지 않고 번호만 뽑는다.
  const tr = typeof h?.transcript_path === 'string' ? h.transcript_path : typeof h?.transcriptPath === 'string' ? h.transcriptPath : '';
  const match = tr && (
    tr.match(new RegExp(`(?:^|[\\\\/])(?:rollout-[^\\\\/]*-)?(${UUID})(?:[\\\\/]events)?\\.jsonl$`, 'i')) ||
    tr.match(new RegExp(`(?:^|[\\\\/])(${UUID})[\\\\/]\\.system_generated[\\\\/]logs[\\\\/]transcript(?:_full)?\\.jsonl$`, 'i'))
  );
  return match ? match[1] : undefined;
}

function postSelfState(state, timeout = 2000) {
  const cap = process.env.AK_SERVE_SPAWN || '', sid = process.env.AK_SERVE_SESSION || '';
  if (!cap || !/^[0-9a-f]{12}$/.test(sid) || process.env.AK_SERVE_WORKER) return Promise.resolve(false);
  const kit = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.aigongbang');
  let info;
  try { info = JSON.parse(fs.readFileSync(path.join(kit, 'state', 'serve', 'daemon.json'), 'utf8')); } catch (_) { return Promise.resolve(false); }
  if (!info?.port) return Promise.resolve(false);
  return new Promise((resolve) => {
    const data = Buffer.from(JSON.stringify(state));
    let timer;
    const finish = (ok) => { clearTimeout(timer); resolve(ok); };
    const req = http.request({ host: '127.0.0.1', port: info.port, method: 'POST', path: '/local/self/state', timeout,
      headers: { Host: `127.0.0.1:${info.port}`, 'x-ak-spawn': cap, 'Content-Type': 'application/json', 'Content-Length': data.length } }, (res) => {
      res.resume(); res.on('end', () => finish(res.statusCode === 200)); res.on('error', () => finish(false));
    });
    timer = setTimeout(() => req.destroy(), timeout);
    req.on('timeout', () => req.destroy()); req.on('error', () => finish(false)); req.on('close', () => finish(false));
    req.end(data);
  }).catch(() => false);
}

module.exports = { postSelfState, conversationId };
