'use strict';
// GitHub의 최신 정식 릴리스만 사용한다. 공개 주소(HTTPS)로 먼저 받고, 막히면 설치·로그인된 gh 로 대신 받는다.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const {execFileSync} = require('child_process');
const {join, resolve, dirname, relative, sep} = path;
const kit = resolve(__dirname, '..');
const codex = join(process.env.CODEX_HOME || join(os.homedir(), '.codex'), 'skills');
const agents = join(os.homedir(), '.claude', 'agents');
const state = join(kit, 'state', 'update');
const last = join(state, 'last.json');
const repo = 'jgj0812/agent-kit';
const text = file => fs.readFileSync(file, 'utf8').trim();
const hash = data => data === null ? null : crypto.createHash('sha256').update(data).digest('hex');
const stat = f => fs.lstatSync(f, {throwIfNoEntry:false});
const bytes = f => stat(f) ? fs.readFileSync(f) : null;
const version = s => {
  if (!/^\d+\.\d+\.\d+$/.test(s)) throw Error('버전 형식 오류');
  return s.split('.').map(Number);
};
function newer(a,b) {
  const old = version(b);
  return (version(a).map((n,i) => n-old[i]).find(n => n !== 0) || 0) > 0;
}
function verifyAccess() {
  const options = {timeout:30000,stdio:'ignore',env:{...process.env,GH_PROMPT_DISABLED:'1'}};
  try { execFileSync('gh',['auth','status','--hostname','github.com'],{...options,windowsHide:true}); }
  catch { throw Error('GitHub 인증 실패. gh auth login 후 gh auth status로 확인하세요.'); }
  try { execFileSync('gh',['repo','view',repo,'--json','name'],{...options,windowsHide:true}); }
  catch { throw Error(repo+' 저장소 접근과 네트워크 연결을 확인하세요.'); }
  console.log('✅ GitHub 인증 및 저장소 접근 확인');
}

function verifyRelease(src) {
  const manifest = join(src,'kit','reference','prerequisites.json');
  const win = process.platform === 'win32';
  const args = win
    ? ['-NoProfile','-ExecutionPolicy','Bypass','-File',join(__dirname,'bootstrap.ps1'),'release',manifest]
    : [join(__dirname,'prerequisites.sh'),'update','--manifest='+manifest];
  try {
    execFileSync(win ? 'powershell.exe' : require('./gitbash')(),args,{windowsHide:true,stdio:'inherit'});
  } catch { throw Error('새 버전 요구사항을 확인하지 못했습니다. 기존 키트를 유지합니다.'); }
}

function gh(...args) {
  try {
    return execFileSync('gh', ['release', ...args, '--repo', repo],
      {windowsHide:true,encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe']}).trim();
  } catch {
    throw Error('GitHub 릴리스 조회·다운로드 실패. gh 설치와 gh auth status, 저장소 읽기 권한, 배포 파일을 확인하세요.');
  }
}

// ---- 받는 곳: 공개 주소 먼저, 안 되면 gh ----------------------------------------------
let source = 'web';
async function fetchOk(url, accept) {
  if (typeof fetch !== 'function') throw Error('이 Node.js 에는 fetch 가 없음');
  let res;
  try {
    res = await fetch(url, {headers:{'User-Agent':'agent-kit-updater', Accept:accept}, redirect:'follow',
      signal:AbortSignal.timeout(120000)});
  } catch (e) { throw Error('연결 실패 ('+String(e.cause?.code || e.name || e.message)+')'); }
  if (!res.ok) throw Error('HTTP '+res.status+([403,429].includes(res.status) ? ', 요청 한도 초과일 수 있음' : ''));
  return res;
}
function useGh(err) {
  try { verifyAccess(); }
  catch (g) { throw Error('GitHub 공개 주소에서 받지 못했습니다 ('+err.message+'). gh 로 대신 받을 수도 없습니다: '+g.message); }
  source = 'gh';
}
async function latestTag() {
  if (source === 'web') {
    try {
      const j = await (await fetchOk('https://api.github.com/repos/'+repo+'/releases/latest','application/vnd.github+json')).json();
      if (typeof j?.tag_name !== 'string') throw Error('응답 형식 오류');
      console.log('✅ GitHub 공개 주소 확인');
      return j.tag_name;
    } catch (e) { useGh(e); }
  }
  return gh('view','--json','tagName','--jq','.tagName');
}
async function download(tag, to, dir) {
  const names = ['agent-kit-'+to+'.zip', 'SHA256SUMS.txt'];
  if (source === 'web') {
    try {
      for (const n of names) {
        const res = await fetchOk('https://github.com/'+repo+'/releases/download/'+tag+'/'+n, 'application/octet-stream');
        fs.writeFileSync(join(dir,n), Buffer.from(await res.arrayBuffer()));
      }
      return;
    } catch (e) { useGh(e); }
  }
  gh('download',tag,'--pattern',names[0],'--pattern',names[1],'--dir',dir);
}

function resolveSources(src) {
  const skills = stat(join(src,'skills'))?.isDirectory() ? join(src,'skills') : join(src,'claude','skills');
  const claudeAgents = stat(join(src,'engines','claude','agents'))?.isDirectory()
    ? join(src,'engines','claude','agents')
    : join(src,'claude','agents');
  return { skills, claudeAgents };
}

function unpack(dir, v) {
  version(v);
  const name = 'agent-kit-' + v + '.zip';
  const digest = hash(fs.readFileSync(join(dir,name)));
  if (text(join(dir,'SHA256SUMS.txt')) !== digest + '  ' + name) throw Error('SHA-256 불일치');
  const unzip = (...args) => execFileSync(require('./gitbash')(),
    ['-c', 'unset UNZIP UNZIPOPT ZIPINFO ZIPINFOOPT; exec unzip "$@"', 'ak', ...args],
    {windowsHide:true, cwd:dir, encoding:'utf8', timeout:60000});
  const names = unzip('-Z1',name).trimEnd().split(/\r?\n/);
  if (names.some(n => !/^agent-kit\/[a-zA-Z0-9._/-]*$/.test(n) || n.split('/').some(p => p === '..' || p === '.')) ||
      /^l/m.test(unzip('-Z','-l',name))) throw Error('배포 ZIP 경로 오류');
  unzip('-q',name);
  const src = join(dir,'agent-kit');
  if (text(join(src,'kit','VERSION')) !== v) throw Error('배포 버전 불일치');
  const { skills, claudeAgents } = resolveSources(src);
  for (const f of ['kit/bin/ak','kit/bin/update.js','kit/bin/conductor-setup.js','kit/WORKFLOW.md',
      'kit/bin/bootstrap.ps1','kit/bin/prerequisites.ps1','kit/bin/prerequisites.sh','kit/bin/prerequisites.js',
      'kit/reference/prerequisites.json'])
    if (!text(join(src,f))) throw Error('배포 파일 누락: '+f);
  if (!text(join(skills,'team','SKILL.md'))) throw Error('배포 파일 누락: skills/team/SKILL.md');
  if (!text(join(claudeAgents,'doc-writer.md'))) throw Error('배포 파일 누락: engines/claude/agents/doc-writer.md');
  return src;
}

function safe(file) {
  const root = [kit,codex,agents].find(r => file.startsWith(r+sep));
  if (!root || resolve(file) !== file) throw Error('설치 경로를 확인하세요.');
  const rel = relative(root,file).split(sep).join('/');
  if (root === kit && !/^(bin|templates|roles|reference|presets|skills|claude-plugin|agy-plugin|copilot-plugin)\/|^(VERSION|WORKFLOW\.md|GITHUB\.md|DELEGATE\.md|KIT_CHANGES\.md|LOCAL\.template\.md|CONDUCTOR-[a-z]+\.md)$/.test(rel))
    throw Error('보호된 경로: '+file);
  if (root === codex && rel !== '.agent-kit-files.json' && !stat(join(root,rel.split('/')[0],'.agent-kit-skill'))?.isFile())
    throw Error('사용자 스킬은 변경할 수 없습니다: '+file);
  for (let p=file; ; p=dirname(p)) {
    if (stat(p)?.isSymbolicLink()) throw Error('링크 경로는 직접 확인하세요: '+p);
    if (p === root) break;
  }
}
function replace(file, data, mode) {
  if (data === null) { fs.rmSync(file,{force:true}); return; }
  fs.mkdirSync(dirname(file),{recursive:true});
  const tmp = file + '.tmp-' + crypto.randomBytes(8).toString('hex');
  try {
    fs.writeFileSync(tmp,data,{flag:'wx',mode});
    fs.renameSync(tmp,file);
  } finally { fs.rmSync(tmp,{force:true}); }
}

function restore(snapshot) {
  for (const item of snapshot.files) {
    safe(item.file);
    const digest = hash(bytes(item.file));
    if (digest !== item.after && digest !== hash(item.before === null ? null : Buffer.from(item.before,'base64')))
      throw Error('업데이트 뒤 수정된 파일을 확인하세요: '+item.file);
  }
  for (const {file,before,mode} of snapshot.files.slice().reverse())
    replace(file,before === null ? null : Buffer.from(before,'base64'),mode);
}

function install(src, from, to) {
  const snapshot = {from,to,files:[]};
  function write(file, data) {
    safe(file);
    const old = bytes(file);
    if (hash(old) === hash(data)) return;
    const mode = stat(file)?.mode & 0o777 || (/[/\\](ak|[^/\\]+\.sh)$|\.githooks[/\\]/.test(file) ? 0o755 : 0o644);
    snapshot.files.push({file,before:old === null ? null : old.toString('base64'),after:hash(data),mode});
    replace(file,data,mode);
  }
  function copy(dir,dest) {
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const file = join(dir,entry.name), target = join(dest,entry.name);
      if (target === join(kit,'agents.conf')) continue;
      if (entry.isDirectory()) copy(file,target);
      else if (entry.isFile()) write(target,fs.readFileSync(file));
      else throw Error('지원하지 않는 배포 파일: '+file);
    }
  }
  try {
    const { skills, claudeAgents } = resolveSources(src);
    copy(join(src,'kit'),kit);
    copy(claudeAgents,agents);
    const sync = require('./skill-sync');
    sync.sync(join(kit,'skills'),sync.skills(skills,fs.readdirSync(skills)),undefined,write);
    require('./conductor-setup')(write);
    const check = (cmd,args) => execFileSync(cmd,args,{windowsHide:true,encoding:'utf8',timeout:30000}).trim();
    check(process.execPath,['--check',join(kit,'bin','update.js')]);
    if (check(require('./gitbash')(),[join(kit,'bin','ak'),'version']) !== to) throw Error('설치 후 버전 확인 실패');
    for (const item of snapshot.files) if (hash(bytes(item.file)) !== item.after) throw Error('설치 후 파일 확인 실패');
    replace(last,Buffer.from(JSON.stringify(snapshot)),0o600);
  } catch (err) {
    restore(snapshot);
    throw Error('업데이트 실패로 이전 파일을 복구했습니다. '+err.message);
  }
}

async function main(args) {
  const yes = args.includes('--yes');
  const mode = args.filter(a => a !== '--yes');
  if (mode.length > 1 || (mode.length && !['--check','--rollback'].includes(mode[0])))
    throw Error('사용법: ak update [--check|--rollback] [--yes]');
  const from = text(join(kit,'VERSION'));
  const undo = mode[0] === '--rollback';
  const saved = undo && stat(last) ? JSON.parse(text(last)) : null;
  if (undo && saved?.to !== from) throw Error('현재 설치 버전에 맞는 복구 기록이 없습니다.');
  const tag = undo ? 'v'+saved.from : await latestTag();
  if (!tag.startsWith('v')) throw Error('정식 릴리스 태그가 아닙니다.');
  const to = tag.slice(1);
  version(to);
  console.log('설치 버전 '+from+' / '+(undo ? '복구 버전 ' : '최신 정식 버전 ')+to);
  if (!undo && !newer(to,from)) { console.log('업데이트가 필요하지 않습니다.'); return; }
  if (mode[0] === '--check') { console.log('업데이트 가능 · ak update'); return; }
  if (!yes) {
    if (process.env.CI || !process.stdin.isTTY) throw Error('대화형 터미널에서 실행하거나 확인 후 --yes 를 사용하세요.');
    const rl = require('readline').createInterface({input:process.stdin,output:process.stdout});
    const answer = await new Promise(done => {
      rl.once('close',()=>done(''));
      rl.question('다른 ak 세션을 닫고 '+(undo?'복구':'업데이트')+'할까요? [y/N] ',done);
    });
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) return;
  }
  if (!stat(join(kit,'LOCAL.md'))?.isFile() || !stat(join(kit,'skills'))?.isDirectory())
    throw Error('설치된 키트에서 실행하세요. 설치가 불완전하면 정식 ZIP으로 다시 설치하세요.');
  for (const dir of [kit, dirname(state), state])
    if (stat(dir)?.isSymbolicLink()) throw Error('설치·복구 경로의 링크를 확인하세요.');
  fs.mkdirSync(state,{recursive:true,mode:0o700});
  const lock = join(state,'lock');
  fs.mkdirSync(lock);
  try {
    if (text(join(kit,'VERSION')) !== from) throw Error('설치 버전이 바뀌었습니다. 다시 실행하세요.');
    if (undo) {
      restore(saved);
      fs.unlinkSync(last);
    } else {
      const dir = fs.mkdtempSync(join(os.tmpdir(),'agent-kit-release-'));
      try {
        await download(tag,to,dir);
        const src = unpack(dir,to);
        verifyRelease(src);
        install(src,from,to);
      } finally { fs.rmSync(dir,{recursive:true,force:true}); }
    }
  } finally { fs.rmdirSync(lock); }
  console.log('Agent Kit '+to+' 적용 완료. 새 세션에서 실행하세요.');
}
if (require.main === module) main(process.argv.slice(2)).catch(e => {console.error(e.message);process.exitCode=1;});
module.exports = {newer,unpack,install,restore};
