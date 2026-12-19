'use strict';
// agb serve 인증: 기기 짝짓기 + 기기 토큰 + 접속 출처 검사.
//
// 지켜야 하는 것: 승인 잠금. 같은 PC 의 에이전트가 agb serve 에 붙어 자기 터미널에 /ak:approve 를 치면 안 된다.
//   - 짝짓기는 agb serve 를 띄운 터미널에서 사람이 코드를 보고 y 를 쳐야만 끝난다 (serve.js 의 질문).
//   - 서버는 기기 토큰의 sha256 만 저장한다 (state/serve/devices.json 을 읽어도 토큰을 만들 수 없음).
//   - localhost 접속도 예외 없이 토큰이 필요하다.
const crypto = require('crypto'), fs = require('fs'), path = require('path'), net = require('net');

const COOKIE = 'ak_dev';
const PAIR_TTL = 2 * 60 * 1000;
const MAX_PENDING = 3;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

// 루프백·사설 대역만 받는다: 10/8, 172.16/12, 192.168/16, 100.64/10(Tailscale·통신사 NAT), 127/8, ::1, fc00::/7
function isAllowedAddress(addr) {
  if (!addr) return false;
  let a = String(addr).replace(/^::ffff:/i, '').replace(/%.*$/, '');
  if (net.isIPv4(a)) {
    const [p, q] = a.split('.').map(Number);
    return p === 127 || p === 10 || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 100 && q >= 64 && q <= 127);
  }
  if (net.isIPv6(a)) {
    a = a.toLowerCase();
    return a === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(a);
  }
  return false;
}

// Host 머리말: IP 주소, localhost, 이 PC 이름, *.ts.net, 설정에 적은 이름만 (DNS 재바인딩 막기)
function isAllowedHost(host, extra = []) {
  if (!host) return false;
  let h = String(host).toLowerCase();
  const m = h.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (m) h = m[1]; else h = h.replace(/:\d+$/, '');
  if (net.isIP(h)) return true;
  const me = require('os').hostname().toLowerCase();
  const names = ['localhost', me, ...extra.map((x) => String(x).toLowerCase())];
  return names.includes(h) || h.endsWith('.ts.net');
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    // 같은 주소의 다른 앱이 남긴 이상한 쿠키(%E0%A4 등)로 전체가 멈추지 않게
    let v = part.slice(i + 1).trim(); try { v = decodeURIComponent(v); } catch (_) {}
    out[part.slice(0, i).trim()] = v;
  }
  return out;
}

class Auth {
  // dir: 기기 목록 폴더 (state/serve), secure: HTTPS 모드(쿠키 Secure), onPair(req): 짝짓기 요청 알림
  constructor({ dir, secure = false, onPair = () => {} }) {
    this.dir = dir; this.file = path.join(dir, 'devices.json');
    this.secure = secure; this.onPair = onPair;
    this.pending = new Map();
    this.devices = this._load();
    this._dirty = 0;
  }

  _load() {
    try { const j = JSON.parse(fs.readFileSync(this.file, 'utf8')); return Array.isArray(j.devices) ? j.devices : []; } catch (_) { return []; }
  }
  _save() {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ devices: this.devices }, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  // 요청의 기기 (없으면 null)
  device(req) {
    const tok = parseCookies(req.headers && req.headers.cookie)[COOKIE];
    if (!tok || !/^[A-Za-z0-9_-]{20,}$/.test(tok)) return null;
    const h = sha(tok);
    const d = this.devices.find((x) => x.hash && timingEq(x.hash, h));
    if (!d) return null;
    const now = Date.now();
    if (now - (d.lastSeen || 0) > 60 * 1000) { d.lastSeen = now; try { this._save(); } catch (_) {} }
    return d;
  }

  // 짝짓기 시작: 브라우저가 부른다 → { pairId, code }. pairId 는 그 브라우저만 안다.
  startPairing({ name, ip, agent }) {
    const now = Date.now();
    for (const [k, p] of this.pending) if (now - p.created > PAIR_TTL) this.pending.delete(k);
    if ([...this.pending.values()].filter((p) => p.status === 'pending').length >= MAX_PENDING) {
      throw Object.assign(new Error('기다리는 연결 요청이 너무 많습니다. 잠시 뒤 다시 해 보세요.'), { status: 429 });
    }
    const pairId = crypto.randomBytes(16).toString('hex');
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const p = { pairId, code, name: cleanName(name) || '이름 없는 기기', ip: String(ip || ''), agent: String(agent || '').slice(0, 160), created: now, status: 'pending', token: null };
    this.pending.set(pairId, p);
    this.onPair(p);
    return { pairId, code };
  }

  // 사람이 agb serve 터미널에서 답한 결과 (serve.js 만 부른다)
  decide(pairId, allow) {
    const p = this.pending.get(pairId);
    if (!p || p.status !== 'pending') return false;
    if (Date.now() - p.created > PAIR_TTL) { p.status = 'expired'; return false; }
    if (!allow) { p.status = 'denied'; return true; }
    const token = crypto.randomBytes(32).toString('base64url');
    let name = p.name, n = 2;
    while (this.devices.some((d) => d.name === name)) name = `${p.name} (${n++})`;
    this.devices.push({ name, hash: sha(token), created: Date.now(), lastSeen: Date.now(), ip: p.ip });
    this._save();
    p.status = 'ok'; p.token = token; p.name = name;
    return true;
  }

  // 브라우저가 결과를 묻는다. 허용됐으면 한 번만 쿠키를 돌려준다.
  pairStatus(pairId) {
    const p = this.pending.get(pairId);
    if (!p) return { status: 'unknown' };
    if (p.status === 'pending' && Date.now() - p.created > PAIR_TTL) p.status = 'expired';
    if (p.status === 'ok' && p.token) {
      const cookie = this.cookie(p.token);
      p.token = null; this.pending.delete(pairId);
      return { status: 'ok', name: p.name, cookie };
    }
    if (p.status !== 'pending') this.pending.delete(pairId);
    return { status: p.status };
  }

  cookie(token) {
    return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${this.secure ? '; Secure' : ''}`;
  }

  // 사람이 허락할 요청 (agb serve 터미널이 묻는다)
  pendingList() {
    const now = Date.now();
    return [...this.pending.values()].filter((p) => p.status === 'pending' && now - p.created <= PAIR_TTL)
      .map(({ pairId, code, name, ip, created }) => ({ pairId, code, name, ip, created }));
  }

  list() { return this.devices.map(({ name, created, lastSeen, ip }) => ({ name, created, lastSeen, ip })); }

  setPush(dev, sub) {
    if (!this.devices.includes(dev)) throw Object.assign(new Error('연결되지 않은 기기입니다'), { status: 401 });
    const previous = this.devices.map((d) => d.push);
    for (const d of this.devices) {
      if (d === dev || (sub && d.push?.endpoint === sub.endpoint)) delete d.push;
    }
    if (sub) dev.push = sub;
    try { this._save(); }
    catch (e) {
      this.devices.forEach((d, i) => { if (previous[i]) d.push = previous[i]; else delete d.push; });
      throw e;
    }
  }

  // 연결 해제 → 끊은 기기들의 해시 (없으면 false)
  revoke(name) {
    const gone = this.devices.filter((d) => d.name === name).map((d) => d.hash);
    if (!gone.length) return false;
    this.devices = this.devices.filter((d) => d.name !== name);
    this._save(); return gone;
  }
}

function cleanName(s) { return String(s || '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 40); }
function timingEq(a, b) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); }

module.exports = { Auth, isAllowedAddress, isAllowedHost, parseCookies, COOKIE, sha };
