'use strict';
// 스킬 본문이 부르는 명령·옵션·경로·다른 스킬이 실제 키트에 있는지 확인한다.
// 사용: node tests/skills.js [스킬 폴더]   (기본: 저장소의 skills/)
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const skillsDir = path.resolve(process.argv[2] || path.join(root, 'skills'));
const kit = path.join(root, 'kit'), bin = path.join(kit, 'bin');
const read = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

// ak 안에서 직접 처리하는 명령 (kit/bin/ak 의 case). 나머지는 run_tool 이 bin/<이름>.{sh,js} 로 넘긴다.
const builtin = new Set(['claude', 'codex', 'agy', 'copilot', 'bg', 'wait', 'which', 'version', 'update', 'statusline', 'browser-test', 'help']);
// 사용자 것이라 키트 소스에 없는 파일
const userFiles = /^(LOCAL\.md|agents(\.[a-z]+)?\.conf)$/;
// 사용자만 직접 입력하는 스킬 (승인 잠금·push·머지)
const userOnly = ['approve', 'push', 'merge'];
// Agent Skills 규격의 description 한도 (Codex 는 이름 64자 — 설치 이름 "ak:<이름>" 기준)
const MAX_DESC = 1024, MAX_NAME = 64, EXAMPLE_WITHIN = 120;
// 토큰 다이어트 (1.63.0): description 은 ak 세션마다 통째로 실린다 → 스킬마다·합계 바이트 상한 ("description: " 포함)
const MAX_DESC_BYTES = 400, MAX_DESC_TOTAL = 8500;
let descTotal = 0;

const skills = fs.readdirSync(skillsDir).filter(s => fs.existsSync(path.join(skillsDir, s, 'SKILL.md')));
const toolFile = t => ['.sh', '.js'].map(e => path.join(bin, t + e)).find(f => fs.existsSync(f));
const sourceCache = new Map();
function toolSource(t) {   // 도구 소스 + 나뉜 모듈 (delegate-*.sh, github-*.sh, conductor-setup-*.js ...)
  if (!sourceCache.has(t)) {
    const files = fs.readdirSync(bin).filter(f => f === t + '.sh' || f === t + '.js' || f.startsWith(t + '-'));
    if (t === 'doctor' || t === 'update') files.push('ak');   // ak 가 직접 처리하는 옵션 (--prerequisites 등)
    let code = files.map(f => read(path.join(bin, f))).join('\n');
    // 공통 인자 해석기(project-tools.js 의 options() 가 --json·--check 를 받음) 같은 require 모듈도 포함
    for (const [, m] of code.matchAll(/require\(['"]\.\/([a-z0-9-]+)['"]\)/g))
      if (fs.existsSync(path.join(bin, m + '.js'))) code += '\n' + read(path.join(bin, m + '.js'));
    sourceCache.set(t, code);
  }
  return sourceCache.get(t);
}

const problems = [];
// 사용자 전용 스킬 목록 (frontmatter 에 disable-model-invocation: true)
const userOnlyAll = skills.filter(x => /^disable-model-invocation:[ \t]*true[ \t]*$/m.test(read(path.join(skillsDir, x, "SKILL.md")).split("\n---")[0]));
const referenced = new Set();   // 스킬이 가리키는 reference/*.md
const bad = (skill, msg) => problems.push(`${skill}: ${msg}`);

for (const skill of skills) {
  const text = read(path.join(skillsDir, skill, 'SKILL.md'));
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) { bad(skill, 'frontmatter(---) 로 시작하지 않음'); continue; }
  const field = k => (fm[1].match(new RegExp('^' + k + ':[ \\t]*(.*)$', 'm')) || [])[1];
  const name = field('name'), desc = field('description') || '';
  if (name !== skill) bad(skill, `name(${name}) 이 폴더 이름과 다름`);
  if (('ak:' + skill).length > MAX_NAME) bad(skill, `이름이 ${MAX_NAME}자를 넘음 (Codex)`);
  if (!desc.trim()) bad(skill, 'description 없음');
  if (!desc.startsWith('"') && desc.includes(': ')) bad(skill, 'description 의 ": " 를 큰따옴표로 감싸지 않음 (Copilot YAML)');
  const plain = desc.replace(/^"(.*)"$/, '$1');
  if ([...plain].length > MAX_DESC) bad(skill, `description 이 ${MAX_DESC}자를 넘음`);
  const descBytes = Buffer.byteLength('description: ' + desc);
  descTotal += descBytes;
  if (descBytes > MAX_DESC_BYTES) bad(skill, `description 이 ${descBytes}바이트 — ${MAX_DESC_BYTES}바이트 이하로 줄이기 (매 세션 실림)`);
  if (userOnly.includes(skill) && field('disable-model-invocation') !== 'true')
    bad(skill, '사용자 전용 스킬인데 disable-model-invocation: true 가 없음');
  // 따옴표 없는 YAML 값에서 ' #' 뒤는 주석이 되어 description 이 잘린다
  if (!/^["']/.test(desc) && /\s#/.test(desc)) bad(skill, 'description 의 " #" 뒤가 YAML 주석으로 잘림');
  // 자연어로 불리게: 모델이 부를 수 있는 스킬은 사용자가 할 법한 말("…")을 앞쪽에 둔다 (스킬이 많으면 목록에서 description 이 잘림)
  if (field('disable-model-invocation') !== 'true') {
    const ex = plain.match(/"[^"]{2,}"/);
    if (!ex) bad(skill, 'description 에 사용자가 할 법한 말 예시("…")가 없음');
    else if ([...plain.slice(0, ex.index)].length > EXAMPLE_WITHIN) bad(skill, `description 의 첫 예시 말이 앞 ${EXAMPLE_WITHIN}자 안에 없음`);
  }

  checkBody(skill, text.slice(fm[0].length));
  // 인자 낱말로 절을 고르는 줄은 말로 불렸을 때(인자 없음)도 고를 수 있어야 한다 — 설명의 예시 말로 불리면 인자가 비어 기본 절로 간다 (예: "돌아왔어" → 자리 비움 시작)
  for (const line of text.slice(fm[0].length).split(/\r?\n/)) {
    if (/첫 낱말이|인자가 정확히/.test(line) && !/사용자가[^.]*(물으면|요청했으면|요청하면|말했으면)/.test(line))
      bad(skill, `인자 낱말로만 절을 고름 (말로 불릴 때의 기준 없음): ${line.slice(0, 60)}`);
  }
  // 사용자 전용 스킬(disable-model-invocation)의 본문은 에이전트가 불러올 수 없다 → 다른 스킬이 그 "N단계·N절" 을 따르라고 하면 안 됨 (참고 파일로 빼서 함께 가리킨다)
  for (const u of userOnlyAll) {
    if (u === skill) continue;
    const m = text.slice(fm[0].length).match(new RegExp("`/?" + u + "`?(?: 스킬)?(?:의)? ?[0-9]+(?:~[0-9]+)?(?:단계|절)"));
    if (m) bad(skill, `사용자 전용 스킬 본문을 가리킴 (불러올 수 없음): ${m[0]}`);
  }
}

// 스킬이 가리키는 키트 참고 파일(~/.aigongbang/reference/*.md)도 같은 검사 — 스킬 본문에서 옮긴 절차의 명령이 검사에서 빠지지 않게
for (const ref of [...referenced].sort()) checkBody(ref, read(path.join(kit, ref)));

function checkBody(skill, body) {
  // ~/.aigongbang/<경로> 가 키트 소스에 있는지
  for (const [, p] of body.matchAll(/~\/\.(?:agent-kit|aigongbang)\/([A-Za-z0-9_.\/-]*[A-Za-z0-9_-])/g)) {
    if (userFiles.test(p)) continue;
    if (!fs.existsSync(path.join(kit, p))) bad(skill, `없는 경로 ~/.aigongbang/${p}`);
    else if (/^reference\/[^/]+\.md$/.test(p)) referenced.add(p);
  }
  // ak <도구> [하위 명령] [--옵션 ...]  /  bin/<도구>.sh|.js [하위 명령] [--옵션 ...]
  const calls = [...body.matchAll(/\bak ([a-z][a-z0-9-]*)((?: +[^\s`|;)]+)*)/g)].map(m => ({tool: m[1], rest: m[2], ak: true, src: m[0]}))
    .concat([...body.matchAll(/\bbin\/([a-z][a-z0-9-]*)\.(?:sh|js|ps1)((?: +[^\s`|;)]+)*)/g)].map(m => ({tool: m[1], rest: m[2], ak: false, src: m[0]})));
  for (const c of calls) {
    if (c.ak && builtin.has(c.tool)) continue;
    if (!toolFile(c.tool)) {
      if (!c.ak && fs.existsSync(path.join(bin, c.tool + '.ps1'))) continue;
      bad(skill, `없는 도구 ${c.tool}  ← ${c.src}`);
      continue;
    }
    const code = toolSource(c.tool);
    const words = c.rest.trim().split(/ +/).filter(Boolean);
    words.forEach((w, i) => {
      if (/^--[a-z][a-z0-9-]*$/.test(w)) { if (!code.includes(w) && !code.includes(`'${w.slice(2)}'`)) bad(skill, `${c.tool} 에 없는 옵션 ${w}  ← ${c.src}`); }
      else if (i === 0 && c.tool === 'delegate') {   // delegate 의 첫 인자는 역할 = 지침 파일 roles/<역할>.md (1.72.0)
        if (/^[a-z][a-z0-9-]*$/.test(w) && !fs.existsSync(path.join(kit, 'roles', w + '.md'))) bad(skill, `역할 지침이 없는 역할 ${w}  ← ${c.src}`);
      }
      else if (i === 0 && /^[a-z][a-z0-9-]*$/.test(w) && !code.includes(w)) bad(skill, `${c.tool} 에 없는 하위 명령 ${w}  ← ${c.src}`);
    });
  }
  // 별칭 호출: A="bash $HOME/.aigongbang/bin/autopilot.sh" 뒤의 `$A <하위 명령>`
  for (const [, v, tool] of body.matchAll(/^([A-Z])="bash \$HOME\/\.(?:agent-kit|aigongbang)\/bin\/([a-z0-9-]+)\.sh"/gm)) {
    const code = toolSource(tool);
    for (const [src, sub] of body.matchAll(new RegExp('\\$' + v + ' ([a-z][a-z0-9-]*)', 'g')))
      if (!code.includes(sub)) bad(skill, `${tool} 에 없는 하위 명령 ${sub}  ← ${src}`);
  }
  // 다른 스킬 참조 (/ak:x, $ak:x)
  for (const [m, x] of body.matchAll(/[\/$]ak:([a-z][a-z0-9-]*)/g))
    if (!skills.includes(x)) bad(skill, `없는 스킬 참조 ${m}`);
  // Codex PowerShell 해석기: 백틱 안 ak 예시의 숫자 시작·쉼표·한 글자 옵션 인자는 작은따옴표로
  for (const [, cmd] of body.matchAll(/`(ak [^`]*)`/g)) {
    for (const w of cmd.split(/ +/).slice(1)) {
      if (w.startsWith("'") || w.startsWith('<') || w.startsWith('[')) continue;
      if (/^[0-9]/.test(w) || w.includes(',') || /^-[A-Za-z0-9]$/.test(w))
        bad(skill, `Codex 용으로 작은따옴표가 필요한 인자 ${w}  ← \`${cmd}\``);
    }
  }
}

// 사용자 전용 스킬(disable-model-invocation) 목록이 agy 지휘자 지침과 같은지 — agy 에는 이 필드가 없어 지침 글로 막는다
if (!process.argv[2]) {
  const marked = skills.filter(s => /^disable-model-invocation:[ \t]*true[ \t]*$/m.test(read(path.join(skillsDir, s, 'SKILL.md')).split('\n---')[0])).sort();
  const agy = read(path.join(kit, 'CONDUCTOR-agy.md')).match(/사용자 전용 스킬\(([^)]*)\)/);
  const listed = agy ? [...agy[1].matchAll(/`([a-z-]+)`/g)].map(m => m[1]).sort() : [];
  if (marked.join() !== listed.join())
    problems.push(`CONDUCTOR-agy.md 의 사용자 전용 스킬(${listed.join(',')}) ≠ disable-model-invocation 스킬(${marked.join(',')})`);
}

if (descTotal > MAX_DESC_TOTAL) problems.push(`description 합계 ${descTotal}바이트 — ${MAX_DESC_TOTAL}바이트 이하로 줄이기 (매 세션 실림)`);
if (problems.length) {
  console.error('스킬 본문 검사 실패:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log(`스킬 ${skills.length}개: 명령·옵션·경로·참조 이상 없음`);
