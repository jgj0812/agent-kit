'use strict';
// 즉석 편성의 기계 검사: team.json 의 checks 에 적힌 키트 내장 검사만 이름으로 실행한다
// (작업자·지휘자가 쓴 스크립트는 실행하지 않는다). 지금 고를 수 있는 것: structure·links·citations (document.json 필요)
const fs = require('fs');
const path = require('path');
const id = process.env.AK_TASK_ID;
if (!id || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) { console.log('작업 id 가 없습니다 — ak playbook run custom checked <작업 폴더> <작업 id>'); process.exit(2); }
let team;
try { team = JSON.parse(fs.readFileSync(path.join('specs', id, 'team.json'), 'utf8').replace(/^\uFEFF/, '')); }
catch (e) { console.log(`specs/${id}/team.json 을(를) 읽지 못했습니다 (${e.code === 'ENOENT' ? '파일 없음' : e.message})`); process.exit(2); }
const names = Array.isArray(team.checks) ? team.checks : [];
const doc = require('../../_lib/doc');
const unknown = names.filter((n) => !Object.prototype.hasOwnProperty.call(doc.CHECKS, n));
if (unknown.length) { console.log(`모르는 검사: ${unknown.join(', ')} (고를 수 있는 것: ${Object.keys(doc.CHECKS).join(', ')})`); process.exit(2); }
if (!names.length) { console.log('기계 검사 없음 — 이 작업은 채점과 사람 확인만으로 확인합니다 (team.json 의 checks)'); process.exit(0); }
doc.runAll(names);
