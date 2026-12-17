'use strict';
// 계획은 승인 후 수정하지 않는다. 작업별 진행은 구현 브랜치의 커밋에서 복원한다.
const {fs,path,git,root,valid,main}=require('./project-tools');
const {redact}=require('./evidence');
const read=file=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n').trimEnd();
const normalize=text=>text.replace(/\r\n/g,'\n').replace(/^---\n[\s\S]*?\n---(?=\n|$)/,
  header=>header.replace(/^(status|updated):.*$/gm,'')).trimEnd();

function parse(plan,spec) {
  const [intro,...parts]=plan.split(/^### /m);
  if (!parts.length || !/^공통 제약:[ \t]*\S/m.test(intro)) throw Error('구현 계획의 공통 제약과 작업 목록 확인');
  const section=spec.split(/^## 수용 기준.*$/m)[1]?.split(/^## /m)[0];
  const criteria=new Set((section ?? spec).match(/\bAC-\d+\b/g));
  const covered=new Set();
  const seen=new Set();
  const tasks=parts.map(part=>{
    const [title,...lines]=part.split('\n');
    const key=title.split(/\s/)[0];
    if (!/^T[1-9]\d* \S/.test(title) || seen.has(key)) throw Error('작업 번호와 제목 확인 (중복 금지)');
    function field(label) {
      const rows=lines.filter(l=>l.startsWith('- '+label+':'));
      const value=rows[0]?.slice(label.length+3).trim();
      if (rows.length!==1 || !value) throw Error(key+' — '+label+' 확인');
      return value;
    }
    const deps=field('선행');
    if (deps!=='없음' && deps.split(',').some(v=>!seen.has(v.trim())))
      throw Error(key+' — 선행 작업이 없거나 순서가 잘못되었습니다.');
    const ac=field('수용 기준').match(/\bAC-\d+\b/g);
    if (!ac || ac.some(a=>!criteria.has(a))) throw Error(key+' — 스펙의 수용 기준 번호 확인');
    ac.forEach(a=>covered.add(a));
    const files=redact(field('파일')).split(',').map(s=>s.trim().replace(/ (생성|수정|삭제)$/,''));
    const marks=lines.filter(line=>line.startsWith('- 병렬:'));
    const isolated=marks.length===1&&marks[0]==='- 병렬: 계약 확정, 테스트 독립, 환경 격리';
    field('검증');
    seen.add(key);
    return {key,title:redact(title),files,isolated,deps:deps==='없음'?[]:deps.split(',').map(s=>s.trim())};
  });
  const missing=[...criteria].filter(k=>!covered.has(k));
  if (missing.length) throw Error('계획에 빠진 수용 기준: '+missing.join(', '));
  return tasks;
}

function inspect(id,wt,branch) {
  const dir='specs/'+id+'/', plan=dir+'implementation-plan.md', spec=dir+'spec.md';
  const has=fs.existsSync(plan);
  if (!has && !fs.existsSync(path.join(wt,plan))) return null;
  if (!has) throw Error('메인 체크아웃의 구현 계획이 없습니다.');
  const rows=parse(read(plan),read(spec));
  const result={plan,rows,base:git('rev-parse','HEAD'),completed:0};
  if (!branch) return result;
  if (!['tests/'+id,'impl/'+id].includes(branch)) throw Error('기능 브랜치 확인');
  const testRef='refs/heads/tests/'+id;
  const work=(...args)=>git('-C',wt,...args);
  result.tests=git('rev-parse','--verify',testRef);
  result.head=work('rev-parse','HEAD');
  git('merge-base','--is-ancestor',result.tests,result.head);
  if (git('status','--porcelain','--',spec,plan) || work('status','--porcelain','--',spec,plan) ||
      git('show',result.tests+':'+plan).replace(/\r\n/g,'\n')!==read(plan) ||
      read(path.join(wt,plan))!==read(plan) ||
      normalize(git('show',result.tests+':'+spec))!==normalize(read(spec)) ||
      normalize(read(path.join(wt,spec)))!==normalize(read(spec)))
    throw Error('계획·스펙이 테스트 기준 또는 작업 폴더와 다릅니다. 승인 이력과 인계 자료 확인');
  const conf='.agents/project.conf';
  const patterns=fs.existsSync(conf) && read(conf).match(/^TEST_GLOBS="([^"]+)"/m);
  if (patterns) {
    const paths=patterns[1].trim().split(/\s+/);
    if (work('diff','--name-only',result.tests,'--',...paths) ||
        work('status','--porcelain','--untracked-files=all','--',...paths))
      throw Error('승인된 테스트와 작업 폴더가 다릅니다. 테스트 잠금 확인');
  }
  const commits=work('log','--first-parent','--reverse','--format=%H%x00%B%x00',result.tests+'..'+result.head).split('\0');
  for (let i=0;i+1<commits.length;i+=2) {
    const body=commits[i+1];
    const tags=body.match(/^AK-Step:.*$/gm);
    if (!tags) continue;
    const row=rows[result.completed];
    const test=body.match(/^AK-Test: pass[ \t]+(\S.*)$/m);
    if (!row || tags.length!==1 || tags[0].trim()!=='AK-Step: '+row.key || !test)
      throw Error('작업 커밋의 순서·중복·관련 테스트 결과 확인');
    row.commit=commits[i].trim();
    row.test=redact(test[1]);
    result.completed++;
  }
  require('./parallel').progress(id,result);
  return result;
}
function summary(data) {
  return '작업 '+data.completed+'/'+data.rows.length+' · '+(data.rows[data.completed]?.title || '관련 테스트 완료 (전체 검증 별도)');
}
module.exports={inspect,summary};
if (require.main===module) main(()=>{
  const args=process.argv.slice(2), [id,mode]=args;
  if(valid(id)&&mode==='parallel'&&args.length<=4){
    process.chdir(root());
    return require('./parallel').change(id,process.cwd()+'.worktrees/'+id,...args.slice(2));
  }
  if (!valid(id) || args.length>2 || (mode && !['--json','--check'].includes(mode)))
    throw Error('사용법: ak steps <id> [--json | --check]');
  process.chdir(root());
  const {status}=require('./feature-state').spec(id);
  if (status==='no-change') {
    if (mode==='--check') throw Error('변경 없음으로 닫힌 기능입니다.');
    const message='변경 없음으로 닫힌 기능이라 진행할 작업이 없습니다.';
    return console.log(mode==='--json' ? JSON.stringify({status,message}) : message);
  }
  const wt=process.cwd()+'.worktrees/'+id;
  const active=['tests-approved','implementing','in-review','review-passed','review-skipped','documented','ready','pushed','done'].includes(status);
  if (active && !fs.existsSync(path.join(wt,'.git'))) {
    if (status!=='done' || mode==='--check') throw Error('작업 폴더가 없습니다. ak resume으로 확인하세요.');
    const message='완료한 기능의 작업 폴더가 정리되어 커밋별 진행은 확인할 수 없습니다.';
    return console.log(mode==='--json' ? JSON.stringify({status,message}) : message);
  }
  const branch=active ? git('-C',wt,'branch','--show-current') : null;
  if (active && branch!==(status==='tests-approved'?'tests/':'impl/')+id) throw Error('작업 브랜치 확인');
  const data=inspect(id,wt,branch);
  if (mode==='--json') return console.log(JSON.stringify(data));
  if (!data && mode==='--check') throw Error('확인할 작업별 구현 계획이 없습니다.');
  if (!data) return console.log('별도 계획 없음 · 스펙과 승인된 테스트 기준으로 진행');
  console.log(data.plan+' · 메인 '+data.base);
  if (branch) console.log('테스트 기준 '+data.tests+' · 작업 '+data.head);
  for (const row of data.rows) console.log(row.title+' · '+(row.phase&&row.commit?'통합 ':'')+(row.commit ? row.commit.slice(0,10)+' 관련 테스트 통과 '+row.test : row.phase||'남음'));
  console.log(summary(data));
  if(branch&&data.completed<data.rows.length){
    const workflow=require('./workflow'), cfg=workflow.load(), settings=workflow.resolve(cfg,id,false,status);
    if(settings.parallel==='auto'&&settings.implementation!=='direct'&&!data.rows.some(r=>!r.commit&&r.phase)){
      const candidates=require('./parallel').batch(data.rows);
      console.log(candidates.length?'독립 후보 '+candidates.map(r=>r.key).join(', ')+' · 계약과 실행 환경 재확인':'순차 진행');
    }
  }
  if (mode==='--check' && (!active || data.completed!==data.rows.length)) throw Error('구현 작업 완료 기록 확인 필요');
});
