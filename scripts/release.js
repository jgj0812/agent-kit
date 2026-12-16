// 태그에 해당하는 커밋만 사용한다. 로컬 설정과 작업 중인 변경은 배포하지 않는다.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const git = (...args) => execFileSync('git', ['-c','core.autocrlf=false', ...args],
  {cwd:path.resolve(__dirname,'..'), windowsHide:true, encoding:'utf8'}).trim();
const tag = process.argv[2];
if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw Error('사용법: node scripts/release.js v1.48.0');
const sha = git('rev-parse', tag + '^{commit}');
if (sha !== git('rev-parse','HEAD')) throw Error('현재 커밋과 태그가 다릅니다.');
const version = git('show', sha + ':kit/VERSION');
const log = git('show', sha + ':kit/KIT_CHANGES.md');
const sections = log.split(/^## /m).slice(1);
if (tag !== 'v'+version || !sections[0]?.startsWith(version+' ')) throw Error('태그와 버전·변경 이력을 확인하세요.');
function previousReleaseVersion() {
  try {
    const prev = git('describe','--tags','--abbrev=0','--match','v[0-9]*.[0-9]*.[0-9]*',sha+'^');
    return /^v\d+\.\d+\.\d+$/.test(prev) ? prev.slice(1) : null;
  } catch { return null; }
}
const prevVersion = previousReleaseVersion();
const prevIdx = prevVersion ? sections.findIndex(s => s.startsWith(prevVersion+' ')) : -1;
const entries = tag === 'v1.47.0' ? sections.slice(0,2)
  : prevIdx > 0 ? sections.slice(0,prevIdx)
  : sections.slice(0,1);
const files = ['kit','skills','engines','docs','README.md','LICENSE','install.sh','install.ps1'];
const paths = git('ls-tree','-r',sha,'--',...files).split('\n');
for (const item of paths) {
  const name = item.split('\t')[1];
  if (!/^100(644|755) /.test(item) || !/^[A-Za-z0-9._/-]+$/.test(name) ||
      /^kit\/(state\/|cache\/|agents\..+\.conf$|LOCAL\.md$)/.test(name))
    throw Error('배포 파일을 확인하세요: '+name);
}
const dir = path.resolve('dist',tag);
fs.mkdirSync(dir,{recursive:true});
const name = 'agent-kit-'+version+'.zip';
const zip = path.join(dir,name);
// 기존 업데이트 실행기는 reference 하위와 claude/skills·claude/agents 경로를 사용한다.
// 태그의 파일과 모드를 그대로 사용하고 배포 트리에서만 호환 경로로 바꾼다.
function distributionTree(){
  const needsPacks = paths.some(line=>line.includes('\tkit/packs/'));
  const needsSkills = paths.some(line=>line.includes('\tskills/'));
  const needsAgents = paths.some(line=>line.includes('\tengines/claude/agents/'));
  if(!needsPacks && !needsSkills && !needsAgents) return { tree: sha, archiveFiles: files };
  if(needsPacks && paths.some(line=>line.includes('\tkit/reference/packs/'))) throw Error('팩 배포 경로 중복');
  if(needsSkills && paths.some(line=>line.includes('\tclaude/skills/'))) throw Error('스킬 배포 경로 중복');
  if(needsAgents && paths.some(line=>line.includes('\tclaude/agents/'))) throw Error('에이전트 배포 경로 중복');
  const temp=fs.mkdtempSync(path.join(require('os').tmpdir(),'ak-index-'));
  const options={cwd:path.resolve(__dirname,'..'),windowsHide:true,encoding:'utf8',
    env:{...process.env,GIT_INDEX_FILE:path.join(temp,'index')}};
  try {
    const mapped=[git('ls-tree',sha,'--','.gitattributes'),...paths].filter(Boolean).map(line=>line
      .replace('\tkit/packs/','\tkit/reference/packs/')
      .replace('\tskills/','\tclaude/skills/')
      .replace('\tengines/claude/agents/','\tclaude/agents/'));
    execFileSync('git',['update-index','--index-info'],{...options,input:mapped.join('\n')+'\n'});
    const archiveFiles=['kit','claude','docs','README.md','LICENSE','install.sh','install.ps1'];
    if(mapped.some(line=>line.includes('\tengines/'))) archiveFiles.splice(2,0,'engines');
    return { tree: execFileSync('git',['write-tree'],options).trim(), archiveFiles };
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
}
const dist = distributionTree();
git('archive','--format=zip','--prefix=agent-kit/','--output='+zip,dist.tree,'--',...dist.archiveFiles);
const hash = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
fs.writeFileSync(path.join(dir,'SHA256SUMS.txt'),hash+'  '+name+'\n');
const notes = entries.map(s => '## '+s.trim()).join('\n\n')+
  '\n\n## 설치와 업데이트\n\n첨부한 `'+name+'`을 풀고 `agent-kit` 폴더에서 실행하세요. 기존 사용자 설정은 유지됩니다.\n'+
  '\n- Windows PowerShell에서 `powershell -ExecutionPolicy Bypass -File .\\install.ps1`'+
  '\n- macOS/Linux에서 `bash install.sh`'+
  '\n- 다운로드한 ZIP의 SHA-256을 `SHA256SUMS.txt`와 대조하세요.\n'+
  '\n기준 커밋 `'+sha+'`\n';
fs.writeFileSync(path.join(dir,'notes.md'),notes);
console.log(name,hash);
