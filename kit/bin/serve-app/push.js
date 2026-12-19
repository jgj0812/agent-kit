'use strict';
// Web Push: 기기별 구독과 암호화 열쇠는 서버에 남기고, 작업 내용은 알림에 넣지 않는다.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

function subscription(body) {
  const invalid = () => Object.assign(new Error('지원하지 않는 알림 구독입니다'), { status: 400 });
  let url;
  try { if (typeof body?.endpoint !== 'string') throw invalid(); url = new URL(body.endpoint); } catch (_) { throw invalid(); }
  // 기기에서 받은 주소로 서버가 접속하므로 브라우저의 공개 푸시 서비스만 허용한다.
  const host = url.hostname;
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || url.href.length > 4096 ||
      !(/^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com)$/.test(host) ||
        host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com'))) throw invalid();
  const keys = body.keys || {};
  if (typeof keys.p256dh !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(keys.p256dh) ||
      typeof keys.auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(keys.auth)) throw invalid();
  try {
    const point = Buffer.from(keys.p256dh, 'base64url');
    if (point.length !== 65 || point[0] !== 4) throw invalid();
    crypto.ECDH.convertKey(point, 'prime256v1');
  } catch (_) { throw invalid(); }
  return { endpoint: url.href, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

function createPush({ dir, webPush, subject, auth, log = () => {} }) {
  const file = path.join(dir, 'push-vapid.json');
  let vapid;
  try { vapid = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) {
    if (e.code !== 'ENOENT') throw e;
    vapid = webPush.generateVAPIDKeys();
    fs.writeFileSync(file, JSON.stringify(vapid) + '\n', { mode: 0o600, flag: 'wx' });
  }
  let blocked = new Set();
  return {
    publicKey: vapid.publicKey,
    update(sessions, viewing, ready = true, suppressFor = null) {
      const waiting = sessions.filter((s) => s.status === 'running' && s.agent?.state === 'blocked');
      const previous = blocked;
      blocked = new Set(waiting.map((s) => s.id));
      if (!ready) return;
      for (const s of waiting) {
        if (previous.has(s.id) || s.id === suppressFor) continue;
        const payload = JSON.stringify({ id: s.id, body: `${String(s.wsName || '작업 공간').slice(0, 160)} · ${s.agent.app || s.engine}` });
        for (const dev of auth.devices) {
          if (!dev.push || viewing(dev.hash, s.id)) continue;
          const sub = dev.push;
          // 짧은 유효 기간: 오래된 질문 알림이 뒤늦게 쌓이지 않게 한다.
          Promise.resolve().then(() => {
            if (!auth.devices.includes(dev) || dev.push !== sub) return;
            return webPush.sendNotification(sub, payload, { vapidDetails: { ...vapid, subject: subject() }, TTL: 120, urgency: 'high', topic: s.id, timeout: 10000 });
          }).catch((e) => {
            if ((e.statusCode === 404 || e.statusCode === 410) && dev.push === sub && auth.devices.includes(dev)) {
              try { auth.setPush(dev, null); } catch (_) { log('만료된 알림 구독을 지우지 못했습니다'); }
            } else log(`휴대폰 알림 전송 실패${e.statusCode ? ` (${e.statusCode})` : ''}`);
          });
        }
      }
    },
  };
}

module.exports = { createPush, subscription };
