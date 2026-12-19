'use strict';
// 엔진 대화 번호 — 재부팅 뒤 같은 대화로 다시 열려고 쓴다.
//   prepare(엔진, 인자)       시작할 때: 번호를 정할 수 있으면 인자에 붙인다 → { args, convId(모르면 null) }
//   discover(엔진, 폴더, 시각, home) 시작 뒤: 엔진 기록에서 번호를 찾는다 (정해 둘 수 없는 Codex·agy, 사용자가 --continue 로 연 경우)
//   resumeArgs(엔진, 번호, 인자) 다시 열 때: 대화를 고르는 인자를 빼고 이어 열기 인자를 붙인다 (번호가 없으면 "가장 최근 대화")
// 엔진별 방법 (각 엔진 --help 로 확인):
//   claude  : --session-id <uuid> 로 정함 → --resume <uuid>      기록: ~/.claude/projects/<폴더 이름>/<uuid>.jsonl
//   copilot : --session-id <uuid> 로 정함 → --session-id <uuid>  기록: ~/.copilot/session-state/<uuid>/workspace.yaml (cwd)
//   codex   : 정할 수 없음 → codex resume <id>                    기록: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl 첫 줄 session_meta
//   agy     : 정할 수 없음 → --conversation <id>                  기록: ~/.gemini/antigravity-cli/conversations/<id>.db
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isVal = (v) => typeof v === 'string' && v !== '' && !v.startsWith('-');

// 엔진별: 대화를 고르는 인자 (값을 받는 것 / 값 없이 쓰는 것)
const PICK = {
  claude: { withValue: ['--session-id', '--resume', '-r'], flags: ['--continue', '-c', '--fork-session'], optionalValue: ['--resume', '-r'] },
  copilot: { withValue: ['--session-id', '--resume', '-r'], flags: ['--continue'], optionalValue: ['--resume', '-r'] },
  agy: { withValue: ['--conversation', '--resume', '-r'], flags: ['--continue', '-c'], optionalValue: [] },
  codex: { withValue: [], flags: [], optionalValue: [] },
};

// 인자에서 대화 고르기 인자를 찾는다 → { id(있으면), picks(true 면 사용자가 대화를 골랐음), rest(그 인자를 뺀 나머지) }
function scan(engine, args) {
  const p = PICK[engine] || PICK.codex;
  const rest = []; let id = null, picks = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const eq = a.indexOf('=');
    const name = a.startsWith('--') && eq > 0 ? a.slice(0, eq) : a;
    if (p.withValue.includes(name)) {
      picks = true;
      if (eq > 0 && a.startsWith('--')) { id = a.slice(eq + 1) || id; continue; }
      if (isVal(args[i + 1])) { id = args[++i]; continue; }
      if (p.optionalValue.includes(name)) continue;   // --resume 만 (고르는 화면)
      continue;
    }
    if (p.flags.includes(a)) { picks = true; continue; }
    rest.push(a);
  }
  return { id, picks, rest };
}

function prepare(engine, args = []) {
  if (engine === 'codex') {
    if (args[0] === 'resume' && isVal(args[1])) return { args, convId: args[1] };
    return { args, convId: null };
  }
  const { id, picks } = scan(engine, args);
  if (picks) return { args, convId: id };
  if (engine === 'claude' || engine === 'copilot') {
    const uuid = crypto.randomUUID();
    return { args: [...args, '--session-id', uuid], convId: uuid };
  }
  return { args, convId: null };   // agy: 시작 뒤 찾는다
}

// cwd 를 주면 Claude 대화 기록이 실제로 있는지 본다: 한 마디도 안 한 대화는 기록이 없어 --resume 이 실패하므로 같은 번호로 새로 연다
function resumeArgs(engine, convId, args = [], cwd = null, home = os.homedir()) {
  if (engine === 'codex') return convId ? ['resume', convId] : ['resume', '--last'];
  const { rest } = scan(engine, args);
  if (engine === 'claude') {
    if (convId && cwd && !fs.existsSync(path.join(home, '.claude', 'projects', claudeSlug(cwd), `${convId}.jsonl`))) return [...rest, '--session-id', convId];
    return [...rest, ...(convId ? ['--resume', convId] : ['--continue'])];
  }
  if (engine === 'copilot') return [...rest, ...(convId ? ['--session-id', convId] : ['--continue'])];
  if (engine === 'agy') return [...rest, ...(convId ? ['--conversation', convId] : ['--continue'])];
  return rest;
}

// ---- 시작 뒤 찾기 ----
const sameDir = (a, b) => path.resolve(String(a || '')).toLowerCase() === path.resolve(String(b || '')).toLowerCase();
const list = (d) => { try { return fs.readdirSync(d); } catch (_) { return []; } };
const statOf = (f) => { try { return fs.statSync(f); } catch (_) { return null; } };

function claudeSlug(cwd) { return path.resolve(cwd).replace(/[^A-Za-z0-9]/g, '-'); }

// since: 세션 시작 시각(ms). 그 뒤에 생긴(바뀐) 것 중 가장 이른 것을 고른다 (같은 폴더의 위임 실행보다 지휘자가 먼저 시작하므로)
function discover(engine, cwd, since, home = os.homedir(), { exclude = [], unique = false } = {}) {
  const slack = 5000;
  if (engine === 'codex') {
    const found = [];
    for (let t = since - 86400000; t <= Date.now() + 86400000; t += 86400000) {
      const d = new Date(t);
      const dir = path.join(home, '.codex', 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
      for (const f of list(dir)) {
        if (!/^rollout-.*\.jsonl$/.test(f)) continue;
        const full = path.join(dir, f), st = statOf(full);
        if (!st || st.mtimeMs < since - slack) continue;
        let meta = null;
        try { const fd = fs.openSync(full, 'r'); const b = Buffer.alloc(16384); const n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd); meta = JSON.parse(b.slice(0, n).toString('utf8').split('\n')[0]); } catch (_) { continue; }
        const p = meta && meta.payload; if (!p || meta.type !== 'session_meta' || !p.id) continue;
        const at = Date.parse(p.timestamp || meta.timestamp || '') || st.mtimeMs;
        if (at >= since - slack && sameDir(p.cwd, cwd) && !exclude.includes(p.id)) found.push({ id: p.id, at });
      }
    }
    found.sort((a, b) => a.at - b.at);
    return found.length && (!unique || found.length === 1) ? found[0].id : null;
  }
  if (engine === 'agy') {
    const dir = path.join(home, '.gemini', 'antigravity-cli', 'conversations');
    const found = list(dir).filter((f) => /^[0-9a-f-]{36}\.db$/i.test(f)).map((f) => {
      const st = statOf(path.join(dir, f)); return st && { id: f.slice(0, -3), at: st.birthtimeMs || st.ctimeMs };
    }).filter((x) => x && x.at >= since - slack).sort((a, b) => a.at - b.at);
    return found.length ? found[0].id : null;
  }
  if (engine === 'claude') {
    const dir = path.join(home, '.claude', 'projects', claudeSlug(cwd));
    const found = list(dir).filter((f) => UUID.test(f.replace(/\.jsonl$/, '')) && f.endsWith('.jsonl')).map((f) => {
      const st = statOf(path.join(dir, f)); return st && { id: f.slice(0, -6), at: st.mtimeMs };
    }).filter((x) => x && x.at >= since - slack).sort((a, b) => b.at - a.at);   // --continue 는 가장 최근 대화를 이어 쓴다
    return found.length ? found[0].id : null;
  }
  if (engine === 'copilot') {
    const dir = path.join(home, '.copilot', 'session-state');
    const found = [];
    for (const id of list(dir)) {
      if (!UUID.test(id)) continue;
      let y = ''; try { y = fs.readFileSync(path.join(dir, id, 'workspace.yaml'), 'utf8'); } catch (_) { continue; }
      const raw = (y.match(/^cwd:\s*(.+)$/m) || [])[1], u = Date.parse((y.match(/^updated_at:\s*(.+)$/m) || [])[1] || '');
      const c = raw ? raw.trim().replace(/^(["'])(.*)\1$/, '$2') : '';
      if (c && sameDir(c, cwd) && u >= since - slack) found.push({ id, at: u });
    }
    found.sort((a, b) => b.at - a.at);
    return found.length ? found[0].id : null;
  }
  return null;
}

module.exports = { prepare, resumeArgs, discover, scan, claudeSlug };
