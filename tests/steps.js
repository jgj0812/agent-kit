'use strict';
const fs=require('fs'), path=require('path'), assert=require('node:assert/strict');
const {execFileSync}=require('child_process');
const [kit,dir]=process.argv.slice(2), id='001-demo', wt=dir+'.worktrees/'+id;
const run=(cwd,cmd,...args)=>execFileSync(cmd,args,{cwd,windowsHide:true,encoding:'utf8',stdio:'pipe'});
const git=(cwd,...args)=>run(cwd,'git',...args);
const node=(cwd,script,...args)=>run(cwd,process.execPath,path.join(kit,'bin',script+'.js'),...args);
const steps=(...args)=>node(dir,'steps',id,...args);
const queue=()=>node(dir,'feature-state','queue');
const specs=path.join(dir,'specs',id), plan=path.join(specs,'implementation-plan.md');
fs.mkdirSync(specs,{recursive:true});
fs.mkdirSync(path.join(dir,'.agents'));
fs.writeFileSync(path.join(dir,'.agents/project.conf'),'TEST_GLOBS="tests"\n');
fs.mkdirSync(path.join(dir,'tests'));
fs.writeFileSync(path.join(dir,'tests/a'),'original');
const spec=path.join(specs,'spec.md');
const body='---\nstatus: implementing\n---\nAC-1 AC-2\n';
fs.writeFileSync(spec,body.replace('implementing','approved'));
git(dir,'init','-q');
git(dir,'add','.');
git(dir,'commit','-qm','base');
assert.equal(JSON.parse(steps('--json')),null);
const example=fs.readFileSync(path.join(kit,'templates/project/specs/_template/implementation-plan.md'),'utf8');
for(const invalid of [example.replace('AC-2','AC-1'),example.replace('AC-1','AC-9'),example.replace('없음','T2'),example.replace('T2','T1')]) {
  fs.writeFileSync(plan,invalid);
  assert.throws(()=>steps());
}
fs.writeFileSync(plan,example);
git(dir,'add','.');
git(dir,'commit','-qm','plan');
git(dir,'branch','tests/'+id);
git(dir,'worktree','add','-qb','impl/'+id,wt,'tests/'+id);
fs.writeFileSync(spec,body);
git(dir,'commit','-qam','implementing');
assert.equal(JSON.parse(steps('--json')).completed,0);
function commit(key) {
  fs.writeFileSync(path.join(wt,key),key);
  git(wt,'add',key);
  git(wt,'commit','-qm','feature','-m','AK-Step: '+key+'\nAK-Test: pass unit');
}
commit('T1');
assert.match(node(wt,'steps',id),/1\/2.*T2/);
assert.match(queue(),/implementing/);
assert.throws(()=>steps('--check'));
fs.appendFileSync(path.join(wt,'tests/a'),'changed');
assert.throws(()=>steps());
assert.equal(queue(),'');
fs.writeFileSync(path.join(wt,'tests/a'),'original');
commit('T2');
assert.match(steps('--check'),/전체 검증 별도/);
fs.appendFileSync(spec,'changed\n');
git(dir,'commit','-qam','changed');
assert.throws(()=>steps());
assert.equal(queue(),'');

const archived=path.join(dir,'specs','002-archived');
fs.mkdirSync(archived);
fs.writeFileSync(path.join(archived,'spec.md'),body.replace('implementing','done'));
fs.writeFileSync(path.join(archived,'implementation-plan.md'),example);
const closed=JSON.parse(node(dir,'steps','002-archived','--json'));
assert.equal(closed.status,'done');
assert.equal(closed.rows,undefined);
assert.throws(()=>node(dir,'steps','002-archived','--check'));

