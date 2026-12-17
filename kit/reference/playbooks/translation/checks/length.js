'use strict';
// 글자 수 제한: translation.json 의 maxLength(키별), maxLengthRatio(원문 대비). 둘 다 없으면 통과(검사 안 함)
const { config, pairs, report } = require('./lib');
const c = config();
const perKey = c.maxLength && typeof c.maxLength === 'object' ? c.maxLength : {};
const ratio = Number(c.maxLengthRatio) || 0;
if (!Object.keys(perKey).length && !ratio) report('글자 수', [], '제한 설정 없음 (translation.json 의 maxLength·maxLengthRatio)');
const len = (s) => [...s.replace(/\{\{[^{}]+\}\}|\{[^{}]*\}|<[^<>]*>/g, '')].length;   // 자리표시자·태그는 빼고 센다
const problems = [];
for (const { pair, source, target, error } of pairs(c)) {
  if (error) { problems.push(error); continue; }
  for (const [k, v] of Object.entries(source)) {
    const t = target[k];
    if (typeof v !== 'string' || typeof t !== 'string') continue;
    const n = len(t);
    if (Number.isInteger(perKey[k]) && n > perKey[k]) problems.push(`${pair.target}: ${k} ${n}자 > 최대 ${perKey[k]}자`);
    else if (ratio && len(v) >= 4 && n > Math.ceil(len(v) * ratio)) problems.push(`${pair.target}: ${k} ${n}자 > 원문 ${len(v)}자 × ${ratio}`);
  }
}
report('글자 수', problems);
