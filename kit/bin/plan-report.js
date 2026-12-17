'use strict';
const { inspect, start, closed } = require('./feature-state');
const [format, roles, rule, note, ...requested] = process.argv.slice(2);
const stages = [
  ['설계 검토', 'design-reviewer'], ['되읽기', 'spec-reader'], ['스펙 승인'],
  ['테스트', 'test-writer'], ['테스트 승인'], ['구현', 'implementer'],
  ['리뷰', 'reviewer'], ['문서', 'doc-writer'], ['병합 확인']
];
const workflow = require('./workflow');
const controls = {'design-reviewer':'design-review','spec-reader':'spec-review',reviewer:'review','doc-writer':'docs'};
function build() {
  const data=workflow.load();
  let preview=Object.keys(data.pending).length>0;
  const team = new Map(JSON.parse(roles).map(r => [r.role, r]));
  const features = [], groups = [], warnings = note ? [note] : [];
  let delegations = 0, newWorktrees = 0, reusedWorktrees = 0;
  const targets=inspect(requested);
  const multiple=targets.filter(f=>f.status==='tests-approved'&&!f.blockers.length).length>1;
  for (const f of targets) {
    const { id, worktree, blockers } = f;
    if (!requested.length && closed(f.status) && !f.specDirty) continue;
    if (f.playbook !== 'dev') {   // 개발이 아닌 작업: 플레이북의 남은 단계 (worktree 없음)
      if (rule === '3') blockers.push('역할 배정 위반');
      const steps = playbookSteps(f, team);
      delegations += steps.filter(s => s.role).length;
      features.push({ ...f, settings: {}, steps });
      continue;
    }
    if (worktree === '재사용' && !closed(f.status)) reusedWorktrees++;
    if (worktree === '생성') newWorktrees++;
    const from = f.type === 'bug' && f.status === 'draft' ? 3 : start.get(f.status);
    const settings=workflow.resolve(data,id,preview && !blockers.length,f.status);
    if (preview && !data.tasks['id:'+id] && !blockers.length && !closed(f.status)) {
      warnings.push(id+'에 일회 설정을 가정했습니다. 실제로 먼저 시작하는 작업에 적용됩니다.');
      preview=false;
    }
    const batch=settings.parallel==='auto'&&f.progress?require('./parallel').batch(f.progress.rows):[];
    data.batch=batch.length>0;
    const steps = stages.slice(from).map(([label, role]) => {
      if (!role) return { label: f.type === 'bug' && label === '테스트 승인' ? '버그·재현 테스트 승인' : label, user: true };
      const mode=role==='implementer'?require('./implementation').mode(data,settings,multiple):settings[controls[role]];
      if (mode==='off' || mode==='direct') return {label:label+(mode==='direct'?' (직접 작성)':' (독립 검토 생략)'), mode};
      if (mode==='ask') label+=' (실행 여부 확인)';
      const r = team.get(role);
      if (!r) throw Error('역할 배정 누락: ' + role);
      if(role==='implementer'&&data.batch){
        label+=' (독립 후보 '+batch.map(r=>r.key).join(', ')+')';
        delegations+=batch.length-1;
      }
      delegations++;
      return { label, role, engine: r.engine, model: r.model || r.default_model };
    });
    const design=steps.find(s=>s.role==='design-reviewer');
    if(design&&settings.challenge!=='off'){
      if(workflow.challenge(settings,false)){
        steps.splice(steps.indexOf(design)+1,0,{...design,label:'독립 반론'});
        delegations++;
      } else warnings.push(id+' 설계 검토 결정·위험도에 따라 독립 반론 1회 추가 가능');
    }
    if (rule === '3') blockers.push('역할 배정 위반');
    features.push({ ...f, settings, steps });
    if (f.status !== 'tests-approved' || blockers.length) continue;
    if(settings.implementation==='direct') {groups.push({parallelSafe:false,ids:[id]});continue;}
    const last = groups[groups.length - 1];
    if (f.parallelSafe && last?.parallelSafe && last.ids.length < 3) last.ids.push(id);
    else groups.push({ parallelSafe: f.parallelSafe, ids: [id] });
  }
  return { conductor: process.env.AK_CONDUCTOR, features, warnings, groups, delegations, newWorktrees, reusedWorktrees };
}

function playbookSteps(f, team) {
  const pb = require('./playbook'), p = pb.load(f.playbook), seq = pb.order(f.playbook);
  let at = seq.indexOf(f.status);
  if (at < 0) at = seq.indexOf((p.stages.find(s => s.status === f.status) || {}).alt);
  const { label } = require('./role-meta');
  return seq.slice(at + 1).map((status) => {
    const s = p.stages.find(x => x.status === status);
    const role = s.do && s.do !== 'conductor' ? s.do : '';
    if (s.gate === 'human' || s.gate === 'command') return { label: status + ' (사용자 확인)', user: true };
    if (s.gate === 'check') return { label: status + ' (기계 검사)', mode: 'check' };
    if (!role) return status === 'done' ? { label: '끝', user: true } : { label: status, mode: 'conductor' };
    const r = team.get(role);
    if (!r) throw Error('역할 배정 누락: ' + role);
    return { label: label(role) + (s.gate === 'rubric' ? ' 채점' : ''), role, engine: r.engine, model: r.model || r.default_model };
  });
}

function display(plan) {
  console.log('실행 전 계획 · 지휘자 ' + plan.conductor);
  for (const warning of plan.warnings) console.log(warning);
  if (!plan.features.length) console.log('진행할 기능이 없습니다.');
  for (const f of plan.features) {
    console.log('\n' + f.id + ' · ' + f.status + (f.playbook && f.playbook !== 'dev' ? ' · ' + f.playbook + ' 플레이북' : ' · worktree ' + f.worktree));
    if (f.progress) console.log('  '+require('./steps').summary(f.progress));
    if (f.dependencies.length) console.log('  선행 기능  ' + f.dependencies.join(', '));
    for (const reason of f.blockers) console.log('  ⚠ ' + reason);
    for (const step of f.steps) console.log('  ' + step.label + '  ' +
      (step.mode ? '→ 지휘자' : step.user ? '→ 사용자 확인' : [step.role, step.engine, step.model].join(' · ')));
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
