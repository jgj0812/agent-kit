'use strict';
const assert=require('node:assert/strict');
const fs=require('fs'), path=require('path'), cp=require('child_process');
const [kit,dir]=process.argv.slice(2);
const bin=file=>path.join(kit,'bin',file);
const opts={cwd:dir,windowsHide:true,encoding:'utf8'};
const git=(...args)=>cp.execFileSync('git',args,opts);
const run=(...args)=>cp.execFileSync(process.execPath,[bin('workflow.js'),...args],opts);
const conf=path.join(dir,'.agents/project.conf');
async function test() {
  fs.mkdirSync(path.dirname(conf),{recursive:true});
  git('init','-q');
  fs.writeFileSync(conf,'GITHUB_FLOW="team"\r\n');
  fs.appendFileSync(path.join(kit,'agents.conf'),'\nSIMPLIFY_AFTER_REVIEW=auto\n');
  assert.match(run(),/simplify auto/);
  for(const [preset,values] of Object.entries({full:'on on on ask delegate delegate auto',balanced:'off on on ask direct direct auto',lean:'off off on off direct direct auto'}))
    assert.equal(run('preset',preset).trim().split(/\r?\n/).map(s=>s.split(' ')[1]).join(' '),values.replace(/^(\w+ \w+)/,'$1 off delegate off'));
  for(const [k,v] of Object.entries({'spec-review':'ask','design-review':'ask',review:'off',docs:'direct',github:'direct',simplify:'auto','browser-test':'off'}))
    assert.ok(run(k,v).includes(k+' '+v));
  assert.throws(()=>run('review','direct'));
  assert.throws(()=>run('implementation','direct'));
  run('implementation','auto','--once');
  assert.match(run('begin','bug'),/implementation auto/);
  assert.match(run(),/implementation delegate/);
  const impl=require(bin('implementation.js'));
  for(const engine of ['codex','claude','agy','copilot']){
    process.env.AK_CONDUCTOR=engine;
    const conf=fs.readFileSync(path.join(kit,'presets/codex-solo.conf'),'utf8').replaceAll('codex',engine);
    assert.equal(impl.team(conf).fresh,false);
    const team=impl.team(conf+'\nAK_NEW_SOLO='+engine);
    assert.ok(team.fresh);
    assert.equal(impl.mode({team},{implementation:'auto'}),'direct');
    assert.equal(impl.mode({team},{implementation:'auto'},true),'delegate');
  }
  const {challenge}=require(bin('workflow.js'));
  for(const review of ['off','ask','on']) for(const mode of ['off','auto','on'])
    for(const risk of [true,false]) for(const yes of [true,false])
      assert.equal(challenge({'design-review':review,challenge:mode},risk,yes),
        review!=='off'&&(review!=='ask'||yes)&&mode!=='off'&&(mode!=='auto'||risk));
  run('challenge','on','--once');
  run('begin','challenge');
  assert.match(run('check-challenge','challenge','normal','yes'),/독립 반론 실행/);
  run('browser-test','on','--once');
  run('review','on','--once');
  const begin=require('util').promisify(cp.execFile);
  const ids=['one','two'];
  const results=await Promise.all(ids.map(id=>begin(process.execPath,[bin('workflow.js'),'begin',id],opts)));
  assert.equal(results.filter(r=>r.stdout.includes('review on')).length,1);
  ids.forEach((id,i)=>assert.equal(run('show',id),results[i].stdout));
  const id=ids.find((_,i)=>results[i].stdout.includes('review off'));
  run('docs','delegate','--once');
  assert.match(run('begin',id),/docs direct/);
  assert.match(run('begin','third'),/docs delegate/);
  assert.match(run('show',id),/browser-test off/);
  assert.match(run('show',ids.find(k=>k!==id)),/browser-test on/);
  const spec=path.join(dir,'specs',id,'spec.md');
  fs.mkdirSync(path.dirname(spec),{recursive:true});
  fs.writeFileSync(spec,'---\nstatus: in-review\n---\n');
  assert.match(run('show',id),/review on/);
  fs.writeFileSync(spec,'---\nstatus: review-skipped\n---\n');
  git('add','specs'); git('commit','-qm','spec');
  git('worktree','add','-qb','impl/'+id,path.join(dir+'.worktrees',id));
  const node=(file,...args)=>cp.execFileSync(process.execPath,[bin(file+'.js'),...args],opts);
  assert.match(node('feature-state','queue'),/review-skipped/);
  const plan=JSON.parse(node('plan-report','json','[]','0','',id));
  assert.equal(plan.delegations,0);
  assert.equal(plan.features[0].steps[0].mode,'direct');
  const wt=path.join(dir+'.worktrees',id);
  assert.match(cp.execFileSync(process.execPath,[bin('workflow.js'),'show',id],{...opts,cwd:wt}),/docs direct/);
  fs.writeFileSync(spec,'---\nstatus: implementing\n---\n');
  fs.writeFileSync(path.join(wt,'specs',id,'review.md'),'## Round 1 — CHANGES_REQUIRED\n');
  assert.match(run('show',id),/^review on$/m);
  assert.match(run('reset'),/simplify auto/);
  assert.equal(fs.readFileSync(conf,'utf8'),'GITHUB_FLOW="team"\r\n');
  const pack=(...args)=>node('pack',...args);
  assert.equal(pack('list').trim().split('\n').length,6);
  assert.throws(()=>pack('guide','documents','conductor'));
  pack('enable','documents','browser');
  run('preset','lean');
  assert.match(node('pack','guide','documents','conductor'),/Excel/);
  assert.match(cp.execFileSync(process.execPath,[bin('pack.js'),'status'],{...opts,cwd:wt}),/browser 활성/);
  assert.throws(()=>pack('enable','../mcp'));
  assert.equal(pack('enable','all').match(/활성/g).length,6);
  assert.doesNotMatch(pack('disable','all'),/활성/);
  pack('reset');
  run('reset');
  assert.equal(fs.readFileSync(conf,'utf8'),'GITHUB_FLOW="team"\r\n');
  // 동시에 저장해도 다른 도구의 설정과 주석·줄바꿈을 보존한다.
  const keep='# 프로젝트\r\nWORKFLOW_REVIEW_NOTE=keep\r\n';
  fs.writeFileSync(conf,keep+'export WORKFLOW_REVIEW=on\r\nAK_PACKS="browser"\r\n');
  await Promise.all([
    begin(process.execPath,[bin('pack.js'),'enable','documents'],opts),
    begin(process.execPath,[bin('workflow.js'),'review','off'],opts)
  ]);
  assert.match(run(),/^review off$/m);
  assert.match(pack('status'),/documents 활성/);
  run('reset');
  assert.equal(fs.readFileSync(conf,'utf8'),keep+'AK_PACKS="browser,documents"\r\n');
  pack('reset');
  assert.equal(fs.readFileSync(conf,'utf8'),keep);
  fs.writeFileSync(conf,'');
  run('review','on');
  run('reset');
  pack('enable','browser');
  pack('reset');
  assert.equal(fs.readFileSync(conf,'utf8'),'');
  const {sanitize,redact}=require(bin('evidence.js'));
  const fake='password="fake password" Bearer dummy123 foo@example.org 010-1234-5678';
  const file=path.join(dir,'test.jsonl');
  fs.writeFileSync(file,JSON.stringify({message:fake,token:'dummy'}));
  sanitize(file);
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/fake|dummy|example|5678/);
  assert.equal(JSON.parse(fs.readFileSync(file)).token,'[비공개]');
  assert.doesNotMatch(redact(fake),/fake|dummy|example|5678/);
}
test().catch(e=>{console.error(e);process.exitCode=1;});
