'use strict';
// 기본 시험은 가짜 엔진으로만 실행. --live는 로컬 시연 페이지와 설치된 Playwright 사용.
const fs=require('fs'), path=require('path'), http=require('http'), cp=require('child_process');
const assert=require('node:assert/strict');
const live=process.argv[2]==='--live';
const kit=live ? path.resolve(__dirname,'../kit') : process.argv[2];
const dir=live ? fs.mkdtempSync(path.join(require('os').tmpdir(),'ak-ui-')) : process.argv[3];
const file=p=>path.join(dir,p);
const put=(p,text)=>{fs.mkdirSync(path.dirname(file(p)),{recursive:true});fs.writeFileSync(file(p),text);};
const env={...process.env,AGENT_KIT_HOME:kit.replace(/\\/g,'/')};
if (live) env.NODE_PATH=path.join(require('os').homedir(),'.agent-kit/cache/shots/node_modules');
const opts={cwd:dir,env,windowsHide:true,encoding:'utf8',timeout:60000};
const bash=require(path.join(kit,'bin/gitbash'))();
const server=http.createServer((req,res)=>{
  if (req.url==='/error') {res.writeHead(503);return res.end();}
  if (req.url==='/broken') return req.socket.destroy();
  res.setHeader('content-type','text/html; charset=utf-8');
  res.end('<link rel="icon" href="data:,"><button id="open" onclick="document.querySelector(\'#panel\').hidden=false;setTimeout(()=>document.getElementById(\'next\').disabled=false,150)">설정 열기</button>'+
    '<div id="panel" hidden>설정 화면입니다<button id="save" disabled>저장</button><button id="next" disabled>다음</button></div>'+
    (req.url==='/bad' ? '<script>console.error("private@example.org");fetch("/error");fetch("/broken").catch(()=>{});throw Error("private@example.org")</script>' : ''));
});
async function exec(code,...args) {
  const r=await new Promise(resolve=>cp.execFile(bash,[path.join(kit,'bin/ak'),...args],opts,
    (error,out,err)=>resolve({code:error ? error.code : 0,out:out+err})));
  assert.equal(r.code,code,r.out);
  return r.out;
}
const scenario='    target: /\n    steps:\n      - click: "#open"\n    expect:\n      - visible: "#panel"\n      - disabled: "#save"\n      - enabled: "#next"\n      - focused: "#open"\n';
async function test() {
  put('server.js','');
  const git=(...args)=>cp.execFileSync('git',args,opts);
  git('init','-qb','main');
  git('add','server.js');
  git('-c','user.name=demo','-c','user.email=demo@example.org','commit','-qm','demo');
  const url='http://127.0.0.1:'+server.address().port;
  const conf='SHOT_DRIVER="web"\nSHOT_WAIT=2\nSHOT_TIMEOUT=2000\nSHOT_URL="'+url+'"\n';
  put('.agents/project.conf',conf);
  put('server.js','backend only');
  assert.match(await exec(0,'browser-test'),/생략/);
  put('src/View.tsx','ui');
  assert.match(await exec(3,'browser-test'),/시연 환경/);
  await exec(0,'workflow','browser-test','off');
  assert.match(await exec(0,'browser-test','--ui'),/꺼짐/);
  put('.agents/project.conf',conf+'SHOT_DEMO=yes\nWORKFLOW_BROWSER_TEST=on\n');
  assert.match(await exec(3,'browser-test'),/시나리오/);
  const manifest='docs/manual/shots.yml';
  const cases='shots:\n  - id: open\n    file: images/demo.png\n'+scenario+'checks:\n  - id: second\n    viewport: 390x844\n'+scenario;
  put(manifest,cases);
  if (!live) put('node_modules/playwright/index.js',fake);
  const configured=fs.readFileSync(file('.agents/project.conf'),'utf8');
  put('.agents/project.conf',configured+'SHOT_BROWSER=missing-browser\n');
  assert.match(await exec(3,'browser-test'),/브라우저 실행 불가/);
  put('.agents/project.conf',configured);
  const success=await exec(0,'browser-test','demo');
  assert.match(success,/open · 통과/);
  assert.match(success,/second · 통과/);
  assert.ok(!fs.existsSync(file('docs/manual/images/demo.png')));
  const report='.agents/runs/browser-demo-default.json';
  assert.equal(JSON.parse(fs.readFileSync(file(report))).results.length,2);
  await exec(0,'shots','run');
  assert.ok(fs.existsSync(file('docs/manual/images/demo.png')));
  put(manifest,'checks:\n  - id: fault\n'+scenario.replace('target: /','target: /bad')+
    '  - id: missing\n'+scenario.replace('visible: "#panel"','visible: "#absent"'));
  const bad=await exec(1,'browser-test','demo');
  const text=fs.readFileSync(file(report),'utf8');
  assert.doesNotMatch(bad+text,/private@example/);
  const [fault,missing]=JSON.parse(text).results;
  for (const name of ['console','script','http','network']) assert.ok(fault.errors[name]>0,name+' '+text);
  assert.equal(missing.status,'fail');
  assert.match(missing.failed,/상태/);
  put('.agents/project.conf',conf.replace(url,'https://example.org')+'SHOT_DEMO=yes\n');
  assert.match(await exec(3,'browser-test','--ui'),/로컬/);
  put(manifest,'checks:\n  - id: settings\n    app: admin\n'+scenario);
  put('.agents/project.conf',conf+'SHOT_APPS="main admin"\nSHOT_ADMIN_DEMO=yes\n');
  await exec(0,'browser-test','--app','admin');
  assert.ok(fs.existsSync(file('.agents/runs/browser-manual-admin.json')));
  assert.match(await exec(3,'browser-test','--app','main'),/시연 환경/);
  if (live) {
    const port=server.address().port;
    put('start.js',"require('http').createServer("+server.listeners('request')[0].toString()+").listen("+port+",'127.0.0.1')");
    put('.agents/project.conf',conf+'SHOT_APPS=admin\nSHOT_DEMO=yes\nSHOT_START="node start.js"\nSHOT_WAIT=8\n');
    assert.match(await exec(3,'browser-test'),/포트/);
    await new Promise(resolve=>server.close(resolve));
    await exec(0,'browser-test');
    await assert.rejects(fetch(url));
  }
  console.log(live?'실제 브라우저 검증 통과':'가짜 브라우저 검증 통과');
}
function fakeModule() {
  const fs=require('fs');
  module.exports.chromium={launch:async options=>{
    if (options.channel==='missing-browser') throw Error();
    return ({
    close:async()=>{},
    newContext:async()=>{
      let clicked=false;
      const events={};
      return {route:async()=>{},close:async()=>{},newPage:async()=>({
        on:(key,callback)=>events[key]=callback,setViewportSize:async()=>{},
        goto:async url=>{
          if (clicked) throw Error('이전 상태가 섞임');
          if (url.endsWith('/bad')) {
            events.pageerror(Error('private@example.org'));
            events.console({type:()=>'error'});
            events.requestfailed();
            events.response({status:()=>503});
          }
          return {status:()=>200};
        },
        locator:q=>({first:()=>({
          click:async()=>{clicked=true;},isDisabled:async()=>q==='#save',
          isEnabled:async()=>q==='#next',evaluate:async()=>q==='#open',
          waitFor:async()=>{if (!clicked || q==='#absent') throw Error('private@example.org');}
        })}),
        screenshot:async o=>fs.writeFileSync(o.path,'demo'),evaluate:async()=>'demo screen'
      })};
    }
  });}};
}
const fake='('+String(fakeModule)+')()';
server.listen(0,'127.0.0.1',()=>test().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
  server.close();
  if(live) fs.rmSync(dir,{recursive:true,force:true});
}));
