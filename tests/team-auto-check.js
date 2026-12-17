'use strict';
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const root = process.argv[2];
const { recommend, health } = require(path.resolve(root, 'bin/team-auto.js'));
const engines = ['claude','codex','agy','copilot'];
const current = {IMPLEMENTER:'agy', TEST_WRITER:'codex', REVIEWER:'codex', DOC_WRITER:'agy'};
for (let mask = 1; mask <= 15; mask++) {
  const status = Object.fromEntries(engines.map((e,i) => [e, (mask & (1 << i)) ? '설치됨' : '미설치']));
  const team = recommend(current, status);
  assert.equal(Object.keys(team).length, 8);
  for (const e of Object.values(team)) assert.equal(status[e], '설치됨');
  if (mask & (mask - 1)) {
    assert.notEqual(team.TEST_WRITER, team.IMPLEMENTER);
    assert.notEqual(team.REVIEWER, team.IMPLEMENTER);
  }
}
const status = {agy:'사용량 주의', codex:'설치됨', claude:'최근 인증 실패', copilot:'사용 중지'};
assert.deepEqual([...new Set(Object.values(recommend(current,status)))], ['codex']);
assert.equal(recommend({...current, DOC_WRITER:'custom'},status).DOC_WRITER, 'custom');
assert.equal(recommend(current,{}), null);
const temp = fs.mkdtempSync(path.join(root,'auto-test-'));
const cache = path.join(temp,'cache');
fs.mkdirSync(cache, {recursive:true});
const now = Date.now();
function check(engine, data, expected) {
  fs.writeFileSync(path.join(cache,engine+'-usage.json'), JSON.stringify({saved_ms:now,...data}));
  assert.equal(health(temp,engine,90,now),expected);
}
check('codex',{windows:[{used:95}]},'사용량 주의');
check('agy',{windows:[{used:98,resetsAt:now-500}]},'설치됨');
check('claude',{five_hour:{used_percentage:91}},'사용량 주의');
check('copilot',{saved_ms:now-3600001,windows:[{used:100}]},'설치됨');
fs.writeFileSync(path.join(cache,'agy-auth-failed'),String(now));
assert.equal(health(temp,'agy',90,now),'최근 인증 실패');
assert.equal(health(temp,'agy',90,now+3600001),'설치됨');
// selftest.sh 가 전용 임시 키트와 함께 정리한다.
// 다시 묻는 기준: 배정된 엔진의 5시간·주간·월간 창이 기준 이상이고 아직 초기화 전인 것만.
const { alerts } = require(path.resolve(root, 'bin/team-auto.js'));
fs.writeFileSync(path.join(cache,'claude-usage.json'), JSON.stringify({saved_ms:1,
  five_hour:{used_percentage:91,resets_at:Math.floor(now/1000)+600}, seven_day:{used_percentage:40,resets_at:Math.floor(now/1000)+9000}}));
fs.writeFileSync(path.join(cache,'codex-usage.json'), JSON.stringify({saved_ms:1,
  windows:[{label:'5시간',used:99,resetsAt:now-1},{label:'주간',used:90,resetsAt:now+5000}]}));
fs.writeFileSync(path.join(cache,'copilot-usage.json'), JSON.stringify({saved_ms:1,windows:[{label:'월간',used:95,resetsAt:now+9}]}));
assert.deepEqual(alerts(temp,['claude','codex'],90,now),
  {'claude 5시간':(Math.floor(now/1000)+600)*1000, 'codex 주간':now+5000});
assert.deepEqual(Object.keys(alerts(temp,['copilot'],90,now)), ['copilot 월간']);
assert.deepEqual(alerts(temp,['agy'],90,now), {});
