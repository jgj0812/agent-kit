'use strict';
const {root,path,fs,options,tool}=require('./project-tools');
const {recommend,line}=require('./recommend');
async function dashboard(){
  const errors=[];
  const read=async(name,fn)=>{try{return await fn();}catch(e){errors.push(name+': '+e.message);return null;}};
  const project=path.basename(process.cwd());
  const version=fs.readFileSync(path.join(__dirname,'../VERSION'),'utf8').trim();
  let plan=await read('plan',()=>JSON.parse(tool('plan','--json')));
  if(!plan && process.env.AK_CONDUCTOR==='agy'){
    // Bash를 실행할 수 없는 경우 진행 상태만 제공한다. 실행 후보와 다음 단계는 추정하지 않는다.
    plan=await read('state',()=>({partial:true,features:require('./feature-state').inspect()
      .filter(f=>!require('./feature-state').closed(f.status)).map(f=>({...f,steps:[]}))}));
  }
  const budget=await read('budget',()=>require('./budget').report());
  if(plan&&budget) for(const f of plan.features){
    f.quota=await read(f.id,()=>require('./budget').daily(f.id));
    if(f.quota?.blocked) f.blockers.push('기능 예산 소진');
  }
  const stats=await read('stats',()=>require('./stats').report({days:7}));
  const roles=budget&&await read('recommend',async()=>recommend((await require('./stats').report({days:30,pairs:true})).pairs,budget));
  if(roles){
    const items=require('./recommend').teamItems(roles);
    const visible=require('./advice').remember(items);
    for(const r of roles) if(r.candidate&&!visible.some(i=>i.key===r.role)){
      delete r.candidate;
      delete r.command;
      r.reason='유지';
    }
  }
  return {project,version,plan,budget,stats,roles,errors};
}
function render(d){
  const lines=['Agent Kit '+d.version+' · '+d.project];
  for(const f of d.plan?.features||[]) lines.push(f.id+(f.quota?.limit?' ['+f.quota.used+'/'+f.quota.limit+']':'')+' · '+f.status+' · '+(f.blockers.join(', ')||f.steps[0]?.label||(d.plan.partial?'다음 단계 미확인':'완료')));
  for(const e of d.budget?.engines||[]) lines.push(e.key+' '+(e.used===null?'미확인':e.used+'%')+(e.blocked?' 차단':e.warn?' 경고':''));
  if(d.budget) lines.push('기능별 일일 한도 '+(d.budget.quota.limit||'무제한'));
  const s=d.stats?.total;
  if(s) lines.push('7일 · 시도 '+s.attempts+' · 실패 '+s.failed+' · 성공률 '+(s.successRate??'—')+'%');
  for(const f of d.stats?.features||[]) if(f.failed) lines.push(f.name+' · 최근 7일 실패 '+f.failed+'회');
  return lines.concat((d.roles||[]).filter(x=>x.candidate).map(line),d.errors).join('\n');
}
(async()=>{
  const o=options(['watch']),interval=Number(o.watch);
  if(o.id||o.watch&&(!Number.isInteger(interval)||interval<1||interval>86400)) throw Error('갱신 주기 1~86400초');
  process.chdir(root());
  do {
    const result=await dashboard();
    if(o.watch&&!o.json&&process.stdout.isTTY) console.clear();
    console.log(o.json?JSON.stringify(result):render(result));
    if(o.watch) await new Promise(resolve=>setTimeout(resolve,interval*1000));
  } while(o.watch);
})().catch(e=>{console.error(e.message);process.exitCode=2;});
