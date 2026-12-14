'use strict';
// 공개된 도구 이름만 실행한다. 배포 파일은 버전과 목록만 제공한다.
const fs = require('fs');
const {execFileSync} = require('child_process');
const probes = {
  git:['--version'], bash:[], node:[], gh:['--version'], npm:['--version'], unzip:['-v']
};
function version(s) {
  const m = /\d+\.\d+(?:\.\d+)?/.exec(s);
  return m ? m[0] : '';
}
function compatible(actual, minimum) {
  if (!/^\d+\.\d+\.\d+$/.test(minimum)) throw Error('최소 버전 형식 오류');
  const parts = actual.split('.').map(Number);
  return !!actual && (minimum.split('.').map((n,i)=>(parts[i]||0)-Number(n)).find(d=>d) || 0) >= 0;
}
function inspect(phase, file) {
  const spec = JSON.parse(fs.readFileSync(file,'utf8'));
  const required = spec[phase];
  if (spec.schema !== 1 || !Array.isArray(required) || !required.includes('node'))
    throw Error('요구사항 형식을 확인하세요. 최신 ZIP으로 다시 설치하세요.');
  const full = phase === 'install';
  const tools = [];
  for (const name of required.concat(full ? spec.optional : [])) {
    if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(probes,name))
      throw Error('지원하지 않는 프로그램: '+name);
    let value = '';
    try {
      value = name === 'node' ? process.version : name === 'bash' ? process.env.AK_BASH_VERSION :
        execFileSync(name,probes[name],{windowsHide:true,encoding:'utf8',timeout:10000,stdio:['ignore','pipe','pipe']});
    } catch {}
    const minimum = spec.minimum[name];
    const actual = version(value || '');
    const ok = ['git','node','bash'].includes(name) || minimum !== undefined ?
      compatible(actual,minimum) : !!actual;
    tools.push({name,required:required.includes(name),version:actual,minimum,ok});
  }
  const engines = {};
  if (full) for (const name of spec.engines) {
    if (!['claude','codex','agy','copilot'].includes(name)) throw Error('엔진 목록 오류');
    try {
      execFileSync(require('./gitbash')(),['-c','command -v "$1"','ak',name],{windowsHide:true,stdio:'ignore'});
      engines[name] = true;
    } catch { engines[name] = false; }
  }
  return {ok:tools.every(t=>!t.required || t.ok),platform:process.platform,tools,engines};
}
try {
  const result = inspect(process.argv[2],process.argv[3]);
  if (process.argv[4] === '1') console.log(JSON.stringify(result));
  else {
    console.log('[실행 환경 확인] '+result.platform);
    for (const t of result.tools) console.log(t.ok?'✅':'❌',t.name,t.version,
      t.required?'필수':'선택',!t.ok && t.minimum?'최소 '+t.minimum:'');
    for (const name of Object.keys(result.engines)) console.log(result.engines[name]?'✅':'❌',name);
    const missing = result.tools.filter(t=>!t.ok).map(t=>t.name);
    if (missing.length) console.log('패키지 관리자로 설치 후 PATH를 확인하세요. macOS는 brew install '+
      missing.join(' ')+' · Linux는 배포판 패키지 사용 (Node.js는 LTS 권장)');
  }
  if (!result.ok) process.exitCode = 1;
} catch (e) { console.error(e.message); process.exitCode = 1; }
