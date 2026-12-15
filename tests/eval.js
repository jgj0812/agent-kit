'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),cp=require('child_process');
const [kit,dir]=process.argv.slice(2);
for (const name of ['implement','bugfix','design']) {
  const folder=path.join(kit,'skills',name);
  fs.mkdirSync(folder,{recursive:true});
  fs.copyFileSync(path.resolve(__dirname,'../claude/skills',name,'SKILL.md'),path.join(folder,'SKILL.md'));
}
const bin=name=>path.join(kit,'bin',name);
const opts={cwd:dir,windowsHide:true,encoding:'utf8'};
const ak=(...args)=>cp.execFileSync(require(bin('gitbash'))(),[bin('ak'),...args],opts);
for (const args of [['workflow'],['skill','review'],['compare','full','balanced']])
  assert.match(JSON.parse(ak('eval',...args)).preview,/미실행/);
const {score,parse,summary}=require(bin('eval'));
const {project,cases}=require(bin('eval-cases'));
assert.throws(()=>parse(['workflow','--run']));
assert.throws(()=>parse(['compare','full','full']));
assert.equal(score(cases[0],'bad').missing.length,2);
assert.equal(score(cases.at(-1),JSON.stringify({...project,findings:['A']})).falsePositives,1);
assert.equal(summary([{missing:[],tests:1,findings:0,falsePositives:0,tokens:null}]).tokens,null);
// 실제 엔진을 찾지 않도록 프로세스 경계에서 가짜 응답을 주입한다.
const spawn=cp.spawnSync;
let calls=0;
cp.spawnSync=(file,args,options)=>{
  calls++;
  assert.ok(options.input.includes('초기 app.json'));
  assert.equal(args.at(-1),'fixed');
  assert.ok(fs.existsSync(path.join(options.cwd,'app.json')));
  const answer={...project,findings:options.input.includes('20건 보장')?['A']:[]};
  const events=[{type:'item.completed',item:{type:'agent_message',text:JSON.stringify(answer)}},
    {type:'turn.completed',usage:{input_tokens:10,output_tokens:5}}];
  return {status:0,stdout:events.map(e=>JSON.stringify(e)).join('\n')};
};
const run=args=>require(bin('eval')).main([...args,'--run','--model','fixed']);
const review=run(['skill','review','--baseline',kit]);
assert.equal(calls,4);
assert.equal(review.results[0].summary.falsePositiveRate,0);
assert.equal(review.results[1].summary.tokens,30);
const [a,b]=run(['compare','full','balanced']).results;
assert.equal(a.summary.delegations-b.summary.delegations,cases.length);
assert.ok(b.summary.retries>0 && b.summary.omissions>0);
assert.equal(a.summary.testPassRate,b.summary.testPassRate);
cp.spawnSync=spawn;
const reviewPath=d=>path.join(d,'specs','001-x','review.md');
const wt=dir+'.worktrees/001-x';
fs.mkdirSync(path.dirname(reviewPath(wt)),{recursive:true});
const first='## Round 1 — 2025-01-01 — CHANGES_REQUIRED\n리뷰 통계: codex confirmed/test falsePositive/context duplicate/ui withdrawn/other\n최종 판정: CHANGES_REQUIRED\n';
fs.writeFileSync(reviewPath(dir),first);
fs.writeFileSync(reviewPath(wt),first+'## Round 2 — 2025-01-02 — PASS\n리뷰 통계: claude falsePositive/context\n최종 판정: PASS\n## Round 3 — 2025-01-03 — PASS\n리뷰 통계: codex confirmed/ui\n');
const stats=(...args)=>JSON.parse(ak('stats','--json',...args)).reviews;
const r=stats();
assert.deepEqual([r.rounds,r.confirmed,r.falsePositive,r.duplicate,r.withdrawn,r.averageFixRounds,r.falsePositiveRate],[2,1,2,1,1,1,66.67]);
assert.equal(stats('--engine','claude').rounds,1);
assert.equal(stats('--days','1').rounds,0);
assert.equal(stats('002-other').averageFixRounds,null);
assert.match(ak('stats'),/반복 분류 falsePositive\/context 2건/);
