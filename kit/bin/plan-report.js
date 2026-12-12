'use strict';
// plan.sh가 메인 체크아웃에서 호출한다. 프로젝트 파일은 데이터로만 읽는다.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const [format, roles, rule, note, ...requested] = process.argv.slice(2);
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const stages = [
  ['설계 검토', 'design-reviewer'], ['되읽기', 'spec-reader'], ['스펙 승인'],
  ['테스트', 'test-writer'], ['테스트 승인'], ['구현', 'implementer'],
  ['리뷰', 'reviewer'], ['문서', 'doc-writer'], ['병합 확인']
];
const start = new Map(Object.entries({
  draft: 0, approved: 3, 'tests-draft': 4, 'tests-approved': 5,
  implementing: 5, 'in-review': 6, 'review-passed': 7, documented: 8, done: 9
}));
const read = f => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const git = (...args) => execFileSync('git', ['--no-optional-locks', ...args], { windowsHide: true, encoding: 'utf8' });
const unquote = s => s.trim().replace(/^(['"])(.*)\1$/, '$2');

// 템플릿의 인라인 목록과 줄마다 -로 쓴 의존성 목록을 지원한다.
function spec(id) {
  const dir = path.join('specs', id);
  const header = read(path.join(dir, 'spec.md')).match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!header) throw Error(id + ' — spec.md 머리말을 확인하세요.');
  const fields = new Map();
  let list = false;
  for (const raw of header[1].split('\n')) {
    const line = raw.replace(/(?:^|\s+)#.*$/, '').trimEnd();
    if (!line) continue;
    if (list && /^\s*-\s+/.test(line)) {
      fields.get('depends_on').push(unquote(line.replace(/^\s*-\s+/, '')));
      continue;
    }
    list = false;
    const m = line.match(/^(id|status|type|parallel_safe|depends_on):\s*(.*)$/);
    if (!m) continue;
    const [, key, value] = m;
    if (fields.has(key)) throw Error(id + ' — 중복 항목 ' + key);
    if (key !== 'depends_on') fields.set(key, unquote(value));
    else {
      list = !value;
      if (value && !/^\[.*\]$/.test(value)) throw Error(id + ' — depends_on 목록 형식 오류');
      const inner = value.slice(1, -1).trim();
      fields.set(key, inner ? inner.split(',').map(unquote) : []);
    }
  }
  const status = fields.get('status'), type = fields.get('type') || 'feature';
  const dependencies = fields.get('depends_on') || [];
  if (!start.has(status) || (fields.has('id') && fields.get('id') !== id) ||
      !dependencies.every(d => idPattern.test(d)) || !['bug', 'feature'].includes(type))
    throw Error(id + ' — 스펙 ID·상태·종류·의존성을 확인하세요.');
  const changes = path.join(dir, 'changes.md');
  const pendingChange = fs.existsSync(changes) && /^- 결정: *(?:\(승인 후 기록\))?[ \t]*$/m.test(read(changes));
  return { id, status, type, dependencies, parallelSafe: fields.get('parallel_safe') === 'true', pendingChange };
}

function build() {
  const team = new Map(JSON.parse(roles).map(r => [r.role, r]));
  const root = process.cwd(), wtRoot = root + '.worktrees';
  const all = new Map(), selected = [...new Set(requested)];
  const ids = fs.readdirSync('specs', { withFileTypes: true })
    .filter(e => e.isDirectory() && idPattern.test(e.name) && fs.existsSync(path.join('specs', e.name, 'spec.md')))
    .map(e => e.name).sort();
  function get(id) {
    if (!all.has(id) && ids.includes(id)) all.set(id, spec(id));
    return all.get(id);
  }
  const dirty = new Set(git('status', '--porcelain', '-z', '--untracked-files=all', '--', 'specs')
    .split('\0').map(s => s.match(/^...specs\/([^/]+)\/spec\.md$/)?.[1]));
  const trees = new Map();
  for (const entry of git('worktree', 'list', '--porcelain', '-z').split('\0\0')) {
    const [location, ...info] = entry.split('\0');
    if (location.startsWith('worktree ')) trees.set(path.resolve(location.slice(9)),
      info.find(x => x.startsWith('branch '))?.slice('branch refs/heads/'.length) || 'HEAD');
  }
  const features = [], groups = [], warnings = note ? [note] : [];
  let delegations = 0, newWorktrees = 0, reusedWorktrees = 0;
  for (const id of selected.length ? selected : ids) {
    const f = get(id);
    if (!f) throw Error('기능을 찾지 못했습니다: ' + id);
    if (!selected.length && f.status === 'done' && !dirty.has(id)) continue;
    const from = f.type === 'bug' && f.status === 'draft' ? 3 : start.get(f.status);
    const steps = stages.slice(from).map(([label, role]) => {
      if (!role) return { label: f.type === 'bug' && label === '테스트 승인' ? '버그·재현 테스트 승인' : label, user: true };
      const r = team.get(role);
      if (!r) throw Error('역할 배정 누락: ' + role);
      delegations++;
      return { label, role, engine: r.engine, model: r.model || r.default_model };
    });
    const blockers = [];
    if (dirty.has(id)) blockers.push('스펙 미커밋 — 상태 확인');
    if (f.pendingChange) blockers.push('설계 변경 승인 대기');
    for (const dep of f.dependencies) {
      const other = get(dep);
      if (!other) blockers.push(dep + ' 스펙 없음');
      else if (other.status !== 'done' || dirty.has(dep)) blockers.push(dep + ' 완료 대기');
    }
    const wt = path.join(wtRoot, id), branch = trees.get(wt);
    let worktree = '없음';
    if (f.status !== 'done') {
      if (branch && fs.existsSync(path.join(wt, '.git'))) {
        const expected = ['implementing', 'in-review', 'review-passed', 'documented'].includes(f.status) ? 'impl/' : 'tests/';
        if (branch !== expected + id) {
          worktree = '브랜치 확인'; blockers.push('예상 브랜치 ' + expected + id + ' · 현재 ' + branch);
        } else {
          worktree = '재사용'; reusedWorktrees++;
          if (f.status === 'tests-approved' && git('-C', wt, 'status', '--porcelain'))
            blockers.push('worktree 미커밋 변경 — ak resume 확인');
        }
      }
      else if (branch || fs.existsSync(wt)) { worktree = '경로 충돌'; blockers.push('worktree 경로 확인'); }
      else if (from <= 3) { worktree = '생성'; newWorktrees++; }
      else { worktree = '복구 확인'; blockers.push('기존 worktree 누락 — ak resume 확인'); }
    }
    if (rule === '3') blockers.push('역할 배정 위반');
    features.push({ ...f, steps, blockers, worktree, branch: branch || null });
    if (f.status !== 'tests-approved' || blockers.length) continue;
    const last = groups[groups.length - 1];
    if (f.parallelSafe && last?.parallelSafe && last.ids.length < 3) last.ids.push(id);
    else groups.push({ parallelSafe: f.parallelSafe, ids: [id] });
  }
  return { conductor: process.env.AK_CONDUCTOR, features, warnings, groups, delegations, newWorktrees, reusedWorktrees };
}

function display(plan) {
  console.log('실행 전 계획 · 지휘자 ' + plan.conductor);
  for (const warning of plan.warnings) console.log(warning);
  if (!plan.features.length) console.log('진행할 기능이 없습니다.');
  for (const f of plan.features) {
    console.log('\n' + f.id + ' · ' + f.status + ' · worktree ' + f.worktree);
    if (f.dependencies.length) console.log('  선행 기능  ' + f.dependencies.join(', '));
    for (const reason of f.blockers) console.log('  ⚠ ' + reason);
    for (const step of f.steps) console.log('  ' + step.label + '  ' +
      (step.user ? '→ 사용자 확인' : [step.role, step.engine, step.model].join(' · ')));
    if (['implementing', 'in-review'].includes(f.status)) console.log('  진행 기록과 남은 결과는 ak resume 으로 확인하세요.');
  }
  console.log('\n구현 후보 (테스트 승인 완료 기준)');
  if (!plan.groups.length) console.log('  없음');
  plan.groups.forEach(({ ids }, i) => console.log('  ' + (i + 1) + '. ' + (ids.length > 1 ? '병렬 후보' : '단독') + '  ' + ids.join(', ')));
  console.log('예상 위임 ' + plan.delegations + '회 · worktree 생성 ' + plan.newWorktrees + '개 / 재사용 ' + plan.reusedWorktrees + '개');
  console.log('남은 역할당 1회 기준입니다. 실제 실행 전 모듈 충돌과 이전 결과를 확인하세요.');
}
try {
  const plan = build();
  if (format === 'json') console.log(JSON.stringify(plan, null, 2));
  else display(plan);
  if (rule === '3') process.exitCode = 3;
} catch (e) {
  console.error('계획 작성 실패: ' + e.message);
  process.exitCode = 1;
}
