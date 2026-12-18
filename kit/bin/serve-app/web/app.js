'use strict';
// agb serve 웹앱: 짝짓기 → 세션 목록 → 터미널(xterm.js) + 키 버튼 줄.
// 터미널 크기는 서버가 정한다 (마지막으로 입력한 기기 기준). 이 화면은 서버가 알려 준 크기를 따르고,
// 자기 화면에 맞는 크기는 서버에 알려만 둔다 → 여기서 치기 시작하면 서버가 이 크기로 바꾼다.
(() => {
  const $ = (id) => document.getElementById(id);
  const views = ['view-pair', 'view-home', 'view-term'];
  const show = (v) => { for (const x of views) $(x).hidden = x !== v; $('back').hidden = v !== 'view-term'; $('tools').hidden = v !== 'view-term'; };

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

  // ---------------- 세션 목록 ----------------
  const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || p;
  const NAMES = { claude: 'Claude Code', codex: 'Codex', agy: 'Antigravity', copilot: 'Copilot', shell: '셸' };
  // 실행 종류 표시 (AI공방 1.88~): 키트 없는 엔진·셸은 이 PC 터미널에서만 만든다
  const RUN = { plain: ' (키트 없음)', shell: '' };
  const STATES = { working: '작업 중', blocked: '사람 필요', done: '끝냄', error: '실패', idle: '쉼' };
  // 지휘자 다음에 그 작업자들 (작업자는 들여쓰기)
  function ordered(sessions) {
    const byNew = (a, b) => b.startedAt - a.startedAt;
    const heads = sessions.filter((s) => s.kind !== 'worker' || !sessions.some((p) => p.id === s.parent)).sort(byNew);
    const out = [];
    for (const h of heads) { out.push(h); for (const w of sessions.filter((s) => s.kind === 'worker' && s.parent === h.id).sort(byNew)) out.push(w); }
    return out;
  }
  async function loadHome() {
    const [{ sessions }, { projects }, me] = await Promise.all([api('GET', '/api/sessions'), api('GET', '/api/projects'), api('GET', '/api/me')]);
    $('device-name').textContent = me.name ? `이 기기: ${me.name} · agent-kit ${me.version}` : '';
    renderSessions(sessions);
    const sel = $('ns-project'); sel.textContent = '';
    for (const p of projects) { const o = document.createElement('option'); o.value = p; o.textContent = `${base(p)} — ${p}`; sel.append(o); }
    const other = document.createElement('option'); other.value = ''; other.textContent = '직접 입력…'; sel.append(other);
    const last = localStorage.getItem('ak-last-project'); if (last && projects.includes(last)) sel.value = last;
    $('ns-path-row').hidden = sel.value !== '';
    const eng = localStorage.getItem('ak-last-engine'); if (eng) $('ns-engine').value = eng;
  }
  function renderSessions(sessions) {
    const ul = $('session-list'); ul.textContent = '';
    $('no-sessions').hidden = sessions.length > 0;
    for (const s of ordered(sessions)) {
      const li = document.createElement('li');
      if (s.kind === 'worker') li.className = 'child';
      const st = s.status === 'exited' ? 'exited' : (s.agent && s.agent.state) || '';
      const dot = document.createElement('span'); dot.className = 'dot' + (st ? ' ' + st : '');
      const main = document.createElement('div'); main.className = 'main';
      const t = document.createElement('div'); t.className = 't'; t.textContent = s.title || NAMES[s.engine] || s.engine;
      if (s.agent && STATES[s.agent.state] && s.status !== 'exited') {
        const b = document.createElement('span'); b.className = 'state ' + s.agent.state; b.textContent = STATES[s.agent.state];
        if (s.agent.msg) b.title = s.agent.msg;
        t.append(b);
      }
      const d = document.createElement('div'); d.className = 'd';
      d.textContent = `${s.kind === 'worker' ? '작업자 · ' : ''}${NAMES[s.engine] || s.engine}${RUN[s.run] || ''}${s.run === 'shell' && s.agent && NAMES[s.agent.app] ? ' → ' + NAMES[s.agent.app] : ''} · ${base(s.cwd)}${s.from === 'terminal' ? ' · 터미널' : ''}${s.restored ? ' · 이어 엶' : ''}${s.status === 'exited' ? ' · 끝남' : ''}${s.clients ? ` · 보는 기기 ${s.clients}` : ''}`;
      main.append(t, d); main.onclick = () => route('s=' + s.id);
      const del = document.createElement('button');
      del.textContent = s.status === 'exited' ? '지우기' : '끝내기';
      del.onclick = async () => {
        if (s.status !== 'exited' && !confirm(`${NAMES[s.engine] || s.engine} 세션을 끝낼까요? 진행 중인 작업이 멈춥니다.`)) return;
        try { if (s.status === 'exited') await api('DELETE', `/api/sessions/${s.id}`); else await api('POST', `/api/sessions/${s.id}/kill`); } catch (e) { alert(e.message); }
        loadHome();
      };
      li.append(dot, main, del); ul.append(li);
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
      if (!$('view-home').hidden) renderSessions(m.sessions);
      const cur = sid && m.sessions.find((s) => s.id === sid);
      if (cur && !$('view-term').hidden) $('heading').textContent = cur.title || NAMES[cur.engine] || cur.engine;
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
    const cwd = $('ns-project').value || $('ns-path').value.trim();
    const engine = $('ns-engine').value;
    try {
      const { session } = await api('POST', '/api/sessions', { engine, cwd, ...fitDims() });
      localStorage.setItem('ak-last-engine', engine); localStorage.setItem('ak-last-project', cwd);
      route('s=' + session.id);
    } catch (e) { $('ns-msg').textContent = e.message; }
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

  function fitDims() {
    if (!opened) return { cols: 100, rows: 30 };
    const d = fit.proposeDimensions();
    return d && d.cols && d.rows ? { cols: Math.max(20, d.cols), rows: Math.max(5, d.rows) } : { cols: 100, rows: 30 };
  }
  function sendRaw(d) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'in', d })); else status('연결이 끊겼습니다 — 다시 연결 중…'); }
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
    if (!opened) { term.open($('term')); opened = true; new ResizeObserver(() => sendSize()).observe($('term-wrap')); }
    term.reset();
    connect();
    setTimeout(() => term.focus(), 50);
  }

  function connect() {
    clearTimeout(retryTimer);
    if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} }
    const d = fitDims();
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const sock = new WebSocket(`${proto}//${location.host}/ws?session=${sid}&cols=${d.cols}&rows=${d.rows}`);
    ws = sock;
    sock.onopen = () => { retry = 0; status(''); sendSize(); };
    sock.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.t === 'info') {
        term.reset();
        engine = m.session.engine;
        $('heading').textContent = m.session.title || NAMES[engine] || engine;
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
        if (!sessions.some((s) => s.id === sid)) { route(''); return; }
        retry = Math.min(retry + 1, 5);
        status('연결이 끊겼습니다 — 다시 연결 중…');
        retryTimer = setTimeout(connect, 500 * 2 ** retry);
      }).catch(() => { retryTimer = setTimeout(connect, 5000); });
    };
  }

  function closeTerm() { clearTimeout(retryTimer); if (ws) { ws.onclose = null; try { ws.close(); } catch (_) {} ws = null; } sid = null; }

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
    sendRaw(body + (enter ? '\r' : ''));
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
    if (!me.paired) { route('pair'); return; }
    events();
    const m = h.match(/^s=([0-9a-f]{12})$/);
    if (m) { if (sid !== m[1]) { closeTerm(); openTerm(m[1]); } return; }
    closeTerm(); show('view-home'); $('heading').textContent = 'AI공방';
    try { await loadHome(); } catch (e) { $('ns-msg').textContent = e.message; }
  }
  addEventListener('hashchange', onHash);
  document.addEventListener('visibilitychange', () => {   // 폰에서 앱으로 돌아오면 끊긴 연결을 바로 다시 잇는다
    if (document.visibilityState === 'visible' && sid && (!ws || ws.readyState > 1)) connect();
  });
  onHash();
})();
