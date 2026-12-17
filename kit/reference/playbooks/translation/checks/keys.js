'use strict';
// 빠진 키·남는 키·빈 번역·원문 그대로 둔 문자열
const { config, pairs, report } = require('./lib');
const c = config();
const problems = [];
for (const { pair, source, target, error } of pairs(c)) {
  if (error) { problems.push(error); continue; }
  for (const [k, v] of Object.entries(source)) {
    if (!(k in target)) { problems.push(`${pair.target}: 빠진 키 ${k}`); continue; }
    const t = target[k];
    if (typeof v !== 'string') continue;
    if (typeof t !== 'string') problems.push(`${pair.target}: ${k} 가 문자열이 아님`);
    else if (v.trim() && !t.trim()) problems.push(`${pair.target}: ${k} 번역이 비어 있음`);
    else if (v.trim().length > 3 && /[A-Za-z]{3}/.test(v) && t === v) problems.push(`${pair.target}: ${k} 원문 그대로 (번역 안 함?) — 의도면 기준표 검토에서 확인`);
  }
  for (const k of Object.keys(target)) if (!(k in source)) problems.push(`${pair.target}: 원문에 없는 키 ${k}`);
}
report('키 대조', problems);
