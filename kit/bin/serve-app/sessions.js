'use strict';
// ak serve 의 세션(칸) 관리. 세션 하나 = 터미널 하나 (지금은 `ak <엔진>` 지휘자).
// 터미널을 어떻게 만드는지는 모른다: 만들 때 startPty(file, args, opts) 를 받는다 (pty.js, 시험에서는 가짜).
// 나중에 Herdr 대신 위임 칸을 띄울 때도 같은 모듈을 쓴다 (create 에 다른 명령을 넘기면 된다).
//
// 여러 기기가 같은 세션에 붙을 수 있다:
//   - 출력은 붙은 모든 기기에 보낸다. 새로 붙은 기기에는 그동안의 출력(링버퍼)을 먼저 보낸다.
//   - 터미널 크기는 "마지막으로 입력한 기기" 의 화면 크기를 따른다 (폰·PC 를 오가도 치는 쪽에 맞춤).
//
// 서버를 다시 켜도 세션 유지 (store·conv 를 주면):
//   - 세션 기록(store)을 남겨, 서버가 다시 뜨면 살아 있는 지킴이에 다시 붙고(adopt), 지킴이가 없으면(재부팅) 같은 대화로 다시 연다(restore).
//   - 대화 번호(conv): 시작할 때 정할 수 있으면 정하고(prepare), 아니면 시작 뒤 엔진 기록에서 찾는다(discover).
const crypto = require('crypto');

const ENGINES = ['claude', 'codex', 'agy', 'copilot'];
const DEFAULT_BUFFER = 2 * 1024 * 1024;

class Ring {   // 최근 출력만 남기는 글 버퍼 (글자 수 기준)
  constructor(max) { this.max = max; this.parts = []; this.size = 0; }
  push(s) {
    this.parts.push(s); this.size += s.length;
    while (this.size > this.max && this.parts.length > 1) this.size -= this.parts.shift().length;
    if (this.size > this.max) { const p = this.parts[0]; this.parts[0] = p.slice(p.length - this.max); this.size = this.parts[0].length; }
  }
  text() { return this.parts.join(''); }
}

// 창 제목(OSC 0/2) — 세션 목록에 보여 준다
const TITLE_RE = /\x1b\][02];([^\x07\x1b]*)(?:\x07|\x1b\\)/g;

class Sessions {
  // opts: startPty, command(engine, args) → {file, args}, env(base) → 환경, bufferChars, onChange()
  //       store { save(meta), remove(id), list() }, conv { prepare, resumeArgs, discover(engine, cwd, since) }, forget(id) (지킴이 기록 지우기),
  //       discoverAfter [ms...] (대화 번호를 찾아볼 때), log(m)
  constructor(opts) {
    this.startPty = opts.startPty;
    this.store = opts.store || null;
    this.conv = opts.conv || null;
    this.forget = opts.forget || (() => {});
    this.log = opts.log || (() => {});
    this.discoverAfter = opts.discoverAfter || [15e3, 45e3, 120e3, 300e3, 600e3];
    this.command = opts.command;
    this.env = opts.env || ((e) => e);
    this.bufferChars = opts.bufferChars || DEFAULT_BUFFER;
    this.onChange = opts.onChange || (() => {});
    this.map = new Map();
  }

  list() { return [...this.map.values()].map((s) => this.info(s)); }
  get(id) { return this.map.get(id); }
  info(s) {
    return { id: s.id, engine: s.engine, cwd: s.cwd, title: s.title, status: s.status, exitCode: s.exitCode, from: s.from,
      startedAt: s.startedAt, clients: s.clients.size, cols: s.cols, rows: s.rows, restored: !!s.restored };
  }

  // args: 엔진 뒤에 붙일 인자 (터미널에서 친 ak claude --resume 등), baseEnv: 터미널 창의 환경 (없으면 ak serve 의 환경)
  // from: 'web' | 'terminal'
  create({ engine, cwd, cols, rows, args = [], baseEnv = null, from = 'web' }) {
    if (!ENGINES.includes(engine)) throw Object.assign(new Error(`모르는 엔진: ${engine}`), { status: 400 });
    if (!Array.isArray(args) || args.some((a) => typeof a !== 'string') || args.length > 64) throw Object.assign(new Error('인자가 올바르지 않습니다'), { status: 400 });
    if (baseEnv !== null && (typeof baseEnv !== 'object' || Object.values(baseEnv).some((v) => typeof v !== 'string'))) throw Object.assign(new Error('환경이 올바르지 않습니다'), { status: 400 });
    let convId = null;
    if (this.conv) ({ args, convId } = this.conv.prepare(engine, args));
    const s = this._new({ id: crypto.randomBytes(6).toString('hex'), engine, cwd, args, baseEnv, from, convId, cols, rows });
    this._start(s);
    return this.info(s);
  }

  _new({ id, engine, cwd, args, baseEnv = null, from, convId = null, cols, rows, restored = false }) {
    const s = { id, engine, cwd, args, baseEnv, from, convId, restored, title: '', status: 'starting', exitCode: null,
      startedAt: Date.now(), clients: new Map(), driver: null, cols: cols || 100, rows: rows || 30, pty: null, buf: new Ring(this.bufferChars), timers: [] };
    this.map.set(s.id, s);
    return s;
  }

  _save(s) {
    if (!this.store) return;
    try { this.store.save({ id: s.id, engine: s.engine, cwd: s.cwd, args: s.args, from: s.from, convId: s.convId, startedAt: s.startedAt, cols: s.cols, rows: s.rows }); }
    catch (e) { this.log(`세션 기록 실패: ${e.message}`); }
  }
  _drop(s) {
    for (const t of s.timers) clearTimeout(t); s.timers = [];
    if (this.store) { try { this.store.remove(s.id); } catch (_) {} }
    this.forget(s.id);
  }

  // 대화 번호를 모르면 시작 뒤 몇 번 엔진 기록에서 찾아본다
  _discover(s) {
    if (!this.conv || s.convId) return;
    const since = s.startedAt;
    for (const ms of this.discoverAfter) {
      s.timers.push(setTimeout(() => {
        if (s.convId || s.status !== 'running' || !this.map.has(s.id)) return;
        let id = null; try { id = this.conv.discover(s.engine, s.cwd, since); } catch (_) {}
        if (id) { s.convId = id; this._save(s); this.log(`대화 번호 찾음: ${s.engine} ${s.id} → ${id}`); }
      }, ms));
    }
  }

  // 서버가 다시 떴을 때: 살아 있는 지킴이에 다시 붙는다. meta: store 기록, got: { handle, buffer }
  adopt(meta, got) {
    const s = this._new(meta);
    s.startedAt = meta.startedAt || Date.now();
    if (got.buffer) { s.buf.push(got.buffer); this._title(s, got.buffer); }
    s.status = 'running';
    this._wire(s, got.handle);
    this._discover(s);
    this.onChange();
    return this.info(s);
  }

  // 지킴이가 없을 때(재부팅·지킴이가 죽음): 같은 대화로 다시 연다
  restore(meta) {
    const args = this.conv ? this.conv.resumeArgs(meta.engine, meta.convId, meta.args || [], meta.cwd) : (meta.args || []);
    const s = this._new({ ...meta, args, restored: true });
    this._start(s);
    const note = `\r\n[ak serve] 서버가 다시 떠서 ${meta.convId ? '지난 대화를' : '가장 최근 대화를'} 이어 엽니다 (${meta.engine}${meta.convId ? ' ' + meta.convId : ''})\r\n`;
    s.buf.push(note); this._send(s, { t: 'out', d: note });
    return this.info(s);
  }

  _start(s) {
    const { file, args } = this.command(s.engine, s.args);
    s.buf = new Ring(this.bufferChars);
    s.status = 'running'; s.exitCode = null; s.startedAt = Date.now();
    let pty;
    try {
      pty = this.startPty(file, args, { id: s.id, cwd: s.cwd, env: this.env({ ...(s.baseEnv || process.env), AK_SERVE_SESSION: s.id }), cols: s.cols, rows: s.rows });
    } catch (e) {
      s.status = 'exited'; s.exitCode = -1;
      const msg = `\r\n[ak serve] 시작하지 못했습니다: ${e.message}\r\n`;
      s.buf.push(msg); this._send(s, { t: 'out', d: msg }); this._send(s, { t: 'exit', code: -1 });
      this.onChange(); return;
    }
    this._wire(s, pty);
    this._save(s);
    this._discover(s);
    this.onChange();
  }

  _title(s, d) { let m; TITLE_RE.lastIndex = 0; while ((m = TITLE_RE.exec(d))) { s.title = m[1].slice(0, 120); } }

  _wire(s, pty) {
    s.pty = pty;
    pty.onData((d) => {
      d = String(d);
      this._title(s, d);
      s.buf.push(d);
      this._send(s, { t: 'out', d });
    });
    pty.onExit(({ exitCode }) => {
      if (s.pty !== pty) return;
      s.status = 'exited'; s.exitCode = exitCode == null ? null : exitCode;
      this._drop(s);   // 끝난 세션은 서버를 다시 켜도 되살리지 않는다
      const msg = `\r\n[ak serve] 끝남 (종료코드 ${s.exitCode})\r\n`;
      s.buf.push(msg); this._send(s, { t: 'out', d: msg }); this._send(s, { t: 'exit', code: s.exitCode });
      this.onChange();
    });
  }

  restart(id) {
    const s = this._need(id);
    if (s.status === 'running') throw Object.assign(new Error('아직 실행 중입니다'), { status: 409 });
    this._send(s, { t: 'reset' });
    this._start(s);
    return this.info(s);
  }

  kill(id) { const s = this._need(id); if (s.pty) s.pty.kill(); return this.info(s); }

  remove(id) {
    const s = this._need(id);
    if (s.pty && s.status === 'running') s.pty.kill();
    s.pty = null;
    this._drop(s);
    for (const c of s.clients.values()) c.close && c.close();
    this.map.delete(id); this.onChange();
  }

  // client: { id, send(obj), close() }
  attach(id, client, cols, rows) {
    const s = this._need(id);
    s.clients.set(client.id, { client, cols: cols || 0, rows: rows || 0, at: Date.now() });
    client.send({ t: 'info', session: this.info(s) });
    const past = s.buf.text();
    if (past) client.send({ t: 'out', d: past });
    if (s.status === 'exited') client.send({ t: 'exit', code: s.exitCode });
    if (!s.driver) this._drive(s, client.id);
    this.onChange();
  }

  detach(id, clientId) {
    const s = this.map.get(id); if (!s) return;
    s.clients.delete(clientId);
    if (s.driver === clientId) {
      s.driver = null;
      const rest = [...s.clients.entries()].sort((a, b) => b[1].at - a[1].at);
      if (rest.length) this._drive(s, rest[0][0]);
    }
    this.onChange();
  }

  input(id, clientId, data) {
    const s = this._need(id);
    if (s.status !== 'running' || !s.pty) return;
    if (s.driver !== clientId) this._drive(s, clientId);
    s.pty.write(String(data));
  }

  size(id, clientId, cols, rows) {
    const s = this._need(id);
    const c = s.clients.get(clientId); if (!c) return;
    c.cols = clamp(cols, 10, 500); c.rows = clamp(rows, 4, 300);
    if (!s.driver) s.driver = clientId;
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
    if (s.pty && s.status === 'running') s.pty.resize(cols, rows);
    this._send(s, { t: 'size', cols, rows });
  }

  _send(s, msg) { for (const { client } of s.clients.values()) { try { client.send(msg); } catch (_) {} } }
  _need(id) { const s = this.map.get(id); if (!s) throw Object.assign(new Error('그런 세션이 없습니다'), { status: 404 }); return s; }

  killAll() { for (const s of this.map.values()) if (s.pty) s.pty.kill(); }
  // 서버만 끝낼 때: 세션(지킴이)은 두고 연결만 뗀다 → 다음 서버가 다시 붙는다
  detachAll() { for (const s of this.map.values()) { for (const t of s.timers) clearTimeout(t); if (s.pty && s.pty.detach) s.pty.detach(); } }
}

function clamp(n, lo, hi) { n = Math.floor(Number(n) || 0); return Math.max(lo, Math.min(hi, n)); }

module.exports = { Sessions, Ring, ENGINES };
