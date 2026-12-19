'use strict';
// 재설치 중 복사·설정이 중단되면 덮어쓴 파일을 복원한다.
// 사용자 작업 기록(state, cache, 프로젝트)은 백업 대상에서 제외한다.
const fs = require('fs'), os = require('os'), path = require('path');
const {join,dirname} = path;
const home = os.homedir();
const kit = join(home,'.aigongbang');
const src = dirname(__dirname);
const stat = f => fs.lstatSync(f,{throwIfNoEntry:false});

function snapshot() {
  const files = new Map();
  function remember(file) {
    const s = stat(file);
    if (s && !s.isFile()) throw Error('설치 대상 경로를 확인하세요: '+file);
    files.set(file,s ? {mode:s.mode & 0o777, bytes:fs.readFileSync(file,'base64')} : null);
  }
  function walk(source,dest) {
    if (stat(dest)?.isSymbolicLink()) throw Error('설치 대상 링크를 확인하세요: '+dest);
    if (!stat(source)) return;
    for (const item of fs.readdirSync(source,{withFileTypes:true})) {
      const file = join(dest,item.name);
      if (item.isDirectory()) walk(join(source,item.name),file);
      else if (item.isFile()) remember(file);
    }
  }
  walk(src,kit);
  const rootSrc = dirname(src);
  const agentsSrc = stat(join(rootSrc,'engines','claude','agents'))?.isDirectory()
    ? join(rootSrc,'engines','claude','agents')
    : join(rootSrc,'claude','agents');
  walk(agentsSrc,join(home,'.claude','agents'));
  for (const sub of ['skills','claude-plugin','agy-plugin','copilot-plugin']) {
    const dir = join(kit,sub);
    walk(dir,dir);
  }
  const cx = process.env.CODEX_HOME || join(home,'.codex');
  const cc = process.env.CLAUDE_CONFIG_DIR || join(home,'.claude');
  const gemini = join(home,'.gemini');
  for (const file of [join(cx,'config.toml'),join(cx,'hooks.json'),join(cx,'rules','agent-kit.rules'),
    join(cc,'settings.json'),join(cc,'CLAUDE.md'),join(cx,'AGENTS.md'),join(gemini,'GEMINI.md'),
    join(process.env.AGY_CONFIG_HOME || join(gemini,'config'),'hooks.json'),
    process.env.AGY_SETTINGS || join(gemini,'antigravity-cli','settings.json'),
    join(process.env.COPILOT_HOME || join(home,'.copilot'),'settings.json')]) {
    if (stat(file)?.isFile()) remember(file);
  }
  const dir = fs.mkdtempSync(join(os.tmpdir(),'ak-install-'));
  fs.writeFileSync(join(dir,'files.json'),JSON.stringify([...files]),{mode:0o600,flag:'wx'});
  console.log(path.basename(dir));
}

function finish(dir,restore) {
  const file = join(dir,'files.json');
  if (restore) {
    for (const [target,old] of JSON.parse(fs.readFileSync(file,'utf8')).reverse()) {
      const s = stat(target);
      if (s && !s.isFile()) throw Error('복구할 경로를 확인하세요: '+target);
      if (!old) {
        if (s) fs.unlinkSync(target);
      } else if (!s || fs.readFileSync(target,'base64') !== old.bytes) {
        fs.mkdirSync(dirname(target),{recursive:true});
        fs.writeFileSync(target,Buffer.from(old.bytes,'base64'),{mode:old.mode});
      }
    }
    console.error('재설치 실패로 기존 파일을 복구했습니다.');
  }
  fs.unlinkSync(file);
  fs.rmdirSync(dir);
}

const [action,id] = process.argv.slice(2);
if (action === 'save') snapshot();
else if ((action === 'restore' || action === 'discard') && /^ak-install-[a-zA-Z0-9]{6}$/.test(id))
  finish(join(os.tmpdir(),id),action === 'restore');
else process.exitCode = 2;
