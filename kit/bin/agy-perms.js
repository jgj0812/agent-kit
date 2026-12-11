#!/usr/bin/env node
// Antigravity CLI(agy) 권한 목록 도우미.  설정 파일: ~/.gemini/antigravity-cli/settings.json 의 permissions.allow
// 규칙 형식은 action(target). 명령은 command(prefix) 또는 command(regex:패턴).
// Windows 셸(PowerShell 등)에서는 한 줄 전체가 정확히 맞아야 하므로, 키트는 regex 규칙으로 "명령 + 뒤따르는 인자"를 허용한다.
//
//   node agy-perms.js show                         현재 allow / ask / deny 목록
//   node agy-perms.js rules [--project <dir>]      프로젝트에 필요한 규칙 (AGENTS.md 의 명령표 + 키트 기본 git 명령)
//   node agy-perms.js missing [--project <dir>]    위 규칙 중 아직 allow 에 없는 것 (한 줄에 하나)
//   node agy-perms.js add <rule>...                allow 에 추가 (설정 파일은 먼저 .bak-<시각> 으로 백업)
//   node agy-perms.js add --missing [--project <dir>]   필요한데 없는 규칙을 모두 추가
//   node agy-perms.js stale                         예전 키트(1.6.0)가 만든, 고쳐야 할 규칙
//   node agy-perms.js remove <rule>... | --stale   allow 에서 지우기 (백업 후)
//   node agy-perms.js check <command line>         이 명령이 allow 로 통과하는지 (0 = 통과, 1 = 아님, 2 = deny)
//   옵션 --json : 기계용 출력
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const sub = args[0] || 'show';
const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const has = (f) => args.includes(f);
const SETTINGS = process.env.AGY_SETTINGS || path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json');

function load() {
  if (!fs.existsSync(SETTINGS)) return {};
  const raw = fs.readFileSync(SETTINGS, 'utf8').replace(/^﻿/, '');
  if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch (e) { console.error(`설정 파일이 올바른 JSON 이 아닙니다: ${SETTINGS}\n${e.message}`); process.exit(3); }
}
const lists = (j) => { const p = (j && j.permissions) || {}; return { allow: p.allow || [], ask: p.ask || [], deny: p.deny || [] }; };

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 인자 자리: 셸 연결·치환 기호(; & | ` $ < > ( ) { })가 없는 문자열만. 그래야 "npm test && rm ..." 같은 줄은 통과하지 않는다
const ARG = "[^;&|`$<>(){}]*";
// 명령표의 자리표시자(<파일>, {경로}, [옵션])를 처리해 규칙을 만든다
//   "npx vitest run <파일>"   → 자리표시자 앞이 공백 → 명령 + (공백 + 인자)
//   "go test ./<패키지경로>"  → 자리표시자가 낱말 중간 → "go test ./" 바로 뒤에 이어지는 글자도 허용
function ruleFor(cmd) {
  let c = cmd.replace(/\s+/g, ' ').trim();
  const cut = c.search(/[<{\[]/);
  const midToken = cut > 0 && !/\s/.test(c[cut - 1]);
  if (cut >= 0) c = c.slice(0, cut).trim();
  if (!c) return null;
  return midToken ? `command(regex:${esc(c)}${ARG})` : `command(regex:${esc(c)}( ${ARG})?)`;
}

// 키트 흐름에서 구현자·문서 작성자가 쓰는 git 명령 (push, reset, clean 같은 위험한 것은 넣지 않는다)
const KIT_RULES = [
  `command(regex:git (status|diff|log|show|add|commit|rev-parse|ls-files|branch --show-current)( ${ARG})?)`,
];
// 예전 키트(1.6.0)가 만든 규칙 모양: 끝이 "( .*)?)" — 자리표시자 처리 오류와 셸 연결 허용 문제가 있어 교체 대상
const isOldKitRule = (r) => /^command\(regex:.*\( \.\*\)\?\)$/.test(r);

function projectCommands(dir) {
  const f = path.join(dir, 'AGENTS.md');
  if (!fs.existsSync(f)) return { cmds: [], note: `AGENTS.md 없음: ${f}` };
  const text = fs.readFileSync(f, 'utf8');
  const want = /빌드|build|테스트|test|lint|format|의존성|install/i;
  const skip = /개발 실행|dev|run\b.*서버/i;
  const cmds = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\|\s*([^|]+?)\s*\|\s*(.+?)\s*\|\s*$/);
    if (!m || !want.test(m[1]) || skip.test(m[1])) continue;
    for (const b of m[2].matchAll(/`([^`]+)`/g)) {
      const c = b[1].trim();
      if (!c || /\{\{|^-$|없음|해당 없음/.test(c)) continue;
      // "npm run lint && npm run format" 처럼 이어진 명령은 나눠서 각각 허용
      for (const part of c.split(/\s*(?:&&|;|\|\|)\s*/)) if (part.trim()) cmds.push({ purpose: m[1], cmd: part.trim() });
    }
  }
  return { cmds };
}

function wanted(dir) {
  const { cmds, note } = projectCommands(dir);
  const rules = [];
  for (const c of cmds) { const r = ruleFor(c.cmd); if (r && !rules.some((x) => x.rule === r)) rules.push({ rule: r, why: `${c.purpose}: ${c.cmd}` }); }
  for (const r of KIT_RULES) rules.push({ rule: r, why: '키트 기본 git 명령 (구현자의 커밋 등)' });
  return { rules, note };
}

// 규칙이 명령 한 줄을 통과시키는가 (agy 의 매칭을 단순화해 흉내: regex 는 줄 전체, prefix 는 단어 단위 앞부분)
function matches(rule, line) {
  const m = String(rule).match(/^command\((.*)\)$/s);
  if (!m) return false;
  const t = m[1];
  if (t === '*') return true;
  if (t.startsWith('regex:')) { try { return new RegExp(`^(?:${t.slice(6)})$`).test(line); } catch (_) { return false; } }
  const a = t.trim().split(/\s+/), b = line.trim().split(/\s+/);
  return a.every((w, i) => b[i] === w) && (process.platform !== 'win32' || a.length === b.length);
}

const j = load();
const L = lists(j);
const dir = path.resolve(opt('--project') || process.cwd());

switch (sub) {
  case 'show':
    if (has('--json')) { console.log(JSON.stringify({ file: SETTINGS, ...L })); break; }
    console.log(`설정 파일: ${SETTINGS}${fs.existsSync(SETTINGS) ? '' : ' (아직 없음)'}`);
    for (const k of ['allow', 'ask', 'deny']) { console.log(`${k}:`); (L[k].length ? L[k] : ['(없음)']).forEach((r) => console.log(`  ${r}`)); }
    break;
  case 'stale': {   // 예전 키트가 만든 규칙 (지금 규칙으로 바꿔야 할 것)
    const list = L.allow.filter(isOldKitRule);
    if (has('--json')) console.log(JSON.stringify(list)); else list.forEach((r) => console.log(r));
    break;
  }
  case 'remove': {
    const rm = has('--stale') ? L.allow.filter(isOldKitRule) : args.slice(1).filter((a) => !a.startsWith('--'));
    const gone = rm.filter((r) => L.allow.includes(r));
    if (!gone.length) { console.log('지울 것 없음'); break; }
    const bak = `${SETTINGS}.bak-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}`;
    fs.copyFileSync(SETTINGS, bak); console.log(`백업: ${bak}`);
    j.permissions.allow = L.allow.filter((r) => !gone.includes(r));
    fs.writeFileSync(SETTINGS, JSON.stringify(j, null, 2) + '\n');
    gone.forEach((r) => console.log(`- ${r}`));
    break;
  }
  case 'rules': case 'missing': {
    const { rules, note } = wanted(dir);
    const list = sub === 'missing' ? rules.filter((r) => !L.allow.includes(r.rule)) : rules;
    if (has('--json')) { console.log(JSON.stringify({ file: SETTINGS, project: dir, note: note || null, rules: list })); break; }
    if (note) console.error(note);
    list.forEach((r) => console.log(has('--why') ? `${r.rule}\t# ${r.why}` : r.rule));
    break;
  }
  case 'add': {
    // --missing : 이 프로젝트에 필요한데 아직 없는 규칙 전부 (셸에서 공백 든 규칙을 나눠 넘기지 않아도 되게)
    const add = has('--missing') ? wanted(dir).rules.map((r) => r.rule)
      : args.slice(1).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--project');
    if (!add.length) { console.error('추가할 규칙을 주세요'); process.exit(2); }
    for (const r of add) if (!/^[a-z_]+\(.+\)$/s.test(r)) { console.error(`규칙 형식이 아닙니다 (action(target)): ${r}`); process.exit(2); }
    const conflict = add.filter((r) => L.deny.includes(r));
    if (conflict.length) { console.error(`deny 목록에 있는 규칙이라 추가하지 않습니다: ${conflict.join(', ')}`); process.exit(2); }
    const fresh = add.filter((r) => !L.allow.includes(r));
    const stale = has('--missing') ? L.allow.filter(isOldKitRule) : [];   // 예전 키트 규칙(1.6.0)은 새 규칙으로 교체
    if (!fresh.length && !stale.length) { console.log('추가할 것 없음 (이미 모두 허용됨)'); break; }
    fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
    if (fs.existsSync(SETTINGS)) {
      const bak = `${SETTINGS}.bak-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}`;
      fs.copyFileSync(SETTINGS, bak); console.log(`백업: ${bak}`);
    }
    j.permissions = j.permissions || {};
    j.permissions.allow = [...L.allow.filter((r) => !stale.includes(r)), ...fresh];
    stale.forEach((r) => console.log(`- ${r} (예전 키트 규칙 → 교체)`));
    fs.writeFileSync(SETTINGS, JSON.stringify(j, null, 2) + '\n');
    fresh.forEach((r) => console.log(`+ ${r}`));
    console.log('agy 를 이미 띄워 둔 창이 있으면 다시 시작해야 적용됩니다.');
    break;
  }
  case 'check': {
    const line = args.slice(1).filter((a) => a !== '--json').join(' ').trim();
    if (L.deny.some((r) => matches(r, line))) { console.log('deny'); process.exit(2); }
    const ok = L.allow.some((r) => matches(r, line));
    console.log(ok ? 'allow' : (L.ask.some((r) => matches(r, line)) ? 'ask' : 'not-allowed'));
    process.exit(ok ? 0 : 1);
  }
  default:
    console.error('show | rules | missing | stale | add <rule>... | add --missing | remove <rule>... | remove --stale | check <command>'); process.exit(2);
}
