// 실제 gh와 사용자 설치를 건드리지 않고 Git ZIP → 업데이트 → 롤백을 확인한다.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert/strict');
const crypto = require('crypto'), cp = require('child_process');
const {join} = path;
const src = path.resolve(__dirname,'..');
const base = fs.mkdtempSync(join(path.resolve(process.argv[2]),'release-'));
const home = join(base,'home'), kit = join(home,'.agent-kit'), repo = join(base,'src');
const env = {...process.env, HOME:home, USERPROFILE:home, AGENT_KIT_HOME:kit,
  CODEX_HOME:join(home,'.codex'), CLAUDE_CONFIG_DIR:join(home,'.claude')};
const bash = require('../kit/bin/gitbash')();
const run = (cmd,args,opts={}) => cp.execFileSync(cmd,args,{windowsHide:true,encoding:'utf8',env,cwd:repo,...opts}).trim();
const read = f => fs.readFileSync(f,'utf8').trim();
const write = (f,s) => fs.writeFileSync(f,s);
fs.mkdirSync(repo);
for (const p of ['kit','scripts','skills','engines','.gitattributes','docs','install.sh','install.ps1','README.md','LICENSE'])
  fs.cpSync(join(src,p),join(repo,p),{recursive:true});
const v = read(join(repo,'kit','VERSION'));
const manifest = join(repo,'kit','reference','prerequisites.json');
const originalSpec = read(manifest);
const fakebin = join(base,'fake');
fs.mkdirSync(fakebin);
env.PATH = fakebin+path.delimiter+env.PATH;
env.CI = '1';
write(join(fakebin,'gh.cmd'),'@echo gh version 2.99.0\r\n');
fs.writeFileSync(join(fakebin,'gh'),'#!/bin/sh\necho gh version 2.99.0\n',{mode:0o755});
const git = (...args) => run('git',args);
git('init','-q');
git('commit','--allow-empty','-qm','previous release');
git('tag','v1.49.1');
git('add','.');
git('commit','-qm','release');
git('tag','v'+v);
run(process.execPath,[join(repo,'scripts','release.js'),'v'+v]);
const assets = join(repo,'dist','v'+v);
const zip = join(assets,'agent-kit-'+v+'.zip');
const sum = join(assets,'SHA256SUMS.txt');
const notes = read(join(assets,'notes.md'));
assert.match(notes, new RegExp('^## ' + v.replace(/\./g,'\\.') + ' ', 'm'));
assert.match(notes, /^## 1\.50\.0 /m);
assert.doesNotMatch(notes, /^## 1\.49\.1 /m);
assert.equal(read(sum).split(' ')[0],crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex'));
fs.mkdirSync(home);
fs.cpSync(join(repo,'kit'),kit,{recursive:true});
const version = join(kit,'VERSION'), conf = join(kit,'agents.conf');
write(version,'1.48.0\n');
write(conf,'IMPLEMENTER=custom\n');
write(join(kit,'LOCAL.md'),'내 규칙');
const plugin = join(kit,'claude-plugin','.claude-plugin','plugin.json');
run(process.execPath,[join(kit,'bin','skill-sync.js'),join(repo,'skills'),join(kit,'skills')]);
run(process.execPath,[join(kit,'bin','conductor-setup.js'),'claude']);
const stub = join(base,'mock-gh.js');
write(stub,`const cp = require('child_process'), fs = require('fs'), path = require('path');
const original = cp.execFileSync;
// 공개 주소(fetch) 가짜: FAKE_HTTP=fail 이면 연결 실패, 아니면 ASSET_DIR 의 파일을 돌려준다
globalThis.fetch = async (url) => {
  fs.appendFileSync(process.env.CALL_LOG,'fetch '+url+'\\n');
  if(process.env.FAKE_HTTP === 'fail') throw Error('mock offline');
  const body = /\\/releases\\/latest$/.test(url) ? Buffer.from(JSON.stringify({tag_name:'v${v}'}))
    : fs.readFileSync(path.join(process.env.ASSET_DIR,url.split('/').pop()));
  return {ok:true,status:200,json:async()=>JSON.parse(body),arrayBuffer:async()=>body};
};
cp.execFileSync = (cmd,args,opts) => {
  if(cmd !== 'gh') return original(cmd,args,opts);
  fs.appendFileSync(process.env.CALL_LOG,'gh '+args.join(' ')+'\\n');
  if(args[0] === process.env.FAIL_GH) throw Error('mock');
  if(args[0] === 'auth' || args[0] === 'repo') return '';
  if(args[1] === 'view') return 'v${v}';
  const dir = args[args.indexOf('--dir')+1];
  for(const f of ['agent-kit-${v}.zip','SHA256SUMS.txt'])
    fs.copyFileSync(path.join(process.env.ASSET_DIR,f),path.join(dir,f));
  return '';
};`);
const update = (...args) => run(process.execPath,['-r',stub,join(kit,'bin','update.js'),...args],
  {env:{...env, ASSET_DIR:assets, CALL_LOG:calls},stdio:['ignore','pipe','pipe']});
const calls = join(base,'calls.log');
write(calls,'');
assert.equal(run(bash,[join(kit,'bin','ak'),'version']),'1.48.0');
// 공개 주소가 막히면 gh 로 대신 받고, gh 도 안 되면 두 이유를 함께 알린다
env.FAKE_HTTP = 'fail';
env.FAIL_GH = 'auth';
assert.throws(()=>update('--check'),/공개 주소[\s\S]*gh auth login/);
env.FAIL_GH = 'repo';
assert.throws(()=>update('--check'),/저장소 접근/);
delete env.FAIL_GH;
assert.match(update('--check'),/업데이트 가능/);
assert.match(read(calls),/gh release view/);
// 이후 흐름은 gh 가 전혀 안 되는 상태에서 공개 주소로만 받는다
delete env.FAKE_HTTP;
env.FAIL_GH = 'auth';
write(calls,'');
assert.match(update('--check'),/공개 주소 확인[\s\S]*업데이트 가능/);
assert.equal(read(version),'1.48.0');
const originalZip = fs.readFileSync(zip);
const originalSum = read(sum);
const incompatible = JSON.parse(originalSpec);
incompatible.minimum.node = '999.0.0';
write(manifest,JSON.stringify(incompatible));
write(join(repo,'kit','bin','prerequisites.js'),'process.exit(0)');
git('add','kit');
git('commit','-qm','higher requirements');
git('archive','--format=zip','--prefix=agent-kit/','--output='+zip,'HEAD','kit','skills','engines');
write(sum,crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')+'  '+path.basename(zip));
assert.throws(()=>update('--yes'),/새 버전 요구사항/);
assert.equal(read(join(kit,'reference','prerequisites.json')),originalSpec);
assert.equal(read(version),'1.48.0');
write(zip,originalZip);
write(sum,originalSum);
const good = read(sum);
write(sum,'bad');
assert.throws(()=>update('--yes'),/SHA-256/);
write(sum,good);
const inventory = join(kit,'skills','.agent-kit-files.json');
const original = read(inventory);
write(inventory,'{');
assert.throws(()=>update('--yes'),/이전 파일을 복구/);
assert.equal(read(version),'1.48.0');
write(inventory,original);
update('--yes');
assert.equal(read(version),v);
assert.equal(JSON.parse(read(plugin)).version,v);
assert.doesNotMatch(read(calls),/gh release/, 'gh 없이 업데이트해야 하는데 gh 로 받음');
assert.equal(fs.realpathSync(join(home,'.aigongbang')), fs.realpathSync(kit));
assert.match(read(calls),/fetch https:\/\/github\.com\/jgj0812\/aigongbang\/releases\/download\/v[\d.]+\/agent-kit-[\d.]+\.zip/);
const guide=join(kit,'reference','packs','documents','PACK.md');
assert.ok(fs.existsSync(guide));
const splitModules = [
  'delegate-herdr.sh', 'delegate-fallback.sh', 'delegate-engines.sh',
  'github-sync.sh', 'github-push.sh', 'github-merge.sh',
  'conductor-setup-common.js', 'conductor-setup-claude.js', 'conductor-setup-codex.js',
  'conductor-setup-agy.js', 'conductor-setup-copilot.js', 'conductor-setup-legacy.js',
];
for (const m of splitModules) assert.ok(fs.existsSync(join(kit,'bin',m)), '업데이트 후 분리 모듈 누락: '+m);
assert.match(run(process.execPath,[join(kit,'bin','pack.js'),'list']),/documents/);
assert.equal(read(conf),'IMPLEMENTER=custom');
assert.equal(read(join(kit,'LOCAL.md')),'내 규칙');
assert.match(update('--check'),/필요하지 않습니다/);
write(conf,'IMPLEMENTER=claude');
update('--rollback','--yes');
assert.equal(read(version),'1.48.0');
assert.equal(JSON.parse(read(plugin)).version,'1.48.0');
assert.ok(!fs.existsSync(guide));
assert.equal(read(conf),'IMPLEMENTER=claude');
assert.throws(()=>update('--rollback','--yes'),/복구 기록/);
delete env.FAIL_GH;   // 예전 실행기(1.48.0)는 gh 로만 받는다
// 태그가 있는 체크아웃에서는 당시 실행기와 스크립트로도 전환한다.
const tag = 'refs/tags/v1.48.0';
if (run('git',['tag','--list','v1.48.0'],{cwd:src})) {
  const previous = join(base,'previous');
  fs.mkdirSync(previous);
  run('git',['archive','--format=zip','--output='+join(previous,'old.zip'),tag,'kit','claude'],{cwd:src});
  run(bash,['-c','unzip -q old.zip'],{cwd:previous});
  fs.renameSync(kit,join(base,'saved'));
  fs.renameSync(join(previous,'kit'),kit);
  write(conf,'IMPLEMENTER=custom');
  write(join(kit,'LOCAL.md'),'내 규칙');
  run(process.execPath,[join(kit,'bin','skill-sync.js'),join(previous,'claude','skills'),join(kit,'skills')]);
  run(process.execPath,[join(kit,'bin','conductor-setup.js'),'claude']);
  assert(!fs.existsSync(join(kit,'reference','prerequisites.json')));
  update('--yes');
  assert.equal(read(version),v);
  assert.equal(read(join(kit,'reference','prerequisites.json')),originalSpec);
  assert.ok(fs.existsSync(guide));
  for (const m of splitModules) assert.ok(fs.existsSync(join(kit,'bin',m)), '구버전 업데이트 후 분리 모듈 누락: '+m);
  assert.match(run(process.execPath,[join(kit,'bin','pack.js'),'list']),/documents/);
  assert.equal(read(conf),'IMPLEMENTER=custom');
  update('--rollback','--yes');
  assert.equal(read(version),'1.48.0');
  assert(!fs.existsSync(join(kit,'bin','bootstrap.ps1')));
  for (const m of splitModules) assert(!fs.existsSync(join(kit,'bin',m)), '롤백 후 분리 모듈 잔존: '+m);
}
const {newer} = require('../kit/bin/update');
assert(newer('1.10.0','1.9.9'));
assert(!newer('1.0.0','2.0.0'));
// 배포 ZIP을 직접 풀어 install.sh로 설치해도 호환 경로(claude/skills·claude/agents)가 동작하는지 확인
const zipInstall = join(base,'zip-install'), zipHome = join(base,'zip-home');
fs.mkdirSync(zipInstall); fs.mkdirSync(zipHome);
run(bash,['-c','unzip -q "$1"','ak',zip],{cwd:zipInstall});
run(bash,[join(zipInstall,'agent-kit','install.sh'),'--no-mcp','--no-codex-conductor','--no-agy-conductor','--no-copilot-conductor'],{
  cwd:zipInstall,
  env:{...env, HOME:zipHome, USERPROFILE:zipHome, AGENT_KIT_HOME:join(zipHome,'.aigongbang'),
    CODEX_HOME:join(zipHome,'.codex'), CLAUDE_CONFIG_DIR:join(zipHome,'.claude')},
});
assert.ok(fs.existsSync(join(zipInstall,'agent-kit','LICENSE')), '배포 ZIP 에 LICENSE 없음');
assert.ok(fs.existsSync(join(zipHome,'.aigongbang','skills','team','SKILL.md')));
assert.ok(fs.existsSync(join(zipHome,'.claude','agents','doc-writer.md')));
