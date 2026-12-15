'use strict';
const {fs,path,git,folder,valid}=require('./project-tools');
const workflow=require('./workflow');
const {locked,save:saveFile}=require('./project-config');
function batch(rows,limit=3){
  if(limit<2) return [];
  const ready=[], used=new Set(), done=new Set(rows.filter(r=>r.commit).map(r=>r.key));
  for(const row of rows){
    if(row.commit) continue;
    if(row.phase) break;
    const files=row.files.map(f=>f.toLowerCase());
    if(!row.isolated||!files.length||row.deps.some(k=>!done.has(k))||
       files.some(f=>[...used].some(x=>x.startsWith(f+'/')||f.startsWith(x+'/'))||!/^([a-z0-9_-][a-z0-9_.-]*\/)*[a-z0-9_-][a-z0-9_.-]*$/.test(f)||
         /^(specs|tests?|__tests__)(\/|$)/.test(f)||used.has(f))) break;
    files.forEach(f=>used.add(f));
    ready.push(row);
    if(ready.length===limit) break;
  }
  return ready.length>=2?ready:[];
}
function state(id){
  const file=path.join(folder('parallel',id),'tasks.json');
  return {file,tasks:fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{}};
}
function capacity(id){
  const parent=path.dirname(folder('parallel',id));
  let slots=3;
  for(const entry of fs.readdirSync(parent,{withFileTypes:true})){
    if(!entry.isDirectory()||!valid(entry.name)) continue;
    for(const task of Object.values(state(entry.name).tasks))
      if(task.phase==='진행') slots--;
  }
  return slots;
}
function progress(id,data){
  const {tasks}=state(id);
  for(const row of data.rows){
    const job=tasks[row.key];
    if(job){
      if(job.tests!==data.tests||row.commit&&job.hash!==row.commit) throw Error('병렬 작업의 기준·통합 커밋 확인');
      row.phase=row.commit?'통합':job.phase;
      row.attempt=job.attempt;
    }
  }
}
function change(id,wt,action,key){
  locked(()=>{
    const cfg=workflow.load(), task=cfg.tasks['id:'+id], settings=workflow.resolve(cfg,id);
    const feature=require('./feature-state').inspect([id],'run')[0];
    const data=feature.progress;
    if(feature.changes||feature.status!=='implementing'||feature.blockers.length||!data||settings.parallel!=='auto'||
       task?.run?.method!=='delegate'||task.run.engine!==cfg.team.implementer||task.run.tests!==data.tests) throw Error('병렬 설정·승인·브랜치·작업 변경 확인');
    const {file,tasks}=state(id);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const save=()=>saveFile(file,JSON.stringify(tasks)+'\n');
    const dir=k=>wt+'-'+k, branch=k=>'impl/'+id+'-'+k;
    if(action==='start'&&!key){
      if(data.rows.some(r=>!r.commit&&r.phase)) throw Error('진행 중인 작업 확인');
      const slots=capacity(id);
      if(slots<2) throw Error('병렬 작업 대기 — 동시 실행 한도 확인');
      const candidates=batch(data.rows,slots);
      if(!candidates.length) throw Error('독립 작업 부족 — 순차 진행');
      const branches=new Set(git('branch','--format=%(refname:short)').split('\n'));
      if(candidates.some(r=>branches.has(branch(r.key))||fs.lstatSync(dir(r.key),{throwIfNoEntry:false})))
        throw Error('기존 작업 폴더·브랜치 확인');
      for(const r of candidates){
        const output=path.join(path.dirname(file),r.key);
        fs.mkdirSync(output);
        git('worktree','add','-qb',branch(r.key),dir(r.key),data.head);
        tasks[r.key]={base:data.head,tests:data.tests,phase:'진행',attempt:1};
        save();
        console.log(r.key+' '+dir(r.key)+' '+branch(r.key)+' · 기록 '+output);
      }
      return;
    }
    const row=data.rows.find(r=>r.key===key), j=tasks[key];
    if(!row||row.commit||!j) throw Error('진행 중인 작업 번호 확인');
    const work=(...args)=>git('-C',dir(key),...args);
    if(work('branch','--show-current')!==branch(key)) throw Error('작업 브랜치 확인');
    if(action==='fail'&&j.phase==='진행') j.phase='실패';
    else if(action==='retry'&&j.phase==='실패'){
      if(capacity(id)<1) throw Error('동시 실행 한도 확인');
      j.phase='진행';
      j.attempt++;
    }
    else if((action==='ready'&&j.phase==='진행')||(action==='integrate'&&j.phase==='통과')){
      const hash=work('rev-parse','HEAD'), body=work('log','-1','--format=%B');
      const files=work('diff','--no-renames','--name-only',j.base,hash).split('\n');
      const conf=fs.readFileSync('.agents/project.conf','utf8');
      const design=conf.match(/^DESIGN_GLOBS="([^"]+)"/m)?.[1]?.trim().split(/\s+/)||[];
      const globs=conf.match(/^TEST_GLOBS="([^"]+)"/m)?.[1]?.trim();
      if(!globs||work('diff','--name-only',j.base,hash,'--',...globs.split(/\s+/),...design,'.agents','.githooks')) throw Error('테스트 잠금 확인');
      if(work('status','--porcelain','-uall')||work('log','-1','--format=%P')!==j.base||
         files.some(f=>!row.files.includes(f))||body.match(/^AK-Step:.*$/gm)?.join()!=='AK-Step: '+key||
         !/^AK-Test: pass \S/m.test(body)) throw Error('승인 범위·단일 커밋·테스트 기록 확인');
      if(action==='ready'){j.hash=hash;j.phase='통과';}
      else {
        if(row!==data.rows[data.completed]||hash!==j.hash) throw Error('통합 순서·검증한 커밋 확인');
        git('merge-base','--is-ancestor',j.base,data.head);
        if(git('diff','--name-only',j.base,data.head,'--',...files)) throw Error('통합 대상 파일 변경 — 보류');
        git('-C',wt,'cherry-pick',hash);
        j.hash=git('-C',wt,'rev-parse','HEAD');
        j.phase='통합';
      }
    } else throw Error('작업 단계 확인');
    save();
    console.log(key+' '+j.phase+' '+j.attempt+'회');
  });
}
module.exports={batch,progress,change};
