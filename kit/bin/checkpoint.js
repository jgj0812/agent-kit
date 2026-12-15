'use strict';
const {fs,path,git,root,valid,folder,prepare,main}=require('./project-tools');
const {randomUUID}=require('crypto');
const {clean}=require('./evidence');
function records(dir){
  return fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&/^\d+-[a-f0-9-]+\.json$/.test(e.name)).map(e=>e.name).sort().reverse():[];
}
function snapshot(id,work){
  let status=null;
  try { status=require('./feature-state').spec(id).status; } catch {}
  const g=(...args)=>git('-C',work,...args);
  return {id,status,sha:g('rev-parse','HEAD'),branch:clean(g('rev-parse','--abbrev-ref','HEAD')),
    files:g('status','--porcelain','-z','--untracked-files=all','--no-renames').split('\0').filter(Boolean).map(clean)};
}
main(()=>{
  const args=process.argv.slice(2).filter(a=>a!=='--json'),json=process.argv.includes('--json');
  const [action='list',id,phase='manual',role,code]=args;
  const work=process.cwd(),base=root();
  process.chdir(base);
  if(!['list','save','diff','resume'].includes(action)||(!id&&action!=='list')) throw Error('ak checkpoint save|list|diff <id>');
  const parent=path.dirname(folder('checkpoints','index'));
  const ids=id?[id]:fs.existsSync(parent)?fs.readdirSync(parent).filter(valid):[];
  const rows=[];
  for(const key of ids){
    const dir=folder('checkpoints',key),names=records(dir);
    const candidate=path.join(base+'.worktrees',key);
    const wd=work===base&&fs.existsSync(path.join(candidate,'.git'))?candidate:work;
    if(action==='save'){
      prepare(dir);
      const row={...snapshot(key,wd),at:new Date().toISOString(),phase:clean(phase),role:clean(role),code:code===undefined?null:Number(code)};
      const name=Date.now()+'-'+randomUUID()+'.json';
      const tmp=path.join(dir,name+'.tmp');
      fs.writeFileSync(tmp,JSON.stringify(row),{flag:'wx',mode:0o600});
      fs.renameSync(tmp,path.join(dir,name));
      for(const old of records(dir).slice(30)) fs.rmSync(path.join(dir,old),{force:true});
      rows.push(row);
      continue;
    }
    let latest,verified;
    for(const name of names){
      let row;
      try {row=JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));} catch {continue;}
      if(!row||!Array.isArray(row.files)||typeof row.sha!=='string') continue;
      if(action==='resume' && latest){
        if(row.phase==='verified'&&row.code===0) {verified=row.sha;break;}
        continue;
      }
      if(action==='diff'||action==='resume'){
        const now=snapshot(key,wd);
        row.now=now;
        row.changed=['sha','branch','status','files'].filter(k=>JSON.stringify(row[k])!==JSON.stringify(now[k]));
      }
      rows.push(row);
      if(action==='diff') break;
      if(action==='resume') { latest=row; if(row.phase==='verified'&&row.code===0) {verified=row.sha;break;} }
    }
    if(latest) latest.verified=verified;
  }
  if(json) return console.log(JSON.stringify(rows));
  if(!rows.length&&action!=='resume') console.log('복구 지점 없음');
  for(const r of rows){
    console.log('복구 지점',r.id,r.at,r.branch,r.sha.slice(0,10),r.status||'-',r.phase,r.role||'',r.code??'',r.changed?'변경 '+(r.changed.join(', ')||'없음'):'');
    if(action==='diff') console.log('이전',r.files,'현재',r.now.branch,r.now.sha,r.now.status,r.now.files);
    if(r.verified) console.log('마지막 테스트 통과 커밋',r.verified);
    if(action==='resume'&&r.phase==='before') console.log('위임 종료 기록 없음 · 변경과 로그 확인 후 재개');
  }
});
