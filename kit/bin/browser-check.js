'use strict';
const {fs,path,root,git,valid}=require('./project-tools');
const workflow=require('./workflow');
const {parseYaml,loadPlaywright,launchBrowser,openContext,runSteps,loc,sleep,BASE,DRIVER,TIMEOUT}=require('./browser-runtime');

function scope(id,ui) {
  const cwd=process.cwd();
  process.chdir(root());
  const mode=workflow.resolve(workflow.load(),id || undefined)['browser-test'];
  process.chdir(cwd);
  if (mode==='off' || mode==='on' || ui) return mode;
  const branch=git('branch','--show-current');
  const base=branch.startsWith('impl/') ? 'refs/heads/tests/'+branch.slice(5) : process.env.MAIN_BRANCH || 'main';
  let rev;
  try { rev=git('merge-base',base,'HEAD'); } catch { rev='HEAD'; }
  const files=[git('diff','--name-only','-z',rev,'--'),git('ls-files','--others','--exclude-standard','-z')].join('\0');
  const changed=files.split('\0').some(f=>f && !/^(?:docs|specs|tests?|\.agents)\//.test(f) &&
    !/\.(?:test|spec)\./i.test(f) && (/\.(?:[jt]sx|vue|svelte|astro|html?|css|scss|sass|less|hbs|ejs|twig)$/i.test(f) ||
      /(?:^|\/)(?:client|web|frontend|components|pages|views|ui|public)\/.*\.(?:[cm]?[jt]s|svg|png|webp)$/i.test(f)));
  return changed ? 'auto' : 'skip';
}

function loadCases(manifest,app,first) {
  if (!fs.existsSync(manifest)) return null;
  const doc=parseYaml(fs.readFileSync(manifest,'utf8'));
  const shots=Array.isArray(doc) ? doc : doc?.shots || [];
  const list=[...(doc?.checks || []),...shots.filter(s=>s?.expect)]
    .filter(s=>s && (s.app || first)===app);
  if (!list.length) return null;
  const seen=new Set();
  for (const s of list) {
    if (!valid(s.id) || seen.has(s.id) || typeof s.target!=='string' || !/^\/(?!\/)/.test(s.target) ||
        !Array.isArray(s.expect) || !s.expect.length) throw Error('시나리오 형식');
    seen.add(s.id);
    for (const condition of s.expect) {
      const entries=Object.entries(condition);
      if (entries.length!==1 || !['visible','hidden','disabled','enabled','focused'].includes(entries[0][0]) ||
          typeof entries[0][1]!=='string' || !entries[0][1].trim()) throw Error('상태 형식');
    }
  }
  return {list,setup:doc.setup};
}

async function scenario(browser,setup,s) {
  const errors={script:0,console:0,network:0,http:0};
  let phase='초기화', failed='';
  const ctx=await openContext(browser,{serviceWorkers:'block'});
  try {
    const origin=new URL(BASE).origin;
    await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
    const page=await ctx.newPage();
    page.on('pageerror',()=>errors.script++);
    page.on('console',msg=>{if (msg.type()==='error') errors.console++;});
    page.on('requestfailed',()=>errors.network++);
    page.on('response',res=>{if (res.status()>=400) errors.http++;});
    if (s.viewport) await runSteps(page,[{viewport:s.viewport}]);
    await runSteps(page,setup,{diagnostic:true});
    phase='화면 열기';
    await runSteps(page,[{goto:s.target}],{diagnostic:true});
    phase='사용자 동작';
    await runSteps(page,s.steps,{diagnostic:true});
    for (const [i,condition] of s.expect.entries()) {
      const [[state,target]]=Object.entries(condition);
      phase='상태 '+(i+1)+' ('+state+')';
      const el=loc(page,target);
      await el.waitFor({state:state==='hidden'?'hidden':'visible',timeout:TIMEOUT});
      // 비동기 저장이나 화면 전환이 끝나야 조작 가능 상태와 포커스가 바뀔 수 있다.
      if (state==='visible' || state==='hidden') continue;
      const deadline=Date.now()+TIMEOUT;
      for (;;) {
        const timeout=Math.max(1,deadline-Date.now());
        const matches=state==='focused' ? await el.evaluate(e=>e===document.activeElement,undefined,{timeout})
          : state==='disabled' ? await el.isDisabled({timeout}) : await el.isEnabled({timeout});
        if (matches) break;
        if (Date.now()>=deadline) throw Error();
        await sleep(50);
      }
    }
    await sleep(Number(s.settle ?? 300));
  } catch { failed=phase; }
  finally { await ctx.close(); }
  const status=failed || Object.values(errors).some(Boolean) ? 'fail' : 'pass';
  return {id:s.id,status,failed,errors};
}

async function main() {
  const [cmd,manifest,app,first,report]=process.argv.slice(2);
  if (cmd==='scope') return console.log(scope(manifest,app==='yes'));
  function unavailable(reason) {
    console.log('미검증 — '+reason);
    process.exitCode=3;
  }
  if (!['preflight','run'].includes(cmd)) throw Error();
  if (process.env.SHOT_DEMO!=='yes') return unavailable('격리된 시연 환경 확인 필요 (SHOT_DEMO=yes)');
  let url;
  try { url=new URL(BASE); } catch { return unavailable('SHOT_URL 설정 필요'); }
  if (!['http:','https:'].includes(url.protocol) || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) return unavailable('인증 정보 없는 로컬 시연 주소 필요');
  if (DRIVER==='webview' && !fs.existsSync(process.env.SHOT_MOCK || '')) return unavailable('웹뷰 시연용 SHOT_MOCK 필요');
  let cases;
  try { cases=loadCases(manifest,app,first); } catch { return unavailable('shots.yml의 id·target·expect 형식 확인'); }
  if (!cases) return unavailable('shots.yml에 expect가 있는 시나리오 없음');
  const pw=loadPlaywright();
  if (!pw) return unavailable('Playwright 없음');
  if (cmd==='preflight') return;
  let browser;
  try { browser=await launchBrowser(pw); } catch { return unavailable('브라우저 실행 불가'); }
  const results=[];
  try {
    for (const s of cases.list) {
      const row=await scenario(browser,cases.setup,s);
      results.push(row);
      const e=row.errors;
      console.log(row.id+' · '+(row.status==='pass'?'통과':'실패 '+row.failed)+
        ' · 스크립트 '+e.script+' · 콘솔 '+e.console+' · 네트워크 '+e.network+' · HTTP '+e.http);
    }
  } finally { await browser.close(); }
  fs.writeFileSync(report,JSON.stringify({at:new Date().toISOString(),commit:git('rev-parse','HEAD'),results},null,2)+'\n');
  if (results.some(r=>r.status==='fail')) process.exitCode=1;
}
if (require.main===module) main().catch(()=>{console.error('브라우저 검증 중단 — 실행 환경과 설정 확인'); process.exitCode=2;});
module.exports={scope,loadCases,scenario};
