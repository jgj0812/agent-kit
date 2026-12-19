'use strict';
// AI공방 작업 공간 화면 (agb·agb attach·ak claude). 작업 공간(프로젝트) 하나의 칸들(키트 지휘자·키트 없는 엔진·셸·작업자)을
// 터미널 하나에 나눠 그리고, 왼쪽 목록으로 다른 작업 공간으로 바꿔 본다 (Herdr 처럼).
// 네트워크는 모른다: serve-attach.js 가 세션마다 웹소켓을 열고 받은 메시지를 message() 로, 세션 목록을 sessions() 로 넘겨 준다 (시험에서는 가짜로).
//   칸마다 @xterm/headless 로 화면 상태를 들고, 바뀐 줄만 진짜 터미널에 다시 그린다.
//   배치: 큰 칸(가장 오래된 키트 지휘자, 없으면 가장 오래된 칸) 왼쪽, 나머지 오른쪽(위에서 아래로). 좁으면 위·아래, 아주 작으면 큰 칸만. 넘치면 숨김(맨 아래 줄에 번호).
//   창 수명: 칸이 모두 끝나도 창은 남는다 ("Ctrl+] c 셸 열기"). Ctrl+] d 로만 뗀다.
//   왼쪽 작업 공간 목록: 작업 공간이 둘 이상이고 창이 넉넉하면 저절로 보임, Ctrl+] b 로 펴기·접기.
//     다른 터미널 창에 떠 있는 작업 공간은 "창" 표시 — 그리로는 바꾸지 않는다 (한 작업 공간 = 터미널 창 하나).
//   키: Ctrl+] 다음 ←↑↓→(hjkl) 칸 이동 · Tab 다음 칸 · 1-9 칸 고르기 · z 크게 보기 · x 닫기 · c 셸 칸 · w 작업 공간 고르기 · ( ) 이전·다음 작업 공간
//       · b 목록 펴기·접기 · [ 스크롤 · d 떼기 · ? 도움말 · Ctrl+] 글자 보내기
//   마우스(mouse: true): 휠 = 커서 아래 칸 스크롤, 클릭 = 그 칸 고르기(목록 줄 = 그 작업 공간), 끌기 = 그 칸 글자 선택 → 복사, 오른쪽 클릭 = 붙여넣기.
//   칸의 프로그램이 마우스를 켰으면 그 칸 좌표로 넘긴다
// actions (모두 serve-attach.js 가 채운다): write(str) connect(id) disconnect(id) input(id, data) size(id, cols, rows) remove(id) detach()
//   copy(text)·readClipboard() → Promise<string> (OSC 52·OS 클립보드), spawnShell(cwd) → Promise<세션 info>, switched(wsPath) (마지막 작업 공간 기록)
const { tokenize, shortcutKey, newModes, trackModes, kittyFlags } = require('./keys');
const { wsKey } = require('./workspace');

const WHEEL = 3;        // 휠 한 칸에 움직이는 줄 수
const MIN_ROWS = 8;     // 오른쪽 칸 최소 높이 (제목 줄 포함)
const WIDE = 90;        // 칸 자리 폭이 이 이상이면 좌우로 나눔
const SIDE = 22;        // 왼쪽 작업 공간 목록 폭
const SIDE_MIN_W = 100; // 창이 이보다 좁으면 목록을 저절로 접음
const MINE_MS = 3000;   // 방금 뗀 칸은 서버가 셈을 고치기 전까지 이 창 것으로 본다
const SCROLLBACK = 3000;
const STATES = { working: ['작업 중', '30;43'], blocked: ['사람 필요', '97;41'], done: ['끝냄', '30;42'], error: ['실패', '97;41'], idle: ['쉼', '30;47'] };

// ---- 글자 폭 (제목·상태 줄용, 화면 칸은 xterm 이 센다) ----
function charWidth(c) {
  return (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd) ? 2 : 1;
}
function textWidth(s) { let n = 0; for (const ch of s) n += charWidth(ch.codePointAt(0)); return n; }
function fit(s, w) {   // 정확히 w 칸 (넘치면 자르고 모자라면 빈칸)
  let out = '', n = 0;
  for (const ch of s) { const k = charWidth(ch.codePointAt(0)); if (n + k > w) break; out += ch; n += k; }
  return out + ' '.repeat(Math.max(0, w - n));
}
const clean = (s) => String(s || '').replace(/[\x00-\x1f\x7f-\x9f]/g, '').trim();

// ---- 배치 (순수 함수: 시험 가능) ----
// panes: [{ id, running, startedAt, hidden }] — 첫째가 큰 칸, 나머지는 오른쪽 칸 (번호 순)
// 돌려줌: { rects: Map(id → {x,y,w,h}), hidden: [id], sep: null | {x, h} (좌우 나눔 세로줄) }
function layoutPanes(W, H, panes, { zoom = null } = {}) {
  const areaH = Math.max(1, H - 1);   // 맨 아래 줄 = 상태 줄
  const rects = new Map();
  if (!panes.length) return { rects, hidden: [], sep: null };
  if (zoom && panes.some((p) => p.id === zoom)) {
    rects.set(zoom, { x: 0, y: 0, w: W, h: areaH });
    return { rects, hidden: panes.filter((p) => p.id !== zoom).map((p) => p.id), sep: null };
  }
  const main = panes[0];
  const cands = panes.slice(1).filter((p) => !p.hidden);
  const mode = W >= WIDE ? 'cols' : areaH >= MIN_ROWS * 2 + 4 ? 'rows' : 'none';
  const cap = mode === 'cols' ? Math.max(1, Math.floor(areaH / MIN_ROWS)) : mode === 'rows' ? 1 : 0;
  // 자리가 모자라면: 도는 것 먼저, 그다음 최근 것
  const pick = cands.slice().sort((a, b) => (b.running - a.running) || (b.startedAt - a.startedAt)).slice(0, cap);
  const shown = cands.filter((p) => pick.includes(p));
  const hidden = panes.slice(1).filter((p) => !shown.includes(p)).map((p) => p.id);
  if (!shown.length) { rects.set(main.id, { x: 0, y: 0, w: W, h: areaH }); return { rects, hidden, sep: null }; }
  if (mode === 'cols') {
    const mw = Math.ceil((W - 1) / 2), rx = mw + 1, rw = W - rx;
    rects.set(main.id, { x: 0, y: 0, w: mw, h: areaH });
    let y = 0;
    shown.forEach((p, i) => {
      const h = i === shown.length - 1 ? areaH - y : Math.floor(areaH / shown.length);
      rects.set(p.id, { x: rx, y, w: rw, h }); y += h;
    });
    return { rects, hidden, sep: { x: mw, h: areaH } };
  }
  const wh = Math.max(MIN_ROWS, Math.floor(areaH * 0.45));
  rects.set(main.id, { x: 0, y: 0, w: W, h: areaH - wh });
  rects.set(shown[0].id, { x: 0, y: areaH - wh, w: W, h: wh });
  return { rects, hidden, sep: null };
}

// ---- 글자 모양(SGR) ----
function color(mode, c, fg) {
  if (mode === 1) return c < 8 ? String((fg ? 30 : 40) + c) : String((fg ? 90 : 100) + c - 8);
  if (mode === 2) return `${fg ? 38 : 48};5;${c}`;
  return `${fg ? 38 : 48};2;${(c >> 16) & 255};${(c >> 8) & 255};${c & 255}`;
}
function cellSgr(cell) {
  const a = ['0'];
  if (cell.isBold()) a.push('1'); if (cell.isDim()) a.push('2'); if (cell.isItalic()) a.push('3');
  if (cell.isUnderline()) a.push('4'); if (cell.isInverse()) a.push('7'); if (cell.isInvisible()) a.push('8');
  if (cell.isStrikethrough()) a.push('9');
  if (!cell.isFgDefault()) a.push(color(cell.isFgPalette() ? (cell.getFgColor() < 16 ? 1 : 2) : 3, cell.getFgColor(), true));
  if (!cell.isBgDefault()) a.push(color(cell.isBgPalette() ? (cell.getBgColor() < 16 ? 1 : 2) : 3, cell.getBgColor(), false));
  return a.join(';');
}

// 칸 종류 이름 (제목 줄·목록): 작업자 · 지휘자(키트) · 엔진(키트 없음) · 셸. run 이 없으면 예전 서버 = 지휘자
// 셸 칸에서 claude·ak claude 를 띄우면 상태 훅이 엔진을 알려 준다 → "셸 → claude" · "셸 → claude 지휘자" (끝내면 다시 "셸")
const shellApp = (s) => (s.agent && s.agent.app && s.agent.app !== 'shell' ? ` → ${s.agent.app}${s.agent.from === 'kit' ? ' 지휘자' : ''}` : '');
const kindOf = (s) => s.kind === 'worker' ? '작업자' : s.run === 'plain' ? '엔진(키트 없음)' : s.run === 'shell' ? '셸' + shellApp(s) : '지휘자';
const baseName = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p || '');
// 상태 급한 순서 (목록 표시): 사람 필요·실패 > 작업 중 > 끝냄
const URGENT = { blocked: 3, error: 3, working: 2, done: 1 };
const SIDE_BADGE = { 3: [' 사람', '97;41'], 2: [' 작업', '30;43'], 1: [' 끝냄', '30;42'] };

class Mux {
  // ws: 처음 볼 작업 공간 경로, focus: 처음 고를 세션 info (없으면 빈 작업 공간), list: 지금 세션 목록(있으면)
  constructor({ Terminal, Unicode11Addon = null, cols = 100, rows = 30, ws, wsName = '', focus = null, list = null, actions, schedule = null, mouse = false }) {
    this.Terminal = Terminal; this.U11 = Unicode11Addon; this.a = actions; this.mouse = mouse;
    this.W = cols; this.H = rows;
    this.panes = new Map(); this.nextNum = 1;
    this.wsPath = ws || (focus && (focus.ws || focus.cwd)) || ''; this.ws = wsKey(this.wsPath); this.wsName = wsName || baseName(this.wsPath);
    this.all = []; this.mine = new Map();   // 세션 목록, 방금 뗀 칸 id → 시각
    this.side = null;                      // 목록: null = 저절로, true·false = Ctrl+] b 로 정함
    this.pick = null;                      // Ctrl+] w 고르기 중인 목록 자리
    this.confirm = null;                   // 도는 셸 닫기 확인 { id }
    this.historyView = null;               // Ctrl+] r 지난 작업자 기록 보기
    this.focus = null; this.zoom = null;
    this.prefix = false; this.help = false; this.scrollMode = false;
    this.sel = null; this.drag = null;   // 마우스 선택 { id, a:{row,col}, b:{row,col} }, 끄는 중
    this.flashMsg = ''; this.flashUntil = 0;
    this.swallow = new Set();       // 누름을 먹은 키 → 뗌도 먹는다 (Win32·kitty 방식)
    this.prev = []; this.outModes = null; this.lay = null;
    this.sched = schedule || ((fn) => setTimeout(fn, 16));
    this.pending = false; this.closed = false;
    this.stats = { frames: 0, ms: 0 };
    this.scratch = new Terminal({ cols: 10, rows: 2, allowProposedApi: true });   // 칸이 없을 때 빈 글자칸용
    if (focus) { this._add(focus); this.focus = focus.id; }
    if (list) { this.sessions(list, { quiet: true }); if (!focus) { const b = this._big(); this.focus = b ? b.id : null; } }
  }

  // ---- 칸 ----
  _add(info) {
    const term = new this.Terminal({ cols: Math.max(10, info.cols || 80), rows: Math.max(4, info.rows || 24), scrollback: SCROLLBACK, allowProposedApi: true });
    if (this.U11) { try { term.loadAddon(new this.U11()); term.unicode.activeVersion = '11'; } catch (_) {} }
    const p = { id: info.id, num: this.nextNum++, info, term, modes: newModes(info.modes), exited: info.status === 'exited', code: info.exitCode,
      scroll: 0, hidden: false, sent: '', at: Date.now(), listed: false };
    // 엔진이 묻는 것(커서 위치·장치 정보)에 이 칸의 화면 상태가 답한다 — 바깥 터미널은 칸의 글자를 그대로 받지 않으므로
    term.onData((d) => { if (!p.exited) this.a.input(p.id, d); });
    this.panes.set(p.id, p);
    this.a.connect(p.id);
    return p;
  }
  _drop(id, { layout = true } = {}) {
    const p = this.panes.get(id); if (!p) return;
    this.panes.delete(id); this.a.disconnect(id); this.mine.set(id, Date.now());
    try { p.term.dispose(); } catch (_) {}
    if (this.focus === id) this.focus = null;
    if (this.zoom === id) this.zoom = null;
    if (this.sel && this.sel.id === id) this.sel = null;
    if (layout) this.relayout();
  }
  ordered() { return [...this.panes.values()].sort((a, b) => a.num - b.num); }
  _inWs(s) { return !!s.ws && wsKey(s.ws) === this.ws; }
  // 큰 칸: 가장 먼저 연 도는 키트 지휘자, 없으면 도는 칸, 없으면 첫 칸
  _big() {
    const o = this.ordered().filter((p) => !p.hidden), top = o.filter((p) => p.info.kind !== 'worker');
    return (top.find((p) => !p.exited && (p.info.run || 'kit') === 'kit') || top.find((p) => !p.exited) || o.find((p) => !p.exited) || o[0] || null);
  }
  // 다른 터미널 창이 붙어 있는 세션 (이 창이 붙은 것·방금 뗀 것은 빼고 센다)
  _elsewhere(s) {
    const t = s.terms || 0; if (!t) return false;
    const recent = this.mine.get(s.id);
    if (recent && Date.now() - recent < MINE_MS) return false;
    return t > (this.panes.has(s.id) ? 1 : 0);
  }

  // 이벤트 통로의 세션 목록: 이 작업 공간의 도는 세션을 칸으로 열고, 목록에서 사라진 칸은 닫는다
  sessions(list, { quiet = false } = {}) {
    if (this.closed) return;
    this.all = list || [];
    let changed = false;
    const seen = new Set();
    // 새 칸 번호: 지휘자·셸 먼저, 작업자 나중, 각각 먼저 연 것부터
    const order = this.all.slice().sort((a, b) => (a.kind === 'worker') - (b.kind === 'worker') || (a.startedAt || 0) - (b.startedAt || 0));
    for (const s of order) {
      const p = this.panes.get(s.id);
      if (p) { seen.add(s.id); p.listed = true; p.info = { ...p.info, ...s }; continue; }
      if (!this._inWs(s) || s.status !== 'running') continue;   // 이 창을 열기 전에 끝난 것은 열지 않는다 (웹·agb attach 로 볼 수 있음)
      if (this._elsewhere(s)) continue;                          // 다른 터미널 창이 보고 있는 칸은 가로채지 않는다
      seen.add(s.id);
      const np = this._add(s); np.listed = true; changed = true;
      if (!this.focus) this.focus = np.id;
      if (!quiet) this.flash(`칸 열림: ${np.num} ${kindOf(s)}${s.kind === 'worker' ? ' ' + (clean(s.title) || s.engine) : s.run === 'shell' ? '' : ' · ' + s.engine} (Ctrl+] ${np.num <= 9 ? np.num : 'Tab'})`);
    }
    // 목록에서 사라진 칸은 닫는다 — 방금 연 칸은 목록에 아직 없을 수 있으니 한 번은 목록에 나온 뒤에만 (또는 5초 지나서)
    for (const p of [...this.panes.values()]) if (!seen.has(p.id) && (p.listed || Date.now() - p.at > 5000)) { this._drop(p.id, { layout: false }); changed = true; }
    for (const [id, t] of this.mine) if (Date.now() - t > MINE_MS) this.mine.delete(id);
    if (changed) this.relayout(); else { this.prev = []; this.schedule(); }
  }

  // ---- 작업 공간 ----
  // 목록: 도는 세션이 있는 작업 공간 + 지금 것. { key, path, name, n, urgent, elsewhere }
  workspaces() {
    const m = new Map();
    const get = (key, p, name) => { if (!m.has(key)) m.set(key, { key, path: p, name: name || baseName(p), n: 0, urgent: 0, elsewhere: false }); return m.get(key); };
    get(this.ws, this.wsPath, this.wsName);
    for (const s of this.all) {
      if (!s.ws || s.status !== 'running') continue;
      const w = get(wsKey(s.ws), s.ws, s.wsName);
      if (s.wsName) w.name = s.wsName;
      w.n++;
      const u = (s.agent && URGENT[s.agent.state]) || 0;
      if (u > w.urgent) w.urgent = u;
      if (w.key !== this.ws && this._elsewhere(s)) w.elsewhere = true;
    }
    const cur = m.get(this.ws); cur.n = [...this.panes.values()].filter((p) => !p.exited).length; cur.name = this.wsName || cur.name;
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  }
  switchTo(key) {
    if (key === this.ws) return;
    const w = this.workspaces().find((x) => x.key === key); if (!w) return;
    if (w.elsewhere) return this.flash(`${w.name} 는 다른 터미널 창에 떠 있습니다 — 그 창에서 보세요`);
    for (const id of [...this.panes.keys()]) this._drop(id, { layout: false });
    this.ws = key; this.wsPath = w.path; this.wsName = w.name;
    this.nextNum = 1; this.focus = null; this.zoom = null; this.sel = null; this.drag = null;
    const mine = this.all.filter((s) => this._inWs(s) && s.status === 'running' && !this._elsewhere(s))
      .sort((a, b) => (a.kind === 'worker') - (b.kind === 'worker') || (a.startedAt || 0) - (b.startedAt || 0));
    for (const s of mine) this._add(s);
    const big = this._big(); this.focus = big ? big.id : null;
    if (this.a.switched) this.a.switched(this.wsPath);
    this.flash(`작업 공간: ${w.name}${mine.length ? '' : ' — 칸이 없습니다 (Ctrl+] c 셸 열기)'}`);
    this.relayout();
  }
  _sideShown() {
    if (this.pick !== null) return true;
    if (this.side !== null) return this.side && this.W >= SIDE + 20;
    return this.W >= SIDE_MIN_W && this.workspaces().length > 1;
  }
  _cycle(d) {
    const list = this.workspaces().filter((w) => !w.elsewhere || w.key === this.ws);
    if (list.length < 2) return this.flash('바꿀 다른 작업 공간이 없습니다 — 다른 폴더에서 agb·agb claude 로 여세요');
    const i = list.findIndex((w) => w.key === this.ws);
    this.switchTo(list[(i + d + list.length) % list.length].key);
  }
  async _spawnShell() {
    if (!this.a.spawnShell) return;
    try {
      const s = await this.a.spawnShell(this.wsPath);
      if (this.closed || !s) return;
      if (!this.panes.has(s.id)) this._add(s);
      const p = this.panes.get(s.id); p.hidden = false;
      this.focus = s.id; if (this.zoom) this.zoom = s.id;
      this.flash(`셸 칸 열림: ${p.num} (닫기: exit 또는 Ctrl+] x)`);
      this.relayout();
    } catch (e) { this.flash(`셸 칸을 열지 못했습니다: ${e && e.message || e}`); }
  }

  // 세션 웹소켓 메시지
  message(id, m) {
    const p = this.panes.get(id); if (!p || this.closed) return;
    if (m.t === 'info') {
      p.info = { ...p.info, ...m.session }; p.exited = m.session.status === 'exited'; p.code = m.session.exitCode;
      p.modes = newModes(m.session.modes);
      p.term.reset();
      if (m.session.cols && m.session.rows) p.term.resize(Math.max(10, m.session.cols), Math.max(4, m.session.rows));
      p.sent = '';   // 다시 붙었으면 크기를 다시 알린다
      this.relayout();
    } else if (m.t === 'out') {
      if (m.snap) p.term.reset();
      if (trackModes(p.modes, m.d) && p.id === this.focus) this.schedule();
      p.term.write(m.d, () => this.schedule());
    } else if (m.t === 'size') {
      if (p.term.cols !== m.cols || p.term.rows !== m.rows) { p.term.resize(Math.max(10, m.cols), Math.max(4, m.rows)); this.prev = []; this.schedule(); }
    } else if (m.t === 'exit') {
      if (p.exited) return;
      p.exited = true; p.code = m.code;
      // 셸은 exit 로 닫는 것 = 칸 닫기. 엔진은 끝난 화면을 남겨 둔다 (Ctrl+] x 로 닫기)
      if (p.info.run === 'shell') { this.a.remove(p.id); this._drop(p.id); this.flash(`${p.num}번 셸 칸을 닫았습니다`); return; }
      this.flash(`${p.num}번 칸이 끝났습니다 (종료코드 ${m.code == null ? '?' : m.code}) — 닫기: Ctrl+] ${p.num <= 9 ? p.num + ' 다음 ' : ''}x`);
      this.relayout();
    } else if (m.t === 'reset') { p.term.reset(); p.exited = false; this.schedule(); }
  }

  // ---- 배치 ----
  resize(cols, rows) { this.W = cols; this.H = rows; this.relayout(); }
  _off() { return this._sideShown() ? SIDE + 1 : 0; }   // 칸 자리가 시작하는 x (목록 + 세로줄)
  relayout() {
    const big = this._big();
    const o = this.ordered();
    const order = (big ? [big, ...o.filter((p) => p !== big)] : o).map((p) => ({ id: p.id, running: !p.exited, startedAt: p.info.startedAt || 0, hidden: p.hidden }));
    const off = this._off();
    this.lay = layoutPanes(Math.max(10, this.W - off), this.H, order, { zoom: this.zoom });
    if (off) {   // 목록 자리만큼 오른쪽으로
      for (const r of this.lay.rects.values()) r.x += off;
      if (this.lay.sep) this.lay.sep.x += off;
    }
    if (!this.lay.rects.has(this.focus)) this.focus = big && this.lay.rects.has(big.id) ? big.id : ([...this.lay.rects.keys()][0] || null);
    for (const [id, r] of this.lay.rects) {
      const p = this.panes.get(id);
      const key = `${r.w}x${r.h - 1}`;
      if (p.sent !== key && !p.exited) { p.sent = key; this.a.size(id, r.w, Math.max(2, r.h - 1)); }
    }
    this.prev = []; this.schedule();
  }

  // ---- 키 ----
  key(data) {
    if (this.closed) return;
    let fwd = '';
    const flush = () => { if (fwd) { const f = this.panes.get(this.focus); if (f && !f.exited) this.a.input(f.id, fwd); fwd = ''; } };
    for (const t of tokenize(String(data))) {
      if (t.key === 'mouse') { flush(); this._mouse(t.mouse); continue; }
      if (t.up) { if (this.swallow.has(t.id)) this.swallow.delete(t.id); else fwd += t.raw; continue; }
      if (this.help) { if (t.key !== null) { this.help = false; this.swallow.add(t.id); this.prev = []; this.schedule(); } continue; }
      if (this.historyView) { if (t.key !== null) { this.swallow.add(t.id); this._historyKey(shortcutKey(t)); } continue; }
      if (this.scrollMode) { if (t.key !== null) { this.swallow.add(t.id); this._scrollKey(shortcutKey(t)); } continue; }
      if (this.confirm) { if (t.key !== null) { this.swallow.add(t.id); this._confirmKey(shortcutKey(t)); } continue; }
      if (this.pick !== null) { if (t.key !== null) { this.swallow.add(t.id); this._pickKey(shortcutKey(t)); } continue; }
      if (this.prefix) {
        if (t.key === null) continue;           // Shift 같은 수식키만 누름
        this.prefix = false; this.swallow.add(t.id);
        if (t.key === '\x1d') fwd += t.raw;      // Ctrl+] 두 번 = 그 글자를 보냄
        else { flush(); this._command(shortcutKey(t)); }
        this.schedule(); continue;
      }
      if (t.key === '\x1d') { flush(); this.prefix = true; this.swallow.add(t.id); this.schedule(); continue; }
      fwd += t.raw;
      const f = this.panes.get(this.focus); if (f && f.scroll) { f.scroll = 0; this.schedule(); }
      if (this.sel && t.key !== null) { this.sel = null; this.prev = []; this.schedule(); }   // 글을 치면 선택 지움
    }
    flush();
  }

  _visible() { return this.ordered().filter((p) => this.lay && this.lay.rects.has(p.id)); }
  _command(k) {
    const vis = this._visible();
    const move = (dx, dy) => {
      const r = this.lay.rects.get(this.focus); if (!r) return;
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      let best = null, bd = Infinity;
      for (const p of vis) {
        if (p.id === this.focus) continue;
        const q = this.lay.rects.get(p.id), qx = q.x + q.w / 2, qy = q.y + q.h / 2;
        const ok = dx ? (dx > 0 ? q.x >= r.x + r.w : q.x + q.w <= r.x) : (dy > 0 ? q.y >= r.y + r.h : q.y + q.h <= r.y);
        if (!ok) continue;
        const d = Math.abs(qx - cx) + Math.abs(qy - cy);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) this.focus = best.id;
    };
    if (k === 'left' || k === 'h') move(-1, 0);
    else if (k === 'right' || k === 'l') move(1, 0);
    else if (k === 'up' || k === 'k') move(0, -1);
    else if (k === 'down' || k === 'j') move(0, 1);
    else if (k === '\t' || k === 'backtab') {
      const i = vis.findIndex((p) => p.id === this.focus);
      if (vis.length) this.focus = vis[(i + (k === '\t' ? 1 : vis.length - 1)) % vis.length].id;
    } else if (/^[1-9]$/.test(k)) {
      const p = this.ordered().find((x) => x.num === +k);
      if (!p) return this.flash(`${k}번 칸이 없습니다`);
      p.hidden = false; this.focus = p.id;
      if (!this.lay.rects.has(p.id)) this.zoom = p.id;     // 숨은 칸은 크게 보기로 연다
      else if (this.zoom) this.zoom = p.id;
      this.relayout();
    } else if (k === 'z') { if (this.focus) { this.zoom = this.zoom ? null : this.focus; this.relayout(); } }
    else if (k === 'x') {
      const p = this.panes.get(this.focus);
      if (!p) return this.flash('닫을 칸이 없습니다 — 창을 떼려면 Ctrl+] d');
      if (p.exited) { this.a.remove(p.id); this._drop(p.id); this.flash(`${p.num}번 칸을 닫았습니다`); }
      else if (p.info.run === 'shell') { this.confirm = { id: p.id }; }
      else if ([...this.panes.values()].filter((q) => !q.hidden).length === 1) this.flash('보이는 칸이 하나뿐이라 숨기지 않습니다 — 창을 떼려면 Ctrl+] d');
      else { p.hidden = true; if (this.zoom === p.id) this.zoom = null; this.focus = null; this.relayout(); this.flash(`${p.num}번 칸을 숨겼습니다 (작업은 계속 — 다시 보기: Ctrl+] ${p.num})`); }
    } else if (k === 'c') { this._spawnShell(); }
    else if (k === 'w') {
      const list = this.workspaces();
      this.pick = Math.max(0, list.findIndex((w) => w.key === this.ws)); this.prev = []; this.relayout();
    } else if (k === '(') { this._cycle(-1); }
    else if (k === ')') { this._cycle(1); }
    else if (k === 'b') { this.side = !this._sideShown(); this.relayout(); }
    else if (k === '[') {
      const p = this.panes.get(this.focus);
      if (!p || this._maxScroll(p) === 0) return this.flash('스크롤할 기록이 없습니다');
      this.scrollMode = true;
    } else if (k === 'r') { this._openHistory(); }
    else if (k === 'd') { this.a.detach(); }
    else if (k === '?') { this.help = true; this.prev = []; }
    else if (k === 'esc') { /* 그만두기 */ }
    else this.flash(`모르는 키입니다 — Ctrl+] ? 도움말`);
  }

  // Ctrl+] r: 지난 작업자 기록 목록 및 출력 전문 열람
  _openHistory() {
    if (!this.a.listHistory) return this.flash('이 서버에서는 작업자 기록을 지원하지 않습니다');
    Promise.resolve(this.a.listHistory(this.wsPath)).then((items) => {
      if (this.closed) return;
      if (!items || !items.length) { this.flash('지난 작업자 기록이 없습니다'); this.schedule(); return; }
      this.historyView = { mode: 'list', items, idx: 0 };
      this.prev = []; this.schedule();
    }).catch(() => { if (!this.closed) { this.flash('작업자 기록을 불러오지 못했습니다'); this.schedule(); } });
  }
  _historyKey(k) {
    const hv = this.historyView;
    if (!hv) return;
    if (hv.confirmDel) {
      hv.confirmDel = false;
      if (k === 'y' || k === 'Y') {
        const it = hv.items[hv.idx];
        if (!it || !this.a.deleteHistory) { this.flash('삭제할 수 없습니다'); this.prev = []; this.schedule(); return; }
        Promise.resolve(this.a.deleteHistory(it.id)).then((ok) => {
          if (this.closed || !this.historyView) return;
          if (!ok) { this.flash('작업자 기록을 삭제하지 못했습니다'); this.prev = []; this.schedule(); return; }
          const next = this.historyView.items.filter((x) => x.id !== it.id);
          if (!next.length) { this.historyView = null; this.flash('작업자 기록을 삭제했습니다'); }
          else { this.historyView = { mode: 'list', items: next, idx: Math.min(this.historyView.idx, next.length - 1) }; this.flash('작업자 기록을 삭제했습니다'); }
          this.prev = []; this.schedule();
        }).catch(() => { if (!this.closed) { this.flash('작업자 기록을 삭제하지 못했습니다'); this.prev = []; this.schedule(); } });
        return;
      }
      this.prev = []; this.schedule(); return;
    }
    if (k === 'x') {
      if (hv.items[hv.idx] && this.a.deleteHistory) hv.confirmDel = true;
      else this.flash('이 서버에서는 기록 삭제를 지원하지 않습니다');
      this.prev = []; this.schedule(); return;
    }
    if (hv.mode === 'list') {
      if (k === 'up' || k === 'k') hv.idx = (hv.idx + hv.items.length - 1) % hv.items.length;
      else if (k === 'down' || k === 'j' || k === '\t') hv.idx = (hv.idx + 1) % hv.items.length;
      else if (k === '\r') {
        const it = hv.items[hv.idx];
        if (!it || !this.a.readHistory) return;
        Promise.resolve(this.a.readHistory(it.id)).then((full) => {
          if (this.closed || !this.historyView) return;
          const text = (full && full.text) || '(출력 내용이 없습니다)';
          const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
          this.historyView = { mode: 'text', items: hv.items, idx: hv.idx, title: (full && full.title) || it.title || it.engine, lines, scroll: Math.max(0, lines.length - Math.max(1, this.H - 2)) };
          this.prev = []; this.schedule();
        }).catch(() => { if (!this.closed) { this.flash('기록을 읽지 못했습니다'); this.schedule(); } });
        return;
      } else if (k === 'esc' || k === 'q') { this.historyView = null; }
    } else {
      const page = Math.max(1, this.H - 3), maxS = Math.max(0, hv.lines.length - Math.max(1, this.H - 2));
      if (k === 'up' || k === 'k') hv.scroll = Math.max(0, hv.scroll - 1);
      else if (k === 'down' || k === 'j') hv.scroll = Math.min(maxS, hv.scroll + 1);
      else if (k === 'pgup') hv.scroll = Math.max(0, hv.scroll - page);
      else if (k === 'pgdn') hv.scroll = Math.min(maxS, hv.scroll + page);
      else if (k === 'g') hv.scroll = 0;
      else if (k === 'G') hv.scroll = maxS;
      else if (k === 'b' || k === '\x7f' || k === '\b') this.historyView = { mode: 'list', items: hv.items, idx: hv.idx };
      else if (k === 'esc' || k === 'q') this.historyView = null;
    }
    this.prev = []; this.schedule();
  }
  _historyRow(y, W) {
    const hv = this.historyView;
    if (y === 0) {
      const head = hv.mode === 'list' ? ` 지난 작업자 기록 (${hv.items.length}건) · ${this.wsName}` : ` 작업자 기록 · ${hv.title}`;
      return '\x1b[0;1;37;44m' + fit(head, W) + '\x1b[0m';
    }
    const rowIdx = y - 1;
    if (hv.mode === 'list') {
      const it = hv.items[rowIdx];
      if (!it) return ' '.repeat(W);
      const sel = rowIdx === hv.idx;
      const tag = it.source === 'disk' ? '[파일]' : '[닫음]';
      const code = it.exitCode != null ? ` 코드 ${it.exitCode}` : '';
      const line = ` ${sel ? '▶' : ' '} ${rowIdx + 1}. ${it.title || it.engine}  ${tag}${code}`;
      return (sel ? '\x1b[0;30;46m' : '\x1b[0;37m') + fit(line, W) + '\x1b[0m';
    }
    const text = hv.lines[hv.scroll + rowIdx] ?? '';
    return '\x1b[0;37m' + fit(text, W) + '\x1b[0m';
  }

  // 도는 셸 닫기 확인: y = 끝내기, 다른 키 = 그대로
  _confirmKey(k) {
    const p = this.panes.get(this.confirm.id); this.confirm = null;
    if (p && (k === 'y' || k === 'Y')) { this.a.remove(p.id); this._drop(p.id); this.flash(`${p.num}번 셸 칸을 끝냈습니다`); }
    else this.flash('그대로 둡니다');
  }
  // Ctrl+] w: ↑↓(jk) 고르기 · Enter 바꾸기 · Esc·q 그만
  _pickKey(k) {
    const list = this.workspaces();
    if (k === 'up' || k === 'k') this.pick = (this.pick + list.length - 1) % list.length;
    else if (k === 'down' || k === 'j' || k === '\t') this.pick = (this.pick + 1) % list.length;
    else if (k === '\r') { const w = list[this.pick]; this.pick = null; if (w) this.switchTo(w.key); }
    else { this.pick = null; }
    this.prev = []; this.relayout();
  }
  // 목록 줄 → 작업 공간 (첫 줄은 머리)
  _sideAt(py) { const list = this.workspaces(), i = py - 1; return i >= 0 && i < list.length ? list[i] : null; }

  // 마우스: 칸 찾기 → 칸의 프로그램이 마우스를 켰으면 넘기고, 아니면
  //   휠 = 스크롤 · 왼쪽 누름 = 칸 고르기, 끌기 = 그 칸 안에서만 글자 선택 → 놓으면 클립보드로 복사 · 오른쪽 누름 = 그 칸에 붙여넣기
  _mouse({ b, x, y, release }) {
    if (this.help) { if (!release) { this.help = false; this.prev = []; this.schedule(); } return; }
    if (!this.lay) return;
    const px = x - 1, py = y - 1;
    const motion = (b & 32) !== 0, wheel = (b & 64) !== 0, btn = b & 3;
    // 끄는 중이면 칸 밖으로 나가도 그 칸에서 이어 간다
    if (this.drag) {
      const p = this.panes.get(this.drag.id), r = p && this.lay.rects.get(p.id);
      if (!p || !r) { this.drag = null; return; }
      if (motion || release) this._dragTo(p, r, px, py);
      if (release) this._dragEnd(p);
      return;
    }
    if (this._sideShown() && px < SIDE + 1) {   // 왼쪽 목록: 누르면 그 작업 공간으로
      if (!release && !motion && !wheel && btn === 0) { const w = this._sideAt(py); if (w) { this.pick = null; this.switchTo(w.key); } }
      return;
    }
    let hit = null;
    for (const [id, r] of this.lay.rects) if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) { hit = [this.panes.get(id), r]; break; }
    if (!hit) return;
    const [p, r] = hit;
    const inBody = py > r.y;
    const mode = p.term.modes.mouseTrackingMode;
    const wants = mode && mode !== 'none' && !p.exited;
    if (wants && inBody && !p.scroll) {
      if (!wheel && !release && !motion && p.id !== this.focus) { this.focus = p.id; this.schedule(); }
      if (motion && (mode === 'x10' || mode === 'vt200')) return;   // 끌기 움직임을 바라지 않은 프로그램
      this.a.input(p.id, `\x1b[<${b};${px - r.x + 1};${py - r.y}${release ? 'm' : 'M'}`);
      return;
    }
    if (wheel) {
      const max = this._maxScroll(p);
      p.scroll = Math.max(0, Math.min(max, p.scroll + ((b & 1) ? -WHEEL : WHEEL)));
      this.prev = []; this.schedule();
      return;
    }
    if (release || motion) return;
    if (this.sel) { this.sel = null; this.prev = []; this.schedule(); }
    if (p.id !== this.focus) { this.focus = p.id; this.prefix = false; this.scrollMode = false; this.schedule(); }
    if (btn === 2) { this._pasteInto(p); return; }
    if (btn === 0 && inBody) this.drag = { id: p.id, a: this._cellAt(p, r, px, py), moved: false };
  }

  // 화면 자리 → 칸 화면 기록의 자리 { row(절대 줄), col }
  _cellAt(p, r, px, py) {
    const vis = this._visRows(p);
    const rel = Math.max(0, Math.min(vis - 1, py - r.y - 1));
    return { row: this._startRow(p) + rel, col: Math.max(0, Math.min(p.term.cols - 1, px - r.x)) };
  }
  _dragTo(p, r, px, py) {
    // 칸 위·아래 끝을 넘으면 그쪽으로 한 줄씩 스크롤하며 선택을 늘린다
    if (py <= r.y) p.scroll = Math.min(this._maxScroll(p), p.scroll + 1);
    else if (py >= r.y + r.h) p.scroll = Math.max(0, p.scroll - 1);
    const at = this._cellAt(p, r, Math.max(r.x, Math.min(r.x + r.w - 1, px)), py);
    const d = this.drag;
    if (at.row !== d.a.row || at.col !== d.a.col) d.moved = true;
    if (d.moved) { this.sel = { id: p.id, a: d.a, b: at }; this.prev = []; this.schedule(); }
  }
  _dragEnd(p) {
    const moved = this.drag.moved; this.drag = null;
    if (!moved || !this.sel) return;
    const text = this.selText(p, this.sel);
    if (!text) return;
    const n = [...text].length;
    Promise.resolve().then(() => this.a.copy(text))
      .then(() => this.flash(`복사함 (${n}자)`), () => this.flash('복사하지 못했습니다 — Shift+끌기로 고르세요'));
  }
  _selRange(sel) {   // 앞 → 뒤 순서로
    const { a, b } = sel;
    return a.row < b.row || (a.row === b.row && a.col <= b.col) ? [a, b] : [b, a];
  }
  // 선택한 글자: 두 칸 글자는 반으로 자르지 않고, 줄 끝 빈칸은 빼고, 넘친 줄(자동 줄바꿈)은 이어 붙인다
  selText(p, sel) {
    const [s, e] = this._selRange(sel);
    const buf = p.term.buffer.active, cell = buf.getNullCell();
    const nl = process.platform === 'win32' ? '\r\n' : '\n';
    let out = '';
    for (let row = s.row; row <= e.row; row++) {
      const line = buf.getLine(row); if (!line) continue;
      let c0 = row === s.row ? s.col : 0, c1 = row === e.row ? e.col + 1 : p.term.cols;
      if (c0 > 0 && line.getCell(c0, cell) && cell.getWidth() === 0) c0--;                            // 두 칸 글자의 뒷칸에서 시작
      if (c1 > 0 && c1 < p.term.cols && line.getCell(c1 - 1, cell) && cell.getWidth() === 2) c1++;     // 두 칸 글자의 앞칸에서 끝
      const next = buf.getLine(row + 1);
      const wrapped = row < e.row && next && next.isWrapped;
      out += line.translateToString(!wrapped, c0, c1);
      if (row < e.row && !wrapped) out += nl;
    }
    return out;
  }
  _selCols(p, absRow) {   // 그 줄에서 선택된 열 [시작, 끝] (없으면 null)
    if (!this.sel || this.sel.id !== p.id) return null;
    const [s, e] = this._selRange(this.sel);
    if (absRow < s.row || absRow > e.row) return null;
    return [absRow === s.row ? s.col : 0, absRow === e.row ? e.col : Infinity];
  }
  _pasteInto(p) {
    if (p.exited) { this.flash('끝난 칸에는 붙여넣을 수 없습니다'); return; }
    Promise.resolve().then(() => this.a.readClipboard()).then((text) => {
      if (!text || this.closed) return;
      // 터미널 붙여넣기처럼: 줄바꿈은 CR, 칸이 켰으면 붙여넣기 표시로 감싼다 (안에 든 표시는 지움)
      let d = String(text).replace(/\r\n?/g, '\r').replace(/\n/g, '\r').replace(/\x1b\[20[01]~/g, '');
      if (p.term.modes.bracketedPasteMode) d = `\x1b[200~${d}\x1b[201~`;
      p.scroll = 0;
      this.a.input(p.id, d); this.schedule();
    }).catch(() => this.flash('클립보드를 읽지 못했습니다 — Ctrl+V 로 붙여넣으세요'));
  }

  _visRows(p) { const r = this.lay && this.lay.rects.get(p.id); return r ? Math.max(1, r.h - 1) : p.term.rows; }
  _maxScroll(p) { const b = p.term.buffer.active; return b.baseY + Math.max(0, p.term.rows - this._visRows(p)); }
  _scrollKey(k) {
    const p = this.panes.get(this.focus); if (!p) { this.scrollMode = false; return; }
    const page = Math.max(1, this._visRows(p) - 1), max = this._maxScroll(p);
    if (k === 'up' || k === 'k') p.scroll++;
    else if (k === 'down' || k === 'j') p.scroll--;
    else if (k === 'pgup' || k === 'u' || k === 'b') p.scroll += page;
    else if (k === 'pgdn' || k === ' ' || k === 'f') p.scroll -= page;
    else if (k === 'g' || k === 'home') p.scroll = max;
    else if (k === 'G' || k === 'end') p.scroll = 0;
    else { p.scroll = 0; this.scrollMode = false; }      // q·Esc·그 밖의 키 = 스크롤 끝
    p.scroll = Math.max(0, Math.min(max, p.scroll));
    if (k === 'G' || k === 'end') this.scrollMode = false;
    this.prev = []; this.schedule();
  }

  flash(msg, ms = 4000) { this.flashMsg = msg; this.flashUntil = Date.now() + ms; this.schedule(); setTimeout(() => this.schedule(), ms + 50).unref?.(); }

  // ---- 그리기 ----
  schedule() { if (this.pending || this.closed) return; this.pending = true; this.sched(() => { this.pending = false; this.render(); }); }

  _titleBar(p, w) {
    const focused = p.id === this.focus;
    const kind = kindOf(p.info);
    const name = p.info.run === 'shell' ? '' : (p.info.engine || '');
    const title = clean(p.info.title);
    let badge = '', bs = '';
    if (p.exited) { badge = ` 끝남(${p.code == null ? '?' : p.code}) `; bs = p.code === 0 ? '30;47' : '97;41'; }
    else if (p.info.agent && STATES[p.info.agent.state]) { badge = ` ${STATES[p.info.agent.state][0]} `; bs = STATES[p.info.agent.state][1]; }
    if (p.scroll) { badge = ` 스크롤 ↑${p.scroll} ` + badge; bs = bs || '30;47'; }
    const bw = textWidth(badge);
    const left = fit(` ${p.num} ${kind}${name ? ' · ' + name : ''}${title ? ' · ' + title : ''} `, Math.max(0, w - bw));
    const style = focused ? '\x1b[0;30;46m' : '\x1b[0;37;100m';
    return style + left + (badge && bw <= w ? `\x1b[0;${bs}m` + badge : '') + '\x1b[0m';
  }

  _paneLine(p, row, w, cell, start) {
    const buf = p.term.buffer.active;
    const line = row < p.term.rows ? buf.getLine(start + row) : null;
    const sc = this._selCols(p, start + row);
    let s = '', cur = '', used = 0;
    if (line) {
      for (let x = 0; x < p.term.cols && used < w; x++) {
        line.getCell(x, cell);
        const cw = cell.getWidth();
        if (cw === 0) continue;                 // 두 칸 글자의 뒷칸
        if (used + cw > w) break;
        let g = cellSgr(cell);
        if (sc && x + cw - 1 >= sc[0] && x <= sc[1]) g += ';7';   // 선택한 곳은 반전
        if (g !== cur) { s += `\x1b[${g}m`; cur = g; }
        s += cell.getChars() || ' ';
        used += cw;
      }
    }
    if (cur && cur !== '0') s += '\x1b[0m';
    return s + ' '.repeat(Math.max(0, w - used));
  }

  _startRow(p) {
    const b = p.term.buffer.active;
    return Math.max(0, b.baseY + Math.max(0, p.term.rows - this._visRows(p)) - p.scroll);
  }

  _status() {
    const W = this.W;
    let s, hot = true;
    if (this.prefix) s = ' Ctrl+] → ←↑↓→ 칸 이동 · Tab 다음 · 1-9 칸 · c 셸 · r 기록 · w 작업 공간 · ( ) 이전·다음 · z 크게 · x 닫기 · b 목록 · [ 스크롤 · d 떼기 · ? 도움말';
    else if (this.historyView) {
      const hv = this.historyView;
      if (hv.confirmDel) {
        const it = hv.items[hv.idx];
        s = ` "${it ? (it.title || it.engine) : ''}" 기록을 삭제할까요?${it && it.source === 'disk' ? ' (.agents/runs 파일 포함)' : ''} y = 삭제 · 다른 키 = 취소`;
      } else {
        s = hv.mode === 'list'
          ? ' 지난 작업자 기록: ↑↓ 고르기 · Enter 열기 · x 삭제 · Esc/q 닫기'
          : ' 기록 보기: ↑↓/PgUp/PgDn 스크롤 · g/G 맨 위·아래 · b 목록 · x 삭제 · Esc/q 닫기';
      }
    }
    else if (this.scrollMode) s = ' 스크롤: ↑↓ 한 줄 · PgUp/PgDn 한 쪽 · g 맨 위 · G 맨 아래 · q 끝';
    else if (this.confirm) { const p = this.panes.get(this.confirm.id); s = ` ${p ? p.num : '?'}번 셸 칸을 끝낼까요? y = 끝내기 · 다른 키 = 그대로`; }
    else if (this.pick !== null) s = ' 작업 공간 고르기: ↑↓ 고르기 · Enter 바꾸기 · Esc 그만 ("창" = 다른 터미널 창에 떠 있음)';
    else {
      hot = false;
      const hid = this.lay ? this.lay.hidden.map((id) => this.panes.get(id)).filter(Boolean) : [];
      const hs = hid.length ? ' · 숨김: ' + hid.map((p) => `${p.num} ${p.info.run === 'shell' ? '셸' : p.info.engine}${p.exited ? '(끝남)' : p.info.agent && STATES[p.info.agent.state] ? '(' + STATES[p.info.agent.state][0] + ')' : ''}`).join(' ') : '';
      // 다른 작업 공간이 사람을 기다리면 알림
      const wait = this.workspaces().filter((w) => w.key !== this.ws && w.urgent === 3).map((w) => w.name);
      const ws = wait.length ? ` · ${wait.slice(0, 2).join('·')}${wait.length > 2 ? ' 외' : ''} 가 사람을 기다립니다 — Ctrl+] w` : '';
      const fl = this.flashMsg && Date.now() < this.flashUntil ? ' · ' + this.flashMsg : '';
      s = ` AI공방 · ${this.wsName} · Ctrl+] ? 도움말${ws}${hs}${fl}`;
    }
    return (hot ? '\x1b[0;30;43m' : '\x1b[0;37;40m') + fit(s, W) + '\x1b[0m';
  }

  // 왼쪽 목록의 y 번째 줄 (SIDE 칸 + 세로줄)
  _sideLine(y, list) {
    let body;
    if (y === 0) body = '\x1b[0;1;37;100m' + fit(' 작업 공간', SIDE) + '\x1b[0m';
    else if (y - 1 < list.length) {
      const w = list[y - 1], cur = w.key === this.ws, picked = this.pick === y - 1;
      const [bt, bs] = w.elsewhere ? [' 창', '30;47'] : SIDE_BADGE[w.urgent] || ['', ''];
      const bw = textWidth(bt), cnt = w.n ? ` ${w.n}` : '';
      const name = fit(`${cur ? '▶' : ' '} ${w.name}`, Math.max(0, SIDE - bw - textWidth(cnt)));
      const style = picked ? '\x1b[0;30;46m' : cur ? '\x1b[0;1;97m' : w.elsewhere ? '\x1b[0;90m' : '\x1b[0;37m';
      body = style + name + cnt + (bt ? `\x1b[0;${bs}m` + bt : '') + '\x1b[0m';
    } else if (y === this.H - 2) body = '\x1b[0;90m' + fit(' Ctrl+] w 바꾸기', SIDE) + '\x1b[0m';
    else body = ' '.repeat(SIDE);
    return body + '\x1b[0;90m│\x1b[0m';
  }
  // 칸이 하나도 없을 때 가운데 안내
  _emptyLines() {
    return ['빈 작업 공간', this.wsPath, '', 'Ctrl+] c   셸 칸 열기 (거기서 claude·ak claude 등)', 'Ctrl+] w   다른 작업 공간', 'Ctrl+] d   창 떼기'];
  }

  _helpBox() {
    return [
      'AI공방 작업 공간 화면 — Ctrl+] 를 누른 다음:',
      '',
      '  ← ↑ ↓ →  (h j k l)   칸 이동',
      '  Tab                  다음 칸',
      '  1 ~ 9                그 번호 칸 (숨은 칸은 크게 보기로)',
      '  z                    고른 칸 크게 보기 / 되돌리기',
      '  x                    끝난 칸 닫기 · 도는 셸은 물어보고 끝내기 · 도는 엔진은 숨기기',
      '  c                    이 작업 공간 폴더에서 셸 칸 열기',
      '  r                    지난 작업자 기록 보기 (닫은 칸·위임 로그)',
      '  w                    작업 공간 고르기 (↑↓ Enter)   ( )  이전·다음 작업 공간',
      '  b                    왼쪽 작업 공간 목록 펴기·접기',
      '  [                    스크롤 (↑↓ PgUp PgDn g G, q 끝)',
      '  d                    창 떼기 (세션은 계속 돎 → agb attach)',
      '  Ctrl+]               Ctrl+] 글자를 그대로 보냄',
      '',
      ...(this.mouse ? ['마우스: 휠 = 스크롤 · 클릭 = 칸 고르기 · 끌기 = 복사 · 오른쪽 클릭 = 붙여넣기', ''] : []),
      '한글 입력 상태에서는 Ctrl+] 뒤 Ctrl을 누른 채 단축키를 사용할 수 있습니다.',
      '위임하면 작업자 칸이, 이 폴더에서 agb claude 등을 치면 그 칸이 저절로 열립니다.',
      '셸 칸에서 exit 하면 칸이 닫힙니다. 아무 키나 누르면 이 안내가 닫힘.',
    ];
  }

  render() {
    if (this.closed || !this.lay) return;
    const t0 = Date.now();
    const { W, H } = this;
    const any = this.panes.values().next().value;
    const cell = (any ? any.term : this.scratch).buffer.active.getNullCell();
    const areaH = Math.max(1, H - 1);
    const off = this._off(), wl = off ? this.workspaces() : null;
    const empty = !vis0(this) ? this._emptyLines() : null;
    const ey = empty ? Math.max(0, Math.floor((areaH - empty.length) / 2)) : 0;
    const vis = this._visible();
    const starts = new Map(vis.map((p) => [p.id, this._startRow(p)]));
    const help = this.help ? this._helpBox() : null;
    const hw = help ? Math.min(W - 2, Math.max(...help.map(textWidth)) + 4) : 0;
    const hx = help ? Math.max(0, Math.floor((W - hw) / 2)) : 0, hy = help ? Math.max(0, Math.floor((areaH - help.length - 2) / 2)) : 0;
    let o = '';
    for (let y = 0; y < H; y++) {
      let row;
      if (y === H - 1) row = this._status();
      else if (this.historyView) row = this._historyRow(y, W);
      else if (empty && !help) {
        const i = y - ey, text = i >= 0 && i < empty.length ? empty[i] : '';
        const aw = W - off, tw = textWidth(text), pad = Math.max(0, Math.floor((aw - tw) / 2));
        row = (off ? this._sideLine(y, wl) : '') + (i === 0 ? '\x1b[0;1m' : '\x1b[0;37m') + fit(' '.repeat(pad) + text, aw) + '\x1b[0m';
      }
      else if (help && y >= hy && y < hy + help.length + 2) {
        const i = y - hy - 1;
        const text = i < 0 || i >= help.length ? '' : help[i];
        row = ' '.repeat(hx) + '\x1b[0;30;47m' + fit('  ' + text, hw) + '\x1b[0m' + ' '.repeat(Math.max(0, W - hx - hw));
      } else {
        // 한 줄을 왼쪽에서 오른쪽으로: 이 줄에 걸친 칸들을 x 순서로
        const segs = vis.map((p) => [p, this.lay.rects.get(p.id)]).filter(([, r]) => y >= r.y && y < r.y + r.h).sort((a, b) => a[1].x - b[1].x);
        row = off ? this._sideLine(y, wl) : ''; let x = off;
        for (const [p, r] of segs) {
          if (r.x > x) { row += (this.lay.sep && this.lay.sep.x === x ? '\x1b[0;90m│\x1b[0m' + ' '.repeat(r.x - x - 1) : ' '.repeat(r.x - x)); x = r.x; }
          row += y === r.y ? this._titleBar(p, r.w) : this._paneLine(p, y - r.y - 1, r.w, cell, starts.get(p.id));
          x += r.w;
        }
        if (x < W) row += ' '.repeat(W - x);
      }
      if (this.prev[y] !== row) { o += `\x1b[${y + 1};1H` + row; this.prev[y] = row; }
    }
    // 고른 칸의 커서와 키 방식
    const f = this.panes.get(this.focus), r = f && this.lay.rects.get(f.id);
    let cursor = '\x1b[?25l';
    if (f && r && !help && !this.historyView && !this.scrollMode && !f.scroll) {
      const b = f.term.buffer.active;
      const cy = b.baseY + b.cursorY - starts.get(f.id), cx = b.cursorX;
      const hiddenCur = f.term._core && f.term._core.coreService && f.term._core.coreService.isCursorHidden;
      if (cy >= 0 && cy < r.h - 1 && cx < r.w) cursor = `\x1b[${r.y + 2 + cy};${r.x + cx + 1}H` + (hiddenCur ? '' : '\x1b[?25h');
    }
    o = '\x1b[?25l' + o + cursor;
    o += this._modes(f);
    this.a.write(o);
    this.stats.frames++; this.stats.ms += Date.now() - t0;
  }

  // 바깥 터미널의 키 방식을 고른 칸에 맞춘다 (방향키 모양·붙여넣기·Win32 키 입력·kitty 키보드)
  _modes(f) {
    const want = f ? { ac: !!f.term.modes.applicationCursorKeysMode, bp: !!f.term.modes.bracketedPasteMode, w32: !!f.modes.win32, kitty: kittyFlags(f.modes) }
      : { ac: false, bp: false, w32: false, kitty: 0 };
    const was = this.outModes || {};
    let o = '';
    if (was.ac !== want.ac) o += want.ac ? '\x1b[?1h' : '\x1b[?1l';
    if (was.bp !== want.bp) o += want.bp ? '\x1b[?2004h' : '\x1b[?2004l';
    if (was.w32 !== want.w32) o += want.w32 ? '\x1b[?9001h' : '\x1b[?9001l';
    if (was.kitty !== want.kitty) o += `\x1b[=${want.kitty};1u`;
    if (this.mouse && !was.mouse) o += '\x1b[?1000h\x1b[?1002h\x1b[?1006h';   // 누름·뗌·끌기·휠을 SGR 방식으로
    want.mouse = this.mouse;
    this.outModes = want;
    return o;
  }

  close() {
    if (this.closed) return; this.closed = true;
    for (const p of this.panes.values()) { try { p.term.dispose(); } catch (_) {} }
  }
}

function vis0(m) { return m.lay && m.lay.rects.size > 0; }

module.exports = { Mux, layoutPanes, textWidth, fit, kindOf, SIDE };
