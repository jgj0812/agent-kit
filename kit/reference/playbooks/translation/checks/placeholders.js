'use strict';
// 자리표시자·서식 태그·줄바꿈이 원문과 같은지 ({name}, {0}, {{x}}, %s, %1$d, <b>…</b>, [color=…], 줄바꿈 수)
const { config, pairs, report } = require('./lib');
const TOKEN = /\{\{[^{}]+\}\}|\{[^{}\s][^{}]*\}|%(?:\d+\$)?[-+ 0#]*\d*(?:\.\d+)?[sdifuxXeEgGc@]|<\/?[A-Za-z][^<>]*>|\[\/?[A-Za-z][^\[\]]*\]/g;
const tokens = (s) => (s.match(TOKEN) || []).map((t) => t.replace(/\s+/g, ' ')).sort();
const lines = (s) => (s.match(/\n/g) || []).length + (s.match(/\\n/g) || []).length;
const c = config();
const problems = [];
for (const { pair, source, target, error } of pairs(c)) {
  if (error) { problems.push(error); continue; }
  for (const [k, v] of Object.entries(source)) {
    const t = target[k];
    if (typeof v !== 'string' || typeof t !== 'string') continue;
    const a = tokens(v), b = tokens(t);
    if (a.join('\u0000') !== b.join('\u0000')) {
      const missing = a.filter((x) => { const i = b.indexOf(x); if (i < 0) return true; b.splice(i, 1); return false; });
      problems.push(`${pair.target}: ${k} 자리표시자 불일치${missing.length ? ' — 빠짐 ' + missing.join(' ') : ''}${b.length ? ' — 더 있음 ' + b.join(' ') : ''}`);
    }
    if (lines(v) !== lines(t)) problems.push(`${pair.target}: ${k} 줄바꿈 수가 다름 (원문 ${lines(v)}, 번역 ${lines(t)})`);
  }
}
report('자리표시자', problems);
