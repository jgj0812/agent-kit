'use strict';
// 플레이북(작업 유형) 읽기·검사 — 설계안 docs/proposals/playbooks.md 4·7절
//   ak playbook list                      내장 플레이북 목록
//   ak playbook show <이름>               단계·관문 표
//   ak playbook check <이름|폴더 경로>    형식과 최소 규칙 검사 (통과 0 / 위반 1 / 사용법 2)
// 내장 플레이북은 ~/.agent-kit/reference/playbooks/<이름>/ 에 있다 (예전 ak update 가 reference 아래만 복사하므로).
const fs = require('fs');
const path = require('path');
const roleMeta = require('./role-meta');

const KIT = process.env.AGENT_KIT_HOME || path.join(__dirname, '..');
const BUILTIN = path.join(KIT, 'reference', 'playbooks');
const NAME = /^[a-z][a-z0-9-]*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const GATES = ['human', 'check', 'rubric', 'command'];
// 사람 승인 관문의 상태값 이름 규칙. 승인 훅(.githooks/pre-commit)은 플레이북 파일을 읽지 않고 이 이름만 보고 승인 토큰을 요구한다
// (키트를 설치하지 않은 팀원 PC 에서도 같은 검사를 하려고). 그래서 이름과 관문이 반드시 함께 가야 한다.
const isApprovalStatus = (s) => s === 'approved' || /-approved$/.test(s);

function builtinNames() {
  if (!fs.existsSync(BUILTIN)) return [];
  return fs.readdirSync(BUILTIN, { withFileTypes: true })
    .filter((e) => e.isDirectory() && NAME.test(e.name) && fs.existsSync(path.join(BUILTIN, e.name, 'playbook.json')))
    .map((e) => e.name).sort();
}

function dirOf(ref) {
  if (NAME.test(ref)) return path.join(BUILTIN, ref);
  return path.resolve(ref);
}

const cache = new Map();
// load(<이름|폴더>) → { dir, name, ..., stages } (형식 오류면 Error, 최소 규칙은 check 가 따로 본다)
function load(ref) {
  const dir = dirOf(ref);
  if (cache.has(dir)) return cache.get(dir);
  const file = path.join(dir, 'playbook.json');
  if (!fs.existsSync(file)) throw Error(`플레이북 '${ref}' 이(가) 없습니다.`);
  let p;
  try { p = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { throw Error(`${ref} — playbook.json 형식 오류 (${e.message})`); }
  p.dir = dir;
  cache.set(dir, p);
  return p;
}

// 역할 성질: 플레이북 자체 roles/<역할>.md 가 있으면 그것, 없으면 키트 roles/<역할>.md
function roleInfo(p, role) {
  const own = path.join(p.dir, 'roles', role + '.md');
  if (fs.existsSync(own)) return { found: true, ...roleMeta.parse(fs.readFileSync(own, 'utf8'), role) };
  const kitFile = path.join(KIT, 'roles', role + '.md');
  return { found: fs.existsSync(kitFile), ...roleMeta.meta(role, KIT) };
}

// 형식 + 최소 규칙. 문제 목록을 돌려준다 (비면 통과)
function problems(ref) {
  let p;
  try { p = load(ref); } catch (e) { return [e.message]; }
  const out = [];
  const bad = (msg) => out.push(msg);
  const str = (v) => typeof v === 'string' && v.trim() !== '';
  const folder = path.basename(p.dir);

  if (!str(p.name) || !NAME.test(p.name)) bad('name 은 영문 소문자·숫자·- 로');
  else if (p.name !== folder) bad(`name(${p.name}) 이 폴더 이름(${folder})과 다름`);
  if (!SEMVER.test(p.version || '')) bad('version 은 1.0.0 형식');
  if (!SEMVER.test(p.minKitVersion || '')) bad('minKitVersion 은 1.0.0 형식');
  if (!str(p.applies)) bad('applies(무슨 일에 쓰는지) 필요');
  if (p.types !== undefined && !(Array.isArray(p.types) && p.types.length && p.types.every((t) => NAME.test(t)))) bad('types 는 종류 이름 목록');

  const roles = Array.isArray(p.roles) ? p.roles : [];
  if (!roles.length || !roles.every((r) => str(r) && NAME.test(r))) bad('roles 는 역할 이름 목록');
  for (const r of roles) if (NAME.test(r) && !roleInfo(p, r).found) bad(`역할 '${r}' 의 지침 파일이 없음 (roles/${r}.md)`);
  if (new Set(roles).size !== roles.length) bad('roles 에 같은 역할이 두 번');
  // 역할 이름은 agents.conf 키(ROLE_<플레이북>_<역할>)가 된다. Codex 는 KEY·SECRET·TOKEN 이 든 환경변수를 지운다
  for (const r of roles) if (/key|secret|token/i.test(r)) bad(`역할 이름 '${r}' 에 key·secret·token 을 쓰지 않음 (Codex 가 설정을 지움)`);
  const independent = p.independent === undefined ? [] : p.independent;
  if (!Array.isArray(independent) || !independent.every((x) => Array.isArray(x) && x.length === 2 && x.every((r) => roles.includes(r)) && x[0] !== x[1]))
    bad('independent 는 roles 안의 서로 다른 역할 두 개짜리 짝 목록');
  const paired = (a, b) => Array.isArray(independent) && independent.some((x) => Array.isArray(x) && x.includes(a) && x.includes(b));

  const stages = Array.isArray(p.stages) ? p.stages : [];
  if (!stages.length) { bad('stages 가 비어 있음'); return out; }
  const statuses = stages.map((s) => s && s.status);
  if (statuses[0] !== 'draft') bad('첫 단계는 draft');
  if (new Set(statuses).size !== statuses.length) bad('같은 상태값이 두 번');
  stages.forEach((s, i) => {
    const at = `단계 ${i + 1}(${s && s.status || '?'})`;
    if (!s || typeof s !== 'object' || !NAME.test(s.status || '')) { bad(`${at}: status 는 영문 소문자·숫자·-`); return; }
    if (s.step !== undefined && !(Number.isInteger(s.step) && s.step >= 0)) bad(`${at}: step 은 0 이상의 정수`);
    if (s.do !== undefined && s.do !== 'conductor' && !roles.includes(s.do)) bad(`${at}: do '${s.do}' 가 roles 에 없음`);
    if (s.gate !== undefined && !GATES.includes(s.gate)) bad(`${at}: gate 는 ${GATES.join('·')} 중 하나`);
    if (s.gate === 'command' && !(str(s.command) && NAME.test(s.command))) bad(`${at}: command 관문에는 사용자 전용 스킬 이름(command)이 필요`);
    if (s.gate === 'check' && !(Array.isArray(s.run) && s.run.length && s.run.every(str))) bad(`${at}: check 관문에는 실행할 검사(run) 목록이 필요`);
    if (s.alt !== undefined && (!statuses.includes(s.alt) || s.alt === s.status)) bad(`${at}: alt '${s.alt}' 는 다른 단계의 상태값이어야 함`);
    if (s.locks !== undefined && !(Array.isArray(s.locks) && s.locks.every(str))) bad(`${at}: locks 는 경로 목록`);
    if (s.locks !== undefined && s.gate !== 'human') bad(`${at}: locks 는 사람 승인(human) 관문에만`);
    if (s.worktree !== undefined && typeof s.worktree !== 'boolean') bad(`${at}: worktree 는 true·false`);
    if (s.optional !== undefined && typeof s.optional !== 'boolean') bad(`${at}: optional 은 true·false`);
    if (s.optional && (s.gate || s.alt)) bad(`${at}: 건너뛸 수 있는(optional) 단계에는 관문·alt 를 두지 않음`);
    // 이름 규칙 ↔ 관문 (승인 훅이 이름만 보고 판단하므로 둘이 어긋나면 승인 없이 넘어가거나 엉뚱하게 막힌다)
    if (s.gate === 'human' && !isApprovalStatus(s.status)) bad(`${at}: 사람 승인 관문의 상태값은 approved 이거나 -approved 로 끝나야 함`);
    if (s.gate !== 'human' && isApprovalStatus(s.status)) bad(`${at}: approved·-approved 상태값은 사람 승인(human) 관문이어야 함`);
  });

  // 최소 규칙 1: 작업자에게 맡기기 전에 사람 승인이 있다
  const main = stages.filter((s) => s && s.alt === undefined);
  const firstWork = main.findIndex((s) => s.do && s.do !== 'conductor');
  if (firstWork >= 0 && !main.slice(0, firstWork).some((s) => s.gate === 'human')) bad('최소 규칙: 작업자에게 맡기기 전에 사람 승인(human) 관문이 있어야 함');
  // 최소 규칙 2: 끝(done) 직전에 사람이 확인한다 — done 이 사용자 전용 명령 관문이거나, 바로 앞(건너뛸 수 있는 단계 제외) 단계가 사람 승인
  const required = main.filter((s) => !s.optional);
  const doneAt = required.findIndex((s) => s.status === 'done');
  if (doneAt < 0) bad('최소 규칙: 마지막 상태 done 이 있어야 함');
  else if (required[doneAt].gate !== 'command' && !(doneAt > 0 && required[doneAt - 1].gate === 'human')) bad('최소 규칙: done 은 사용자 전용 명령(command) 관문이거나 바로 앞이 사람 승인(human) 관문이어야 함');
  // 최소 규칙 3: 채점(rubric)은 읽기 전용 역할이, 바로 앞에서 결과물을 만든 역할과 다른 엔진으로
  stages.forEach((s, i) => {
    if (!s || s.gate !== 'rubric') return;
    if (!s.do || s.do === 'conductor') { bad(`단계 ${i + 1}(${s.status}): rubric 관문에는 채점할 역할(do)이 필요`); return; }
    if (!roles.includes(s.do)) return;
    if (!roleInfo(p, s.do).readonly) bad(`최소 규칙: 채점 역할 '${s.do}' 는 읽기 전용(readonly: true)이어야 함`);
    const maker = stages.slice(0, i).reverse().find((x) => x && x.do && x.do !== 'conductor' && roles.includes(x.do) && !roleInfo(p, x.do).readonly);
    if (maker && !paired(maker.do, s.do)) bad(`최소 규칙: 채점 역할 '${s.do}' 와 결과물을 만든 '${maker.do}' 를 independent 로 묶어야 함`);
  });
  return out;
}

// 상태값 → 진행 단계 번호 (feature-state.js·plan-report.js)
function steps(ref) {
  const p = load(ref);
  return new Map(p.stages.map((s) => [s.status, s.step]));
}

module.exports = { load, problems, steps, builtinNames, isApprovalStatus };

if (require.main === module) {
  const [cmd, ref] = process.argv.slice(2);
  const usage = () => { console.error('사용법: ak playbook list | show <이름> | check <이름|폴더>'); process.exit(2); };
  try {
    if (cmd === 'list') {
      for (const n of builtinNames()) { const p = load(n); console.log(`${p.name}\t${p.version}\t${p.applies}`); }
    } else if (cmd === 'show' && ref) {
      const p = load(ref);
      console.log(`${p.name} ${p.version} · ${p.applies}`);
      console.log(`역할: ${p.roles.join(', ')}`);
      for (const s of p.stages) {
        const gate = s.gate === 'human' ? '사용자 승인' : s.gate === 'command' ? `사용자 명령 /ak:${s.command}` : s.gate === 'check' ? '기계 검사' : s.gate === 'rubric' ? '채점' : '';
        console.log(`  ${s.alt ? '  (또는) ' : s.optional ? '  (선택) ' : ''}${s.status}${s.do ? ' · ' + s.do : ''}${gate ? ' · ' + gate : ''}${s.locks ? ' · 잠금 ' + s.locks.join(' ') : ''}`);
      }
    } else if (cmd === 'check' && ref) {
      const list = problems(ref);
      if (list.length) { console.log(`✖ ${ref}`); for (const m of list) console.log('  - ' + m); process.exit(1); }
      console.log(`✔ ${ref} — 형식과 최소 규칙 통과`);
    } else usage();
  } catch (e) { console.error('✖ ' + e.message); process.exit(1); }
}
