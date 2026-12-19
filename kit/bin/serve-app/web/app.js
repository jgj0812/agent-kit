'use strict';
// agb serve 웹앱: 짝짓기 → 작업 공간 목록 → 터미널(xterm.js) + 키 버튼 줄.
// 터미널 크기는 서버가 정한다 (마지막으로 입력한 기기 기준). 이 화면은 서버가 알려 준 크기를 따르고,
// 자기 화면에 맞는 크기는 서버에 알려만 둔다 → 여기서 치기 시작하면 서버가 이 크기로 바꾼다.
(() => {
  const $ = (id) => document.getElementById(id);
  const views = ['view-pair', 'view-home', 'view-term'];
  const show = (v) => { for (const x of views) $(x).hidden = x !== v; $('back').hidden = v !== 'view-term'; $('tools').hidden = v !== 'view-term'; $('heading-context').hidden = v !== 'view-term'; };

  async function api(method, url, body) {
    const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    let j = {}; try { j = await r.json(); } catch (_) {}
    if (r.status === 401) { route('pair'); throw new Error(j.error || '연결되지 않은 기기'); }
    if (!r.ok) throw new Error(j.error || `오류 ${r.status}`);
    return j;
  }

  // ---------------- 짝짓기 ----------------
  let pollTimer = null;
  function guessName() {
    const ua = navigator.userAgent;
    const kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows PC' : /Mac/.test(ua) ? 'Mac' : '기기';
    const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : '';
    return `${kind}${br ? ' ' + br : ''}`;
  }
  $('pair-start').onclick = async () => {
    clearInterval(pollTimer);
    $('pair-msg').textContent = '';
    try {
      const { pairId, code } = await api('POST', '/api/pair', { name: $('pair-name').value || guessName() });
      $('pair-code').textContent = code; $('pair-wait').hidden = false;
      $('pair-msg').textContent = 'PC 에서 허락하기를 기다리는 중… (2분 안에)';
      pollTimer = setInterval(async () => {
        try {
          const r = await api('GET', `/api/pair/${pairId}`);
          if (r.status === 'pending') return;
          clearInterval(pollTimer);
          if (r.status === 'ok') { $('pair-wait').hidden = true; route(''); }
          else $('pair-msg').textContent = r.status === 'denied' ? 'PC 에서 거절했습니다.' : '요청이 만료됐습니다. 다시 연결 요청을 누르세요.';
        } catch (e) { clearInterval(pollTimer); $('pair-msg').textContent = e.message; }
      }, 1500);
    } catch (e) { $('pair-msg').textContent = e.message; $('pair-wait').hidden = false; }
  };

  // ---------------- 작업 공간 목록 ----------------
  const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || p;
  const NAMES = { claude: 'Claude Code', codex: 'Codex', agy: 'Antigravity', copilot: 'Copilot', shell: '셸' };
  // 실행 종류 표시 (AI공방 1.88~): 키트 없는 엔진·셸은 이 PC 터미널에서만 만든다
  const RUN = { plain: ' (키트 없음)', shell: '' };
  const STATES = { working: '작업 중', blocked: '사람 필요', done: '끝냄', error: '실패', idle: '쉼', exited: '끝남', starting: '시작 중', running: '열림' };
  const stateOf = (s) => s.status === 'exited' ? 'exited' : (s.agent && STATES[s.agent.state] ? s.agent.state : s.status === 'starting' ? 'starting' : 'running');
  const urgency = (s) => ({ blocked: 3, error: 2, working: 1 }[stateOf(s)] || 0);
  function workspaceOf(s) { return s.ws || s.cwd || ''; }
  function workspaceKey(p) {
    const normalized = String(p || '').replace(/\\/g, '/');
    return /^(?:[A-Za-z]:\/|\/\/)/.test(normalized) ? normalized.toLowerCase() : normalized;
  }
  function workspaceGroups(sessions) {
    const groups = new Map();
    for (const s of sessions) {
      const path = workspaceOf(s), key = workspaceKey(path);
      if (!groups.has(key)) groups.set(key, { key, path, name: s.wsName || base(path) || '작업 공간', sessions: [], urgent: 0 });
      const group = groups.get(key);
      group.sessions.push(s);
      group.urgent = Math.max(group.urgent, urgency(s));
    }
    return [...groups.values()].sort((a, b) => b.urgent - a.urgent || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  }
  // 지휘자 다음에 그 작업자들 (작업자는 들여쓰기)
  function ordered(sessions) {
    const byNew = (a, b) => b.startedAt - a.startedAt;
    const familyUrgency = (s) => Math.max(urgency(s), ...sessions.filter((w) => w.kind === 'worker' && w.parent === s.id).map(urgency));
    const heads = sessions.filter((s) => s.kind !== 'worker' || !sessions.some((p) => p.id === s.parent)).sort((a, b) => familyUrgency(b) - familyUrgency(a) || byNew(a, b));
    const out = [];
    for (const h of heads) { out.push(h); for (const w of sessions.filter((s) => s.kind === 'worker' && s.parent === h.id).sort(byNew)) out.push(w); }
    return out;
  }
  let homeScroll = 0, lastList = [], listRevision = 0;
  function setNewSession(open, cwd) {
    const form = $('new-session'), sel = $('ns-project');
    if (open && cwd) {
      if (![...sel.options].some((o) => o.value === cwd)) {
        const option = document.createElement('option'); option.value = cwd; option.textContent = `${base(cwd)} — ${cwd}`; sel.prepend(option);
      }
      sel.value = cwd;
      $('ns-path-row').hidden = true;
    }
    form.hidden = !open;
    $('new-session-toggle').setAttribute('aria-expanded', String(open));
    $('ns-msg').textContent = '';
    if (open && cwd) form.scrollIntoView({ block: 'nearest' });
  }
  $('new-session-toggle').onclick = () => setNewSession($('new-session').hidden);
  $('ns-cancel').onclick = () => setNewSession(false);
  async function loadHome() {
    const revision = listRevision;
    const [{ sessions }, { projects }, me] = await Promise.all([api('GET', '/api/sessions'), api('GET', '/api/projects'), api('GET', '/api/me')]);
    $('device-name').textContent = me.name ? `이 기기: ${me.name} · agent-kit ${me.version}` : '';
    loadPush().catch((e) => { $('push-msg').textContent = e.message; });
    if (revision === listRevision) lastList = sessions;
    renderSessions(lastList);
    const sel = $('ns-project'), existing = sel.value, editing = !$('new-session').hidden;
    sel.textContent = '';
    const paths = [...new Map([...workspaceGroups(lastList).map((g) => g.path), ...projects, editing ? existing : ''].filter(Boolean).map((p) => [workspaceKey(p), p])).values()];
    for (const p of paths) { const o = document.createElement('option'); o.value = p; o.textContent = `${base(p)} — ${p}`; sel.append(o); }
    const other = document.createElement('option'); other.value = ''; other.textContent = '직접 입력…'; sel.append(other);
    const last = editing ? existing : localStorage.getItem('ak-last-project'); if (last !== null && [...sel.options].some((o) => o.value === last)) sel.value = last;
    $('ns-path-row').hidden = sel.value !== '';
    const eng = localStorage.getItem('ak-last-engine'); if (!editing && eng) $('ns-engine').value = eng;
  }
  // 기기별 알림 설정. 권한 요청은 사용자가 버튼을 누를 때만 한다.
  let pushConfig = null, pushRegistration = null, pushSubscription = null;
  async function loadPush() {
    const cfg = await api('GET', '/api/push');
    pushConfig = cfg;
    const supported = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    $('push-toggle').hidden = true;
    $('push-toggle').textContent = cfg.enabled ? '휴대폰 알림 끄기' : '휴대폰 알림 켜기';
    $('push-msg').textContent = !cfg.available ? '알림은 Tailscale HTTPS 와 최신 준비물이 필요합니다.'
      : !supported ? '이 브라우저는 알림을 지원하지 않습니다. iPhone은 홈 화면에 추가해 열어 주세요.'
      : cfg.enabled ? '사람이 필요할 때 이 기기로 알림을 보냅니다.' : '';
    if (cfg.available && supported) {
      await navigator.serviceWorker.register('/sw.js');
      pushRegistration = await navigator.serviceWorker.ready;
      pushSubscription = await pushRegistration.pushManager.getSubscription();
      if (pushSubscription && String(new Uint8Array(pushSubscription.options.applicationServerKey)) !== String(pushKey())) {
        await pushSubscription.unsubscribe(); pushSubscription = null;
      }
      if (cfg.enabled && !pushSubscription) {
        await api('DELETE', '/api/push'); cfg.enabled = false;
        $('push-toggle').textContent = '휴대폰 알림 켜기';
        $('push-msg').textContent = '알림 연결이 만료됐습니다. 다시 켜 주세요.';
      }
    }
    $('push-toggle').hidden = !cfg.enabled && (!cfg.available || !supported);
  }
  function pushKey() { return Uint8Array.from(atob(pushConfig.publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0)); }
  $('push-toggle').onclick = async () => {
    const button = $('push-toggle'); button.disabled = true;
    try {
      if (pushConfig.enabled) {
        await api('DELETE', '/api/push');
        if (pushSubscription) await pushSubscription.unsubscribe();
        pushSubscription = null;
      } else {
        if (Notification.permission === 'denied') throw new Error('브라우저의 알림 권한을 허용해 주세요.');
        // 구독 자체가 권한을 요청한다. iPhone에서도 클릭 직후 호출되도록 미리 준비한다.
        if (!pushSubscription) pushSubscription = await pushRegistration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey() });
        await api('POST', '/api/push', pushSubscription.toJSON());
      }
      await loadPush();
    } catch (e) { $('push-msg').textContent = e.message; }
    finally { button.disabled = false; }
  };
  function statusBadge(state, label = STATES[state]) {
    const b = document.createElement('span'); b.className = 'state ' + state; b.textContent = label; return b;
  }
  function renderSessions(sessions) {
    const list = $('workspace-list');
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
    const summary = $('workspace-summary'); summary.textContent = '';
    for (const [label, state, count] of [['사람 필요', 'blocked', sessions.filter((s) => stateOf(s) === 'blocked').length], ['작업 중', 'working', sessions.filter((s) => stateOf(s) === 'working').length], ['전체 칸', '', sessions.length]]) {
      const stat = document.createElement('span'); stat.className = `overview-stat ${state}${count ? ' active' : ''}`;
      const n = document.createElement('strong'); n.textContent = String(count); stat.append(label + ' ', n); summary.append(stat);
    }
    const groups = workspaceGroups(sessions);
    const content = document.createDocumentFragment();
    $('no-sessions').hidden = sessions.length > 0;
    for (const group of groups) {
      const card = document.createElement('section'); card.className = 'workspace-card' + (group.urgent === 3 ? ' blocked' : '');
      const head = document.createElement('div'); head.className = 'workspace-head';
      const label = document.createElement('div'); label.className = 'workspace-label';
      const title = document.createElement('h2'); title.textContent = group.name; title.title = group.path;
      const detail = document.createElement('div'); detail.className = 'detail';
      detail.textContent = `${group.sessions.length}개 칸${groups.filter((g) => g.name === group.name).length > 1 ? ' · ' + group.path : ''}`;
      const states = document.createElement('div'); states.className = 'workspace-state';
      for (const state of ['blocked', 'error', 'working']) {
        const count = group.sessions.filter((s) => stateOf(s) === state).length;
        if (count) states.append(statusBadge(state, `${STATES[state]} ${count}`));
      }
      label.append(title, detail, states);
      const add = document.createElement('button'); add.className = 'workspace-add'; add.textContent = '+ 새 칸'; add.dataset.focus = `new:${group.key}`;
      add.setAttribute('aria-label', `${group.name}에 새 키트 지휘자 열기`); add.onclick = () => setNewSession(true, group.path);
      head.append(label, add);
      const ul = document.createElement('ul'); ul.className = 'session-list';
      for (const s of ordered(group.sessions)) ul.append(renderSession(s, s.kind === 'worker' && group.sessions.some((p) => p.id === s.parent)));
      card.append(head, ul); content.append(card);
    }
    list.replaceChildren(content);
    if (focused) [...list.querySelectorAll('[data-focus]')].find((b) => b.dataset.focus === focused)?.focus({ preventScroll: true });
  }
  function renderSession(s, child) {
    const li = document.createElement('li');
    const st = stateOf(s); li.className = st + (child ? ' child' : '');
    const dot = document.createElement('span'); dot.className = 'dot ' + st; dot.setAttribute('aria-hidden', 'true');
    const open = document.createElement('button'); open.className = 'session-open'; open.dataset.focus = s.id; open.onclick = () => route('s=' + s.id);
    const main = document.createElement('span'); main.className = 'main';
    const t = document.createElement('span'); t.className = 't'; t.textContent = s.title || NAMES[s.engine] || s.engine;
    const states = document.createElement('span'); states.className = 'session-status'; states.append(statusBadge(st));
    if (st === 'blocked' && s.agent.msg) {
      const msg = document.createElement('span'); msg.className = 'state-message'; msg.textContent = s.agent.msg; states.append(msg);
    }
    const d = document.createElement('span'); d.className = 'd';
    const engineName = (NAMES[s.engine] || s.engine) + (RUN[s.run] || '');
    const shellApp = s.run === 'shell' && s.agent && NAMES[s.agent.app];
    d.textContent = [s.kind === 'worker' && '작업자', shellApp ? `${engineName} → ${shellApp}` : engineName,
      workspaceKey(s.cwd) !== workspaceKey(workspaceOf(s)) && base(s.cwd), s.from === 'terminal' && '터미널',
      s.restored && '이어 엶', s.clients && `보는 기기 ${s.clients}`].filter(Boolean).join(' · ');
    main.append(t, states, d); open.append(dot, main);
    const del = document.createElement('button'); del.className = 'session-action'; del.dataset.focus = `action:${s.id}`;
    del.textContent = s.status === 'exited' ? '지우기' : '끝내기';
    del.onclick = async () => {
      if (s.status !== 'exited' && !confirm(`${NAMES[s.engine] || s.engine} 세션을 끝낼까요? 진행 중인 작업이 멈춥니다.`)) return;
      del.disabled = true;
      try {
        if (s.status === 'exited') await api('DELETE', `/api/sessions/${s.id}`); else await api('POST', `/api/sessions/${s.id}/kill`);
        const revision = listRevision, { sessions } = await api('GET', '/api/sessions');
        if (revision === listRevision) updateList(sessions);
      } catch (e) { alert(e.message); }
      finally { del.disabled = false; }
    };
    li.append(open, del); return li;
  }

  function setTermHeading(s) {
    $('heading').textContent = s.title || NAMES[s.engine] || s.engine;
    $('heading-context').textContent = `${s.wsName || base(workspaceOf(s)) || '작업 공간'} · ${STATES[stateOf(s)]}`;
  }
  function updateList(sessions) {
    listRevision++;
    lastList = sessions;
    if (!$('view-home').hidden) renderSessions(sessions);
    const cur = sid && sessions.find((s) => s.id === sid);
    if (cur && !$('view-term').hidden) setTermHeading(cur);
  }

  // 이벤트 통로: 목록·제목·작업 상태가 바뀌면 서버가 알려 준다 (끊기면 다시 잇는다)
  let evWs = null, evRetry = 0;
  function events() {
    if (evWs && evWs.readyState <= 1) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const sock = new WebSocket(`${proto}//${location.host}/ws/events`);
    evWs = sock;
    sock.onopen = () => { evRetry = 0; };
    sock.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.t !== 'sessions') return;
      updateList(m.sessions);
    };
    sock.onclose = () => {
      if (evWs !== sock) return;
      evRetry = Math.min(evRetry + 1, 6);
      setTimeout(() => { if (location.hash !== '#pair') events(); }, 500 * 2 ** evRetry);
    };
  }
  $('ns-project').onchange = () => { $('ns-path-row').hidden = $('ns-project').value !== ''; };
  $('new-session').onsubmit = async (ev) => {
    ev.preventDefault(); $('ns-msg').textContent = '';
    const submit = $('new-session').querySelector('button[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    const cwd = $('ns-project').value || $('ns-path').value.trim();
    const engine = $('ns-engine').value;
    try {
      const { session } = await api('POST', '/api/sessions', { engine, cwd, ...fitDims() });
      localStorage.setItem('ak-last-engine', engine); localStorage.setItem('ak-last-project', cwd);
      setNewSession(false);
      route('s=' + session.id);
    } catch (e) { $('ns-msg').textContent = e.message; }
    finally { submit.disabled = false; }
  };

  // ---------------- 터미널 ----------------
  let fontSize = Number(localStorage.getItem('ak-font')) || (innerWidth < 600 ? 12 : 14);
  const hasU11 = typeof Unicode11Addon !== 'undefined';
  const term = new Terminal({ fontSize, scrollback: 5000, cursorBlink: true, allowProposedApi: hasU11,
    fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, "D2Coding", "Malgun Gothic", monospace',
    theme: { background: '#000000' } });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  // 한글·이모지 폭을 서버의 화면 상태·Windows Terminal 과 같게
  if (hasU11) { try { term.loadAddon(new Unicode11Addon.Unicode11Addon()); term.unicode.activeVersion = '11'; } catch (_) {} }
  let opened = false, ws = null, sid = null, engine = '', retry = 0, retryTimer = null, ctrl = false, exited = false;
  const drafts = new Map();

  function fitDims() {
    if (!opened) return { cols: 100, rows: 30 };
    const d = fit.proposeDimensions();
    return d && d.cols && d.rows ? { cols: Math.max(20, d.cols), rows: Math.max(5, d.rows) } : { cols: 100, rows: 30 };
  }
  function sendRaw(d) {
    if (ws && ws.readyState === 1) { ws.send(JSON.stringify({ t: 'in', d })); return true; }
    status('연결이 끊겼습니다 — 다시 연결 중…'); return false;
  }
  function sendSize() { if (ws && ws.readyState === 1) { const d = fitDims(); ws.send(JSON.stringify({ t: 'size', cols: d.cols, rows: d.rows })); } }
  function status(m) { $('status').hidden = !m; $('status').textContent = m || ''; }
  function setEnded(e, code) {
    exited = e; $('ended').hidden = !e;
    $('ended-msg').textContent = e ? `끝남 (종료코드 ${code == null ? '?' : code})` : '';
  }

  term.onData((d) => {
    if (ctrl && d.length === 1) {
      const c = d.toLowerCase();
      if (c >= 'a' && c <= 'z') d = String.fromCharCode(c.charCodeAt(0) - 96);
      else if (c === '[') d = '\x1b';
      setCtrl(false);
    }
    sendRaw(d);
  });
  function setCtrl(on) { ctrl = on; $('ctrl').classList.toggle('on', on); }

  function openTerm(id) {
    sid = id; setEnded(false); status('연결 중…');
    show('view-term');
    const current = lastList.find((s) => s.id === id);
    if (current) setTermHeading(current);
    else { $('heading').textContent = '세션 연결 중…'; $('heading-context').textContent = ''; }
    $('composer-text').value = drafts.get(id) || ''; $('composer').hidden = true;
    setCtrl(false);
    if (!opened) { term.open($('term')); opened = true; new ResizeObserver(() => sendSize()).observe($('term-wrap')); }
    term.reset();
    connect();
    // 상태를 보러 들어왔을 때 휴대폰 키보드가 화면을 가리지 않게 한다.
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => { if (sid === id) term.focus(); }, 50);
  }

  function connect() {
    clearTimeout(retryTimer);
    if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} }
    const d = fitDims();
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const sock = new WebSocket(`${proto}//${location.host}/ws?session=${sid}&cols=${d.cols}&rows=${d.rows}`);
    ws = sock;
    sock.onopen = () => { if (ws !== sock) return; retry = 0; status(''); sendSize(); sendView(); };
    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.t === 'info') {
        term.reset();
        engine = m.session.engine;
        setTermHeading(lastList.find((s) => s.id === sid) || m.session);
        $('approve-key').textContent = engine === 'codex' ? '$ak:approve' : '/ak:approve';
        if (m.session.cols && m.session.rows) term.resize(m.session.cols, m.session.rows);
        $('restart').hidden = m.session.kind === 'worker' || (m.session.run && m.session.run !== 'kit');   // 작업자는 지휘자가 다시 위임, 셸·키트 없는 엔진은 PC 터미널에서만
        setEnded(m.session.status === 'exited', m.session.exitCode);
      } else if (m.t === 'out') { if (m.snap) term.reset(); term.write(m.d); }   // snap: 붙자마자 받는 지금 화면 한 장
      else if (m.t === 'size') { if (term.cols !== m.cols || term.rows !== m.rows) term.resize(m.cols, m.rows); }
      else if (m.t === 'exit') setEnded(true, m.code);
      else if (m.t === 'reset') { term.reset(); setEnded(false); }
    };
    sock.onclose = (ev) => {
      if (ws !== sock || location.hash !== '#s=' + sid) return;
      // 세션이 없어졌거나 인증이 풀렸는지 확인하고, 아니면 다시 잇는다
      api('GET', '/api/sessions').then(({ sessions }) => {
        if (ws !== sock || location.hash !== '#s=' + sid) return;
        if (!sessions.some((s) => s.id === sid)) { route(''); return; }
        retry = Math.min(retry + 1, 5);
        status('연결이 끊겼습니다 — 다시 연결 중…');
        retryTimer = setTimeout(connect, 500 * 2 ** retry);
      }).catch(() => { if (ws === sock && location.hash === '#s=' + sid) retryTimer = setTimeout(connect, 5000); });
    };
  }

  function closeTerm() {
    clearTimeout(retryTimer);
    if (sid) { const text = $('composer-text').value; if (text) drafts.set(sid, text); else drafts.delete(sid); }
    if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} ws = null; }
    sid = null;
  }

  function sendView() {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'view', visible: document.visibilityState === 'visible' && !$('view-term').hidden }));
  }

  // 키 버튼 줄
  const appCursor = () => term.modes && term.modes.applicationCursorKeysMode;
  const KEYS = {
    esc: () => '\x1b', tab: () => '\t', enter: () => '\r',
    up: () => (appCursor() ? '\x1bOA' : '\x1b[A'), down: () => (appCursor() ? '\x1bOB' : '\x1b[B'),
    right: () => (appCursor() ? '\x1bOC' : '\x1b[C'), left: () => (appCursor() ? '\x1bOD' : '\x1b[D'),
  };
  $('keys').addEventListener('pointerdown', (ev) => { if (ev.target.closest('button')) ev.preventDefault(); });   // 화면 키보드가 닫히지 않게
  $('keys').onclick = (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const k = b.dataset.key;
    if (k === 'ctrl') { setCtrl(!ctrl); return; }
    if (k === 'text') { $('composer').hidden = !$('composer').hidden; if (!$('composer').hidden) $('composer-text').focus(); return; }
    if (k === 'approve') { sendRaw(engine === 'codex' ? '$ak:approve ' : '/ak:approve '); term.focus(); return; }
    if (KEYS[k]) { sendRaw(KEYS[k]()); setCtrl(false); }
  };
  const compose = (enter) => {
    const t = $('composer-text').value; if (!t && !enter) return;
    // 여러 줄은 붙여넣기(bracketed paste)로 넣어 줄마다 실행되지 않게 한다
    const body = t.includes('\n') && term.modes && term.modes.bracketedPasteMode ? `\x1b[200~${t.replace(/\r?\n/g, '\r')}\x1b[201~` : t.replace(/\r?\n/g, '\r');
    if (!sendRaw(body + (enter ? '\r' : ''))) return;
    $('composer-text').value = '';
    if (enter) $('composer').hidden = true;
  };
  $('composer-send').onclick = () => compose(false);
  $('composer-enter').onclick = () => compose(true);
  $('composer-cancel').onclick = () => { $('composer').hidden = true; term.focus(); };
  $('restart').onclick = async () => { try { await api('POST', `/api/sessions/${sid}/restart`); setEnded(false); } catch (e) { alert(e.message); } };
  const setFont = (n) => { fontSize = Math.max(8, Math.min(28, n)); term.options.fontSize = fontSize; localStorage.setItem('ak-font', fontSize); sendSize(); };
  $('font-up').onclick = () => setFont(fontSize + 1);
  $('font-down').onclick = () => setFont(fontSize - 1);
  $('back').onclick = () => route('');

  // ---------------- 화면 전환 ----------------
  function route(h) { if (location.hash.slice(1) === h) onHash(); else location.hash = h; }
  async function onHash() {
    const h = location.hash.slice(1);
    if (h === 'pair') { closeTerm(); show('view-pair'); $('heading').textContent = 'AI공방 — 기기 연결'; if (!$('pair-name').value) $('pair-name').value = guessName(); return; }
    let me;
    try { me = await (await fetch('/api/me', { cache: 'no-store' })).json(); } catch (_) { $('heading').textContent = 'AI공방(agb serve)에 연결할 수 없습니다'; return; }
    if (location.hash.slice(1) !== h) return;
    if (!me.paired) { route('pair'); return; }
    events();
    const m = h.match(/^s=([0-9a-f]{12})$/);
    if (m) {
      if (!$('view-home').hidden) homeScroll = $('view-home').scrollTop;
      if (sid !== m[1]) { closeTerm(); openTerm(m[1]); }
      return;
    }
    closeTerm(); show('view-home'); $('heading').textContent = 'AI공방';
    renderSessions(lastList);
    $('view-home').scrollTop = homeScroll;
    try { await loadHome(); if (location.hash.slice(1) === h) $('view-home').scrollTop = homeScroll; } catch (e) { $('ns-msg').textContent = e.message; }
  }
  addEventListener('hashchange', onHash);
  document.addEventListener('visibilitychange', () => {   // 폰에서 앱으로 돌아오면 끊긴 연결을 바로 다시 잇는다
    sendView();
    if (document.visibilityState === 'visible' && sid && (!ws || ws.readyState > 1)) connect();
  });
  addEventListener('pagehide', () => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'view', visible: false })); });
  setInterval(sendView, 15000);
  onHash();
})();
