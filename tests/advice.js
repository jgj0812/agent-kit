'use strict';
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const {execFileSync}=require('child_process');
const [kit,dir]=process.argv.slice(2);
const bin=n=>path.join(kit,'bin',n+'.js');
const {suggest}=require(bin('advice'));
const cfg={settings:{review:'off',implementation:'delegate'},team:{solo:true}};
const rows=Array.from({length:5},(_,i)=>({id:'bug'+i,kind:'bug 소규모',method:'delegate',seconds:100,first:'fail',fixes:1}));
const advise=implementations=>suggest({implementations},cfg,new Set(),[]);
assert.deepEqual(advise(rows.slice(1)),[]);
assert.equal(advise(rows)[0].key,'review');
assert.ok(advise(rows.concat(rows.map(r=>({...r,method:'direct',seconds:50})))).some(i=>i.key==='implementation'));
fs.mkdirSync(path.join(dir,'.agents'),{recursive:true});
const run=(cmd,...args)=>execFileSync(cmd,args,{cwd:dir,windowsHide:true,encoding:'utf8'});
const node=(name,...args)=>run(process.execPath,bin(name),...args);
run('git','init','-q');
const conf=path.join(dir,'.agents/project.conf');
fs.writeFileSync(conf,'WORKFLOW_REVIEW="on"\n');
fs.writeFileSync(path.join(dir,'.gitignore'),'.agents/runs/\n');
fs.writeFileSync(path.join(dir,'package.json'),'{"dependencies":{"react":"1"}}');
const pack=(...args)=>JSON.parse(node('recommend','pack','--json',...args)).suggestions;
assert.equal(pack()[0].key,'frontend');
assert.equal(fs.existsSync(path.join(dir,'.agents/runs')),false);
const [{id}]=pack('--unattended');
assert.equal(pack('--reject',id).length,0);
assert.equal(pack().length,0);
assert.equal(node('workflow','recommend','--json'),node('recommend','workflow','--json'));
assert.equal(fs.readFileSync(conf,'utf8'),'WORKFLOW_REVIEW="on"\n');

// 비교군마다 서로 다른 완료 작업 다섯 건이 필요하다.
const scenarios=rows.map(r=>r.id);
const evaluation={model:'fake',scenarios,results:['lean','full'].map((name,i)=>({
  name,version:'1.59.0',rows:scenarios.map(id=>({id})),summary:{omissions:1-i,completionRate:80+20*i}
}))};
const lean={settings:require(bin('workflow')).presets.get('lean')};
const evaluate=()=>suggest({implementations:[]},lean,new Set(),[],evaluation);
assert.equal(evaluate()[0].to,'full');
evaluation.results[1].version='1.58.0';
assert.deepEqual(evaluate(),[]);
const log=path.join(dir,'.agents/runs/stats.jsonl');
const record=(feature,model)=>({feature,model,role:'implementer',engine:'codex',assigned:'codex',
  ended:Math.floor(Date.now()/1000),seconds:model==='small'?5:10,attempt:1,code:0});
fs.writeFileSync(log,'');
for(const id of scenarios){
  const location=path.join(dir,'specs',id);
  fs.mkdirSync(location,{recursive:true});
  fs.writeFileSync(path.join(location,'spec.md'),'---\nstatus: done\ntype: bug\n---\nAC-1\n');
  for(const model of ['small','large','large']) fs.appendFileSync(log,JSON.stringify(record(id,model))+'\n');
}
const overlay=path.join(kit,'agents.codex.conf');
fs.writeFileSync(overlay,'IMPLEMENTER=codex\nCODEX_MODEL_IMPLEMENTER=large\n');
process.env.AK_CONDUCTOR='codex';
const role=()=>JSON.parse(node('recommend','implementer','--json')).suggestions;
assert.equal(role()[0]?.command,"ak team model implementer 'small'");
fs.writeFileSync(path.join(dir,'specs',scenarios[0],'spec.md'),'---\nstatus: implementing\ntype: bug\n---\n');
assert.deepEqual(role(),[]);
fs.unlinkSync(overlay);
