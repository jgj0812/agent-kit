'use strict';
// 문서 플레이북(기획·보고서) 공용 검사 — 각 플레이북의 checks/*.js 가 require 한다.
// 키트가 `ak playbook run <플레이북> checked <작업 폴더> <작업 id>` 로 부른다: 현재 폴더 = 작업 폴더, AK_TASK_ID = 작업 id.
// 설정은 specs/<id>/document.json (요청서 승인 뒤 잠김):
//   { "output": "docs/plans/새-앱.md",           // 결과 문서 (작업 폴더 기준 상대 경로, .md)
//     "sections": ["배경", "목표"],               // 반드시 있어야 하는 제목 (선택)
//     "minChars": 0, "maxChars": 0,              // 공백을 뺀 글자 수 범위 (0 = 검사 안 함)
//     "sources": ["자료/회의록.md", "https://…"] } // 참고 자료 (로컬 경로는 있어야 함, 선택)
const fs = require('fs');
const path = require('path');

function fail(msg) { console.log(msg); process.exit(2); }
const relOk = (p) => typeof p === 'string' && p !== '' && !path.isAbsolute(p) && !/^[a-zA-Z]:/.test(p) && !p.split(/[\\/]/).includes('..');

function config() {
  const id = process.env.AK_TASK_ID;
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) fail('작업 id 가 없습니다 — ak playbook run <플레이북> checked <작업 폴더> <작업 id>');
  const file = path.join('specs', id, 'document.json');
  let c;
  try { c = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { fail(`${file} 을(를) 읽지 못했습니다 (${e.code === 'ENOENT' ? '파일 없음' : e.message})`); }
  if (!relOk(c.output) || !/\.md$/i.test(c.output)) fail(`${file}: output 은 작업 폴더 안의 .md 상대 경로여야 합니다 (${c.output})`);
  if (c.sections !== undefined && !(Array.isArray(c.sections) && c.sections.every((x) => typeof x === 'string' && x.trim())))
    fail(`${file}: sections 는 제목 글자 목록이어야 합니다`);
  if (c.sources !== undefined && !(Array.isArray(c.sources) && c.sources.every((x) => typeof x === 'string')))
    fail(`${file}: sources 는 글자 목록이어야 합니다`);
  return { id, dir: path.join('specs', id), sections: [], sources: [], ...c };
}

function readOutput(c) {
  try { return fs.readFileSync(c.output, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'); }
  catch (e) { return null; }
}

// 코드 블록(```)을 뺀 줄 목록 [{ n, text }]
function lines(text) {
  const out = [];
  let code = false;
  text.split('\n').forEach((t, i) => {
    if (/^\s*(```|~~~)/.test(t)) { code = !code; return; }
    if (!code) out.push({ n: i + 1, text: t });
  });
  return out;
}

const norm = (s) => s.replace(/[#*_`]/g, '').replace(/^\s*(?:\d+(?:\.\d+)*[.)]?|[IVX]+\.)\s+/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
function headings(text) {
  return lines(text).map((l) => l.text.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/)).filter(Boolean).map((m) => ({ level: m[1].length, title: m[2] }));
}

// 결과 보고: 문제가 있으면 앞 30개를 보이고 종료코드 1
function report(name, problems, okNote) {
  if (!problems.length) { console.log(`${name}: 통과${okNote ? ' — ' + okNote : ''}`); process.exit(0); }
  console.log(`${name}: ${problems.length}건`);
  for (const p of problems.slice(0, 30)) console.log('- ' + p);
  if (problems.length > 30) console.log(`- … 외 ${problems.length - 30}건`);
  process.exit(1);
}

// 검사 함수는 { name, problems, note } 를 돌려준다. 단독 실행용 structure()·links()·citations() 는 출력하고 끝낸다
function noOutput(name, c) { return { name, problems: [`결과 문서 ${c.output} 이(가) 없습니다`] }; }

// 구조: 결과 문서가 있음, 필수 제목, 남은 자리표시, 글자 수
function checkStructure(c = config(), name = '구조') {
  const text = readOutput(c);
  if (text === null) return noOutput(name, c);
  const problems = [];
  const have = headings(text).map((h) => norm(h.title));
  for (const s of c.sections) if (!have.includes(norm(s))) problems.push(`필수 제목 없음: '${s}' (## ${s})`);
  const LEFT = /\b(TODO|TBD|FIXME|XXX)\b|\?\?\?|\{\{[^}]*\}\}|<!--|\((?:작성 예정|추후 작성|내용 추가|여기에[^)]*)\)|lorem ipsum/i;
  for (const l of lines(text)) if (LEFT.test(l.text)) problems.push(`${c.output}:${l.n} 남은 자리표시 — ${l.text.trim().slice(0, 60)}`);
  const chars = [...text.replace(/\s/g, '')].length;
  if (Number(c.minChars) > 0 && chars < c.minChars) problems.push(`너무 짧음: ${chars}자 < 최소 ${c.minChars}자 (공백 제외)`);
  if (Number(c.maxChars) > 0 && chars > c.maxChars) problems.push(`너무 김: ${chars}자 > 최대 ${c.maxChars}자 (공백 제외)`);
  return { name, problems, note: `${chars}자, 제목 ${have.length}개` };
}

// 링크: 결과 문서의 로컬 링크·그림과 document.json 의 로컬 자료가 실제로 있음
function checkLinks(c = config(), name = '링크') {
  const text = readOutput(c);
  if (text === null) return noOutput(name, c);
  const problems = [];
  const base = path.dirname(c.output);
  const external = (u) => /^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(u);
  for (const l of lines(text)) {
    for (const m of l.text.matchAll(/!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      const u = m[1];
      if (external(u)) continue;
      let p = u.split('#')[0];
      try { p = decodeURI(p); } catch (e) { /* 그대로 */ }
      if (p && !fs.existsSync(path.join(base, p))) problems.push(`${c.output}:${l.n} 링크 대상 없음 — ${u}`);
    }
  }
  for (const s of c.sources) {
    if (external(s) || !s.trim()) continue;
    if (!relOk(s)) problems.push(`document.json sources: 작업 폴더 안의 상대 경로가 아님 — ${s}`);
    else if (!fs.existsSync(s)) problems.push(`document.json sources: 자료 없음 — ${s}`);
  }
  return { name, problems };
}

// 출처: 본문의 [n] 인용이 출처 목록에 있고, 목록 항목이 모두 쓰이고, 수치가 든 문단에 인용이 있음
function checkCitations(c = config(), name = '출처') {
  const text = readOutput(c);
  if (text === null) return noOutput(name, c);
  const ls = lines(text);
  const SRC = /^\s{0,3}#{1,6}\s+(출처|참고 ?자료|참고 ?문헌|Sources|References)\s*$/i;
  const at = ls.findIndex((l) => SRC.test(l.text));
  if (at < 0) return { name, problems: ['출처 절이 없습니다 (## 출처 아래에 "[1] 자료 이름 — 위치" 줄을 둡니다)'] };
  const body = ls.slice(0, at), tail = ls.slice(at + 1);
  const end = tail.findIndex((l) => /^\s{0,3}#{1,6}\s/.test(l.text));
  const list = new Map();
  for (const l of end < 0 ? tail : tail.slice(0, end)) {
    const m = l.text.match(/^\s*(?:[-*]\s*)?(?:\[(\d+)\]|(\d+)[.)])\s+(\S.*)$/);
    if (m) list.set(m[1] || m[2], { n: l.n, text: m[3] });
  }
  const problems = [];
  if (!list.size) problems.push('출처 절에 "[1] 자료 이름 — 위치" 모양의 항목이 없습니다');
  const used = new Set();
  const cite = /\[(\d+(?:\s*[,–-]\s*\d+)*)\](?!\()/g;
  // 문단 단위로: 인용 수집, 수치가 있는데 인용 없는 문단 찾기
  const paras = [];
  let cur = [];
  for (const l of body) {
    if (!l.text.trim() || /^\s{0,3}#{1,6}\s/.test(l.text)) { if (cur.length) paras.push(cur); cur = []; continue; }
    cur.push(l);
  }
  if (cur.length) paras.push(cur);
  const NUM = /\d[\d,]*(?:\.\d+)?\s*(?:%|퍼센트|배|억|만|천|원|달러|명|건|개|시간|년|개월|일|점|위)|\d{1,3}(?:,\d{3})+/;
  for (const p of paras) {
    const joined = p.map((l) => l.text).join(' ');
    let found = false;
    for (const m of joined.matchAll(cite)) {
      found = true;
      for (const part of m[1].split(',')) {
        const r = part.trim().split(/\s*[–-]\s*/).map(Number);
        for (let i = r[0]; i <= (r[1] || r[0]) && i - r[0] < 50; i++) {
          used.add(String(i));
          if (!list.has(String(i))) problems.push(`${c.output}:${p[0].n} 인용 [${i}] 이 출처 목록에 없음`);
        }
      }
    }
    if (!found && NUM.test(joined.replace(/\d{4}-\d{2}-\d{2}/g, ''))) problems.push(`${c.output}:${p[0].n} 수치가 있는데 인용([n])이 없음 — ${joined.trim().slice(0, 60)}`);
  }
  for (const [k, v] of list) if (!used.has(k)) problems.push(`${c.output}:${v.n} 출처 [${k}] 이 본문에서 쓰이지 않음`);
  return { name, problems, note: `출처 ${list.size}개` };
}

const CHECKS = { structure: checkStructure, links: checkLinks, citations: checkCitations };
const exitWith = (r) => report(r.name, r.problems, r.note);
const structure = () => exitWith(checkStructure());
const links = () => exitWith(checkLinks());
const citations = () => exitWith(checkCitations());

// 여러 검사를 차례로: 모두 출력하고 하나라도 미달이면 종료코드 1 (즉석 편성 custom 의 checks/run.js)
function runAll(names) {
  const c = config();
  let failed = 0;
  for (const n of names) {
    const r = CHECKS[n](c);
    if (r.problems.length) { failed++; console.log(`${r.name}: ${r.problems.length}건`); for (const p of r.problems.slice(0, 30)) console.log('- ' + p); }
    else console.log(`${r.name}: 통과${r.note ? ' — ' + r.note : ''}`);
  }
  process.exit(failed ? 1 : 0);
}

module.exports = { config, readOutput, lines, headings, report, structure, links, citations, runAll, CHECKS };
