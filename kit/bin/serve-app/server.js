'use strict';
// agb serve 의 HTTP + WebSocket. 준비물(ws)·세션·인증은 밖에서 넣어 준다 (serve.js, 시험은 가짜 터미널).
//   공개: 웹앱 파일, /api/me, /api/pair(짝짓기 시작·결과)
//   기기 토큰 필요: /api/sessions…, /api/projects, /ws?session=<id>, /ws/events (목록·상태가 바뀔 때마다 알림)
// 모든 요청: 사설·루프백 주소만, Host 는 허용된 이름만, 쓰기 요청·WebSocket 은 같은 출처(Origin)만.
//   이 PC 의 터미널 창(serve-attach.js)·agb serve 명령: /local/…, /local/ws, /local/events — 루프백 + 열쇠 머리말(x-ak-local), Origin 없음.
//   위임 작업자(delegate.sh → serve-worker.js): /local/workers — 루프백 + 지휘자 세션의 작업자 띄우기 열쇠(x-ak-spawn), Origin 없음.
//     이 열쇠로는 그 지휘자 아래 작업자 띄우기·그 작업자 상태 보기, 그 지휘자 자기 작업 상태 알리기(/local/self/state)만 된다
//     (입력·화면·다른 /local 요청은 안 됨).
// 이벤트 통로: 붙으면 { t:'hello', protocol, version } → { t:'sessions', sessions } 를 보내고, 바뀔 때마다 sessions 를 다시 보낸다.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { isAllowedAddress, isAllowedHost } = require('./auth');
const { PROTOCOL } = require('./sessions');
const { subscription } = require('./push');
const { createChat } = require('./chat');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml' };

function createServer(o) {
  const { sessions, auth, WebSocketServer, webDir, vendor = {}, secure = false, hosts = [], projects, version = '' } = o;
  const local = o.local || null;   // { token, status(), stop() }
  const log = o.log || (() => {});
  const push = secure && o.push;
  const chat = o.chat || createChat();
  const files = {
    '/': path.join(webDir, 'index.html'), '/index.html': path.join(webDir, 'index.html'),
    '/app.js': path.join(webDir, 'app.js'), '/style.css': path.join(webDir, 'style.css'),
    '/sw.js': path.join(webDir, 'sw.js'),
    '/manifest.webmanifest': path.join(webDir, 'manifest.webmanifest'), '/icon.svg': path.join(webDir, 'icon.svg'),
    '/vendor/xterm.js': vendor.xtermJs, '/vendor/xterm.css': vendor.xtermCss, '/vendor/addon-fit.js': vendor.fitJs,
    '/vendor/addon-unicode11.js': vendor.unicode11Js,
  };

  const sameOrigin = (req) => {
    const origin = req.headers.origin; if (!origin) return false;
    let u; try { u = new URL(origin); } catch (_) { return false; }
    if (u.protocol !== (secure ? 'https:' : 'http:')) return false;
    if (u.host.toLowerCase() === String(req.headers.host || '').toLowerCase()) return true;
    return secure && u.hostname.toLowerCase().endsWith('.ts.net');   // tailscale serve 가 Host 를 바꿔 넘길 때
  };
  const isLocal = (req) => {
    if (!local || !local.token) return false;
    const a = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    if (a !== '127.0.0.1' && a !== '::1') return false;
    if (req.headers.origin) return false;   // 브라우저에서 온 요청은 받지 않는다
    const t = String(req.headers['x-ak-local'] || '');
    const x = Buffer.from(t), y = Buffer.from(local.token);
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };
  const gate = (req) => {   // 공통 검사 → 실패면 이유
    if (!isAllowedAddress(req.socket.remoteAddress)) return 'address';
    if (!isAllowedHost(req.headers.host, hosts)) return 'host';
    return null;
  };

  const send = (res, code, body, headers = {}) => {
    const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
    res.writeHead(code, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers });
    res.end(isObj ? JSON.stringify(body) : body);
  };
  const readJson = (req) => new Promise((resolve, reject) => {
    let n = 0; const parts = [];
    req.on('data', (c) => { n += c.length; if (n > 64 * 1024) { reject(Object.assign(new Error('요청이 너무 큽니다'), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch (_) { reject(Object.assign(new Error('JSON 이 아닙니다'), { status: 400 })); } });
    req.on('error', reject);
  });

  async function handle(req, res) {
    const why = gate(req);
    if (why) { log(`거부(${why}): ${req.socket.remoteAddress} ${req.headers.host}`); req.socket.destroy(); return; }
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (req.method === 'GET' && files[p]) {
      const f = files[p];
      if (!f) return send(res, 404, '없음');
      fs.readFile(f, (err, data) => {
        if (err) return send(res, 404, '없음');
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
          ...(p === '/' || p === '/index.html' ? { 'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" } : {}) });
        res.end(data);
      });
      return;
    }
    if (p === '/local/workers' || p.startsWith('/local/workers/') || p === '/local/self/state') return handleWorkers(req, res, p);
    if (p.startsWith('/local/')) return handleLocal(req, res, p);
    if (!p.startsWith('/api/')) return send(res, 404, '없음');
    if (req.method !== 'GET' && !sameOrigin(req)) return send(res, 403, { error: '다른 출처의 요청은 받지 않습니다' });

    const dev = auth.device(req);
    if (p === '/api/me' && req.method === 'GET') return send(res, 200, { paired: !!dev, name: dev ? dev.name : null, version, protocol: PROTOCOL });
    if (p === '/api/pair' && req.method === 'POST') {
      const body = await readJson(req);
      return send(res, 200, auth.startPairing({ name: body.name, ip: req.socket.remoteAddress, agent: req.headers['user-agent'] }));
    }
    const pm = p.match(/^\/api\/pair\/([0-9a-f]{32})$/);
    if (pm && req.method === 'GET') {
      const r = auth.pairStatus(pm[1]);
      if (r.status === 'ok') return send(res, 200, { status: 'ok', name: r.name }, { 'Set-Cookie': r.cookie });
      return send(res, 200, r);
    }

    if (!dev) return send(res, 401, { error: '연결되지 않은 기기입니다' });
    if (p === '/api/push') {
      if (req.method === 'GET') return send(res, 200, { available: !!push, enabled: !!dev.push, publicKey: push ? push.publicKey : null });
      if (req.method === 'DELETE') { auth.setPush(dev, null); return send(res, 200, { ok: true }); }
      if (req.method === 'POST') {
        if (!push) return send(res, 403, { error: 'HTTPS 와 최신 준비물이 필요합니다' });
        auth.setPush(dev, subscription(await readJson(req)));
        return send(res, 200, { ok: true });
      }
    }
    if (p === '/api/sessions' && req.method === 'GET') return send(res, 200, { sessions: sessions.list() });
    if (p === '/api/sessions' && req.method === 'POST') {
      const body = await readJson(req);
      const cwd = projects.check(body.cwd);
      const s = sessions.create({ engine: String(body.engine || ''), cwd, cols: body.cols, rows: body.rows });
      projects.add(cwd);
      log(`세션 시작: ${s.engine} · ${cwd} (${dev.name})`);
      return send(res, 200, { session: s });
    }
    const sm = p.match(/^\/api\/sessions\/([0-9a-f]{12})(?:\/(restart|kill|chat|prompt))?$/);
    if (sm) {
      if (sm[2] === 'prompt' && req.method === 'POST') {
        const body = await readJson(req);
        if (!body || typeof body.revision !== 'string' || !['select', 'toggle', 'confirm', 'cancel'].includes(body.action)) return send(res, 400, { error: '선택할 답변을 확인해 주세요.' });
        await sessions.answerPrompt(sm[1], body);
        return send(res, 200, { ok: true });
      }
      if (sm[2] === 'chat') {
        const s = sessions.get(sm[1]);
        if (!s) return send(res, 404, { error: '그런 세션이 없습니다' });
        if (s.convId && sessions.list().some((x) => x.id !== s.id && x.status === 'running' && sessions.get(x.id)?.engine === s.engine && sessions.get(x.id)?.convId === s.convId)) {
          return send(res, 409, { error: '같은 대화가 여러 칸에서 열려 있습니다. 터미널을 사용해 주세요.' });
        }
        if (req.method === 'GET') {
          const rawBefore = url.searchParams.get('before');
          const before = rawBefore !== null && /^\d+$/.test(rawBefore) ? Number(rawBefore) : null;
          if (before !== null && before > 0) {
            const older = chat.read(s, null, { before });
            return send(res, 200, { ...older, inputReady: older.available });
          }
          const history = chat.read(s, url.searchParams.get('revision'));
          return send(res, 200, { ...history, inputReady: history.available, prompt: await sessions.readPrompt(s.id) });
        }
        if (req.method === 'POST') {
          const body = await readJson(req);
          if (!body || typeof body.text !== 'string' || typeof body.revision !== 'string') return send(res, 400, { error: '입력할 글을 확인해 주세요.' });
          const history = chat.read(s);
          if (!history.available) return send(res, 409, { error: '이 칸은 터미널에서 입력해 주세요.' });
          if (body.revision !== history.revision) return send(res, 409, { error: '대화가 갱신되었습니다. 확인한 뒤 다시 보내 주세요.' });
          sessions.chatInput(s.id, body.text);
          return send(res, 200, { ok: true });
        }
      }
      if (req.method === 'POST' && sm[2] === 'restart') {
        // 셸·키트 없는 엔진은 이 PC 터미널에서만 띄운다 — 폰·웹에서 다시 시작하는 것도 막는다
        const t = sessions.get(sm[1]);
        if (t && t.run && t.run !== 'kit') return send(res, 403, { error: '셸·키트 없는 엔진 칸은 이 PC 터미널에서만 다시 열 수 있습니다' });
        return send(res, 200, { session: sessions.restart(sm[1]) });
      }
      if (req.method === 'POST' && sm[2] === 'kill') return send(res, 200, { session: sessions.kill(sm[1]) });
      if (req.method === 'DELETE' && !sm[2]) { sessions.remove(sm[1]); return send(res, 200, { ok: true }); }
    }
    if (p === '/api/projects' && req.method === 'GET') return send(res, 200, { projects: projects.list() });
    if (p === '/api/workers/history' && req.method === 'GET') {
      return send(res, 200, { items: sessions.listWorkerHistory ? sessions.listWorkerHistory({ wsPaths: projects.list(), ws: url.searchParams.get('ws') || null }) : [] });
    }
    const hm = p.match(/^\/api\/workers\/history\/((?:mem|run)(?::|%3a)[0-9a-f]{12})$/i);
    if (hm) {
      const hid = hm[1].replace(/%3a/i, ':');
      if (req.method === 'GET') {
        const item = sessions.readWorkerHistory ? sessions.readWorkerHistory(hid) : null;
        return item ? send(res, 200, { item }) : send(res, 404, { error: '작업자 기록을 찾을 수 없습니다' });
      }
      if (req.method === 'DELETE') {
        return send(res, 200, { ok: !!(sessions.deleteWorkerHistory && sessions.deleteWorkerHistory(hid)) });
      }
    }
    return send(res, 404, { error: '없는 요청' });
  }

  // 위임 작업자: 지휘자 세션이 받은 열쇠로만. 루프백·Origin 없음은 /local 과 같다
  async function handleWorkers(req, res, p) {
    const a = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    if ((a !== '127.0.0.1' && a !== '::1') || req.headers.origin) return send(res, 403, { error: '이 PC 의 ak 만 쓸 수 있습니다' });
    const parent = sessions.byCap ? sessions.byCap(String(req.headers['x-ak-spawn'] || '')) : null;
    if (!parent) return send(res, 403, { error: '작업자를 띄울 수 있는 지휘자 세션이 아닙니다' });
    // 지휘자 자기 작업 상태 (Claude 훅): 화면 표시용. 자기 세션 것만
    if (p === '/local/self/state' && req.method === 'POST') {
      const body = await readJson(req);
      if (body.convId && (body.state === 'idle' || body.state === 'conversation')) sessions.bindConversation(parent.id, body.app, body.convId);
      if (body.state === 'conversation') return send(res, 200, { ok: true });
      return send(res, 200, { agent: sessions.setAgent(parent.id, String(body.state || ''), body.msg, { from: body.from, app: body.app }) });
    }
    if (p === '/local/workers' && req.method === 'POST') {
      const body = await readJson(req);
      const cwd = projects.check(body.cwd);
      const env = body.env && typeof body.env === 'object' ? body.env : null;
      const s = sessions.create({ kind: 'worker', parent: parent.id, engine: String(body.engine || ''), runner: body.runner, title: body.title || '',
        cwd, cols: body.cols || parent.cols, rows: body.rows || parent.rows, baseEnv: env, from: 'delegate' });
      log(`작업자 시작: ${s.engine} · ${s.title || ''} (지휘자 ${parent.id})`);
      return send(res, 200, { session: { id: s.id } });
    }
    const wm = p.match(/^\/local\/workers\/([0-9a-f]{12})$/);
    if (wm && req.method === 'GET') {
      const w = sessions.get(wm[1]);
      if (!w || w.parent !== parent.id) return send(res, 404, { error: '그런 작업자가 없습니다' });
      return send(res, 200, { status: w.status, exitCode: w.exitCode, agent: w.agent });
    }
    return send(res, 404, { error: '없는 요청' });
  }

  async function handleLocal(req, res, p) {
    if (!isLocal(req)) return send(res, 403, { error: '이 PC 의 ak 만 쓸 수 있습니다' });
    if (p === '/local/status' && req.method === 'GET') return send(res, 200, { ...(local.status ? local.status() : {}), version, protocol: PROTOCOL, sessions: sessions.list(), pairs: auth.pendingList().length });
    if (p === '/local/sessions' && req.method === 'GET') return send(res, 200, { sessions: sessions.list() });
    if (p === '/local/history' && req.method === 'GET') {
      const ws = new URL(req.url, 'http://x').searchParams.get('ws') || null;
      return send(res, 200, { items: sessions.listWorkerHistory ? sessions.listWorkerHistory({ wsPaths: projects.list(), ws }) : [] });
    }
    const lhm = p.match(/^\/local\/history\/((?:mem|run)(?::|%3a)[0-9a-f]{12})$/i);
    if (lhm) {
      const hid = lhm[1].replace(/%3a/i, ':');
      if (req.method === 'GET') {
        const item = sessions.readWorkerHistory ? sessions.readWorkerHistory(hid) : null;
        return item ? send(res, 200, { item }) : send(res, 404, { error: '작업자 기록을 찾을 수 없습니다' });
      }
      if (req.method === 'DELETE') {
        return send(res, 200, { ok: !!(sessions.deleteWorkerHistory && sessions.deleteWorkerHistory(hid)) });
      }
    }
    if (p === '/local/sessions' && req.method === 'POST') {
      const body = await readJson(req);
      const cwd = projects.check(body.cwd);
      // run: kit(기본) | plain(키트 없는 엔진) | shell — plain·shell 은 이 PC 터미널에서만 (웹 /api 는 kit 만)
      const run = body.run === undefined ? 'kit' : String(body.run);
      const s = sessions.create({ engine: String(body.engine || ''), cwd, cols: body.cols, rows: body.rows, args: body.args || [], baseEnv: body.env || null, from: 'terminal', run, reuse: body.reuse === true });
      const { existing, ...session } = s;
      if (!existing) { projects.add(cwd); log(`세션 시작(터미널): ${s.run} ${s.engine} · ${cwd}`); }
      return send(res, 200, { session, existing: !!existing });
    }
    const sm = p.match(/^\/local\/sessions\/([0-9a-f]{12})$/);
    if (sm && req.method === 'DELETE') { sessions.remove(sm[1]); return send(res, 200, { ok: true }); }
    if (p === '/local/pairs' && req.method === 'GET') return send(res, 200, { pairs: auth.pendingList() });
    const pm = p.match(/^\/local\/pairs\/([0-9a-f]{32})$/);
    if (pm && req.method === 'POST') {
      const body = await readJson(req);
      const ok = auth.decide(pm[1], body.allow === true);
      if (ok) log(`기기 연결 ${body.allow === true ? '허락' : '거절'}`);
      return send(res, ok ? 200 : 410, { ok });
    }
    if (p === '/local/devices/revoke' && req.method === 'POST') {
      const body = await readJson(req);
      const gone = auth.revoke(String(body.name || ''));
      if (!gone) return send(res, 404, { error: '그런 기기가 없습니다' });
      for (const ws of wss.clients) if (ws.devHash && gone.includes(ws.devHash)) { try { ws.terminate(); } catch (_) {} }
      log(`기기 연결 해제: ${body.name}`);
      return send(res, 200, { ok: true });
    }
    if (p === '/local/stop' && req.method === 'POST') {
      const body = await readJson(req).catch(() => ({}));
      send(res, 200, { ok: true }); if (local.stop) setTimeout(() => local.stop(body.all === true), 50); return;
    }
    return send(res, 404, { error: '없는 요청' });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => send(res, e.status || 500, { error: e.message }));
  });

  // ---- WebSocket: 세션 입출력 ----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    // 이상한 요청 하나로 서버(와 모든 세션)가 죽지 않게 통째로 감싼다
    try { upgrade(req, socket, head); } catch (_) { try { socket.destroy(); } catch (__) {} }
  });
  function upgrade(req, socket, head) {
    const deny = (code) => { try { socket.write(`HTTP/1.1 ${code} No\r\nConnection: close\r\n\r\n`); } catch (_) {} socket.destroy(); };
    if (gate(req)) return socket.destroy();
    const lurl = new URL(req.url, 'http://x');
    if (lurl.pathname === '/local/events') {
      if (!isLocal(req)) return deny(403);
      return wss.handleUpgrade(req, socket, head, (ws) => events(ws, null));
    }
    if (lurl.pathname === '/local/ws') {
      if (!isLocal(req)) return deny(403);
      const lid = lurl.searchParams.get('session') || '';
      if (!sessions.get(lid)) return deny(404);
      return wss.handleUpgrade(req, socket, head, (ws) => attach(ws, lid, { name: '이 PC 터미널', local: true }, lurl));
    }
    if (!sameOrigin(req)) return deny(403);
    const dev = auth.device(req);
    if (!dev) return deny(401);
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/ws/events') return wss.handleUpgrade(req, socket, head, (ws) => events(ws, dev));
    const id = url.searchParams.get('session') || '';
    if (url.pathname !== '/ws' || !sessions.get(id)) return deny(404);
    wss.handleUpgrade(req, socket, head, (ws) => attach(ws, id, dev, url));
  }

  function attach(ws, id, dev, url) {
    const clientId = crypto.randomBytes(6).toString('hex');
    const client = { id: clientId, local: !!dev.local, send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, close: () => ws.close() };
    ws.isAlive = true; ws.devHash = dev.hash || null;
    ws.sessionId = id;
    ws.on('pong', () => { ws.isAlive = true; });
    try { sessions.attach(id, client, Number(url.searchParams.get('cols')), Number(url.searchParams.get('rows'))); } catch (_) { ws.close(); return; }
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(String(raw)); } catch (_) { return; }
      try {
        if (m.t === 'in' && typeof m.d === 'string') sessions.input(id, clientId, m.d);
        else if (m.t === 'size') sessions.size(id, clientId, m.cols, m.rows, m.take === true);
        // 폰 앱이 숨겨지거나 멈추면 이 표시가 사라져 다시 알림을 받을 수 있다.
        else if (m.t === 'view' && ws.devHash) ws.viewUntil = m.visible === true ? Date.now() + 45000 : 0;
      } catch (_) {}
    });
    ws.on('close', () => sessions.detach(id, clientId));
  }
  // ---- 이벤트 통로: 세션 목록·제목·작업 상태 ----
  const evClients = new Set();
  let evTimer = null;
  const pushList = () => {
    evTimer = null;
    const msg = JSON.stringify({ t: 'sessions', sessions: sessions.list() });
    for (const ws of evClients) { if (ws.readyState === 1) { try { ws.send(msg); } catch (_) {} } }
  };
  // 제목은 엔진이 자주 바꾸므로 묶어서 보낸다
  const unsubscribe = sessions.subscribe ? sessions.subscribe((suppressPushFor) => {
    if (!evTimer && evClients.size) evTimer = setTimeout(pushList, 200);
    const list = sessions.list();
    const ready = !o.pushReady || o.pushReady();
    if (push) push.update(list, (hash, id) => [...wss.clients].some((ws) => ws.devHash === hash && ws.sessionId === id && ws.readyState === 1 && ws.viewUntil > Date.now()), ready, suppressPushFor);
    if (o.desktopNotify) o.desktopNotify.update(list, ready, suppressPushFor);
  }) : () => {};
  function events(ws, dev) {
    ws.isAlive = true; ws.devHash = dev && dev.hash || null;
    ws.on('pong', () => { ws.isAlive = true; });
    evClients.add(ws);
    ws.send(JSON.stringify({ t: 'hello', protocol: PROTOCOL, version }));
    ws.send(JSON.stringify({ t: 'sessions', sessions: sessions.list() }));
    ws.on('message', () => {});   // 지금은 받는 것이 없다
    ws.on('close', () => evClients.delete(ws));
  }

  const beat = setInterval(() => {
    for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch (_) {} }
  }, 30000);
  beat.unref();
  server.on('close', () => { clearInterval(beat); clearTimeout(evTimer); unsubscribe(); });
  server.wss = wss;
  return server;
}

// 최근 프로젝트 폴더 목록 (state/serve/projects.json)
function projectStore(dir, first) {
  const file = path.join(dir, 'projects.json');
  let list = [];
  try { list = JSON.parse(fs.readFileSync(file, 'utf8')).projects || []; } catch (_) {}
  const save = () => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ projects: list }, null, 2) + '\n'); };
  const store = {
    list: () => list.filter((p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } }),
    check(cwd) {
      const c = String(cwd || '').trim();
      if (!c || !path.isAbsolute(c)) throw Object.assign(new Error('프로젝트 폴더는 전체 경로로 적어 주세요'), { status: 400 });
      let st; try { st = fs.statSync(c); } catch (_) { st = null; }
      if (!st || !st.isDirectory()) throw Object.assign(new Error(`폴더가 없습니다: ${c}`), { status: 400 });
      return path.resolve(c);
    },
    add(cwd) { list = [cwd, ...list.filter((x) => x.toLowerCase() !== cwd.toLowerCase())].slice(0, 15); try { save(); } catch (_) {} },
  };
  if (first) { try { store.add(store.check(first)); } catch (_) {} }
  return store;
}

module.exports = { createServer, projectStore };
