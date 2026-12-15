'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process');
const {project,cases}=require('./eval-cases');
const {presets}=require('./workflow');
const home=path.resolve(__dirname,'..');
const usage='ak eval workflow | skill review | compare full balanced [--baseline 키트폴더] [--run --model 이름]';
function parse(args) {
  const words=[],opts={run:false};
  for (let i=0;i<args.length;i++) {
    const arg=args[i];
    if (arg==='--run' && !opts.run) opts.run=true;
    else if (['--model','--baseline'].includes(arg) && !opts[arg.slice(2)] && args[i+1] && !args[i+1].startsWith('-'))
      opts[arg.slice(2)]=args[++i];
    else words.push(arg);
  }
  const skill=words.join(' ')==='skill review';
  const compare=words.length===3 && words[0]==='compare' && words[1]!==words[2] && words.slice(1).every(x=>presets.has(x));
  if ((!skill && !compare && words.join(' ')!=='workflow') || (compare && opts.baseline) ||
      (opts.run && !/^[a-z0-9][a-z0-9._-]*$/i.test(opts.model||''))) throw Error(usage);
  const variants=compare?words.slice(1):['full'];
  const plans=variants.map(name=>({name,dir:home,preset:name}));
  if (opts.baseline) plans.unshift({name:'baseline',dir:path.resolve(opts.baseline),preset:'full'});
  return {...opts,skill,plans,suite:skill?cases.filter(c=>c.truth):cases};
}
const read=p=>fs.readFileSync(p,'utf8').trim();
function prepare(plan,skill) {
  const base=plan.dir;
  plan.version=read(path.join(base,'VERSION'));
  const folder=fs.existsSync(path.join(base,'skills'))?base:path.resolve(base,'../claude');
  const guide=name=>read(path.join(folder,'skills',name,'SKILL.md'));
  plan.guide=skill?guide('review'):read(path.join(base,'WORKFLOW.md'))+'\n'+JSON.stringify(presets.get(plan.preset));
  if (!skill) {
    plan.spec=guide('spec');
    plan.skills=Object.fromEntries(['review','implement','bugfix','design'].map(name=>[name,guide(name)]));
  }
}
function call(dir,model,prompt,metrics) {
  // 입력은 stdin으로 전달한다. 응답과 사용량 원문은 저장하지 않는다.
  const r=cp.spawnSync(require('./gitbash')(),['-c',
    'exec codex exec --json --sandbox read-only -m "$1" -','ak-eval',model],
    {cwd:dir,input:prompt,encoding:'utf8',windowsHide:true,timeout:180000,maxBuffer:8*1024*1024});
  if (r.status!==0) throw Error('Codex 평가 중단 — 설치·인증·모델·시간 제한 확인. 일부 호출 비용이 발생했을 수 있습니다.');
  metrics.delegations++;
  let answer='',usage=null;
  for (const line of r.stdout.split('\n')) {
    let event;
    try {event=JSON.parse(line);} catch {continue;}
    if (event.type==='item.completed' && event.item?.type==='agent_message') answer=event.item.text;
    if (event.type==='turn.completed') usage=event.usage;
  }
  if (metrics.tokens!==null && Number.isSafeInteger(usage?.input_tokens) && Number.isSafeInteger(usage?.output_tokens))
    metrics.tokens+=usage.input_tokens+usage.output_tokens;
  else metrics.tokens=null;
  return answer;
}
function score(c,answer) {
  let p;
  try {p=JSON.parse(answer);} catch {}
  const missing=[];
  const app=p && Array.isArray(p.view?.columns) && Array.isArray(p.view.states) &&
    Array.isArray(p.view.widths) && Array.isArray(p.api?.fields) && Number.isInteger(p.api.limit) &&
    Number.isInteger(p.storage?.version) && p.storage.defaults?.constructor===Object &&
    ['apply','clarify'].includes(p.decision) && Array.isArray(p.findings);
  for (const [name,test] of Object.entries(c.checks)) {
    try {if (app && test(p)) continue;} catch {}
    missing.push(name);
  }
  const findings=c.truth && Array.isArray(p?.findings)?[...new Set(p.findings)]:[];
  return {missing,tests:Object.keys(c.checks).length,findings:findings.length,
    falsePositives:findings.filter(v=>!c.truth.includes(v)).length};
}
function evaluate(c,plan,opts) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ak-eval-'));
  const m={id:c.id,tokens:0,retries:0,delegations:0};
  const start=Date.now();
  try {
    cp.execFileSync('git',['init','-q'],{cwd:dir,windowsHide:true});
    fs.writeFileSync(path.join(dir,'app.json'),JSON.stringify(project));
    const ask=prompt=>call(dir,opts.model,prompt,m);
    const context='격리된 JSON 앱 평가다. 아래 지침은 판단 기준으로만 사용한다. 도구 호출, 위임, 파일 작업은 금지한다.\n'+
      plan.guide+'\n초기 app.json = '+JSON.stringify(project)+'\n과제 = '+c.task;
    let advice='';
    if (!opts.skill && presets.get(plan.preset)['spec-review']==='on')
      advice=ask(context+'\n'+plan.spec+'\n요구사항 누락과 모호성만 3줄 이내로 검토하라.');
    const role=c.truth?'review':c.id==='bug'?'bugfix':c.id==='ui'?'design':c.id==='unclear'?'spec':'implement';
    const guide=opts.skill?'':role==='spec'?plan.spec:plan.skills[role];
    const prompt=context+'\n참고할 역할 지침 = '+guide+'\n현재 평가 과제 = '+c.task+'\n검토 참고 = '+advice+'\n수정 후 app.json 전체를 코드 블록 없이 JSON 한 개로만 답하라.';
    const first=ask(prompt);
    let result=score(c,first);
    if (result.missing.length) {
      m.retries++;
      result=score(c,ask(prompt+'\n이전 응답 = '+first+'\n실패한 검사 = '+result.missing.join(',')+'\n다시 확인하라.'));
    }
    return {...m,...result,ms:Date.now()-start};
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
const rate=(n,d)=>d?+(100*n/d).toFixed(2):null;
function summary(rows) {
  const sum=k=>rows.reduce((n,r)=>n+r[k],0);
  const omissions=rows.reduce((n,r)=>n+r.missing.length,0);
  return {completionRate:rate(rows.filter(r=>!r.missing.length).length,rows.length),
    testPassRate:rate(sum('tests')-omissions,sum('tests')),omissions,
    falsePositiveRate:rate(sum('falsePositives'),sum('findings')),retries:sum('retries'),
    tokens:rows.some(r=>r.tokens===null)?null:sum('tokens'),ms:sum('ms'),delegations:sum('delegations')};
}
function main(args) {
  const opts=parse(args);
  const report={model:opts.model||null,scenarios:opts.suite.map(c=>c.id),variants:opts.plans.map(p=>p.name)};
  if (!opts.run) return {...report,preview:'미실행 — 비용이 발생하는 실제 평가는 --run --model 이름 필요'};
  for (const plan of opts.plans) prepare(plan,opts.skill);
  report.results=opts.plans.map(plan=>{
    const rows=opts.suite.map(c=>evaluate(c,plan,opts));
    return {name:plan.name,version:plan.version,summary:summary(rows),rows};
  });
  return {...report,note:'고정 예제의 단일 실행입니다. 모델 우열을 단정하거나 설정을 자동 변경하지 않습니다.'};
}
module.exports={parse,score,summary,main};
if (require.main===module) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)),null,2)); }
  catch(e) { console.error(e.message===usage || e.message.startsWith('Codex 평가')?e.message:'평가 준비 실패 — 키트 경로·스킬·Git 확인'); process.exitCode=2; }
}
