'use strict';
// 용어집 준수: 원문에 용어가 있는 문자열은 번역에 정해진 번역어가 있어야 한다 (대소문자 무시, 낱말 경계)
const { config, pairs, glossary, report } = require('./lib');
const c = config();
const g = glossary(c);
if (!g.terms) report('용어집', [`${g.file} 이(가) 없습니다 — 용어 정리 단계(glossary-draft)를 먼저 하세요`]);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const terms = g.terms.filter((t) => t.target && t.target !== '-').map((t) => ({ ...t, re: new RegExp('(^|[^\\p{L}\\p{N}])' + esc(t.source) + '(?=$|[^\\p{L}\\p{N}])', 'iu') }));
const problems = [];
for (const { pair, source, target, error } of pairs(c)) {
  if (error) { problems.push(error); continue; }
  for (const [k, v] of Object.entries(source)) {
    const t = target[k];
    if (typeof v !== 'string' || typeof t !== 'string') continue;
    for (const term of terms) if (term.re.test(v) && !t.toLowerCase().includes(term.target.toLowerCase()))
      problems.push(`${pair.target}: ${k} — '${term.source}' 는 '${term.target}' 로 (지금: ${t.length > 60 ? t.slice(0, 60) + '…' : t})`);
  }
}
report('용어집', problems, `용어 ${terms.length}개`);
