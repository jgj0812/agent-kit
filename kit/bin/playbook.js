'use strict';
// 플레이북(작업 유형) 읽기·검사 — 설계안 docs/proposals/playbooks.md 4·7절
//   ak playbook list                      내장 플레이북 목록
//   ak playbook show <이름>               단계·관문 표
//   ak playbook check <이름|폴더 경로>    형식과 최소 규칙 검사 (통과 0 / 위반 1 / 사용법 2)
// 내장 플레이북은 ~/.aigongbang/reference/playbooks/<이름>/ 에 있다 (예전 ak update 가 reference 아래만 복사하므로).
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

// rel 이 dir 안의 파일을 가리키는지 (절대 경로·.. 로 빠져나가기 거부)
function inside(dir, rel) {
  if (typeof rel !== 'string' || path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) return false;
  const r = path.relative(dir, path.resolve(dir, rel));
  return !!r && !r.startsWith('..') && !path.isAbsolute(r);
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
  // 키트 roles/ 또는 다른 내장 플레이북의 roles/ (예: 보고서가 기획의 researcher 를 함께 씀)
  return { found: fs.existsSync(roleMeta.fileOf(role, KIT)), ...roleMeta.meta(role, KIT) };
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
  // 플레이북 자체 역할 이름은 키트 역할·다른 내장 플레이북 역할과 겹치지 않는다 (agents.conf 키와 지침 찾기가 이름 하나로 정해지게)
  const ownDir = path.join(p.dir, 'roles');
  for (const f of fs.existsSync(ownDir) ? fs.readdirSync(ownDir).filter((x) => /\.md$/.test(x)) : []) {
    const r = f.slice(0, -3);
    if (fs.existsSync(path.join(KIT, 'roles', f))) bad(`역할 '${r}' 이 키트 역할과 이름이 같음`);
    for (const other of builtinNames()) {
      if (path.join(BUILTIN, other) !== p.dir && fs.existsSync(path.join(BUILTIN, other, 'roles', f))) bad(`역할 '${r}' 이 '${other}' 플레이북 역할과 이름이 같음`);
    }
  }
  // 역할 이름은 agents.conf 키(TRANSLATOR 처럼 대문자)가 된다. Codex 는 KEY·SECRET·TOKEN 이 든 환경변수를 지운다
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
    // 검사 스크립트·채점 기준표는 플레이북 폴더 안의 파일만 (작업자가 고칠 수 있는 프로젝트 파일을 실행·신뢰하지 않음)
    if (s.gate === 'check' && Array.isArray(s.run)) for (const r of s.run) {
      if (!str(r)) continue;
      if (!/\.js$/.test(r)) bad(`${at}: 검사 스크립트는 .js 파일 (${r})`);
      else if (!inside(p.dir, r)) bad(`${at}: 검사 스크립트가 플레이북 폴더 밖을 가리킴 (${r})`);
      else if (!fs.existsSync(path.join(p.dir, r))) bad(`${at}: 검사 스크립트가 없음 (${r})`);
    }
    if (s.rubric !== undefined) {
      if (s.gate !== 'rubric') bad(`${at}: rubric 파일은 rubric 관문에만`);
      else if (!str(s.rubric) || !inside(p.dir, s.rubric)) bad(`${at}: 채점 기준표가 플레이북 폴더 밖을 가리킴 (${s.rubric})`);
      else if (!fs.existsSync(path.join(p.dir, s.rubric))) bad(`${at}: 채점 기준표가 없음 (${s.rubric})`);
    }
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

function stageOf(ref, status, gate) {
  const p = load(ref);
  const s = (p.stages || []).find((x) => x && x.status === status);
  if (!s) throw Error(`${p.name} 에 '${status}' 단계가 없습니다.`);
  if (gate && s.gate !== gate) throw Error(`${p.name} 의 '${status}' 단계는 ${gate} 관문이 아닙니다.`);
  return { p, s };
}

// 정해진 순서(alt·optional 제외) — 승인 훅의 단계 순서표와 같아야 한다 (자체 시험이 대조)
function order(ref) {
  return load(ref).stages.filter((s) => s && s.alt === undefined && !s.optional).map((s) => s.status);
}

// 잠금: [{ gate, paths }] (<id> 는 작업 id 로 바꿔 쓴다)
function locks(ref) {
  return load(ref).stages.filter((s) => s && Array.isArray(s.locks)).map((s) => ({ gate: s.status, paths: s.locks }));
}

// 지금 상태 다음에 할 일 → { status, kind: human|command|check|rubric|role|end, role, text }
function next(ref, status) {
  const p = load(ref);
  const seq = order(ref);
  const at = seq.indexOf(status);
  if (at < 0) {
    const s = p.stages.find((x) => x && x.status === status);
    if (s && s.alt) return next(ref, s.alt);
    throw Error(`${p.name} 에 '${status}' 단계가 없습니다.`);
  }
  if (at === seq.length - 1) return { status: '', kind: 'end', role: '', text: '끝 — 남은 일 없음' };
  const n = p.stages.find((x) => x.status === seq[at + 1]);
  const role = n.do && n.do !== 'conductor' ? n.do : '';
  if (n.gate === 'human') return { status: n.status, kind: 'human', role: '', text: `사용자 승인 대기 — /ak:approve <id> 로 ${n.status}` };
  if (n.gate === 'command') return { status: n.status, kind: 'command', role: '', text: `사용자가 /ak:${n.command} <id> 입력` };
  if (n.gate === 'check') return { status: n.status, kind: 'check', role: '', text: `기계 검사 — ak playbook run ${p.name} ${n.status} . <id>` };
  if (n.gate === 'rubric') return { status: n.status, kind: 'rubric', role, text: `채점 — ${role} 에게 기준표(ak playbook rubric ${p.name} ${n.status})와 함께 맡김` };
  if (role) return { status: n.status, kind: 'role', role, text: `${n.status} — ${role} 에게 맡김` };
  return { status: n.status, kind: 'conductor', role: '', text: `${n.status} — 지휘자가 진행` };
}

// 내장 플레이북 전체의 역할 (자체 roles/ 에 지침이 있는 것) → [{ role, playbook }]
function playbookRoles() {
  const out = [];
  for (const n of builtinNames()) {
    const dir = path.join(BUILTIN, n, 'roles');
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => /^[a-z0-9][a-z0-9-]*\.md$/.test(x)).sort() : [])
      out.push({ role: f.slice(0, -3), playbook: n });
  }
  return out;
}

// 내장 플레이북 전체의 independent 짝 (중복 제거)
function pairs() {
  const seen = new Set(), out = [];
  for (const n of builtinNames()) {
    for (const x of load(n).independent || []) {
      const k = [...x].sort().join(' ');
      if (!seen.has(k)) { seen.add(k); out.push(x); }
    }
  }
  return out;
}

// check 관문: 플레이북 폴더의 검사 스크립트를 작업 폴더에서 차례로 실행한다 (작업자가 고칠 수 있는 프로젝트 파일은 실행하지 않음)
//   스크립트 약속: 작업 폴더가 현재 폴더, 환경변수 AK_PLAYBOOK·AK_STATUS·AK_WORKDIR·AK_TASK_ID(작업 id). 통과 0, 미달은 0 이 아닌 코드와 이유(표준 출력)
function runChecks(ref, status, workdir, taskId) {
  if (taskId !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(taskId)) throw Error("작업 id 형식 확인: " + taskId);
  const { p, s } = stageOf(ref, status, 'check');
  const list = problems(ref);
  if (list.length) throw Error(`${p.name} 플레이북 검사 실패 — ak playbook check ${p.name}`);
  if (!fs.existsSync(workdir) || !fs.statSync(workdir).isDirectory()) throw Error('작업 폴더가 없습니다: ' + workdir);
  const { execFileSync } = require('child_process');
  const { redact } = require('./evidence');
  const timeout = Math.max(1, Number(process.env.AK_CHECK_TIMEOUT) || 120) * 1000;
  return s.run.map((rel) => {
    const env = { ...process.env, AK_PLAYBOOK: p.name, AK_STATUS: status, AK_WORKDIR: path.resolve(workdir), AK_TASK_ID: taskId || "" };
    try {
      const out = execFileSync(process.execPath, [path.join(p.dir, rel)], { cwd: workdir, env, timeout, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      return { check: rel, ok: true, output: redact(out || '').trim() };
    } catch (e) {
      const why = e.code === 'ETIMEDOUT' || e.signal === 'SIGTERM' ? `시간 초과 (${timeout / 1000}초)` : `종료코드 ${e.status ?? '?'}`;
      return { check: rel, ok: false, why, output: redact(`${e.stdout || ''}${e.stderr || ''}`).trim() };
    }
  });
}

// rubric 관문: 채점 역할에게 붙일 기준표와 판정 형식 (판정 형식은 리뷰와 같아 review.md·승인 훅 검사를 그대로 쓴다)
function rubricText(ref, status) {
  const { p, s } = stageOf(ref, status, 'rubric');
  const body = s.rubric ? fs.readFileSync(path.join(p.dir, s.rubric), 'utf8').replace(/^\uFEFF/, '').trim()
    : `(이 단계의 기준표 파일은 없다. 역할 지침 roles/${s.do}.md 의 검토 항목으로 채점한다.)`;
  return [`## 채점 기준 (${p.name} · ${status})`, '', body, '', '## 판정 형식',
    '- 기준표 항목마다 통과·미달과 근거(파일·줄·문장)를 적는다. 근거 없는 감점·칭찬은 쓰지 않는다.',
    '- 기계 검사로 확인하지 못한 범위를 "확인하지 못한 것" 으로 따로 적는다.',
    '- 파일을 고치지 않는다.',
    '- 맨 끝에 한 줄로: `판정: PASS` · `판정: PASS_WITH_NOTES` · `판정: CHANGES_REQUIRED` 중 하나.'].join('\n') + '\n';
}

// 결과에서 판정 읽기 → PASS | PASS_WITH_NOTES | CHANGES_REQUIRED | null(없음·서로 다른 판정이 섞임)
function verdict(text) {
  const re = /^[ \t]*(?:[-*][ \t]*)?\**[ \t]*(?:판정|Verdict)[ \t]*\**[ \t]*[:：][ \t]*\**[ \t]*`?(PASS_WITH_NOTES|PASS|CHANGES_REQUIRED)\b/gm;
  const found = new Set([...String(text).matchAll(re)].map((m) => m[1]));
  return found.size === 1 ? [...found][0] : null;
}

module.exports = { load, problems, steps, builtinNames, isApprovalStatus, runChecks, rubricText, verdict, inside, order, locks, next, playbookRoles, pairs };

if (require.main === module) {
  const [cmd, ref, status, workdir] = process.argv.slice(2);
  const usage = () => {
    console.error('사용법: ak playbook list | show <이름> | check <이름|폴더>');
    console.error('        ak playbook run <이름> <상태> [작업 폴더] [작업 id]   기계 검사 관문 실행 (통과 0 / 미달 1)');
    console.error('        ak playbook rubric <이름> <상태>            채점 관문의 기준표·판정 형식');
    console.error('        ak playbook verdict <결과 파일>             판정 읽기 (PASS·PASS_WITH_NOTES 0 / CHANGES_REQUIRED 1 / 없음 3)');
    console.error('        ak playbook next <이름> <상태>              다음 할 일 (상태<TAB>종류<TAB>역할<TAB>안내)');
    console.error('        ak playbook roles | pairs                 플레이북 역할 목록 · 다른 엔진이어야 하는 역할 짝');
    console.error('        ak playbook team <작업 id>                즉석 편성(team.json·roles/) 검사와 승인 화면용 요약 (통과 0 / 문제 1)');
    console.error('        ak playbook scope <작업 id> <역할>        즉석 편성에서 그 역할의 쓰기 범위 (delegate.sh 용)');
    console.error('        ak playbook save-team <작업 id> <이름>     끝난 편성을 .agents/teams/<이름>/ 에 틀로 저장 · teams: 저장된 편성 목록');
    process.exit(2);
  };
  try {
    if (cmd === 'next' && ref && status) { const n = next(ref, status); console.log([n.status, n.kind, n.role, n.text].join('\t')); process.exit(0); }
    if (cmd === 'roles') { for (const r of playbookRoles()) console.log(r.role + '\t' + r.playbook); process.exit(0); }
    if (cmd === 'pairs') { for (const x of pairs()) console.log(x.join(' ')); process.exit(0); }
    if (cmd === 'run' && ref && status) {
      const results = runChecks(ref, status, workdir || process.cwd(), process.argv[6]);
      for (const r of results) {
        console.log(`${r.ok ? '✔' : '✖'} ${r.check}${r.ok ? '' : ' — ' + r.why}`);
        if (r.output) console.log(r.output.split('\n').slice(-20).map((l) => '    ' + l).join('\n'));
      }
      const failed = results.filter((r) => !r.ok).length;
      console.log(failed ? `기계 검사 미달 ${failed}개 / ${results.length}개` : `기계 검사 모두 통과 (${results.length}개)`);
      process.exit(failed ? 1 : 0);
    }
    if (cmd === 'rubric' && ref && status) {
      // 작업 id 를 주면 그 작업 편성(team.json)의 기준을 덧붙인다 (즉석 편성)
      process.stdout.write(rubricText(ref, status) + (workdir ? require('./custom-team').rubricExtra(workdir) : ''));
      process.exit(0);
    }
    if (cmd === 'team' && ref) {
      const ct = require('./custom-team');
      const list = ct.problems(ref);
      if (list.length) { console.log(`✖ 편성 '${ref}' 문제 ${list.length}개`); for (const m of list) console.log('  - ' + m); process.exit(1); }
      process.stdout.write(ct.summary(ref));
      process.exit(0);
    }
    if (cmd === 'scope' && ref && status) { console.log(require('./custom-team').scope(ref, status)); process.exit(0); }
    if (cmd === 'save-team' && ref && status) {
      const r2 = require('./custom-team').save(ref, status);
      console.log(`✔ 편성을 ${r2.dest} 에 저장 (역할 지침 ${r2.roles.length}개). 다음 즉석 편성의 초안으로 쓸 수 있습니다 — 커밋하면 팀원도 씁니다.`);
      process.exit(0);
    }
    if (cmd === 'teams') { for (const t of require('./custom-team').saved()) console.log(t.name + '\t' + t.goal); process.exit(0); }
    if (cmd === 'verdict' && ref) {
      const v = verdict(fs.readFileSync(ref, 'utf8'));
      if (!v) { console.log('판정 없음 (또는 서로 다른 판정이 섞임) — 결과를 받아들이지 말고 다시 채점'); process.exit(3); }
      console.log(v);
      process.exit(v === 'CHANGES_REQUIRED' ? 1 : 0);
    }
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
