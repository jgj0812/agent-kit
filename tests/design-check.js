'use strict';
const fs=require('fs'), path=require('path'), assert=require('node:assert/strict');
const {spawnSync}=require('child_process');
const [kit,dir]=process.argv.slice(2);
const bin=path.join(kit,'bin'), id='001-demo';
const folder=path.join(dir,'specs',id);
const spec=path.join(folder,'spec.md');
fs.mkdirSync(folder,{recursive:true});
const options={cwd:dir,windowsHide:true,encoding:'utf8'};
assert.equal(spawnSync('git',['init','-q'],options).status,0);
function check(code,...args) {
  const result=spawnSync(process.execPath,[path.join(bin,'design-check.js'),id,...args],options);
  assert.equal(result.status,code,result.stderr+result.stdout);
  return result.stdout;
}
const set=(keys,body='')=>fs.writeFileSync(spec,'## 설계 반영\r\n- 설계 점검: '+keys+'\r\n'+body);
const template=path.join(kit,'templates/project/specs/_template/spec.md');
fs.copyFileSync(template,spec);
assert.equal(check(0,'--guide'),'');
assert.deepEqual(JSON.parse(check(0,'--json')).selected,[]);
fs.writeFileSync(spec,'## 설계 반영\n- 화면: 문구 변경\n');
assert.equal(check(0,'--guide'),'');
set('../migration');
check(2,'--guide');
const contract='### API 계약 — 목록 조회\n- 입력: 검색어\n- 출력: 배열\n- 오류: 권한 거절\n- 호환성: 최초 v1\n- 변경 정책: 기존 필드 유지\n';
set('api',contract);
assert.deepEqual(JSON.parse(check(0,'--json')),{selected:['api'],missing:[]});
const guide=check(0,'--guide');
assert.match(guide,/### API 계약/);
assert.doesNotMatch(guide,/### 데이터 이관|### 운영 진단|### 외부 API 근거/);
set('api',contract+contract.replace('최초 v1','미정').replace('기존 필드 유지','<!-- 나중에 -->'));
assert.deepEqual(JSON.parse(check(10,'--json')).missing,['API 계약 2 · 호환성','API 계약 2 · 변경 정책']);
set('api','~~~md\n'+contract+'~~~\n');
assert.match(check(10),/API 계약/);
set('migration','### 데이터 이관\n- 기존 데이터: 설정 v1\n- 구버전 지원: 읽기 전용\n- 검증: 건수 비교\n');
assert.deepEqual(JSON.parse(check(10,'--json')).missing,['데이터 이관 1 · 전환 순서','데이터 이관 1 · 복구']);
set('decision, api, migration, library, operations');
const all=check(0,'--guide');
for (const field of ['대안','반례','변경 정책','복구','설치 버전','공식 문서','진단 방법'])
  assert.ok(all.includes('- '+field+':'));
assert.equal(JSON.parse(check(10,'--json')).missing.length,5);
const instructions=all.split('\n').filter(l=>l.startsWith('### ') || /^- .*:$/.test(l))
  .map(l=>l.startsWith('- ')?l+' 근거와 검증 방법':l).join('\n');
set('decision, api, migration, library, operations',instructions);
assert.deepEqual(JSON.parse(check(0,'--json')).missing,[]);
assert.equal(fs.readdirSync(folder).length,1);
assert.equal(fs.existsSync(path.join(dir,'.agents')),false);
