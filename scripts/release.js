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
const entries = tag === 'v1.47.0' ? sections.slice(0,2) : sections.slice(0,1);
const files = ['kit','claude','docs','README.md','install.sh','install.ps1'];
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
git('archive','--format=zip','--prefix=agent-kit/','--output='+zip,sha,'--',...files);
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
