'use strict';
// agb serve 의 세션(칸) 관리. 세션 하나 = 터미널 하나 (`ak <엔진>` 지휘자, 나중엔 위임 작업자도).
// 터미널을 어떻게 만드는지는 모른다: 만들 때 startPty(file, args, opts) 를 받는다 (pty.js, 시험에서는 가짜).
//
// 세션 종류(kind): conductor(지휘자 — 맨 위 칸) | worker(작업자, parent = 지휘자 세션 id).
// 실행 종류(run, 맨 위 칸만): kit(`ak <엔진>` 키트 지휘자 — 웹·폰은 이것만) | plain(키트 없는 엔진) | shell(셸).
//   plain·shell 은 이 PC 터미널(local 열쇠)에서만 만든다 (server.js). 셸 칸 안에서 친 `ak claude` 도 작업자·상태를 쓰도록 열쇠를 같이 준다.
// 작업 공간(ws) = 프로젝트 뿌리 (workspace.js). 작업자는 부모의 ws.
//   작업자 = delegate.sh 가 쓴 runner 스크립트를 띄운 세션 (Herdr 칸 대신). 지휘자마다 "작업자 띄우기 열쇠"를 환경변수
//   AK_SERVE_SPAWN 으로 준다 — 이 열쇠로는 자기 아래 작업자 띄우기·상태 보기만 된다 (server.js /local/workers).
//   서버는 열쇠의 해시만 들고 기록에도 해시만 남긴다. 작업자에게는 열쇠를 주지 않는다 (AK_SERVE_WORKER=1).
//
// 여러 기기가 같은 세션에 붙을 수 있다:
//   - 출력은 붙은 모든 기기에 보낸다. 새로 붙은 기기에는 먼저 지금 화면 한 장(스냅숏, screen.js)을 보낸다.
//     화면 상태 준비물이 없으면 그동안의 출력(링버퍼)을 다시 보낸다.
//   - 터미널 크기는 "마지막으로 입력한 기기" 의 화면 크기를 따른다 (폰·PC 를 오가도 치는 쪽에 맞춤).
//
// 알림(subscribe): 목록·제목·작업 상태가 바뀌면 알린다 → server.js 가 이벤트 통로(/ws/events)로 보낸다.
//   작업 상태는 runner·엔진이 내는 OSC 7501(state=working|done|error|idle|blocked) 에서 읽는다.
//
// 서버를 다시 켜도 세션 유지 (store·conv 를 주면):
//   - 세션 기록(store)을 남겨, 서버가 다시 뜨면 살아 있는 지킴이에 다시 붙고(adopt), 지킴이가 없으면(재부팅) 같은 대화로 다시 연다(restore).
//   - 대화 번호(conv): 시작할 때 정할 수 있으면 정하고(prepare), 아니면 시작 뒤 엔진 기록에서 찾는다(discover).
const crypto = require('crypto');
const { startupWait } = require('./startup-state');
const { supported: chatSupported, UUID } = require('./chat');
const { parsePrompt } = require('./prompt');

const ENGINES = ['claude', 'codex', 'agy', 'copilot'];
const KINDS = ['conductor', 'worker'];
const RUNS = ['kit', 'plain', 'shell'];
const { wsKey, wsNames, norm } = require('./workspace');
const DEFAULT_BUFFER = 2 * 1024 * 1024;
const WORKER_KEEP_MS = 0;                // 0 = 자동 삭제 안 함 (직접 지우거나 부모·작업 공간 삭제 시 정리)
const MAX_WORKERS = 8;                   // 지휘자 하나 아래 동시에 도는 작업자 수
const MAX_HISTORY_PER_WS = 20;
const MAX_HISTORY_TOTAL = 100;
const MAX_HISTORY_BYTES = 256 * 1024;
const stripAnsi = (s) => String(s || '').replace(/\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g, '').replace(/\r\n?/g, '\n');
const sha = (x) => crypto.createHash('sha256').update(String(x)).digest('hex');
// 화면(웹·터미널·앱)과 서버 사이 통신 방식의 버전. 메시지 모양을 바꾸면 올린다
//   1: 1.78~1.80  2: 1.81 — 붙을 때 스냅숏(out.snap), 세션 kind·parent·agent, 이벤트 통로
// 3: info.modes(키 방식), size.take(배치를 바꾼 창이 크기를 가져감)
// 4: info.run(kit|plain|shell)·ws·wsName, /local/sessions 의 run·reuse(→ existing)
// 5: info.terms(이 PC 터미널 창 수 — 한 작업 공간 = 창 하나), 작업 공간 화면(agb)
const PROTOCOL = 5;
const { trackModes, newModes } = require('./keys');

class Ring {   // 최근 출력만 남기는 글 버퍼 (글자 수 기준)
  constructor(max) { this.max = max; this.parts = []; this.size = 0; }
  push(s) {
    this.parts.push(s); this.size += s.length;
    while (this.size > this.max && this.parts.length > 1) this.size -= this.parts.shift().length;
    if (this.size > this.max) { const p = this.parts[0]; this.parts[0] = p.slice(p.length - this.max); this.size = this.parts[0].length; }
  }
  text() { return this.parts.join(''); }
}

// 창 제목(OSC 0/2) — 세션 목록에 보여 준다. 작업 상태(OSC 7501, Herdr 와 같은 형식)
const TITLE_RE = /\x1b\][02];([^\x07\x1b]*)(?:\x07|\x1b\\)/g;
const AGENT_RE = /\x1b\]7501;([^\x07\x1b]*)(?:\x07|\x1b\\)/g;
const STATES = ['working', 'blocked', 'done', 'error', 'idle'];

class Sessions {
  // opts: startPty, command(engine, args) → {file, args}, env(base) → 환경, bufferChars, onChange()
  //       screen(cols, rows) → 화면 상태 (screen.js, 없으면 링버퍼)
  //       store { save(meta), remove(id), list() }, conv { prepare, resumeArgs, discover(engine, cwd, since) }, forget(id) (지킴이 기록 지우기),
  //       discoverAfter [ms...] (대화 번호를 찾아볼 때), log(m)
  constructor(opts) {
    this.startPty = opts.startPty;
    this.screen = opts.screen || null;
    this.store = opts.store || null;
    this.conv = opts.conv || null;
    this.forget = opts.forget || (() => {});
    this.log = opts.log || (() => {});
    this.discoverAfter = opts.discoverAfter || [15e3, 45e3, 120e3, 300e3, 600e3];
    this.command = opts.command;   // (engine, args, run) → {file, args}
    this.workspace = opts.workspace || ((cwd) => norm(cwd));
    this.workerCommand = opts.workerCommand || ((runner) => ({ file: 'bash', args: [runner] }));
    this.workerKeepMs = opts.workerKeepMs || WORKER_KEEP_MS;
    this.env = opts.env || ((e) => e);
    this.bufferChars = opts.bufferChars || DEFAULT_BUFFER;
    this.onChange = opts.onChange || (() => {});
    this.listeners = new Set();
    this.map = new Map();
    this.workerHistory = [];
    this._diskRuns = new Map();
  }

  // 바뀜 알림 받기 → 그만 받기 함수
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _changed(suppressPushFor = null) {
    try { this.onChange(); } catch (_) {}
    for (const fn of this.listeners) { try { fn(suppressPushFor); } catch (_) {} }
  }

  list() {
    const names = wsNames([...this.map.values()].map((s) => s.ws));
    return [...this.map.values()].map((s) => ({ ...this.info(s), wsName: names.get(s.ws) || s.wsName }));
  }
  get(id) { return this.map.get(id); }
  info(s) {
    return { id: s.id, engine: s.engine, kind: s.kind, run: s.run, ws: s.ws, wsName: s.wsName, parent: s.parent, cwd: s.cwd, title: s.title, agent: this._agent(s),
      status: s.status, exitCode: s.exitCode, from: s.from,
      startedAt: s.startedAt, clients: s.clients.size, terms: [...s.clients.values()].filter((c) => c.client.local).length, cols: s.cols, rows: s.rows, restored: !!s.restored, modes: s.modes };
  }

  // args: 엔진 뒤에 붙일 인자 (터미널에서 친 ak claude --resume 등), baseEnv: 터미널 창의 환경 (없으면 agb serve 의 환경)
  // from: 'web' | 'terminal' | 'delegate', kind: 'conductor' | 'worker' (worker 는 parent·runner 필요, engine 은 표시용 이름)
  // run: kit | plain | shell (맨 위 칸). reuse: 같은 폴더·같은 실행 종류·엔진·인자로 돌고 있는 칸이 있으면 새로 만들지 않고 그것을 돌려준다 (existing: true)
  // 키트 지휘자(kind === 'conductor', run === 'kit')는 작업 공간당 실행 중인 칸 1개로 제한한다 (reuse 면 기존 칸 반환, 아니면 409).
  create({ engine, cwd, cols, rows, args = [], baseEnv = null, from = 'web', kind = 'conductor', parent = null, runner = null, title = '', run = 'kit', reuse = false }) {
    if (kind !== 'worker' && !RUNS.includes(run)) throw Object.assign(new Error(`모르는 실행 종류: ${run}`), { status: 400 });
    if (kind === 'worker') run = 'kit';
    if (run === 'shell') { engine = 'shell'; args = Array.isArray(args) ? args : []; }
    if (kind === 'worker') {
      if (!/^[a-z][a-z0-9-]{0,19}$/.test(String(engine))) throw Object.assign(new Error(`엔진 이름이 올바르지 않습니다: ${engine}`), { status: 400 });
      if (typeof runner !== 'string' || !runner || runner.length > 1000) throw Object.assign(new Error('runner 가 필요합니다'), { status: 400 });
      const p = this.map.get(parent);
      if (p && [...this.map.values()].filter((x) => x.parent === parent && x.status === 'running').length >= MAX_WORKERS) throw Object.assign(new Error(`작업자는 지휘자 하나에 ${MAX_WORKERS}개까지`), { status: 429 });
    } else if (run !== 'shell' && !ENGINES.includes(engine)) throw Object.assign(new Error(`모르는 엔진: ${engine}`), { status: 400 });
    if (!Array.isArray(args) || args.some((a) => typeof a !== 'string') || args.length > 64) throw Object.assign(new Error('인자가 올바르지 않습니다'), { status: 400 });
    if (baseEnv !== null && (typeof baseEnv !== 'object' || Object.values(baseEnv).some((v) => typeof v !== 'string'))) throw Object.assign(new Error('환경이 올바르지 않습니다'), { status: 400 });
    if (!KINDS.includes(kind)) throw Object.assign(new Error(`모르는 세션 종류: ${kind}`), { status: 400 });
    if (kind === 'worker' && !this.map.has(parent)) throw Object.assign(new Error('작업자의 지휘자 세션이 없습니다'), { status: 404 });
    if (kind !== 'worker') parent = null;
    if (kind !== 'worker' && run === 'kit') {
      let ws; try { ws = this.workspace(cwd); } catch (_) { ws = norm(cwd); }
      const sameKit = this._runningKitInWorkspace(ws);
      if (sameKit) {
        if (reuse) return { ...this.info(sameKit), existing: true };
        throw Object.assign(
          new Error(`이 작업 공간에 이미 키트 지휘자(${sameKit.engine})가 실행 중입니다. 기존 지휘자 칸을 사용하거나 끝낸 뒤 다시 열어 주세요.`),
          { status: 409, existing: this.info(sameKit) }
        );
      }
    }
    if (reuse && kind !== 'worker' && run !== 'shell') {
      const k = wsKey(cwd), a = JSON.stringify(args);
      const same = [...this.map.values()].find((x) => x.kind !== 'worker' && x.status === 'running' && x.run === run && x.engine === engine
        && wsKey(x.cwd) === k && JSON.stringify(x.userArgs || []) === a);
      if (same) return { ...this.info(same), existing: true };
    }
    const userArgs = args.slice();
    let convId = null;
    if (this.conv && kind === 'conductor' && run !== 'shell') ({ args, convId } = this.conv.prepare(engine, args));
    const s = this._new({ id: crypto.randomBytes(6).toString('hex'), engine, cwd, args, baseEnv, from, convId, cols, rows, kind, parent, runner: kind === 'worker' ? runner : null, run, userArgs });
    if (title) s.title = String(title).slice(0, 120);
    this._start(s);
    return this.info(s);
  }

  _runningKitInWorkspace(ws, excludeId = null) {
    const k = wsKey(ws);
    return [...this.map.values()].find((x) => x.id !== excludeId && x.kind !== 'worker' && x.run === 'kit' && x.status === 'running' && wsKey(x.ws) === k) || null;
  }

  _new({ id, engine, cwd, args, baseEnv = null, from, convId = null, chatBound = false, cols, rows, restored = false, kind = 'conductor', parent = null, runner = null, capHash = null, run = 'kit', userArgs = null }) {
    kind = KINDS.includes(kind) ? kind : 'conductor';
    const p = kind === 'worker' && parent ? this.map.get(parent) : null;
    let ws; try { ws = p ? p.ws : this.workspace(cwd); } catch (_) { ws = norm(cwd); }
    const s = { id, engine, cwd, args, baseEnv, from, convId, chatBound, restored, kind, parent: parent || null, runner, capHash,
      run: RUNS.includes(run) ? run : 'kit', userArgs: userArgs || args || [], ws, wsName: require('path').posix.basename(ws) || ws,
      title: '', agent: null, osc: '', modes: newModes(), status: 'starting', exitCode: null,
      startupScan: true, screenWait: null, screenTimer: null, screenRevision: 0, screenFromAdopt: false,
      promptEpoch: 0, promptInput: 0, promptPending: null,
      startedAt: Date.now(), clients: new Map(), driver: null, cols: cols || 100, rows: rows || 30, pty: null, buf: null, scr: null, timers: [] };
    this._fresh(s);
    this.map.set(s.id, s);
    return s;
  }

  // 화면 기록을 새로 (세션 시작·다시 시작)
  _fresh(s) {
    this._clearStartupScan(s);
    s.startupScan = true;
    s.promptEpoch++; s.promptInput++; s.promptPending = null;
    if (s.scr) s.scr.dispose();
    s.scr = null; s.buf = null;
    if (this.screen) { try { s.scr = this.screen(s.cols, s.rows); } catch (e) { this.log(`화면 상태를 만들지 못함: ${e.message}`); } }
    if (!s.scr) s.buf = new Ring(this.bufferChars);
  }
  _push(s, d) { s.promptEpoch++; if (s.scr) s.scr.write(d); else s.buf.push(d); }

  _save(s) {
    if (!this.store) return;
    try { this.store.save({ id: s.id, engine: s.engine, kind: s.kind, run: s.run, userArgs: s.userArgs, parent: s.parent, runner: s.runner, capHash: s.capHash, cwd: s.cwd, args: s.args, from: s.from, convId: s.convId, chatBound: s.chatBound, agent: s.agent, startedAt: s.startedAt, cols: s.cols, rows: s.rows }); }
    catch (e) { this.log(`세션 기록 실패: ${e.message}`); }
  }
  _drop(s) {
    this._clearStartupScan(s);
    for (const t of s.timers) clearTimeout(t); s.timers = [];
    if (this.store) { try { this.store.remove(s.id); } catch (_) {} }
    this.forget(s.id);
  }

  // 대화 번호를 모르면 시작 뒤 몇 번 엔진 기록에서 찾아본다
  _discover(s) {
    if (!this.conv || s.convId || s.kind !== 'conductor' || s.run === 'shell') return;
    const since = s.startedAt;
    for (const ms of this.discoverAfter) {
      s.timers.push(setTimeout(() => {
        if (s.convId || s.status !== 'running' || !this.map.has(s.id)) return;
        let id = null;
        const others = [...this.map.values()].filter((x) => x !== s && x.kind === 'conductor' && x.engine === s.engine && x.status === 'running');
        // Codex 같은 폴더의 대화가 둘 이상 동시에 시작되면 화면 연결은 실제 훅의 대화 번호를 기다린다.
        if (s.engine === 'codex' && others.some((x) => !x.convId && wsKey(x.cwd) === wsKey(s.cwd))) return;
        try { id = this.conv.discover(s.engine, s.cwd, since, undefined, { exclude: others.map((x) => x.convId), unique: s.engine === 'codex' }); } catch (_) {}
        if (id) { s.convId = id; this._save(s); this._changed(); this.log(`대화 번호 찾음: ${s.engine} ${s.id} → ${id}`); }
      }, ms));
    }
  }

  // 서버가 다시 떴을 때: 살아 있는 지킴이에 다시 붙는다. meta: store 기록, got: { handle, buffer }
  adopt(meta, got) {
    const s = this._new(meta);
    s.startedAt = meta.startedAt || Date.now();
    if (meta.agent && typeof meta.agent === 'object' && STATES.includes(meta.agent.state)) s.agent = { ...meta.agent };
    if (got.buffer) { this._push(s, got.buffer); this._scan(s, got.buffer); }
    s.status = 'running';
    this._wire(s, got.handle);
    s.screenFromAdopt = s.startupScan;   // 지난 화면에서 되살린 상태는 새 휴대폰 알림을 보내지 않는다
    this._scheduleStartupScan(s);
    this._discover(s);
    this._changed();
    return this.info(s);
  }

  // 지킴이가 없을 때(재부팅·지킴이가 죽음): 같은 대화로 다시 연다
  restore(meta) {
    const args = this.conv ? this.conv.resumeArgs(meta.engine, meta.convId, meta.args || [], meta.cwd) : (meta.args || []);
    const s = this._new({ ...meta, args, restored: true });
    this._start(s);
    const note = `\r\n[agb serve] 서버가 다시 떠서 ${meta.convId ? '지난 대화를' : '가장 최근 대화를'} 이어 엽니다 (${meta.engine}${meta.convId ? ' ' + meta.convId : ''})\r\n`;
    this._push(s, note); this._send(s, { t: 'out', d: note });
    return this.info(s);
  }

  _start(s) {
    let file, args;
    try { ({ file, args } = s.runner ? this.workerCommand(s.runner) : this.command(s.engine, s.args, s.run)); }
    catch (e) { file = null; args = e; }
    this._fresh(s);
    s.status = 'running'; s.exitCode = null; s.startedAt = Date.now(); s.agent = null; s.osc = ''; s.modes = newModes();
    s.chatBound = false; s.chatSentAt = 0;
    const env = this.env({ ...(s.baseEnv || process.env), AK_SERVE_SESSION: s.id });
    delete env.AK_SERVE_SPAWN; delete env.AK_SERVE_WORKER;
    if (s.kind === 'worker') env.AK_SERVE_WORKER = '1';
    else {
      const cap = crypto.randomBytes(24).toString('base64url'); s.capHash = sha(cap); env.AK_SERVE_SPAWN = cap;
      // agy 는 터미널이 답할 때만 작업 상태(OSC 7501)를 낸다 → 이 칸은 읽을 줄 아니 켜 둔다 (셸 칸에서 친 agy 도). 사용자가 정했으면 그대로
      if (!('AGY_CLI_OSC7501' in env)) env.AGY_CLI_OSC7501 = 'on';
    }
    let pty;
    try {
      if (!file) throw args;
      pty = this.startPty(file, args, { id: s.id, cwd: s.cwd, env, cols: s.cols, rows: s.rows });
    } catch (e) {
      s.status = 'exited'; s.exitCode = -1;
      const msg = `\r\n[agb serve] 시작하지 못했습니다: ${e.message}\r\n`;
      this._push(s, msg); this._send(s, { t: 'out', d: msg }); this._send(s, { t: 'exit', code: -1 });
      this._changed(); return;
    }
    this._wire(s, pty);
    this._save(s);
    this._discover(s);
    this._changed();
  }

  // 출력에서 창 제목·작업 상태를 읽는다 → 바뀌었으면 true. 조각 끝에 걸친 OSC 는 다음 조각과 이어 본다
  _scan(s, d) {
    let text = s.osc + d; s.osc = '';
    const open = text.lastIndexOf('\x1b]');
    if (open >= 0 && !/\x07|\x1b\\/.test(text.slice(open))) {
      if (text.length - open < 4096) s.osc = text.slice(open);
      text = text.slice(0, open);
    } else if (text.endsWith('\x1b')) {
      s.osc = '\x1b'; text = text.slice(0, -1);
    }
    const title = s.title, agent = JSON.stringify(this._agent(s)), previousApp = s.agent && s.agent.app;
    let m;
    // Windows ConPTY 가 시작할 때 보내는 실행 파일 경로 제목(C:\…\bash.exe)은 무시 (작업자에게 준 제목을 덮지 않게)
    TITLE_RE.lastIndex = 0; while ((m = TITLE_RE.exec(text))) if (!/^[A-Za-z]:\\.*\.exe$/i.test(m[1])) s.title = m[1].slice(0, 120);
    AGENT_RE.lastIndex = 0;
    let app = previousApp;
    while ((m = AGENT_RE.exec(text))) {
      s.agent = parseAgent(m[1], s.agent);
      this._nativeStateChanged(s, app);
      app = s.agent && s.agent.app;
    }
    trackModes(s.modes, d);   // 키 방식은 알림 대상이 아니다 (붙을 때 info 로 알려 줌)
    return s.title !== title || JSON.stringify(this._agent(s)) !== agent;
  }

  // 화면에서 보충한 상태와 엔진 자체의 상태는 따로 기억한다. 엔진의 실제 작업·질문 신호가 우선이다.
  _agent(s) {
    return s.screenWait && (!s.agent || (s.agent.state === 'idle' && s.agent.app === s.screenWait.app)) ? s.screenWait : s.agent;
  }

  _clearStartupScan(s) {
    clearTimeout(s.screenTimer); s.screenTimer = null;
    s.screenRevision++;
    s.startupScan = false; s.screenWait = null; s.screenFromAdopt = false;
  }

  _nativeStateChanged(s, previousApp) {
    if (s.agent?.state !== 'blocked') s.promptPending = null;
    if (s.run === 'shell' && previousApp !== (s.agent && s.agent.app)) {
      this._clearStartupScan(s); s.startupScan = true;
    }
    if (s.agent && ['working', 'done', 'error'].includes(s.agent.state)) this._clearStartupScan(s);
    if (s.agent && s.agent.state === 'blocked') s.screenWait = null;
  }

  _scheduleStartupScan(s) {
    if (s.kind !== 'conductor' || !s.startupScan || !s.scr?.visibleLines || s.status !== 'running') return;
    const app = s.run === 'shell' ? s.agent?.app : s.engine;
    if (app !== 'codex' && app !== 'copilot') return;
    clearTimeout(s.screenTimer);
    const revision = ++s.screenRevision, scr = s.scr;
    s.screenTimer = setTimeout(() => {
      s.screenTimer = null;
      scr.visibleLines((lines) => {
        if (s.screenRevision !== revision || s.scr !== scr || !s.startupScan || s.status !== 'running') return;
        const previous = this._agent(s);
        const suppressPushFor = s.screenFromAdopt ? s.id : null;
        s.screenFromAdopt = false;
        const msg = !s.agent || (s.agent.state === 'idle' && s.agent.app === app) ? startupWait(app, lines) : '';
        if (msg) {
          const from = s.agent?.from || (s.run === 'shell' ? undefined : s.run);
          if (s.screenWait?.msg !== msg || s.screenWait?.app !== app || s.screenWait?.from !== from) {
            s.screenWait = { state: 'blocked', app, msg, at: Date.now(), ...(from ? { from } : {}) };
          }
        } else s.screenWait = null;
        if (JSON.stringify(this._agent(s)) !== JSON.stringify(previous)) this._changed(suppressPushFor);
      });
    }, 150);
    s.screenTimer.unref();
  }

  _wire(s, pty) {
    s.pty = pty;
    pty.onData((d) => {
      if (s.pty !== pty || s.status !== 'running') return;
      d = String(d);
      const changed = this._scan(s, d);
      this._push(s, d);
      this._scheduleStartupScan(s);
      this._send(s, { t: 'out', d });
      if (changed) this._changed();
    });
    pty.onExit(({ exitCode }) => {
      if (s.pty !== pty) return;
      s.status = 'exited'; s.exitCode = exitCode == null ? null : exitCode; s.endedAt = Date.now();
      this._drop(s);   // 끝난 세션은 서버를 다시 켜도 되살리지 않는다
      // workerKeepMs > 0 이 지정된 경우에만 일정 시간 뒤 목록에서 정리한다 (기본 0 = 수동 또는 부모 삭제 시 정리)
      if (s.kind === 'worker' && this.workerKeepMs > 0) s.timers.push(setTimeout(() => { if (this.map.get(s.id) === s && s.status === 'exited') this.remove(s.id); }, this.workerKeepMs));
      const msg = `\r\n[agb serve] 끝남 (종료코드 ${s.exitCode})\r\n`;
      this._push(s, msg); this._send(s, { t: 'out', d: msg }); this._send(s, { t: 'exit', code: s.exitCode });
      this._changed();
    });
  }

  restart(id) {
    const s = this._need(id);
    if (s.status === 'running') throw Object.assign(new Error('아직 실행 중입니다'), { status: 409 });
    if (s.kind === 'worker') throw Object.assign(new Error('작업자는 다시 시작할 수 없습니다 (지휘자가 다시 위임합니다)'), { status: 400 });
    if (s.run === 'kit') {
      const sameKit = this._runningKitInWorkspace(s.ws, s.id);
      if (sameKit) {
        throw Object.assign(
          new Error(`이 작업 공간에 이미 키트 지휘자(${sameKit.engine})가 실행 중입니다. 기존 지휘자 칸을 사용하거나 끝낸 뒤 다시 시작해 주세요.`),
          { status: 409, existing: this.info(sameKit) }
        );
      }
    }
    // Codex·Antigravity의 새 실행은 이전 대화의 번호로 계속 표시하지 않는다. 명시적으로 이어 연 경우만 유지한다.
    if (this.conv && (s.engine === 'codex' || s.engine === 'agy')) s.convId = this.conv.prepare(s.engine, s.args).convId;
    this._send(s, { t: 'reset' });
    this._start(s);
    return this.info(s);
  }

  kill(id) { const s = this._need(id); if (s.pty) s.pty.kill(); return this.info(s); }

  remove(id) {
    const s = this._need(id);
    if (s.kind === 'worker') this._archiveWorker(s);
    if (s.pty && s.status === 'running') s.pty.kill();
    s.pty = null;
    this._drop(s);
    for (const c of s.clients.values()) c.client.close && c.client.close();
    if (s.scr) { s.scr.dispose(); s.scr = null; }
    this.map.delete(id);
    // 지휘자를 지우면 끝난 작업자도 같이 (돌고 있는 작업자는 그대로 — 목록 맨 위로)
    for (const w of [...this.map.values()]) if (w.parent === id && w.status === 'exited') this.remove(w.id);
    // 이 작업 공간에 살아 있는 지휘자/셸이 모두 사라졌으면 남아 있는 끝난 작업자도 함께 정리한다.
    if (s.kind !== 'worker') {
      const k = wsKey(s.ws);
      const hasConductor = [...this.map.values()].some((x) => x.kind !== 'worker' && wsKey(x.ws) === k);
      if (!hasConductor) {
        for (const w of [...this.map.values()]) if (w.kind === 'worker' && w.status === 'exited' && wsKey(w.ws) === k) this.remove(w.id);
      }
    }
    this._changed();
  }

  _archiveWorker(s) {
    let raw = '';
    try { raw = s.scr?.plainText ? s.scr.plainText() : (s.buf ? s.buf.text() : ''); } catch (_) {}
    const text = stripAnsi(raw).slice(-MAX_HISTORY_BYTES).trim();
    const entry = {
      id: `mem:${s.id}`,
      ws: s.ws, wsName: s.wsName, engine: s.engine,
      title: s.title || s.engine,
      exitCode: s.exitCode,
      startedAt: s.startedAt, endedAt: s.endedAt || Date.now(), closedAt: Date.now(),
      source: 'memory', text,
    };
    this.workerHistory = [entry, ...this.workerHistory.filter((x) => x.id !== entry.id)];
    // 작업 공간별 상한 및 전체 상한 유지
    const counts = new Map();
    this.workerHistory = this.workerHistory.filter((x) => {
      const k = wsKey(x.ws), n = (counts.get(k) || 0) + 1;
      counts.set(k, n);
      return n <= MAX_HISTORY_PER_WS;
    }).slice(0, MAX_HISTORY_TOTAL);
  }

  _scanDiskRuns(wsPaths) {
    const fs = require('fs'), path = require('path');
    const out = [];
    const seenWs = new Set();
    for (const rawWs of wsPaths || []) {
      if (!rawWs || typeof rawWs !== 'string') continue;
      const key = wsKey(rawWs);
      if (seenWs.has(key)) continue;
      seenWs.add(key);
      const runsDir = path.join(rawWs, '.agents', 'runs');
      let names;
      try { names = fs.readdirSync(runsDir); } catch (_) { continue; }
      // 같은 실행(<base>.out.md.*) 중 .screen > .log > .out.md 순으로 대표 파일 선택
      const groups = new Map();
      for (const n of names) {
        const m = n.match(/^(.+?)\.out\.md(\.screen|\.log)?$/);
        if (!m) continue;
        const base = m[1], ext = m[2] || '';
        const prio = ext === '.screen' ? 3 : ext === '.log' ? 2 : 1;
        const cur = groups.get(base);
        if (!cur || prio > cur.prio) groups.set(base, { base, file: path.join(runsDir, n), prio });
      }
      const wsName = path.basename(rawWs) || rawWs;
      const items = [];
      for (const g of groups.values()) {
        try {
          const st = fs.statSync(g.file);
          if (!st.isFile() || st.size === 0) continue;
          const id = 'run:' + sha(`${key}:${g.base}`).slice(0, 12);
          const item = {
            id, ws: rawWs, wsName, engine: 'worker',
            title: g.base, exitCode: null,
            startedAt: st.birthtimeMs || st.mtimeMs, endedAt: st.mtimeMs, closedAt: st.mtimeMs,
            source: 'disk',
          };
          this._diskRuns.set(id, { ...item, file: g.file });
          items.push(item);
        } catch (_) {}
      }
      items.sort((a, b) => b.endedAt - a.endedAt);
      out.push(...items.slice(0, MAX_HISTORY_PER_WS));
    }
    return out;
  }

  listWorkerHistory({ wsPaths = [], ws = null } = {}) {
    const allWs = [...wsPaths, ...[...this.map.values()].map((s) => s.ws), ...this.workerHistory.map((h) => h.ws)];
    const disk = this._scanDiskRuns(allWs);
    const mem = this.workerHistory.map(({ text, ...meta }) => meta);
    const merged = [...mem, ...disk].sort((a, b) => (b.closedAt || b.endedAt || 0) - (a.closedAt || a.endedAt || 0));
    if (!ws) return merged.slice(0, MAX_HISTORY_TOTAL);
    const target = wsKey(ws);
    return merged.filter((x) => wsKey(x.ws) === target).slice(0, MAX_HISTORY_PER_WS);
  }

  readWorkerHistory(id) {
    if (typeof id !== 'string') return null;
    const mem = this.workerHistory.find((x) => x.id === id);
    if (mem) return { ...mem };
    const disk = this._diskRuns.get(id);
    if (!disk) return null;
    const fs = require('fs');
    try {
      const st = fs.statSync(disk.file);
      if (!st.isFile()) return null;
      const start = Math.max(0, st.size - MAX_HISTORY_BYTES);
      const fd = fs.openSync(disk.file, 'r');
      let text = '';
      try {
        const buf = Buffer.alloc(st.size - start);
        const len = fs.readSync(fd, buf, 0, buf.length, start);
        text = stripAnsi(buf.subarray(0, len).toString('utf8')).trim();
      } finally { fs.closeSync(fd); }
      const { file, ...meta } = disk;
      return { ...meta, text, truncated: start > 0 };
    } catch (_) { return null; }
  }

  deleteWorkerHistory(id) {
    if (typeof id !== 'string') return false;
    if (id.startsWith('mem:')) {
      const before = this.workerHistory.length;
      this.workerHistory = this.workerHistory.filter((x) => x.id !== id);
      return this.workerHistory.length !== before;
    }
    if (id.startsWith('run:')) {
      const disk = this._diskRuns.get(id);
      if (!disk || !disk.ws || !disk.title || /[\\/]/.test(disk.title) || disk.title === '.' || disk.title === '..') return false;
      const fs = require('fs'), path = require('path');
      const runsDir = path.join(disk.ws, '.agents', 'runs');
      let removed = false;
      for (const suffix of ['.out.md.screen', '.out.md.log', '.out.md', '.out.md.run.sh']) {
        const f = path.join(runsDir, disk.title + suffix);
        try { fs.unlinkSync(f); removed = true; } catch (_) {}
      }
      this._diskRuns.delete(id);
      return removed;
    }
    return false;
  }

  // 지휘자 자기 작업 상태 (엔진 훅 → serve-state.js → /local/self/state). 화면 표시용 — 입력과는 상관없다
  // from: kit | plain (키트 지휘자·키트 없는 엔진), app: 알린 엔진 — 셸 칸에서 띄운 claude 를 칸 제목에 보이려고. 모르는 값은 버린다
  setAgent(id, state, msg = '', { from, app } = {}) {
    const s = this._need(id);
    const prev = JSON.stringify(this._agent(s)), previousApp = s.agent && s.agent.app;
    const a = { state, app: ENGINES.includes(app) ? app : s.engine, msg: String(msg || '').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 200), at: Date.now() };
    if (from === 'kit' || from === 'plain') a.from = from;
    if (state === 'clear') s.agent = null;
    else if (STATES.includes(state)) s.agent = a;
    else throw Object.assign(new Error(`모르는 상태: ${state}`), { status: 400 });
    this._nativeStateChanged(s, previousApp);
    this._scheduleStartupScan(s);
    if (JSON.stringify(this._agent(s)) !== prev) { this._save(s); this._changed(); }
    return s.agent;
  }

  // 엔진 시작 훅이 알리는 자기 대화 번호. 파일 경로나 다른 칸은 지정할 수 없다.
  bindConversation(id, app, convId) {
    const s = this._need(id);
    if (!chatSupported(s) || app !== s.engine || typeof convId !== 'string' || !UUID.test(convId)) return false;
    const duplicate = [...this.map.values()].some((x) => x !== s && x.engine === app && x.convId === convId && x.status === 'running');
    const next = duplicate ? null : convId;
    if (s.convId !== next || s.chatBound !== !duplicate) { s.convId = next; s.chatBound = !duplicate; this._save(s); this._changed(); }
    return !duplicate;
  }

  chatInput(id, text) {
    const s = this._need(id), state = this._agent(s)?.state;
    if (!chatSupported(s) || s.status !== 'running' || !s.pty || (state && !['idle', 'done'].includes(state))) {
      throw Object.assign(new Error('지금은 터미널에서 확인해 주세요.'), { status: 409 });
    }
    if (s.convId && [...this.map.values()].some((x) => x !== s && x.engine === s.engine && x.convId === s.convId && x.status === 'running')) {
      throw Object.assign(new Error('같은 대화가 여러 칸에서 열려 있습니다.'), { status: 409 });
    }
    if (typeof text !== 'string' || !text.trim() || text.length > 16000 || /[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f]/.test(text)) {
      throw Object.assign(new Error('입력할 글을 확인해 주세요.'), { status: 400 });
    }
    const body = text.replace(/\r\n?/g, '\n');
    const paste = s.scr?.bracketedPaste?.();
    if (/[\n\t]/.test(body) && !paste) throw Object.assign(new Error('여러 줄이나 탭은 터미널에서 입력해 주세요.'), { status: 409 });
    if (s.chatSentAt && Date.now() - s.chatSentAt < 2000) throw Object.assign(new Error('앞선 입력이 처리되기를 기다려 주세요.'), { status: 409 });
    s.promptInput++; s.promptPending = null;
    s.pty.write((paste ? `\x1b[200~${body.replace(/\n/g, '\r')}\x1b[201~` : body) + '\r');
    s.chatSentAt = Date.now();
  }

  async readPrompt(id) {
    const s = this._need(id);
    if (!chatSupported(s) || s.status !== 'running' || !s.pty || s.agent?.state !== 'blocked' || (s.agent.app && s.agent.app !== s.engine) || !s.scr?.visibleLines) return null;
    const scr = s.scr, epoch = s.promptEpoch, input = s.promptInput, agent = s.agent;
    const lines = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 1000);
      scr.visibleLines((value) => { clearTimeout(timer); resolve(value); });
    });
    // 화면을 읽는 동안 다른 기기 입력·재실행·출력·상태 변화가 있으면 다시 읽는다.
    if (this.map.get(id) !== s || s.scr !== scr || s.promptEpoch !== epoch || s.promptInput !== input || s.agent !== agent || s.status !== 'running') return null;
    const card = parsePrompt(s.engine, lines);
    if (!card) return null;
    const fingerprint = sha(JSON.stringify(card));
    const pending = s.promptPending === fingerprint;
    const revision = sha(JSON.stringify([s.id, s.startedAt, input, agent.at, lines]));
    return { ...card, revision, pending };
  }

  async answerPrompt(id, { revision, option, action, text }) {
    const s = this._need(id), input = s.promptInput, epoch = s.promptEpoch, agent = s.agent;
    const card = await this.readPrompt(id);
    if (!card || card.revision !== revision || card.pending || this.map.get(id) !== s || s.promptInput !== input || s.promptEpoch !== epoch || s.agent !== agent || s.status !== 'running') throw Object.assign(new Error('질문 화면이 바뀌었습니다. 새로 확인해 주세요.'), { status: 409 });
    let keys;
    const cursor = s.scr?.applicationCursorKeys?.() ? '\x1bO' : '\x1b[';
    const move = (delta) => delta ? (cursor + (delta > 0 ? 'B' : 'A')).repeat(Math.abs(delta)) : '';
    if (card.multi) {
      if (action === 'toggle' && Number.isInteger(option)) {
        const target = card.options.find((o) => o.number === option);
        if (!target || target.freeText) throw Object.assign(new Error('터미널에서 직접 입력해 주세요.'), { status: 400 });
        keys = move(option - card.selected) + ' ';
      } else if (action === 'confirm' && (option === undefined || option === card.options.length + 1)) {
        keys = move((card.options.length + 1) - card.selected) + '\r';
      } else if (action === 'cancel' && option === undefined) keys = '\x1b';
      else throw Object.assign(new Error('선택할 답변을 확인해 주세요.'), { status: 400 });
    } else if (action === 'select' && Number.isInteger(option) && card.options.some((o) => o.number === option)) {
      const delta = option - card.selected;
      if (!delta) return;
      keys = move(delta);
    } else if (action === 'confirm' && option === card.selected) {
      const cur = card.options.find((o) => o.number === option);
      if (cur?.freeText) {
        if (typeof text !== 'string' || !text.trim() || text.length > 4000 || /[\x00-\x1f\x7f]/.test(text)) {
          throw Object.assign(new Error('직접 입력할 답변을 적어 주세요.'), { status: 400 });
        }
        keys = text.trim() + '\r';
      } else {
        keys = '\r';
      }
    } else if (action === 'cancel' && option === undefined) keys = '\x1b';
    else throw Object.assign(new Error('선택할 답변을 확인해 주세요.'), { status: 400 });
    // 같은 화면에 두 번 Enter를 보내지 않는다. 실제 선택 표시가 바뀌거나 터미널 입력이 있어야 다음 입력을 받는다.
    s.promptInput++;
    const fpObj = card.multi
      ? { type: card.type, multi: true, detail: card.detail, options: card.options, selected: card.selected, footer: card.footer }
      : { type: card.type, detail: card.detail, options: card.options, selected: card.selected, footer: card.footer };
    s.promptPending = sha(JSON.stringify(fpObj));
    s.pty.write(keys);
  }

  // 작업자 띄우기 열쇠 → 그 열쇠를 받은 지휘자 세션 (실행 중일 때만)
  byCap(cap) {
    if (typeof cap !== 'string' || cap.length < 20 || cap.length > 200) return null;
    const h = sha(cap);
    for (const s of this.map.values()) if (s.kind === 'conductor' && s.capHash && s.status === 'running' && crypto.timingSafeEqual(Buffer.from(s.capHash), Buffer.from(h))) return s;
    return null;
  }

  // client: { id, send(obj), close(), local? } — local = 이 PC 터미널 창 (info.terms 로 셈: agb attach 는 창이 없는 세션에만 붙는다)
  // 붙으면: info → 지금 화면(out, snap:true) → 그 뒤 출력. 스냅숏을 만드는 동안 온 메시지는 이 기기 몫으로 모았다가 뒤에 보낸다
  attach(id, client, cols, rows) {
    const s = this._need(id);
    const entry = { client, cols: cols || 0, rows: rows || 0, at: Date.now(), queue: null };
    s.clients.set(client.id, entry);
    client.send({ t: 'info', session: this.info(s), protocol: PROTOCOL });
    if (s.scr) {
      entry.queue = [];
      s.scr.snapshot((snap) => {
        if (s.clients.get(client.id) !== entry) return;
        const q = entry.queue; entry.queue = null;
        if (snap) client.send({ t: 'out', d: snap, snap: true });
        for (const m of q) client.send(m);
      });
    } else {
      const past = s.buf.text();
      if (past) client.send({ t: 'out', d: past });
    }
    if (s.status === 'exited') this._to(entry, { t: 'exit', code: s.exitCode });
    if (!s.driver) this._drive(s, client.id);
    this._changed();
  }

  detach(id, clientId) {
    const s = this.map.get(id); if (!s) return;
    s.clients.delete(clientId);
    if (s.driver === clientId) {
      s.driver = null;
      const rest = [...s.clients.entries()].sort((a, b) => b[1].at - a[1].at);
      if (rest.length) this._drive(s, rest[0][0]);
    }
    this._changed();
  }

  input(id, clientId, data) {
    const s = this._need(id);
    if (s.status !== 'running' || !s.pty) return;
    if (/[\r\n]/.test(String(data))) s.screenFromAdopt = false;
    // 첫 작업을 시키고 나면 화면 문구만으로 시작 질문을 감지하지 않는다.
    if (s.startupScan && !s.screenWait && /[\r\n]/.test(String(data))) this._clearStartupScan(s);
    if (s.driver !== clientId) this._drive(s, clientId);
    s.promptInput++; s.promptPending = null;
    s.pty.write(String(data));
  }

  // take: 칸 나누기 화면이 배치를 바꿨을 때 — 입력하지 않아도 이 창 크기로 (작업자 칸은 보기만 하므로)
  size(id, clientId, cols, rows, take = false) {
    const s = this._need(id);
    const c = s.clients.get(clientId); if (!c) return;
    c.cols = clamp(cols, 10, 500); c.rows = clamp(rows, 4, 300);
    if (!s.driver || take) s.driver = clientId;
    if (s.driver === clientId) this._apply(s, c.cols, c.rows);
  }

  _drive(s, clientId) {
    s.driver = clientId;
    const c = s.clients.get(clientId);
    if (c && c.cols && c.rows) this._apply(s, c.cols, c.rows);
  }

  _apply(s, cols, rows) {
    if (s.cols === cols && s.rows === rows) return;
    s.cols = cols; s.rows = rows;
    s.promptEpoch++;
    if (s.scr) s.scr.resize(cols, rows);
    this._scheduleStartupScan(s);
    if (s.pty && s.status === 'running') s.pty.resize(cols, rows);
    this._send(s, { t: 'size', cols, rows });
  }

  _to(entry, msg) { if (entry.queue) entry.queue.push(msg); else { try { entry.client.send(msg); } catch (_) {} } }
  _send(s, msg) { for (const entry of s.clients.values()) this._to(entry, msg); }
  _need(id) { const s = this.map.get(id); if (!s) throw Object.assign(new Error('그런 세션이 없습니다'), { status: 404 }); return s; }

  killAll() { for (const s of this.map.values()) if (s.pty) s.pty.kill(); }
  // 서버만 끝낼 때: 세션(지킴이)은 두고 연결만 뗀다 → 다음 서버가 다시 붙는다
  detachAll() { for (const s of this.map.values()) { this._clearStartupScan(s); for (const t of s.timers) clearTimeout(t); if (s.pty && s.pty.detach) s.pty.detach(); } }
}

// OSC 7501 본문: state=<s>:app=<app>[:msg=<base64>][:kind=permission|question|auth][:id=<대화상자>]  (clear 면 상태를 지운다)
// Codex 는 스스로 이것을 낸다 (codex-rs/tui terminal_program_status.rs) — 훅 없이도 키트·키트 없는 codex 모두 상태가 보인다.
//  - 같은 엔진의 다음 알림은 "누가 띄웠는지(from)" 를 이어받는다 (ak codex 가 띄울 때 serve-state 로 남긴 "키트 지휘자")
//  - id 가 붙은 것은 시작 때 대화상자(신뢰 묻기 등): 끝나면(clear) 그 전 상태로 돌아간다
const KIND_MSG = { permission: '권한 확인', question: '질문에 답해 주세요', auth: '로그인 필요' };
const APP_ALIAS = { antigravity: 'agy' };   // agy 는 app=antigravity 로 알린다
function parseAgent(body, prev) {
  const f = {};
  for (const part of String(body).split(':')) { const i = part.indexOf('='); if (i > 0) f[part.slice(0, i)] = part.slice(i + 1); }
  if (f.state === 'clear') return f.id ? (prev && prev.dialog && prev.dialogId === f.id && prev.app === (APP_ALIAS[f.app] || f.app) ? prev.under || null : prev) : null;
  if (!STATES.includes(f.state)) return prev;
  let msg = '';
  if (f.msg) { try { msg = Buffer.from(f.msg, 'base64').toString('utf8').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 200); } catch (_) {} }
  if (!msg && f.state === 'blocked' && KIND_MSG[f.kind]) msg = KIND_MSG[f.kind];
  const app = APP_ALIAS[f.app] || String(f.app || '').slice(0, 40);
  const a = { state: f.state, app, msg, at: Date.now() };
  const base = prev && prev.dialog ? prev.under : prev;
  if (base && base.from && base.app === app) a.from = base.from;
  if (f.id) { a.dialog = true; a.dialogId = f.id; a.under = base || null; }
  return a;
}

function clamp(n, lo, hi) { n = Math.floor(Number(n) || 0); return Math.max(lo, Math.min(hi, n)); }

module.exports = { Sessions, Ring, ENGINES, KINDS, RUNS, PROTOCOL, MAX_WORKERS, parseAgent };
