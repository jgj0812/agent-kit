'use strict';
const {tool,root,fs,valid}=require('./project-tools');
const stats=require('./stats'), advice=require('./advice');
function eligible(a,b){
  return b.successRate>=a.successRate+5 ||
    (b.successRate>=a.successRate && a.averageSeconds>0 && b.averageSeconds<=a.averageSeconds*0.8);
}
function recommend(pairs,budget,filter){
  const team=JSON.parse(tool('team','show','--json'));
  if(filter&&!team.some(t=>t.role===filter)) throw Error('역할 확인');
  return team.filter(t=>!filter||t.role===filter).map(({role,engine,model})=>{
    const rows=pairs.filter(x=>x.name.startsWith(role+'/')&&x.samples>=advice.minimum)
      .map(x=>{
        const [,engine,model,kind]=x.name.split('/');
        return {...x,engine,model,kind};
      }).sort((a,b)=>b.successRate-a.successRate||a.averageSeconds-b.averageSeconds);
    const out={role,engine,reason:'표본 부족'};
    for(const candidate of rows){
      const current=rows.find(x=>x.engine===engine&&x.model===model&&x.kind===candidate.kind);
      if(!current||candidate===current) continue;
      out.reason='유지';
      if(!eligible(current,candidate)) continue;
      const e=candidate.engine;
      budget??=require('./budget').report();
      if(!budget.engines.some(x=>x.key===e&&!x.blocked)) continue;
      if(e!==engine){
        const exclude=budget.engines.filter(x=>x.key!==e).map(x=>x.key).join(',');
        try { if(tool('team','fallback',role,'--strict','--exclude',exclude)!==e) continue; }
        catch {continue;}
      }
      const m=candidate.model?"'"+candidate.model+"'":'default';
      const command=e===engine?'ak team model '+role+' '+m:'ak team set '+role+' '+e+' '+m;
      return {...out,current,candidate,reason:'성공률 또는 시간 개선',command};
    }
    return out;
  });
}
const fmt=x=>x.engine+' '+(x.model||'기본')+' '+x.successRate+'% '+x.averageSeconds+'초 ('+x.samples+'건, 대체 '+x.replacements+'회)';
function line(r){
  return r.role+' · '+(r.current?fmt(r.current):r.engine)+' · '+r.reason+(r.candidate?' → '+fmt(r.candidate)+' · '+r.command:'');
}
function teamItems(roles){
  return roles.filter(r=>r.candidate).map(r=>({target:'team',key:r.role,from:fmt(r.current),to:fmt(r.candidate),
    n:r.current.samples+r.candidate.samples,reason:r.current.kind+' '+r.reason,command:r.command}));
}
async function cli(args){
  let days=30, json=false, target, reject, unattended=false;
  while(args.length){
    const arg=args.shift();
    if(arg==='--json') json=true;
    else if(arg==='--days') days=Number(args.shift());
    else if(arg==='--unattended') unattended=true;
    else if(arg==='--reject'){
      reject=args.shift();
      if(!/^[0-9a-f]{16}$/.test(reject)) throw Error('추천 번호 확인');
    } else if(valid(arg)&&!target) target=arg;
    else throw Error('ak recommend [workflow|team|pack|역할] [--days 일수] [--json] [--reject 번호 | --unattended]');
  }
  if(!Number.isSafeInteger(days)||days<1||reject&&unattended) throw Error('일수·실행 방식 확인');
  process.chdir(root());
  const team=!['workflow','pack'].includes(target);
  const filter=team&&target!=='team'?target:undefined;
  const data=await stats.report({days,pairs:team});
  const roles=team?recommend(data.pairs,null,filter):[];
  const items=teamItems(roles);
  if(!target||!team){
    for(const i of data.implementations) i.kind=advice.completed(i.id);
    data.byKind=new Map();
    for(const [kind,list] of advice.groups(data.implementations.filter(i=>i.kind),i=>i.kind)){
      if(list.length>=advice.minimum)
        data.byKind.set(kind,require('./review-stats')(process.cwd(),{},Date.now()/1000-days*86400,new Set(list.map(i=>i.id))));
    }
    const file='.agents/runs/eval.json';
    let evaluation;
    if(fs.lstatSync(file,{throwIfNoEntry:false})?.isFile()){
      try {evaluation=JSON.parse(fs.readFileSync(file,'utf8'));}
      catch {console.error('평가 결과를 읽지 못해 제외했습니다.');}
    }
    const suggestions=advice.suggest(data,require('./workflow').load(),require('./pack').settings().enabled,advice.signals(),evaluation);
    items.push(...suggestions.filter(x=>!target||x.target===target));
  }
  // 역할 엔진 변경으로 단독 조건이 깨질 때는 직접 구현을 함께 제안하지 않는다.
  const mixed=roles.some(r=>r.candidate&&r.engine!==r.candidate.engine);
  const shown=advice.remember(items.filter(i=>!(mixed&&i.key==='implementation'&&i.to==='direct')),reject,unattended);
  const visible=roles.filter(r=>!r.candidate||shown.some(i=>i.target==='team'&&i.key===r.role));
  const note='최근 '+days+'일 · 완료 작업은 종류와 수용 기준 수로 분류합니다. 비교군별 최소 5건이며 난이도·대기 시간 차이는 남습니다. 팩은 기술 스택만으로도 제안합니다.';
  if(json) return console.log(JSON.stringify({days,roles:visible,suggestions:shown,note}));
  console.log(note);
  for(const i of shown) console.log(i.id+' · '+i.target+' '+i.key+' · '+i.from+' → '+i.to+' · '+i.reason+' (표본 '+i.n+') · '+i.command);
  if(!shown.length) console.log('유지 · 표본 부족 또는 새 추천 없음');
  if(unattended) console.log('사용자 확인 대기 중 · 설정 유지');
}
module.exports={recommend,line,eligible,cli,teamItems};
if(require.main===module) cli(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=2;});
