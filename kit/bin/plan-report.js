'use strict';
const { inspect, start } = require('./feature-state');
const [format, roles, rule, note, ...requested] = process.argv.slice(2);
const stages = [
  ['설계 검토', 'design-reviewer'], ['되읽기', 'spec-reader'], ['스펙 승인'],
  ['테스트', 'test-writer'], ['테스트 승인'], ['구현', 'implementer'],
  ['리뷰', 'reviewer'], ['문서', 'doc-writer'], ['병합 확인']
];
function build() {
  const team = new Map(JSON.parse(roles).map(r => [r.role, r]));
  const features = [], groups = [], warnings = note ? [note] : [];
  let delegations = 0, newWorktrees = 0, reusedWorktrees = 0;
  for (const f of inspect(requested)) {
    const { id, worktree, blockers } = f;
    if (!requested.length && f.status === 'done' && !f.specDirty) continue;
    if (worktree === '재사용' && f.status !== 'done') reusedWorktrees++;
    if (worktree === '생성') newWorktrees++;
    const from = f.type === 'bug' && f.status === 'draft' ? 3 : start.get(f.status);
    const steps = stages.slice(from).map(([label, role]) => {
      if (!role) return { label: f.type === 'bug' && label === '테스트 승인' ? '버그·재현 테스트 승인' : label, user: true };
      const r = team.get(role);
      if (!r) throw Error('역할 배정 누락: ' + role);
      delegations++;
      return { label, role, engine: r.engine, model: r.model || r.default_model };
    });
    if (rule === '3') blockers.push('역할 배정 위반');
    features.push({ ...f, steps });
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
