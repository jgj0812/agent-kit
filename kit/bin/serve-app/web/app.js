'use strict';
// agb serve 웹앱: 짝짓기 → 작업 공간 목록 → 터미널(xterm.js) + 키 버튼 줄.
// 터미널 크기는 서버가 정한다 (마지막으로 입력한 기기 기준). 이 화면은 서버가 알려 준 크기를 따르고,
// 자기 화면에 맞는 크기는 서버에 알려만 둔다 → 여기서 치기 시작하면 서버가 이 크기로 바꾼다.
(() => {
  const $ = (id) => document.getElementById(id);
  const views = ['view-pair', 'view-home', 'view-term', 'view-history'];
  const show = (v) => { for (const x of views) $(x).hidden = x !== v; $('back').hidden = v !== 'view-term' && v !== 'view-history'; $('tools').hidden = v !== 'view-term'; $('heading-context').hidden = v !== 'view-term' && v !== 'view-history'; };

  async function api(method, url, body, { timeoutMs = 10000 } = {}) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl && timeoutMs > 0 ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    let r;
    try {
      r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: ctrl?.signal });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('서버 응답 시간이 초과되었습니다.');
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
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
  let homeScroll = 0, lastList = [], lastHistory = [], listRevision = 0;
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
    const [{ sessions }, { projects }, me, hist] = await Promise.all([
      api('GET', '/api/sessions'),
      api('GET', '/api/projects'),
      api('GET', '/api/me'),
      api('GET', '/api/workers/history').catch(() => ({ items: [] })),
    ]);
    $('device-name').textContent = me.name ? `이 기기: ${me.name} · agent-kit ${me.version}` : '';
    loadPush().catch((e) => { $('push-msg').textContent = e.message; });
    loadDesktopNotify();
    lastHistory = hist.items || [];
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
  // 원격 PC 앱·브라우저 로컬 알림 토글 (집 PC 서버 알림과 중복되지 않도록 기본값은 꺼짐)
  let desktopNotifyStates = new Map(), desktopNotifyInit = false;
  const desktopNotifySupported = () => !window.AgbAndroid && typeof Notification === 'function';
  const desktopNotifyOn = () => desktopNotifySupported() && localStorage.getItem('ak-desktop-notify') === '1' && Notification.permission === 'granted';
  function loadDesktopNotify() {
    const btn = $('desktop-notify-toggle'), msg = $('desktop-notify-msg');
    if (!desktopNotifySupported()) { btn.hidden = true; msg.textContent = ''; return; }
    btn.hidden = false;
    const on = desktopNotifyOn();
    btn.textContent = on ? 'PC·브라우저 알림 끄기' : 'PC·브라우저 알림 켜기';
    msg.textContent = Notification.permission === 'denied'
      ? '브라우저 또는 Windows 알림 권한이 차단되어 있습니다.'
      : on ? '창이 뒤에 있을 때 사람 필요·작업 완료 알림을 띄웁니다.'
      : '원격 PC 앱·브라우저에서 알림을 받으려면 켜 주세요 (집 PC 서버 알림은 기본 켜짐).';
  }
  $('desktop-notify-toggle').onclick = async () => {
    const btn = $('desktop-notify-toggle'); btn.disabled = true;
    try {
      if (desktopNotifyOn()) {
        localStorage.removeItem('ak-desktop-notify');
      } else {
        const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (perm === 'granted') localStorage.setItem('ak-desktop-notify', '1');
      }
      loadDesktopNotify();
    } catch (e) { $('desktop-notify-msg').textContent = e.message; }
    finally { btn.disabled = false; }
  };
  function checkDesktopNotify(sessions) {
    const next = new Map();
    const alerts = [];
    for (const s of sessions || []) {
      if (s.status !== 'running') continue;
      const st = stateOf(s), prev = desktopNotifyStates.get(s.id) || '';
      next.set(s.id, st);
      if (!desktopNotifyInit || !desktopNotifyOn()) continue;
      if (st === 'blocked' && prev !== 'blocked') alerts.push({ s, title: 'AI공방 — 사람 필요', kind: 'blocked' });
      else if (st === 'done' && prev === 'working') alerts.push({ s, title: 'AI공방 — 작업 완료', kind: 'done' });
    }
    desktopNotifyStates = next;
    desktopNotifyInit = true;
    for (const { s, title, kind } of alerts) {
      const watching = document.visibilityState === 'visible' && document.hasFocus() && !$('view-term').hidden && sid === s.id;
      if (watching) continue;
      try {
        const body = `${s.wsName || base(workspaceOf(s)) || '작업 공간'} · ${NAMES[s.engine] || s.engine}`;
        const n = new Notification(title, { body, tag: `ak-local-${s.id}-${kind}` });
        n.onclick = () => { try { window.focus(); } catch (_) {} route('s=' + s.id); n.close(); };
      } catch (_) {}
    }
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
      const hasRunningKit = group.sessions.some((s) => s.kind !== 'worker' && s.run === 'kit' && s.status === 'running');
      const add = document.createElement('button'); add.className = 'workspace-add'; add.textContent = '+ 새 칸'; add.dataset.focus = `new:${group.key}`;
      add.setAttribute('aria-label', hasRunningKit ? `${group.name}에 이미 키트 지휘자가 실행 중입니다` : `${group.name}에 새 키트 지휘자 열기`);
      if (hasRunningKit) { add.disabled = true; add.title = '이미 키트 지휘자가 실행 중입니다'; }
      add.onclick = () => setNewSession(true, group.path);
      head.append(label, add);
      const ul = document.createElement('ul'); ul.className = 'session-list';
      for (const s of ordered(group.sessions)) ul.append(renderSession(s, s.kind === 'worker' && group.sessions.some((p) => p.id === s.parent)));
      card.append(head, ul);
      const wsHist = lastHistory.filter((h) => workspaceKey(h.ws) === group.key);
      if (wsHist.length) {
        const det = document.createElement('details'); det.className = 'worker-history';
        const sum = document.createElement('summary'); sum.textContent = `지난 작업자 기록 (${wsHist.length}건)`;
        const hul = document.createElement('ul'); hul.className = 'worker-history-list';
        for (const h of wsHist) {
          const hli = document.createElement('li');
          const hb = document.createElement('button'); hb.type = 'button';
          hb.onclick = () => route('h=' + encodeURIComponent(h.id));
          const ht = document.createElement('span'); ht.className = 'wh-title'; ht.textContent = h.title || h.engine || '작업자';
          const hm = document.createElement('span'); hm.className = 'wh-meta';
          const when = h.endedAt ? new Date(h.endedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';
          hm.textContent = [h.source === 'disk' ? '파일' : '닫음', h.exitCode != null ? `코드 ${h.exitCode}` : '', when].filter(Boolean).join(' · ');
          hb.append(ht, hm); hli.append(hb); hul.append(hli);
        }
        det.append(sum, hul);
        card.append(det);
      }
      content.append(card);
    }
    list.replaceChildren(content);
    if (focused) [...list.querySelectorAll('[data-focus]')].find((b) => b.dataset.focus === focused)?.focus({ preventScroll: true });
  }
  function modeOf(s) {
    if (s.kind === 'worker') return { cls: 'worker', label: '작업자', short: '작업자' };
    if (s.run === 'plain') return { cls: 'plain', label: '일반', short: '일반' };
    if (s.run === 'shell') return { cls: 'shell', label: '셸', short: '셸' };
    return { cls: 'kit', label: 'ak 키트', short: 'ak' };
  }
  function modeBadge(s) {
    const m = modeOf(s), b = document.createElement('span');
    b.className = 'mode-badge ' + m.cls; b.textContent = m.label; return b;
  }
  function renderSession(s, child) {
    const li = document.createElement('li');
    const st = stateOf(s); li.className = st + (child ? ' child' : '');
    const dot = document.createElement('span'); dot.className = 'dot ' + st; dot.setAttribute('aria-hidden', 'true');
    const open = document.createElement('button'); open.className = 'session-open'; open.dataset.focus = s.id; open.onclick = () => route('s=' + s.id);
    const main = document.createElement('span'); main.className = 'main';
    const t = document.createElement('span'); t.className = 't'; t.textContent = s.title || NAMES[s.engine] || s.engine;
    const states = document.createElement('span'); states.className = 'session-status'; states.append(modeBadge(s), statusBadge(st));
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
    activeSession = s;
    $('heading').textContent = s.title || NAMES[s.engine] || s.engine;
    const m = modeOf(s);
    const eng = s.run === 'shell' ? '셸' : `${m.short} ${NAMES[s.engine] || s.engine}`;
    $('heading-context').textContent = `${s.wsName || base(workspaceOf(s)) || '작업 공간'} · ${eng} · ${STATES[stateOf(s)]}`;
    $('session-modes').hidden = !canChat(s);
    updateChatControls();
  }
  function updateList(sessions) {
    listRevision++;
    lastList = sessions;
    checkDesktopNotify(sessions);
    if (!$('view-home').hidden) renderSessions(sessions);
    const cur = sid && sessions.find((s) => s.id === sid);
    if (cur && !$('view-term').hidden) {
      const prevState = activeSession ? stateOf(activeSession) : '';
      setTermHeading(cur);
      if (chatMode && prevState && prevState !== stateOf(cur)) refreshChat();
    }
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
  const isAndroid = /Android/i.test(navigator.userAgent);
  const fixTermGlyphs = (d) => isAndroid
    ? String(d).replace(/[\u23f5\u25b8]/g, '\u25b6\ufe0e').replace(/[\u23f4\u25c2]/g, '\u25c0\ufe0e').replace(/\u23f8/g, '=')
    : d;
  const term = new Terminal({ fontSize, scrollback: 5000, cursorBlink: true, customGlyphs: true, allowProposedApi: hasU11, scrollOnUserInput: false,
    fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, "D2Coding", "Malgun Gothic", monospace',
    theme: { background: '#000000' } });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  // 한글·이모지 폭을 서버의 화면 상태·Windows Terminal 과 같게
  if (hasU11) { try { term.loadAddon(new Unicode11Addon.Unicode11Addon()); term.unicode.activeVersion = '11'; } catch (_) {} }
  let opened = false, ws = null, sid = null, engine = '', retry = 0, retryTimer = null, ctrl = false, exited = false;
  const drafts = new Map();
  let activeSession = null, chatMode = false, chatRevision = '', chatAvailable = false, chatSending = false, chatTimer = null, chatGeneration = 0;
  let chatOlder = [], chatLatest = [], chatHasMore = false, chatOldestOffset = 0, chatLoadingMore = false, chatLoadedOlder = false;
  let promptCard = null, promptSending = false;
  const chatDrafts = new Map();
  const canChat = (s) => s && s.kind === 'conductor' && s.run !== 'shell' && ['claude', 'codex', 'copilot', 'agy'].includes(s.engine);

  function updateChatControls() {
    const state = activeSession ? stateOf(activeSession) : '';
    const waiting = state === 'blocked';
    const working = chatMode && !exited && state === 'working';
    const workingEl = $('chat-working');
    const wasWorking = !workingEl.hidden;
    workingEl.hidden = !working;
    if (working) {
      $('chat-working-text').textContent = `${NAMES[activeSession?.engine] || '에이전트'} 작업 중…`;
      if (!wasWorking) {
        const history = $('chat-history');
        if (history.scrollHeight - history.scrollTop - history.clientHeight < 120) history.scrollTop = history.scrollHeight;
      }
    }
    $('chat-blocked').hidden = !waiting;
    $('chat-blocked-note').textContent = promptCard ? '사람 필요 · 위의 카드에서 응답할 수 있습니다.' : '사람 필요 · 터미널 화면에서 확인해 주세요.';
    $('chat-compose').hidden = !!(waiting && promptCard);
    const isCoarse = matchMedia('(pointer: coarse)').matches;
    $('chat-text').placeholder = waiting ? (promptCard ? '위의 질문에 응답해 주세요' : '터미널에서 질문에 답해 주세요') : activeSession && stateOf(activeSession) === 'working' ? '작업 중 · 답변을 기다려 주세요' : isCoarse ? '메시지 입력' : '메시지 입력 (Enter 전송 · Shift+Enter 줄바꿈)';
    $('chat-send').disabled = !chatMode || !chatAvailable || !chatRevision || chatSending || exited || !activeSession ||
      !['idle', 'done', 'running'].includes(stateOf(activeSession)) || !$('chat-text').value.trim();
    const disabled = !chatMode || !waiting || !promptCard || promptCard.pending || promptSending || exited;
    for (const button of $('prompt-options').querySelectorAll('button')) button.disabled = disabled || (!!promptCard?.multi && button.dataset.freeText === '1');
    const checkedCount = promptCard?.multi ? promptCard.options.filter((o) => o.checked).length : 0;
    const selectedOpt = !promptCard?.multi && promptCard ? promptCard.options.find((o) => o.number === promptCard.selected) : null;
    const needFreeText = !!selectedOpt?.freeText;
    $('prompt-free-text').hidden = !needFreeText;
    $('prompt-free-text').disabled = disabled;
    $('prompt-confirm').disabled = disabled || (!!promptCard?.multi && checkedCount === 0) || (needFreeText && !$('prompt-free-text').value.trim());
    $('prompt-cancel').disabled = disabled;
    $('chat-skill-btn').textContent = skillPrefix()[0];
    renderSkillMenu();
    renderSuggestions();
  }

  function renderPrompt(card) {
    const same = card && promptCard && card.revision === promptCard.revision && card.pending === promptCard.pending;
    const wasVisible = !!promptCard;
    promptCard = card || null;
    $('prompt-card').hidden = !promptCard;
    if (!promptCard) { $('prompt-status').textContent = ''; return; }
    if (same) return;
    $('prompt-title').textContent = card.type === 'approval' ? '권한 확인' : card.multi ? '여러 항목을 선택해 주세요' : '질문에 답해 주세요';
    $('prompt-detail').textContent = card.detail;
    const buttons = card.options.map((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      if (card.multi) {
        button.textContent = `${option.checked ? '☑' : '☐'} ${option.number}. ${option.label}${option.freeText ? ' (터미널에서 입력)' : ''}`;
        button.setAttribute('aria-pressed', String(!!option.checked));
        button.dataset.freeText = option.freeText ? '1' : '';
        button.onclick = () => answerPrompt('toggle', option.number);
      } else {
        button.textContent = `${option.number}. ${option.label}`;
        button.setAttribute('aria-pressed', String(option.number === card.selected));
        button.onclick = () => answerPrompt('select', option.number);
      }
      return button;
    });
    const checkedCount = card.multi ? card.options.filter((o) => o.checked).length : 0;
    $('prompt-confirm').textContent = card.multi ? `선택 확인${checkedCount ? ` (${checkedCount}개)` : ''}` : '선택 확인';
    $('prompt-options').replaceChildren(...buttons);
    $('prompt-status').textContent = card.pending ? '터미널에서 선택 결과를 확인하는 중…' : '';
    if (!wasVisible) {
      const history = $('chat-history');
      history.scrollTop += $('prompt-card').getBoundingClientRect().top - history.getBoundingClientRect().top;
    }
  }

  async function answerPrompt(action, option, text) {
    if (!promptCard || promptCard.pending || promptSending || !chatMode || !sid || !activeSession || exited || stateOf(activeSession) !== 'blocked') return;
    const id = sid, generation = ++chatGeneration, revision = promptCard.revision;
    clearTimeout(chatTimer);
    promptSending = true; updateChatControls(); $('prompt-status').textContent = '';
    try {
      await api('POST', `/api/sessions/${id}/prompt`, { action, option, revision, ...(text !== undefined ? { text } : {}) });
      if (generation !== chatGeneration || sid !== id) return;
      if (action === 'confirm' && text !== undefined) $('prompt-free-text').value = '';
      if (action !== 'select' || option !== promptCard.selected) {
        promptCard = { ...promptCard, pending: true };
        $('prompt-status').textContent = '터미널에서 선택 결과를 확인하는 중…';
      }
    } catch (e) {
      if (generation === chatGeneration && sid === id) $('prompt-status').textContent = e.message;
    } finally {
      if (generation === chatGeneration && sid === id) {
        promptSending = false; updateChatControls(); pollChat(generation);
      }
    }
  }

  const KIT_SKILLS = [
    ['spec', '새 기능 스펙 작성'],
    ['approve', '스펙·테스트 승인'],
    ['implement', '승인된 스펙 구현'],
    ['review', '코드·스펙 검토'],
    ['verify', '검증·테스트 실행'],
    ['push', '원격 저장소에 올리기'],
    ['merge', '브랜치 합치기'],
    ['status', '현재 진행 상태 보기'],
    ['next', '다음 할 일 안내'],
    ['doctor', '키트·환경 점검'],
    ['fix', '버그 원인 분석·수정'],
    ['plan', '작업 계획 세우기'],
    ['retro', '작업 회고 정리'],
    ['upgrade-project', '프로젝트 키트 업그레이드'],
  ];
  let skillMenuManual = false, lastSuggestions = [];
  const skillPrefix = () => (activeSession?.engine || engine) === 'codex' ? '$ak:' : '/ak:';

  function fillChatInput(text) {
    const el = $('chat-text');
    el.value = text;
    skillMenuManual = false;
    $('chat-skills').hidden = true;
    $('chat-skill-btn').setAttribute('aria-expanded', 'false');
    updateChatControls();
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }

  function renderSkillMenu() {
    const box = $('chat-skills'), btn = $('chat-skill-btn');
    const waiting = !!(activeSession && stateOf(activeSession) === 'blocked');
    if (!chatMode || exited || (waiting && promptCard)) {
      box.hidden = true; btn.setAttribute('aria-expanded', 'false'); return;
    }
    const val = $('chat-text').value;
    const prefix = skillPrefix();
    let query = null;
    if (!val.includes('\n')) {
      const m = val.match(/^\s*([/$])(?:ak:)?([a-z0-9-]*)$/i);
      if (m) query = m[2].toLowerCase();
    }
    const open = skillMenuManual || query !== null;
    if (!open) { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
    const q = query || '';
    const items = KIT_SKILLS.filter(([name, desc]) => !q || name.includes(q) || desc.includes(q));
    if (!items.length) { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
    const buttons = items.map(([name, desc]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'option');
      const cmd = document.createElement('span'); cmd.className = 'skill-cmd'; cmd.textContent = prefix + name;
      const d = document.createElement('span'); d.className = 'skill-desc'; d.textContent = desc;
      b.append(cmd, d);
      b.onclick = () => fillChatInput(`${prefix}${name} `);
      return b;
    });
    box.replaceChildren(...buttons);
    box.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  }

  function extractSuggestions(messages) {
    const last = [...(messages || [])].reverse().find((m) => m.role === 'assistant' && typeof m.text === 'string');
    if (!last) return [];
    const found = [], seen = new Set();
    const re = /(?:`|다음:\s*)([/$]ak:[a-z0-9-]+(?:[ \t]+[a-z0-9._/-]+)?)(?=`|\s*\(|\s*$|\s*\n)/gi;
    let m;
    while ((m = re.exec(last.text)) && found.length < 3) {
      const cmd = m[1].trim();
      const key = cmd.toLowerCase();
      if (!seen.has(key)) { seen.add(key); found.push(cmd); }
    }
    return found;
  }

  function renderSuggestions() {
    const box = $('chat-suggestions');
    const waiting = !!(activeSession && stateOf(activeSession) === 'blocked');
    if (!chatMode || exited || (waiting && promptCard) || !lastSuggestions.length) {
      box.hidden = true; return;
    }
    const buttons = lastSuggestions.map((cmd) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = cmd;
      b.onclick = () => fillChatInput(cmd);
      return b;
    });
    box.replaceChildren(...buttons);
    box.hidden = false;
  }

  function parseInline(text) {
    const frag = document.createDocumentFragment();
    const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) frag.append(text.slice(last, m.index));
      if (m[1] !== undefined) { const c = document.createElement('code'); c.textContent = m[1]; frag.append(c); }
      else if (m[2] !== undefined) { const s = document.createElement('strong'); s.textContent = m[2]; frag.append(s); }
      else if (m[3] !== undefined) { const e = document.createElement('em'); e.textContent = m[3]; frag.append(e); }
      else if (m[4] !== undefined && m[5] !== undefined) {
        const a = document.createElement('a'); a.textContent = m[4]; a.href = m[5]; a.target = '_blank'; a.rel = 'noopener noreferrer'; frag.append(a);
      }
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.append(text.slice(last));
    return frag;
  }

  function splitTableRow(line) {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());
  }
  const isTableSep = (line) => /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line) || /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(line);

  function renderMarkdown(text) {
    const frag = document.createDocumentFragment();
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    let i = 0;
    const isBlockStart = (idx) => {
      const l = lines[idx];
      if (l === undefined || !l.trim()) return true;
      if (/^```/.test(l.trim())) return true;
      if (/^#{1,4}\s+/.test(l)) return true;
      if (/^\s*(?:---+|\*\*\*+)\s*$/.test(l)) return true;
      if (/^\s*>\s?/.test(l)) return true;
      if (/^\s*(?:[-*•]|\d+\.)\s+/.test(l)) return true;
      if (l.includes('|') && idx + 1 < lines.length && isTableSep(lines[idx + 1])) return true;
      return false;
    };
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      if (/^```/.test(line.trim())) {
        const code = []; i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) code.push(lines[i++]);
        if (i < lines.length) i++;
        const pre = document.createElement('pre'); pre.className = 'md-pre';
        const c = document.createElement('code'); c.textContent = code.join('\n');
        pre.append(c); frag.append(pre); continue;
      }
      if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const headers = splitTableRow(line); i += 2;
        const wrap = document.createElement('div'); wrap.className = 'md-table-wrap';
        const table = document.createElement('table'); table.className = 'md-table';
        const thead = document.createElement('thead'), tr = document.createElement('tr');
        for (const h of headers) { const th = document.createElement('th'); th.append(parseInline(h)); tr.append(th); }
        thead.append(tr); table.append(thead);
        const tbody = document.createElement('tbody');
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          const cells = splitTableRow(lines[i++]), row = document.createElement('tr');
          for (let c = 0; c < Math.max(headers.length, cells.length); c++) {
            const td = document.createElement('td'); td.append(parseInline(cells[c] || '')); row.append(td);
          }
          tbody.append(row);
        }
        table.append(tbody); wrap.append(table); frag.append(wrap); continue;
      }
      const hm = line.match(/^(#{1,4})\s+(.+)$/);
      if (hm) {
        const h = document.createElement('div'); h.className = `md-h md-h${hm[1].length}`;
        h.append(parseInline(hm[2].trim())); frag.append(h); i++; continue;
      }
      if (/^\s*(?:---+|\*\*\*+)\s*$/.test(line)) {
        const hr = document.createElement('hr'); hr.className = 'md-hr'; frag.append(hr); i++; continue;
      }
      if (/^\s*>\s?/.test(line)) {
        const q = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
        const bq = document.createElement('blockquote'); bq.className = 'md-quote';
        q.forEach((ql, idx) => { if (idx) bq.append(document.createElement('br')); bq.append(parseInline(ql)); });
        frag.append(bq); continue;
      }
      if (/^\s*[-*•]\s+/.test(line)) {
        const ul = document.createElement('ul');
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          const li = document.createElement('li'); li.append(parseInline(lines[i++].replace(/^\s*[-*•]\s+/, ''))); ul.append(li);
        }
        frag.append(ul); continue;
      }
      if (/^\s*\d+\.\s+/.test(line)) {
        const ol = document.createElement('ol');
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          const li = document.createElement('li'); li.append(parseInline(lines[i++].replace(/^\s*\d+\.\s+/, ''))); ol.append(li);
        }
        frag.append(ol); continue;
      }
      const para = [];
      while (i < lines.length && !isBlockStart(i)) para.push(lines[i++]);
      if (!para.length) para.push(lines[i++]);
      const p = document.createElement('p');
      para.forEach((pl, idx) => { if (idx) p.append(document.createElement('br')); p.append(parseInline(pl)); });
      frag.append(p);
    }
    return frag;
  }

  function updateMoreButton() {
    const btn = $('chat-more');
    btn.hidden = !chatHasMore || !chatOldestOffset;
    btn.disabled = chatLoadingMore;
    btn.textContent = chatLoadingMore ? '이전 대화 불러오는 중…' : '이전 대화 더 보기';
  }

  function renderChat(data, { preserveScroll = null } = {}) {
    const history = $('chat-history'), area = $('chat-messages');
    const atBottom = !preserveScroll && (history.scrollHeight - history.scrollTop - history.clientHeight < 80);
    const top = history.scrollTop;
    const expanded = new Set([...area.querySelectorAll('details[open]')].map((d) => d.dataset.group));
    if (data) {
      chatLatest = data.messages || [];
      if (!chatLoadedOlder) {
        chatHasMore = !!data.hasMore;
        chatOldestOffset = data.oldestOffset || 0;
      }
    }
    const merged = [], seen = new Set();
    for (const m of [...chatOlder, ...chatLatest]) {
      if (seen.has(m.id)) continue;
      seen.add(m.id); merged.push(m);
    }
    const fragment = document.createDocumentFragment();
    let tools = null, count = 0;
    for (const m of merged) {
      if (m.role === 'tool') {
        if (!tools) {
          tools = document.createElement('details'); tools.className = 'chat-tools'; tools.dataset.group = m.id;
          tools.open = expanded.has(m.id); tools.append(document.createElement('summary')); fragment.append(tools); count = 0;
        }
        const row = document.createElement('div'); row.className = 'chat-tool-row'; row.textContent = m.text;
        tools.append(row); tools.firstChild.textContent = `도구 활동 ${++count}건`;
        continue;
      }
      tools = null;
      const item = document.createElement('article'); item.className = 'chat-message ' + m.role;
      const meta = document.createElement('div'); meta.className = 'chat-meta';
      meta.textContent = m.role === 'user' ? '나' : (NAMES[activeSession?.engine] || '에이전트');
      if (m.at && !isNaN(Date.parse(m.at))) meta.textContent += ' · ' + new Date(m.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
      const body = document.createElement('div'); body.className = 'chat-body';
      if (m.role === 'assistant') { body.classList.add('md'); body.append(renderMarkdown(m.text)); }
      else body.textContent = m.text;
      item.append(meta, body); fragment.append(item);
    }
    area.replaceChildren(fragment);
    updateMoreButton();
    lastSuggestions = extractSuggestions(merged);
    renderSuggestions();
    if (data) {
      $('chat-note').textContent = data.waiting ? (data.reason || '메시지를 보내면 대화 기록을 표시합니다.') : !merged.length ? '아직 대화가 없습니다.' : '';
    }
    if (preserveScroll) history.scrollTop = preserveScroll.top + (history.scrollHeight - preserveScroll.height);
    else history.scrollTop = atBottom ? history.scrollHeight : top;
  }

  async function loadMoreChat() {
    if (!sid || chatLoadingMore || !chatHasMore || !chatOldestOffset) return;
    const id = sid, gen = chatGeneration, history = $('chat-history');
    const snap = { top: history.scrollTop, height: history.scrollHeight };
    chatLoadingMore = true; updateMoreButton();
    try {
      const data = await api('GET', `/api/sessions/${id}/chat?before=${chatOldestOffset}`);
      if (sid !== id || gen !== chatGeneration) return;
      chatLoadedOlder = true;
      chatOlder = [...(data.messages || []), ...chatOlder];
      chatHasMore = !!data.hasMore;
      chatOldestOffset = data.oldestOffset || 0;
      chatLoadingMore = false;
      renderChat(null, { preserveScroll: snap });
    } catch (e) {
      if (sid !== id || gen !== chatGeneration) return;
      chatLoadingMore = false; updateMoreButton();
      $('chat-note').textContent = e.message || '이전 대화를 불러오지 못했습니다.';
    }
  }

  async function pollChat(generation) {
    if (!chatMode || generation !== chatGeneration || !sid) return;
    try {
      if (document.visibilityState === 'visible') {
        const id = sid, data = await api('GET', `/api/sessions/${id}/chat?revision=${encodeURIComponent(chatRevision)}`);
        if (generation !== chatGeneration || sid !== id || !chatMode) return;
        chatAvailable = data.available === true && data.inputReady === true;
        const changed = chatRevision !== (data.revision || '');
        chatRevision = data.revision || '';
        if (!data.unchanged) {
          renderChat(data);
          if (changed && !data.waiting && $('chat-status').textContent.startsWith('입력 완료')) $('chat-status').textContent = '';
        }
        if (!data.available) $('chat-note').textContent = data.reason || '대화 기록을 표시할 수 없습니다.';
        renderPrompt(data.prompt);
        updateChatControls();
      }
    } catch (e) {
      if (generation !== chatGeneration) return;
      chatAvailable = false; renderPrompt(null); $('chat-note').textContent = e.message; updateChatControls();
    }
    if (generation === chatGeneration && chatMode) chatTimer = setTimeout(() => pollChat(generation), 1500);
  }

  function refreshChat() {
    if (!chatMode || !sid || promptSending || chatSending) return;
    clearTimeout(chatTimer);
    pollChat(++chatGeneration);
  }

  function showChat(on) {
    if (on && !canChat(activeSession)) return;
    chatMode = on; chatGeneration++; clearTimeout(chatTimer); promptSending = false; renderPrompt(null);
    $('mode-chat').setAttribute('aria-pressed', String(on)); $('mode-terminal').setAttribute('aria-pressed', String(!on));
    $('chat-view').hidden = !on; $('term-wrap').hidden = on; $('keys').hidden = on; $('tools').hidden = on;
    if (on) {
      $('composer').hidden = true;
      if (!chatRevision) $('chat-note').textContent = '대화 기록을 불러오는 중…';
      pollChat(chatGeneration);
    } else sendSize();
    updateChatControls();
  }
  $('mode-chat').onclick = () => showChat(true);
  $('mode-terminal').onclick = $('chat-answer').onclick = () => showChat(false);
  $('chat-more').onclick = loadMoreChat;
  $('chat-skill-btn').onclick = () => { skillMenuManual = !skillMenuManual; renderSkillMenu(); };
  $('chat-text').oninput = () => { if (!/^\s*[/$]/.test($('chat-text').value)) skillMenuManual = false; updateChatControls(); };
  $('chat-text').onkeydown = (ev) => {
    if (ev.key !== 'Enter' || ev.shiftKey || ev.ctrlKey || ev.altKey || ev.metaKey || ev.isComposing || ev.keyCode === 229) return;
    if (matchMedia('(pointer: coarse)').matches) return;
    ev.preventDefault();
    if (!$('chat-send').disabled) $('chat-compose').requestSubmit();
  };
  $('prompt-free-text').oninput = updateChatControls;
  $('prompt-free-text').onkeydown = (ev) => {
    if (ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
    ev.preventDefault();
    if (!$('prompt-confirm').disabled) $('prompt-confirm').click();
  };
  $('prompt-confirm').onclick = () => {
    const selectedOpt = !promptCard?.multi && promptCard ? promptCard.options.find((o) => o.number === promptCard.selected) : null;
    answerPrompt('confirm', promptCard?.multi ? undefined : promptCard?.selected, selectedOpt?.freeText ? $('prompt-free-text').value : undefined);
  };
  $('prompt-cancel').onclick = () => answerPrompt('cancel');
  $('chat-compose').onsubmit = async (event) => {
    event.preventDefault();
    if ($('chat-send').disabled || !sid) return;
    const id = sid, text = $('chat-text').value, revision = chatRevision;
    chatSending = true; updateChatControls(); $('chat-status').textContent = '';
    try {
      await api('POST', `/api/sessions/${id}/chat`, { text, revision });
      if (chatDrafts.get(id) === text) chatDrafts.delete(id);
      if (sid !== id) return;
      if ($('chat-text').value === text) $('chat-text').value = '';
      $('chat-status').textContent = '입력 완료 · 대화 기록 반영을 기다리는 중';
    } catch (e) { if (sid === id) $('chat-status').textContent = e.message; }
    finally { if (sid === id) { chatSending = false; updateChatControls(); } }
  };

  function fitDims() {
    if (!opened) return { cols: 100, rows: 30 };
    const d = fit.proposeDimensions();
    return d && d.cols && d.rows ? { cols: Math.max(20, d.cols), rows: Math.max(5, d.rows) } : { cols: 100, rows: 30 };
  }
  function sendRaw(d) {
    if (ws && ws.readyState === 1) { ws.send(JSON.stringify({ t: 'in', d })); return true; }
    status('연결이 끊겼습니다 — 다시 연결 중…'); return false;
  }
  function sendSize() { if (!chatMode && ws && ws.readyState === 1) { const d = fitDims(); ws.send(JSON.stringify({ t: 'size', cols: d.cols, rows: d.rows })); } }
  function status(m) { $('status').hidden = !m; $('status').textContent = m || ''; }
  function setEnded(e, code) {
    exited = e; $('ended').hidden = !e;
    $('ended-msg').textContent = e ? `끝남 (종료코드 ${code == null ? '?' : code})` : '';
    updateChatControls();
  }

  function syncTermScrollMode() {
    const mode = term.modes && term.modes.mouseTrackingMode;
    const isMouse = !!(mode && mode !== 'none');
    $('term-wrap').classList.toggle('tui-mouse', isMouse);
    if (isMouse) term.scrollToBottom();
  }
  const AUTO_REPORT_RE = /^\x1b\[(?:<\d+;\d+;\d+[Mm]|M[\s\S]{3}|[IO]|\d+;\d+R|\?\d+;\d+R)$/;
  let termKeyInputSeq = 0;
  term.onData((d) => {
    if (ctrl && d.length === 1) {
      const c = d.toLowerCase();
      if (c >= 'a' && c <= 'z') d = String.fromCharCode(c.charCodeAt(0) - 96);
      else if (c === '[') d = '\x1b';
      setCtrl(false);
    }
    // 마우스·포커스·커서 위치 보고는 제외하고, 실제 키보드 입력일 때만 맨 아래로 스크롤한다.
    if (!AUTO_REPORT_RE.test(d)) { termKeyInputSeq++; term.scrollToBottom(); }
    sendRaw(d);
  });
  function setCtrl(on) { ctrl = on; $('ctrl').classList.toggle('on', on); }

  function setupTermTouchScroll() {
    const wrap = $('term-wrap');
    let touchY = null, accY = 0, moved = false;
    wrap.addEventListener('touchstart', (ev) => {
      if (ev.touches.length !== 1) { touchY = null; return; }
      touchY = ev.touches[0].clientY; accY = 0; moved = false;
    }, { passive: true });
    wrap.addEventListener('touchmove', (ev) => {
      if (touchY === null || ev.touches.length !== 1) return;
      const y = ev.touches[0].clientY, dy = touchY - y;
      touchY = y; accY += dy;
      if (!moved && Math.abs(accY) >= 6) moved = true;
      if (moved) ev.preventDefault();
      const mouseMode = term.modes && term.modes.mouseTrackingMode;
      const isMouse = !!(mouseMode && mouseMode !== 'none');
      const baseH = Math.max(18, (term.options.fontSize || 14) * 1.5);
      // TUI는 휠 1틱에 여러 줄(보통 3~5줄)씩 움직이므로 감도를 적절히 맞춘다.
      const stepPx = isMouse ? baseH * 1.8 : baseH * 1.1;
      const steps = Math.trunc(accY / stepPx);
      if (!steps) return;
      accY -= steps * stepPx;
      if (isMouse) {
        const clamped = Math.max(-3, Math.min(3, steps));
        const col = Math.max(1, Math.floor((term.cols || 80) / 2));
        const row = Math.max(1, Math.floor((term.rows || 24) / 2));
        const code = clamped < 0 ? 64 : 65;
        sendRaw(`\x1b[<${code};${col};${row}M`.repeat(Math.abs(clamped)));
      } else if (!term.buffer || term.buffer.active.type === 'normal') {
        term.scrollLines(steps);
      }
    }, { passive: false });
    const resetTouch = () => { touchY = null; accY = 0; moved = false; };
    wrap.addEventListener('touchend', resetTouch, { passive: true });
    wrap.addEventListener('touchcancel', resetTouch, { passive: true });
  }

  function openTerm(id) {
    sid = id; setEnded(false); status('연결 중…');
    show('view-term');
    $('session-modes').hidden = true; showChat(false);
    const current = lastList.find((s) => s.id === id);
    if (current) setTermHeading(current);
    else { $('heading').textContent = '세션 연결 중…'; $('heading-context').textContent = ''; }
    $('composer-text').value = drafts.get(id) || ''; $('composer').hidden = true;
    $('chat-text').value = chatDrafts.get(id) || ''; $('chat-status').textContent = '';
    setCtrl(false);
    if (!opened) { term.open($('term')); opened = true; setupTermTouchScroll(); new ResizeObserver(() => sendSize()).observe($('term-wrap')); }
    term.reset();
    connect();
    // 상태를 보러 들어왔을 때 휴대폰 키보드가 화면을 가리지 않게 한다.
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => { if (sid === id) term.focus(); }, 50);
  }

  function connect() {
    clearTimeout(retryTimer);
    if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} }
    const d = chatMode ? { cols: term.cols, rows: term.rows } : fitDims();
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
      } else if (m.t === 'out') { if (m.snap) term.reset(); term.write(fixTermGlyphs(m.d), syncTermScrollMode); }   // snap: 붙자마자 받는 지금 화면 한 장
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
    if (sid) {
      const text = $('composer-text').value; if (text) drafts.set(sid, text); else drafts.delete(sid);
      const chatText = $('chat-text').value; if (chatText) chatDrafts.set(sid, chatText); else chatDrafts.delete(sid);
    }
    if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} ws = null; }
    activeSession = null; chatMode = false; chatRevision = ''; chatAvailable = false; chatSending = false;
    chatOlder = []; chatLatest = []; chatHasMore = false; chatOldestOffset = 0; chatLoadingMore = false; chatLoadedOlder = false;
    skillMenuManual = false; lastSuggestions = [];
    $('chat-skills').hidden = true; $('chat-suggestions').hidden = true; $('chat-more').hidden = true;
    chatGeneration++; clearTimeout(chatTimer); $('chat-messages').replaceChildren(); $('chat-note').textContent = '';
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
  async function openHistory(id) {
    closeTerm(); show('view-history');
    $('heading').textContent = '작업자 기록 불러오는 중…';
    $('heading-context').textContent = '';
    $('history-meta').textContent = '';
    $('history-log').textContent = '';
    $('history-del').hidden = true;
    try {
      const { item } = await api('GET', `/api/workers/history/${encodeURIComponent(id)}`);
      if (decodeURIComponent(location.hash.slice(3)) !== id) return;
      $('heading').textContent = item.title || item.engine || '작업자 기록';
      $('heading-context').textContent = `${item.wsName || base(item.ws) || '작업 공간'} · ${item.source === 'disk' ? '위임 로그 파일' : '닫은 작업자'}`;
      const when = item.endedAt ? new Date(item.endedAt).toLocaleString('ko-KR') : '';
      $('history-meta').textContent = [item.exitCode != null ? `종료코드 ${item.exitCode}` : '', when, item.truncated ? '(최근 일부 표시)' : ''].filter(Boolean).join(' · ');
      $('history-log').textContent = item.text || '(출력 내용이 없습니다)';
      $('history-del').hidden = false;
      $('history-del').onclick = async () => {
        const msg = item.source === 'disk' ? '이 위임 로그 파일(.agents/runs)을 삭제할까요?' : '이 작업자 기록을 삭제할까요?';
        if (!confirm(msg)) return;
        await api('DELETE', `/api/workers/history/${encodeURIComponent(id)}`);
        route('');
      };
    } catch (e) {
      $('heading').textContent = '작업자 기록';
      $('history-log').textContent = e.message || '기록을 불러올 수 없습니다.';
    }
  }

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
      else if (chatMode) refreshChat();
      return;
    }
    const hm = h.match(/^h=((?:mem|run)%3A[0-9a-f]{12}|(?:mem|run):[0-9a-f]{12})$/i);
    if (hm) {
      if (!$('view-home').hidden) homeScroll = $('view-home').scrollTop;
      openHistory(decodeURIComponent(hm[1]));
      return;
    }
    closeTerm(); show('view-home'); $('heading').textContent = 'AI공방';
    renderSessions(lastList);
    $('view-home').scrollTop = homeScroll;
    try { await loadHome(); if (location.hash.slice(1) === h) $('view-home').scrollTop = homeScroll; } catch (e) { $('ns-msg').textContent = e.message; }
  }
  addEventListener('hashchange', onHash);
  function onForeground() {   // 폰에서 앱으로 돌아오면 끊긴 연결·세션 상태·채팅 폴링을 바로 다시 잇는다
    sendView();
    if (document.visibilityState !== 'visible') return;
    if (location.hash !== '#pair' && (!evWs || evWs.readyState > 1)) events();
    if (sid) {
      if (!ws || ws.readyState > 1) connect();
      if (chatMode) refreshChat();
      if (location.hash !== '#pair') api('GET', '/api/sessions').then(({ sessions }) => updateList(sessions)).catch(() => {});
    } else if (!$('view-home').hidden) {
      loadHome().catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', onForeground);
  addEventListener('pageshow', (e) => { if (e.persisted) onForeground(); });
  addEventListener('pagehide', () => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'view', visible: false })); });
  setInterval(sendView, 15000);
  onHash();
})();
