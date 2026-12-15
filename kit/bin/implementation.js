'use strict';
const {fs,path,git,valid}=require('./project-tools');
const roles='TEST_WRITER IMPLEMENTER REVIEWER DOC_WRITER DESIGN_REVIEWER SPEC_READER SIMPLIFIER GITHUB'.split(' ');
function conductor() {
  const env=process.env;
  return env.AK_CONDUCTOR || (env.CLAUDECODE==='1'?'claude':env.ANTIGRAVITY_AGENT==='1'?'agy':env.CODEX_THREAD_ID?'codex':'claude');
}
function team(global,overlay='') {
  const engine=conductor();
  const values={};
  for(const line of (global+'\n'+overlay).split(/\r?\n/)){
    const m=line.match(/^\s*(?:export\s+)?(\w+)=(.*)$/);
    if(m) values[m[1]]=m[2].match(/^(["']?)([a-z]+)\1\s*(?:#.*)?$/)?.[2];
  }
  const solo=['claude','codex','agy','copilot'].includes(engine)&&roles.every(k=>values[k]===engine);
  return {engine,solo,implementer:values.IMPLEMENTER,stats:values.STATS_ENABLED!=='off',fresh:solo&&values.AK_NEW_SOLO===engine};
}
function mode(data,settings,multiple=false){
  if(settings.implementation==='direct'&&!data.team.solo) throw Error('직접 구현은 지휘자와 전체 역할이 같은 단독 구성에서만 가능합니다.');
  if(!data.team.solo||settings.implementation==='delegate') return 'delegate';
  if(settings.implementation==='direct') return 'direct';
  return multiple||(settings.parallel==='auto'&&data.batch)?'delegate':'direct';
}
function record(data,id,action,value){
  if(!valid(id)) throw Error('기능 번호 확인');
  const key='id:'+id, task=data.tasks[key];
  if(!task) throw Error('먼저 ak workflow begin 실행');
  const settings=require('./workflow').resolve(data,id);
  const f=require('./feature-state').inspect([id],'run')[0];
  if(!f || f.blockers.length || !['implementing','in-review'].includes(f.status) || f.branch!=='impl/'+id)
    throw Error('승인·작업 브랜치 확인 '+(f?.blockers.join(' ')||''));
  const wt=process.cwd()+'.worktrees/'+id;
  const work=(...args)=>git('-C',wt,...args);
  const tests=git('rev-parse','refs/heads/tests/'+id);
  work('merge-base','--is-ancestor',tests,'HEAD');
  const conf=fs.readFileSync('.agents/project.conf','utf8');
  const globs=conf.match(/^TEST_GLOBS="([^"]+)"/m)?.[1]?.trim();
  const design=conf.match(/^DESIGN_GLOBS="([^"]+)"/m)?.[1]?.trim().split(/\s+/)||[];
  if(design.length){
    const changed=[work('diff','--name-only',tests,'--',...design),work('ls-files','--others','--exclude-standard','--',...design)];
    const allowed=['specs/'+id+'/review.md','specs/'+id+'/changes.md'];
    if(changed.some(list=>list.split('\n').some(file=>file&&!allowed.includes(file)))) throw Error('설계 변경 승인 확인');
  }
  const paths=['.agents/hooks','.agents/project.conf','.githooks','specs/'+id+'/spec.md','specs/'+id+'/implementation-plan.md',...(globs||'').split(/\s+/)];
  if(!globs||work('diff','--name-only',tests,'--',...paths)||work('status','--porcelain','-uall','--',...paths))
    throw Error('보호 파일·테스트 잠금 확인');
  let r=task.run;
  if(action==='start'){
    if(value&&!['single','multiple'].includes(value)) throw Error('single 또는 multiple 확인');
    if(!r){
      // 도입 전부터 리뷰 중인 기능은 기존 위임 방식으로 이어 간다.
      if(f.status==='in-review') settings.implementation='delegate';
      data.batch=f.progress&&require('./parallel').batch(f.progress.rows).length>0;
      const method=mode(data,settings,value==='multiple');
      const body=fs.readFileSync('specs/'+id+'/spec.md','utf8');
      const packs=Object.entries({documents:/pdf|excel|powerpoint|docx/i,mcp:/\bmcp\b/i,frontend:/접근성|반응형/,browser:/브라우저|playwright/i,performance:/병목|성능 측정/,database:/인덱스|데이터 이관/}).filter(([,re])=>re.test(body)).map(([n])=>n);
      r=task.run={method,engine:method==='direct'?data.team.engine:data.team.implementer,
        tests,fixes:0,parallel:settings.parallel};
      if(data.team.stats) Object.assign(r,{started:Date.now(),packs,independent:Boolean(data.batch),type:f.type});
    }
  }
  if(!r || r.tests!==tests || (r.method==='delegate'&&r.engine!==data.team.implementer)|| (r.method==='direct'&&(!data.team.solo||data.team.engine!==r.engine)))
    throw Error('기존 구현 주체·테스트 기준 확인');
  if(r.method==='direct'){
    const spec='specs/'+id+'/spec.md';
    // 승인 토큰은 메인 커밋에서 이미 소비됐다. 상태 전환과 승인 당시 원본을 대조한다.
    const approval=git('log','-1','--format=%H','-G','^status:.*tests-approved','--',spec);
    if(!approval||!git('show',approval+':'+spec).match(/^status: *["']?tests-approved["']? *(?:#.*)?$/m)&&
       !git('show',approval+'^:'+spec).match(/^status: *["']?tests-approved["']? *(?:#.*)?$/m))
      throw Error('사용자 테스트 승인 이력 확인');
    const norm=s=>s.replace(/\r/g,'').replace(/^(status|updated):.*$/gm,'').trimEnd();
    if(norm(git('show','HEAD:'+spec))!==norm(git('show',tests+':'+spec))) throw Error('승인된 스펙과 구현 기준 확인');
  }
  if(action==='fix'||action==='fail'){
    delete r.verified;
    delete r.ended;
    delete r.tokens;
  }
  if(action==='fix') r.fixes++;
  else if(action==='pass'||action==='fail'){
    if(action==='pass'&&f.progress&&f.progress.rows.length!==f.progress.completed) throw Error('구현 작업 완료 기록 확인');
    if(data.team.stats&&r.started) r.first??=action;
    if(action==='pass'){
      r.verified=true;
      if(data.team.stats&&r.started) r.ended??=Date.now();
      if(r.ended&&value!==undefined){
        if(!/^\d+$/.test(value)||!Number.isSafeInteger(+value)) throw Error('토큰 수 확인');
        r.tokens=+value;
      }
    }
  } else if(action!=='start') throw Error('start | fix | pass | fail 확인');
  console.log('구현 '+r.method+' · 수정 '+r.fixes+'회 · 최초 '+(r.first||'미측정'));
}
function history(root,filters,cutoff){
  const file=path.join(root,'.agents/runs/workflow/state.json');
  if(!fs.existsSync(file)) return [];
  return Object.entries(JSON.parse(fs.readFileSync(file,'utf8')).tasks).flatMap(([key,{run:r}])=>{
    const id=key.slice(3);
    if(!r?.ended||r.ended<cutoff*1000||!valid(id)||(filters.feature&&filters.feature!==id)||
      (filters.engine&&(r.method!=='direct'||filters.engine!==r.engine))) return [];
    return [{id,started:r.started,ended:r.ended,packs:r.packs,independent:r.independent,method:r.method,type:r.type,seconds:Math.round((r.ended-r.started)/1000),first:r.first,fixes:r.fixes,tokens:r.tokens??null}];
  });
}
module.exports={conductor,team,mode,record,history};
