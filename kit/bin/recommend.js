'use strict';
const {tool,options}=require('./project-tools');
const stats=require('./stats');
function eligible(a,b){
  return b.successRate>=a.successRate+5 ||
    (b.successRate>=a.successRate && a.averageSeconds>0 && b.averageSeconds<=a.averageSeconds*0.8);
}
function recommend(pairs,budget,filter){
  const team=JSON.parse(tool('team','show','--json'));
  if(filter&&!team.some(t=>t.role===filter)) throw Error('역할 확인');
  return team.filter(t=>!filter||t.role===filter).map(({role,engine})=>{
    const rows=pairs.filter(x=>x.name.startsWith(role+'/')&&x.success+x.failed>=10)
      .map(x=>({...x,engine:x.name.split('/')[1]}));
    const current=rows.find(x=>x.engine===engine);
    const out={role,engine,current,reason:'표본 부족'};
    if(!current||rows.length<2) return out;
    out.reason='유지';
    for(const candidate of rows.sort((a,b)=>b.successRate-a.successRate||a.averageSeconds-b.averageSeconds)){
      if(candidate===current||!eligible(current,candidate)) continue;
      const e=candidate.engine;
      if(!budget.engines.some(x=>x.key===e&&!x.blocked)) continue;
      const exclude=budget.engines.filter(x=>x.key!==e).map(x=>x.key).join(',');
      try { if(tool('team','fallback',role,'--strict','--exclude',exclude)!==e) continue; }
      catch {continue;}
      return {...out,candidate,reason:'성공률 또는 시간 개선',command:'ak team set '+role+' '+e};
    }
    return out;
  });
}
function line(r){
  const fmt=x=>x.engine+' '+x.successRate+'% '+x.averageSeconds+'초 ('+(x.success+x.failed)+'회)';
  return r.role+' · '+(r.current?fmt(r.current):r.engine)+' · '+r.reason+(r.candidate?' → '+fmt(r.candidate)+' · '+r.command:'');
}
module.exports={recommend,line,eligible};
if(require.main===module) (async()=>{
  const o=options(['days']),days=Number(o.days||30);
  if(!Number.isSafeInteger(days)||days<1) throw Error('일수 확인');
  const data=await stats.report({days,pairs:true});
  const roles=recommend(data.pairs,require('./budget').report(),o.id);
  console.log(o.json?JSON.stringify({days,roles}):roles.map(line).join('\n'));
})().catch(e=>{console.error(e.message);process.exitCode=2;});
