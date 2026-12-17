'use strict';
// 번역 플레이북 검사 공용 — 키트가 `ak playbook run translation checked <작업 폴더> <작업 id>` 로 부른다.
// 현재 폴더 = 작업 폴더, AK_TASK_ID = 작업 id. 설정은 specs/<id>/translation.json (승인 뒤 잠김):
//   { "files": [{ "source": "locales/en/ui.json", "target": "locales/ja/ui.json" }],
//     "maxLength": { "menu.start": 12 },   // 키별 최대 글자 수 (선택)
//     "maxLengthRatio": 1.6 }              // 원문 대비 최대 길이 비율 (선택)
const fs = require('fs');
const path = require('path');

function fail(msg) { console.log(msg); process.exit(2); }

function config() {
  const id = process.env.AK_TASK_ID;
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) fail('작업 id 가 없습니다 — ak playbook run translation checked <작업 폴더> <작업 id>');
  const file = path.join('specs', id, 'translation.json');
  let c;
  try { c = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { fail(`${file} 을(를) 읽지 못했습니다 (${e.code === 'ENOENT' ? '파일 없음' : e.message})`); }
  if (!Array.isArray(c.files) || !c.files.length) fail(`${file}: files 목록이 비어 있습니다`);
  for (const f of c.files) {
    for (const k of ['source', 'target']) {
      const p = f && f[k];
      if (typeof p !== 'string' || !p || path.isAbsolute(p) || p.split(/[\\/]/).includes('..')) fail(`${file}: ${k} 경로는 작업 폴더 안의 상대 경로여야 합니다 (${p})`);
    }
  }
  return { id, dir: path.join('specs', id), ...c };
}

// 중첩 JSON → { "a.b.c": "문자열" }. 배열은 a.0, a.1
function flatten(obj, prefix = '', out = {}) {
  if (typeof obj === 'string') { out[prefix] = obj; return out; }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) flatten(v, prefix ? prefix + '.' + k : k, out);
    return out;
  }
  out[prefix] = obj;   // 숫자·불리언·null 은 그대로 (번역 대상 아님)
  return out;
}

function readStrings(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); }
  catch (e) { return { error: `${file} 없음` }; }
  try { return { map: flatten(JSON.parse(text)) }; }
  catch (e) { return { error: `${file} JSON 형식 오류 (${e.message})` }; }
}

// 파일 쌍마다 { pair, source, target } (읽기 오류는 error)
function pairs(c) {
  return c.files.map((pair) => {
    const s = readStrings(pair.source), t = readStrings(pair.target);
    return { pair, source: s.map, target: t.map, error: s.error || t.error };
  });
}

// glossary.csv: 원문,번역[,메모] — 첫 줄은 머리글. 큰따옴표로 감싼 칸과 칸 안의 쉼표 지원
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

function glossary(c) {
  const file = path.join(c.dir, 'glossary.csv');
  if (!fs.existsSync(file)) return { file, terms: null };
  const rows = parseCsv(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  return { file, terms: rows.slice(1).map((r) => ({ source: (r[0] || '').trim(), target: (r[1] || '').trim(), note: (r[2] || '').trim() })).filter((t) => t.source) };
}

// 결과 보고: 문제 목록이 있으면 앞 30개를 보이고 종료코드 1
function report(name, problems, okNote) {
  if (!problems.length) { console.log(`${name}: 통과${okNote ? ' — ' + okNote : ''}`); process.exit(0); }
  console.log(`${name}: ${problems.length}건`);
  for (const p of problems.slice(0, 30)) console.log('- ' + p);
  if (problems.length > 30) console.log(`- … 외 ${problems.length - 30}건`);
  process.exit(1);
}

module.exports = { config, pairs, glossary, report, flatten, parseCsv };
