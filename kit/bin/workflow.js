'use strict';
const {fs,path,root,valid,main} = require('./project-tools');
const {config,locked,save,replaceSettings} = require('./project-config');
const reviews = ['on','off','ask'], writing = ['delegate','direct'];
const choices = new Map([
  ['spec-review',reviews],['design-review',reviews],['challenge',['off','auto','on']],
  ['implementation',['delegate','auto','direct']],['parallel',['off','auto']],['review',reviews],
  ['simplify',['ask','auto','off']],['docs',writing],['github',writing],['browser-test',['auto','on','off']]
]);
const impl=require('./implementation');
const keys=[...choices.keys()];
// 구현 방식은 프리셋과 독립적으로 유지한다.
const full=Object.fromEntries(keys.filter(k=>k!=='implementation').map(k=>[k,choices.get(k)[0]]));
const balanced={...full,'spec-review':'off',docs:'direct',github:'direct'};
const presets=new Map(Object.entries({full,balanced,lean:{...balanced,'design-review':'off',simplify:'off'}}));
const name = k => 'WORKFLOW_' + k.toUpperCase().replaceAll('-','_');
const state = '.agents/runs/workflow/state.json';
const read = f => fs.existsSync(f) ? fs.readFileSync(f,'utf8') : '';
function parse(text) {
  const result = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(?:export\s+)?(\w+)=(['"]?)([a-z]+)\2\s*(?:#.*)?$/);
    if (!m) continue;
    const k = keys.find(k => name(k) === m[1]) || (m[1] === 'SIMPLIFY_AFTER_REVIEW' && 'simplify');
    if (choices.get(k)?.includes(m[3])) result[k] = m[3];
  }
  return result;
}
function load() {
  const global = path.join(process.env.AGENT_KIT_HOME || path.dirname(__dirname),'agents.conf');
  const base=read(global), engine=impl.conductor();
  const overlay=['codex','agy','copilot'].includes(engine)?read(path.join(path.dirname(global),'agents.'+engine+'.conf')):'';
  const team=impl.team(base,overlay);
  const settings={...full,implementation:team.fresh?'auto':'delegate',...parse(base),...parse(read(config))};
  const {pending, tasks} = JSON.parse(read(state) || '{"pending":{},"tasks":{}}');
  return {team,settings, pending, tasks};
}
function resolve(data,id,preview=false,status) {
  const task = id && data.tasks['id:'+id];
  const result = {...data.settings, ...parseOverrides(task || (preview && data.pending))};
  if (id && (status || fs.existsSync(path.join('specs',id,'spec.md')))) {
    status ??= require('./feature-state').spec(id).status;
    const report = path.join(process.cwd()+'.worktrees',id,'specs',id,'review.md');
    // 이전 버전에서 수정 도중 implementing으로 돌아간 작업도 검토를 이어간다.
    if (status==='in-review' || (status==='implementing' &&
        /^(?:## Round .*|판정|Verdict).*CHANGES_REQUIRED/m.test(read(report)))) result.review='on';
  }
  if(task?.run){
    result.implementation=task.run.method;
    result.parallel=task.run.parallel??result.parallel;
  }
  return result;
}
function parseOverrides(values) {
  return Object.fromEntries(keys.filter(k => choices.get(k).includes(values?.[k])).map(k => [k,values[k]]));
}
function update(values,reset) {
  const names = (reset ? keys : Object.keys(values)).map(name);
  const entries = Object.entries(values).map(([k,v]) => [name(k),v]);
  replaceSettings(read(config), names, Object.fromEntries(entries));
}
function challenge(settings,highRisk,accepted=false){
  const review=settings['design-review'];
  return (review==='on'||(review==='ask'&&accepted))&&
    (settings.challenge==='on'||(settings.challenge==='auto'&&highRisk));
}
module.exports = {challenge,load,resolve,presets};
if (require.main===module) main(()=>{
  const args = process.argv.slice(2);
  if(args[0]==='recommend') return require('./recommend').cli(['workflow',...args.slice(1)]).catch(e=>{console.error(e.message);process.exitCode=2;});
  if(args[0]==='check-challenge'){
    const [,id,risk,decision]=args;
    if(!valid(id)||!['high','normal'].includes(risk)||!['yes','no'].includes(decision)||args.length!==4)
      throw Error('ak workflow check-challenge <id> high|normal yes|no');
    process.chdir(root());
    return console.log(challenge(resolve(load(),id),risk==='high',decision==='yes')?'독립 반론 실행':'추가 호출 생략');
  }
  if(args[0]==='run' && args.length<=4){
    process.chdir(root());
    return locked(()=>{
      const data=load();
      impl.record(data,...args.slice(1));
      save(state,JSON.stringify({pending:data.pending,tasks:data.tasks})+'\n');
    });
  }
  const once = args.at(-1)==='--once';
  if (once) args.pop();
  const [cmd='show',value] = args;
  const values = cmd==='preset' ? presets.get(value) :
    choices.get(cmd)?.includes(value) ? {[cmd]:value} : undefined;
  const reset = cmd==='reset', begin = cmd==='begin';
  const usage = [
    '사용법: ak workflow show [id] | begin <id> | reset | recommend',
    '  ak workflow preset full|balanced|lean [--once] | 항목 값 [--once]',
    '  ak workflow run <id> start [single|multiple] | pass [토큰 수] | fail | fix',
    '  ak workflow check-challenge <id> high|normal yes|no'
  ].join('\n');
  if (args.length===1 && !once && ['-h','--help','help'].includes(cmd)) {
    console.log(usage);
    for (const [k,modes] of choices) console.log(k+' '+modes.join('|'));
    return;
  }
  const query=cmd==='show' && (value===undefined || valid(value));
  const action=query || (begin && valid(value)) || (reset && value===undefined);
  if (args.length>2 || (!values && (once || !action))) throw Error(usage);
  try { process.chdir(root()); } catch { throw Error('Git 저장소 안에서 실행하세요.'); }
  if (!fs.statSync(config,{throwIfNoEntry:false})?.isFile() || fs.lstatSync(config).isSymbolicLink())
    throw Error('키트 프로젝트에서 실행하세요.');
  const id = begin || cmd==='show' ? value : undefined;
  if (cmd!=='show') locked(()=>{
    const data = load();
    if(values?.implementation==='direct') impl.mode(data,values);
    if (begin) {
      const key = 'id:'+id;
      if (Object.hasOwn(data.tasks,key)) return;
      data.tasks[key]=data.pending;
      data.pending={};
    } else if (once) Object.assign(data.pending,values);
    else {
      update(values || {},reset);
      if (!reset) return;
      data.pending={};
    }
    save(state,JSON.stringify({pending:data.pending,tasks:data.tasks})+'\n');
  });
  const data=load();
  const settings=resolve(data,id);
  for(const k of keys) console.log(k+' '+settings[k]);
  const run=data.tasks['id:'+id]?.run;
  if(run) console.log('구현 기록 '+run.method+' · 수정 '+run.fixes+'회 · 최초 '+(run.first||'미측정')+' · '+(run.verified?'검증 완료':'진행 중'));
  if (!id && Object.keys(data.pending).length) console.log('다음 작업 '+JSON.stringify(data.pending));
});
