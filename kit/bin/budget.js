'use strict';
const {fs,path,node,folder,prepare,options,main}=require('./project-tools');
const engines=['claude','codex','agy','copilot'];
const kit=process.env.AGENT_KIT_HOME || path.dirname(__dirname);
const conf={};
if(fs.existsSync(path.join(kit,'agents.conf')))
  for(const l of fs.readFileSync(path.join(kit,'agents.conf'),'utf8').split(/\r?\n/)){
    const m=l.match(/^(\w+)=["']?([^"'#\s]+)/);
    if(m) conf[m[1]]=m[2];
  }
const get=(k,d)=>process.env[k]??conf[k]??d;
function daily(id,reserve=false) {
  const limit=Number(get('BUDGET_DAILY',0));
  if(!Number.isSafeInteger(limit)||limit<0) throw Error('BUDGET_DAILY 설정 확인');
  if(!id||!limit) return {limit,used:0,blocked:false};
  const dir=path.join(folder('budget',id),new Date().toISOString().slice(0,10));
  if(fs.lstatSync(dir,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('예산 경로 확인');
  if(reserve) prepare(dir);
  const used=fs.existsSync(dir)?fs.readdirSync(dir).filter(x=>/^\d+\.json$/.test(x)).length:0;
  if(reserve) for(let i=used;i<limit;i++){
    try {fs.writeFileSync(path.join(dir,i+'.json'),JSON.stringify(Date.now()),{flag:'wx',mode:0o600});return {limit,used:i+1,blocked:false};}
    catch(e){if(e.code!=='EEXIST') throw e;}
  }
  return {limit,used,blocked:used>=limit||reserve};
}
function report(id,engine){
  if(engine&&!engines.includes(engine)) throw Error('엔진 확인');
  const quota=daily(id);
  const rows=(engine?[engine]:engines).map(key=>{
    let data;
    try {data=node('usage','--engine',key,'--no-cache')[0];} catch {}
    const windows=(data?.windows||[]).filter(w=>!w.idle&&Number.isFinite(w.used));
    const used=windows.length?Math.max(...windows.map(w=>w.used)):null;
    const threshold=Number(get('BUDGET_'+key.toUpperCase(),get('USAGE_WARN_PERCENT',90)));
    if(!(threshold>0&&threshold<=100)) throw Error('사용량 기준 확인');
    const warn=used!==null&&used>=threshold;
    return {key,used,threshold,warn,blocked:warn&&(!!get('BUDGET_'+key.toUpperCase(),'')||(get('USAGE_CHECK','on')!=='off'&&get('USAGE_BLOCK','no')==='yes'))};
  });
  return {id,quota,engines:rows,retries:get('BUDGET_RETRIES',null)};
}
module.exports={report,daily};
if(require.main===module) main(()=>{
  const o=options(['engine','reserve']);
  if(o.reserve){
    if(daily(o.reserve,true).blocked){console.error('기능 일일 예산 소진');process.exitCode=11;}
    return;
  }
  const r=report(o.id,o.engine);
  if(o.json) console.log(JSON.stringify(r));
  else {
    for(const e of r.engines) console.log(e.key,e.used===null?'미확인':e.used+'%',e.blocked?'차단':e.warn?'경고':'');
    console.log('기능별 일일 한도(UTC)',r.quota.limit||'무제한',o.id?'사용 '+r.quota.used:'','재시도',r.retries??'기존 정책');
  }
  if(o.check&&(r.quota.blocked||r.engines.some(e=>e.blocked))) process.exitCode=8;
});
