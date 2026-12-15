'use strict';
const {fs,path,folder} = require('./project-tools');
const {randomUUID} = require('crypto');
const config = '.agents/project.conf';

function save(file,text) {
  const tmp = file+'.'+randomUUID();
  fs.writeFileSync(tmp,text,{flag:'wx',mode:fs.statSync(file,{throwIfNoEntry:false})?.mode ?? 0o600});
  fs.renameSync(tmp,file);
}

// 진행 설정과 팩은 같은 프로젝트 파일을 갱신하므로 읽기부터 저장까지 잠금을 공유한다.
function locked(fn) {
  const dir = folder('workflow','lock');
  fs.mkdirSync(path.dirname(dir),{recursive:true});
  for (let n=0;;n++) {
    try { fs.mkdirSync(dir); break; }
    catch(e) {
      if (e.code!=='EEXIST' || n>=100) throw Error('설정 변경 중입니다. '+dir+' 잠금을 확인하세요.');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,25);
    }
  }
  try { fn(); } finally { fs.rmdirSync(dir); }
}

// 호출자가 잠금을 잡은 뒤 읽은 본문에서 담당하는 설정만 교체한다.
function replaceSettings(text, names, values) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/).filter(line => {
    const key = line.match(/^\s*(?:export\s+)?(\w+)=/)?.[1];
    return !names.includes(key);
  });
  if (lines.at(-1) === '') lines.pop();
  for (const [key,value] of Object.entries(values)) lines.push(key+'="'+value+'"');
  save(config, lines.length ? lines.join(eol)+eol : '');
}

module.exports = {config, locked, save, replaceSettings};
