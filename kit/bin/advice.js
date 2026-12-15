'use strict';
const {fs,path,valid,folder,prepare}=require('./project-tools');
const workflow=require('./workflow');
const {locked,save}=require('./project-config');
const pack=require('./pack');
const minimum=5;
const read=file=>fs.lstatSync(file,{throwIfNoEntry:false})?.isFile()?fs.readFileSync(file,'utf8'):'';
function completed(id){
  if(!valid(id)) return;
  const spec=read('specs/'+id+'/spec.md');
  if(!spec) return;
  let f;
  try {f=require('./feature-state').spec(id);} catch{return;}
  if(f.status!=='done'||f.pendingChange) return;
  const size=new Set(spec.match(/\bAC-\d+\b/g)).size;
  return f.type+' '+(size<=2?'소규모':size<=5?'중규모':'대규모');
}
function groups(rows,key){
  const map=new Map();
  for(const r of rows){
    const k=key(r);
    if(!map.has(k)) map.set(k,[]);
    map.get(k).push(r);
  }
  return [...map].sort((a,b)=>b[1].length-a[1].length);
}
function signals(){
  const files=['package.json','requirements.txt','pyproject.toml','go.mod','Cargo.toml','pom.xml','build.gradle','Gemfile','composer.json','prisma/schema.prisma','playwright.config.ts'];
  const patterns={documents:/\b(docx|openpyxl|pdfkit|pypdf|python-pptx|exceljs|pdf-lib)\b/i,
    mcp:/modelcontextprotocol|fastmcp|\bmcp[>=\["']/i,frontend:/\b(react|vue|svelte|angular|next)\b/i,
    browser:/playwright|puppeteer|cypress/i,performance:/\b(benchmark|lighthouse|k6|criterion|autocannon)\b/i,
    database:/prisma|postgres|mysql|sqlite|sqlalchemy|typeorm/i};
  const result=[];
  for(const file of files){
    let body=read(file);
    if(!body) continue;
    if(file==='package.json'){
      let pkg;
      try {pkg=JSON.parse(body);} catch {continue;}
      body=['dependencies','devDependencies','peerDependencies','optionalDependencies']
        .flatMap(key=>Object.keys(pkg?.[key]||{})).map(k=>JSON.stringify(k)).join(' ');
    }
    for(const [name,re] of Object.entries(patterns)) if(re.test(body)) result.push({name,file});
  }
  return result;
}
function suggest(data,cfg,enabled,stack,evaluation){
  const out=[], s=cfg.settings;
  const push=(target,key,from,to,n,reason,command)=>{
    if(from===to||out.some(x=>x.target===target&&x.key===key)) return;
    out.push({target,key,from,to,n,reason,command});
  };
  const change=(key,to,n,reason)=>push('workflow',key,s[key],to,n,reason,'ak workflow '+key+' '+to);
  for(const [name,rows] of groups(stack,x=>x.name))
    if(!enabled.has(name)) push('pack',name,'꺼짐','활성',rows.length,'기술 스택 '+rows.map(x=>x.file).join(', '),'ak pack enable '+name);
  for(const [kind,rows] of groups(data.implementations.filter(i=>i.kind),i=>i.kind)){
    if(rows.length<minimum) continue;
    const reviews=data.byKind?.get(kind);
    if(reviews?.features>=minimum&&reviews.confirmed>=minimum){
      const reason=kind+' 리뷰 결함 '+reviews.confirmed+' · 오탐 '+reviews.falsePositive+' · 중복 '+reviews.duplicate+' · 철회 '+reviews.withdrawn;
      change('review','on',reviews.features,reason);
      if(kind.startsWith('feature')&&s['design-review']==='on'&&s.challenge==='off'&&
         (reviews.causes['confirmed/compatibility']||0)>=minimum)
        change('challenge','auto',reviews.features,reason);
    }
    const failures=rows.filter(r=>r.first==='fail'||r.fixes>0).length;
    const evidence=kind+' 최초 실패 또는 수정 '+failures+'건';
    if(failures>=rows.length/2) {
      change('review','on',rows.length,evidence);
      if(kind.startsWith('feature')) change('design-review','on',rows.length,evidence);
    }
    const parallel=rows.filter(r=>r.independent&&r.method==='delegate');
    if(parallel.length>=minimum&&s.implementation!=='direct'&&parallel.every(r=>r.first==='pass'&&!r.fixes))
      change('parallel','auto',parallel.length,kind+' 독립 작업 반복·첫 검증 통과');
    const summary=method=>{
      const list=rows.filter(r=>r.method===method);
      if(!list.length) return {n:0};
      const mean=k=>list.reduce((n,r)=>n+r[k],0)/list.length;
      return {n:list.length,seconds:mean('seconds'),fixes:mean('fixes'),pass:list.filter(r=>r.first==='pass').length/list.length,
        tokens:list.every(r=>r.tokens!=null)?mean('tokens'):null};
    };
    const a=summary('direct'),b=summary('delegate');
    if(cfg.team.solo&&Math.min(a.n,b.n)>=minimum){
      const [best,other]=a.seconds<b.seconds?[a,b]:[b,a];
      if(other.seconds>0&&best.seconds<=other.seconds*.8&&best.fixes<=other.fixes&&best.pass>=other.pass&&
         (a.tokens===null||b.tokens===null||best.tokens<=other.tokens))
        change('implementation',best===a?'direct':'delegate',a.n+b.n,kind+' 직접/위임 '+a.n+'/'+b.n+'건 평균 '+Math.round(a.seconds)+'/'+Math.round(b.seconds)+'초 · 토큰 '+(a.tokens===null||b.tokens===null?'미측정':Math.round(a.tokens)+'/'+Math.round(b.tokens)));
    }
    for(const [name,list] of groups(rows.flatMap(r=>(r.packs||[]).map(name=>({name}))),r=>r.name))
      if(list.length>=minimum&&!enabled.has(name)&&pack.discover().includes(name)) push('pack',name,'꺼짐','활성',list.length,kind+' 반복 작업','ak pack enable '+name);
  }
  const ev=evaluation?.results;
  if(evaluation?.model&&Array.isArray(ev)&&ev.length===2&&ev[0]?.version&&ev[0].version===ev[1]?.version&&
     Array.isArray(evaluation.scenarios)&&new Set(evaluation.scenarios).size>=minimum&&
     ev.every(r=>Number.isSafeInteger(r.summary?.omissions)&&Number.isFinite(r.summary?.completionRate)&&
       Array.isArray(r.rows)&&r.rows.length===evaluation.scenarios.length&&r.rows.every((row,i)=>row?.id===evaluation.scenarios[i]))){
    const full=ev.find(x=>x.name==='full'), other=ev.find(x=>['lean','balanced'].includes(x.name));
    if(full&&other&&full.summary.omissions<other.summary.omissions&&full.summary.completionRate>=other.summary.completionRate&&
       Object.keys(workflow.presets.get(other.name)).every(k=>s[k]===workflow.presets.get(other.name)[k]))
      push('workflow','preset',other.name,'full',evaluation.scenarios.length,'동일 평가에서 누락 '+other.summary.omissions+' → '+full.summary.omissions,'ak workflow preset full');
  }
  // 여러 항목을 한 번에 적용할 때 서로 상쇄되는 제안은 내보내지 않는다.
  const direct=out.some(x=>x.key==='implementation'&&x.to==='direct');
  const preset=out.some(x=>x.key==='preset');
  return out.filter(x=>!(direct&&x.key==='parallel')&&
    !(preset&&x.target==='workflow'&&x.key!=='preset'&&x.key!=='implementation'));
}
function remember(items,reject,unattended){
  const dir=folder('recommend','decisions'), file=path.join(dir,'state.json');
  const hash=item=>require('crypto').createHash('sha256').update(JSON.stringify(item)).digest('hex').slice(0,16);
  const list=items.map(item=>({...item,id:hash(item)}));
  function processList(){
    const prior=JSON.parse(read(file)||'{"declined":[]}');
    if(reject){
      if(!list.some(i=>i.id===reject)) throw Error('현재 추천 번호 확인');
      prior.declined=[...new Set([...prior.declined,reject])];
    }
    const shown=list.filter(i=>!prior.declined.includes(i.id));
    if(reject||unattended){
      prepare(dir);
      prior.pending=unattended?shown:(prior.pending||[]).filter(i=>i.id!==reject);
      save(file,JSON.stringify(prior)+'\n');
    }
    return shown;
  }
  if(!reject&&!unattended) return processList();
  let result;
  locked(()=>{result=processList();});
  return result;
}
module.exports={minimum,completed,groups,signals,suggest,remember};
