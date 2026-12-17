'use strict';
// 즉석 편성(custom 플레이북)의 편성 파일 검사·요약·저장 — 설계안 docs/proposals/playbooks.md 8절
//   specs/<id>/team.json      { goal, steps: [{ role, task, out: [경로], after: [앞 단계 번호] }], checks: [내장 검사 이름], rubric: [기준] }
//   specs/<id>/roles/<역할>.md 이 작업에서만 쓰는 역할 지침 (키트·내장 플레이북 역할과 이름이 겹치면 안 됨)
// 둘 다 사용자 승인(approved) 뒤 잠긴다 (승인 훅). 기계 검사는 키트 내장 검사만 이름으로 고른다 — 작업자가 쓴 스크립트는 실행하지 않는다.
// 프로젝트 폴더(메인 체크아웃)에서 실행한다.
const fs = require('fs');
const path = require('path');
const roleMeta = require('./role-meta');

const KIT = process.env.AGENT_KIT_HOME || path.join(__dirname, '..');
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const NAME = /^[a-z][a-z0-9-]*$/;
const MAX_STEPS = 10, MAX_RUBRIC = 20;
const CHECK_NAMES = ['structure', 'links', 'citations'];   // reference/playbooks/_lib/doc.js 의 CHECKS
const read = (f) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
const str = (v) => typeof v === 'string' && v.trim() !== '';
const relOk = (p) => str(p) && !path.isAbsolute(p) && !/^[a-zA-Z]:/.test(p) && !p.split(/[\\/]/).includes('..');

function taskDir(id, root = process.cwd()) {
  if (!ID.test(id || '')) throw Error('작업 id 형식 확인: ' + id);
  return path.join(root, 'specs', id);
}

// 역할 찾기: 키트 개발 역할(거부) → 내장 플레이북 역할 → 이 작업의 역할
function roleSource(id, role, root = process.cwd()) {
  if (fs.existsSync(path.join(KIT, 'roles', role + '.md'))) return { kind: 'dev' };
  const found = roleMeta.fileOf(role, KIT);
  if (fs.existsSync(found) && !found.startsWith(path.join(KIT, 'roles'))) return { kind: 'kit', file: found, playbook: path.basename(path.dirname(path.dirname(found))) };
  const own = path.join(taskDir(id, root), 'roles', role + '.md');
  if (fs.existsSync(own)) return { kind: 'task', file: own };
  return { kind: 'none' };
}

function load(id, root = process.cwd()) {
  const file = path.join(taskDir(id, root), 'team.json');
  if (!fs.existsSync(file)) throw Error(`specs/${id}/team.json 이(가) 없습니다.`);
  try { return JSON.parse(read(file)); } catch (e) { throw Error(`specs/${id}/team.json JSON 형식 오류 (${e.message})`); }
}

// 문제 목록 (비면 통과)
function problems(id, root = process.cwd()) {
  const out = [];
  const bad = (m) => out.push(m);
  let t;
  try { t = load(id, root); } catch (e) { return [e.message]; }
  if (!t || typeof t !== 'object' || Array.isArray(t)) return ['team.json 은 객체여야 함'];
  const known = ['goal', 'steps', 'checks', 'rubric'];
  for (const k of Object.keys(t)) if (!known.includes(k)) bad(`모르는 항목 '${k}' (쓸 수 있는 것: ${known.join(', ')})`);
  if (!str(t.goal)) bad('goal(한 줄 목표)이 필요');
  const steps = Array.isArray(t.steps) ? t.steps : [];
  if (!steps.length) bad('steps 에 작업이 하나 이상 있어야 함');
  if (steps.length > MAX_STEPS) bad(`steps 는 ${MAX_STEPS}개까지 (나눠서 여러 작업으로)`);
  const own = 'specs/' + id + '/';
  const forbidden = (p) => {
    const n = p.replace(/\\/g, '/').replace(/^(\.\/)+/, '');
    if (n === '' || n === '.' || n === '/' || n === './') return '작업 폴더 전체';
    if (/^(\.git|\.githooks|\.agents|\.claude)(\/|$)/i.test(n)) return '키트·git 설정 폴더';
    // 폴더(끝이 /)는 그 아래 전부라서 요청서·편성 파일을 품으면 안 된다
    if (n.endsWith('/') && own.toLowerCase().startsWith(n.toLowerCase())) return '요청서·편성 파일을 품은 폴더';
    if (n === own + 'spec.md' || n === own + 'team.json' || n === own + 'document.json' || n.startsWith(own + 'roles/')) return '요청서·편성 파일 (승인 뒤 잠김)';
    if (/^specs\//.test(n) && !n.startsWith(own)) return '다른 작업의 폴더';
    return '';
  };
  let writers = 0;
  steps.forEach((s, i) => {
    const at = `steps ${i + 1}`;
    if (!s || typeof s !== 'object') { bad(`${at}: 객체여야 함`); return; }
    for (const k of Object.keys(s)) if (!['role', 'task', 'out', 'after'].includes(k)) bad(`${at}: 모르는 항목 '${k}'`);
    if (!NAME.test(s.role || '')) { bad(`${at}: role 은 영문 소문자·숫자·- (${s.role})`); return; }
    if (/key|secret|token/i.test(s.role)) bad(`${at}: 역할 이름에 key·secret·token 을 쓰지 않음 (Codex 가 설정을 지움)`);
    if (!str(s.task)) bad(`${at}: task(할 일)가 필요`);
    const src = roleSource(id, s.role, root);
    if (src.kind === 'dev') bad(`${at}: '${s.role}' 는 개발 역할 — 개발 일은 /ak:spec 으로 (즉석 편성에서는 쓰지 않음)`);
    if (src.kind === 'none') bad(`${at}: 역할 '${s.role}' 의 지침이 없음 (specs/${id}/roles/${s.role}.md 를 쓰거나 내장 역할을 고름)`);
    const readonly = src.file ? roleMeta.parse(read(src.file), s.role).readonly : false;
    const outs = s.out === undefined ? [] : s.out;
    if (!Array.isArray(outs) || !outs.every((p) => typeof p === 'string')) bad(`${at}: out 은 경로 목록`);
    else {
      if (readonly && outs.length) bad(`${at}: 읽기 전용 역할 '${s.role}' 는 파일을 만들지 않음 — out 을 비움 (결과는 결과 메시지)`);
      if (!readonly && !outs.length) bad(`${at}: out(만들 파일·폴더)이 하나 이상 필요`);
      if (!readonly && outs.length) writers++;
      for (const p of outs) {
        if (!relOk(p)) bad(`${at}: out '${p}' 는 작업 폴더 안의 상대 경로여야 함`);
        else if (forbidden(p)) bad(`${at}: out '${p}' 는 쓸 수 없는 곳 — ${forbidden(p)}`);
      }
    }
    if (s.after !== undefined && !(Array.isArray(s.after) && s.after.every((n) => Number.isInteger(n) && n >= 1 && n <= i)))
      bad(`${at}: after 는 앞 단계 번호 목록 (1 ~ ${i})`);
  });
  if (steps.length && !writers) bad('결과물을 만드는(읽기 전용이 아닌) 단계가 하나 이상 있어야 함');
  const checks = t.checks === undefined ? [] : t.checks;
  if (!Array.isArray(checks) || !checks.every((c) => CHECK_NAMES.includes(c)))
    bad(`checks 는 키트 내장 검사 이름 목록 (${CHECK_NAMES.join(', ')}) — 직접 쓴 스크립트는 실행하지 않음`);
  else if (checks.length && !fs.existsSync(path.join(taskDir(id, root), 'document.json')))
    bad(`checks 를 쓰려면 specs/${id}/document.json (output·sections 등)이 필요`);
  const rubric = t.rubric;
  if (!Array.isArray(rubric) || !rubric.length || rubric.length > MAX_RUBRIC || !rubric.every(str))
    bad(`rubric 은 이 작업의 채점 기준 1~${MAX_RUBRIC}개 (글자 목록)`);
  // 이 작업의 역할 지침: 이름 규칙과 겹침 검사 (쓰지 않는 파일도 승인 대상이라 함께 본다)
  const rolesDir = path.join(taskDir(id, root), 'roles');
  if (fs.existsSync(rolesDir)) {
    for (const f of fs.readdirSync(rolesDir)) {
      const r = f.replace(/\.md$/, '');
      if (!/\.md$/.test(f) || !NAME.test(r)) { bad(`roles/${f}: 역할 지침은 <영문 소문자 이름>.md`); continue; }
      if (fs.existsSync(path.join(KIT, 'roles', f)) || roleMeta.fileOf(r, KIT) !== path.join(KIT, 'roles', f))
        bad(`roles/${f}: 키트·내장 플레이북 역할과 이름이 같음 — 다른 이름으로`);
      const m = (read(path.join(rolesDir, f)).match(/^---\r?\n[\s\S]*?^role:[ \t]*(\S+)/m) || [])[1];
      if (m && m !== r) bad(`roles/${f}: 머리말 role '${m}' 이 파일 이름과 다름`);
      if (/key|secret|token/i.test(r)) bad(`roles/${f}: 역할 이름에 key·secret·token 을 쓰지 않음`);
    }
  }
  return out;
}

// 승인 화면용 요약 (Markdown)
function summary(id, root = process.cwd()) {
  const t = load(id, root);
  const lines = [`편성 '${id}' — 목표: ${t.goal}`, '', '| # | 역할 | 지침 | 할 일 | 결과물 | 먼저 끝날 단계 |', '|---|---|---|---|---|---|'];
  (t.steps || []).forEach((s, i) => {
    const src = roleSource(id, s.role, root);
    const where = src.kind === 'task' ? `이 작업 (roles/${s.role}.md)` : src.kind === 'kit' ? `키트 (${src.playbook})` : '?';
    const ro = src.file && roleMeta.parse(read(src.file), s.role).readonly ? ' · 읽기 전용' : '';
    lines.push(`| ${i + 1} | ${s.role}${ro} | ${where} | ${String(s.task).replace(/\|/g, '\\|')} | ${(s.out || []).join(', ') || '(결과 메시지)'} | ${(s.after || []).join(', ') || '-'} |`);
  });
  lines.push('', `기계 검사: ${(t.checks || []).length ? t.checks.join(', ') : '없음 — 채점(task-reviewer)과 사용자 확인만'}`);
  lines.push(`이 작업의 채점 기준 ${(t.rubric || []).length}개:`, ...(t.rubric || []).map((r) => '- ' + r));
  return lines.join('\n') + '\n';
}

// 역할의 쓰기 범위 정규식 (delegate.sh): 그 역할이 맡은 모든 단계의 out. 폴더(끝이 /)는 그 아래 전부
function scope(id, role, root = process.cwd()) {
  const list = problems(id, root);
  if (list.length) throw Error(`편성 '${id}' 에 문제가 있어 맡기지 않습니다 — ak playbook team '${id}'\n  - ` + list.join('\n  - '));
  const t = load(id, root);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = [];
  if (!(t.steps || []).some((s) => s && s.role === role)) throw Error(`'${role}' 는 편성(specs/${id}/team.json)에 없는 역할입니다.`);
  for (const s of t.steps || []) {
    if (s.role !== role) continue;
    for (const p of s.out || []) {
      const n = p.replace(/\\/g, '/').replace(/^\.\//, '');
      parts.push(n.endsWith('/') ? esc(n) : esc(n) + '$');
    }
  }
  return parts.length ? '^(' + parts.join('|') + ')' : '';
}

// 이 작업의 채점 기준 (rubric 출력 뒤에 붙임)
function rubricExtra(id, root = process.cwd()) {
  const t = load(id, root);
  if (!Array.isArray(t.rubric) || !t.rubric.length) return '';
  return '\n## 이 작업의 기준\n' + t.rubric.map((r) => '- ' + r).join('\n') + '\n';
}

// 끝난 작업의 편성을 프로젝트에 틀로 저장 (.agents/teams/<이름>/) — 다음 작업의 초안으로만 쓰고 매번 다시 승인받는다
function save(id, name, root = process.cwd()) {
  if (!NAME.test(name || '')) throw Error('편성 이름은 영문 소문자·숫자·-: ' + name);
  const list = problems(id, root);
  if (list.length) throw Error('편성 검사 실패 — ak playbook team ' + id);
  const dest = path.join(root, '.agents', 'teams', name);
  if (fs.existsSync(dest)) throw Error(`이미 있는 편성 이름입니다: .agents/teams/${name}`);
  const own = 'specs/' + id + '/';
  const text = read(path.join(taskDir(id, root), 'team.json')).split(own).join('specs/<id>/');
  fs.mkdirSync(path.join(dest, 'roles'), { recursive: true });
  fs.writeFileSync(path.join(dest, 'team.json'), text);
  const rolesDir = path.join(taskDir(id, root), 'roles');
  const copied = [];
  if (fs.existsSync(rolesDir)) for (const f of fs.readdirSync(rolesDir).filter((x) => /\.md$/.test(x))) {
    fs.copyFileSync(path.join(rolesDir, f), path.join(dest, 'roles', f)); copied.push(f);
  }
  const doc = path.join(taskDir(id, root), 'document.json');
  if (fs.existsSync(doc)) fs.writeFileSync(path.join(dest, 'document.json'), read(doc));
  return { dest: path.relative(root, dest).replace(/\\/g, '/'), roles: copied };
}

function saved(root = process.cwd()) {
  const dir = path.join(root, '.agents', 'teams');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((n) => NAME.test(n) && fs.existsSync(path.join(dir, n, 'team.json'))).sort().map((n) => {
    let goal = '?';
    try { goal = JSON.parse(read(path.join(dir, n, 'team.json'))).goal || '?'; } catch (e) { goal = '(team.json 형식 오류)'; }
    return { name: n, goal };
  });
}

module.exports = { problems, summary, scope, rubricExtra, save, saved, roleSource, CHECK_NAMES };
