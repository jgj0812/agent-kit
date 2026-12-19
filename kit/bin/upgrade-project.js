#!/usr/bin/env node
// 키트 프로젝트를 설치된 키트 템플릿으로 올린다. /upgrade-project 스킬과 /new-project, /adopt 가 쓴다.
//   node upgrade-project.js              계획만 보여 준다 (아무것도 바꾸지 않음)
//   node upgrade-project.js --apply      계획대로 적용 (충돌 파일은 .agents/upgrade/ 에 새 버전을 두고 남겨 둠)
//   node upgrade-project.js --resolved <경로>...   충돌을 손으로 합친 뒤 "합침 완료" 표시
//   node upgrade-project.js --init       지금 상태를 기준점으로 기록 (새 프로젝트 직후)
//   --json  기계용 출력,  --project <dir>  대상 (기본: 현재 git 저장소의 메인 체크아웃)
//
// 파일 종류
//   kit   : 키트가 관리하는 파일 (훅, 템플릿). 사용자가 안 고쳤으면 새 버전으로 바꾸고, 고쳤으면 충돌로 남긴다.
//   json  : .claude/settings.json — 템플릿 규칙·훅을 더하기만 한다 (사용자 규칙은 지우지 않음. 예외: 키트가 뺀 훅 RETIRED_HOOKS 는 지움).
//   conf  : .agents/project.conf — 없는 설정 키만 추가한다 (값은 건드리지 않음).
//   user  : 사용자 문서 (AGENTS.md, PRODUCT.md 등) — 없을 때만 만든다. AGENTS.md 는 새로 생긴 절만 알려 준다.
// 기준점: .agents/kit-manifest (경로별로 "마지막으로 적용한 템플릿 내용"의 해시), .agents/kit-base/ (그 원본, 3-way 병합용), .agents/kit-version
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.aigongbang');
const TPL = path.join(KIT, 'templates', 'project');
const KV = (fs.readFileSync(path.join(KIT, 'VERSION'), 'utf8') || '').trim();

const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let ROOT;
try {
  const p = opt('--project') || process.cwd();
  const common = git(p, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  ROOT = path.dirname(common);                    // 메인 체크아웃 (worktree 안에서 불러도)
} catch (_) { console.error('git 저장소 안에서 실행하세요.'); process.exit(2); }
if (!fs.existsSync(path.join(ROOT, '.agents'))) { console.error(`키트 프로젝트가 아닙니다 (.agents 없음): ${ROOT}\n기존 프로젝트에 키트를 넣으려면 /adopt 를 쓰세요.`); process.exit(2); }

const MANIFEST = path.join(ROOT, '.agents', 'kit-manifest');
const VERFILE = path.join(ROOT, '.agents', 'kit-version');
const PENDING = path.join(ROOT, '.agents', 'upgrade');
const BASEDIR = path.join(ROOT, '.agents', 'kit-base');     // 마지막으로 적용한 템플릿 원본 (3-way 병합용)
const saveBase = (rel, content) => { const f = path.join(BASEDIR, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
function merge3(cur, baseText, tpl) {   // git merge-file: 사용자 수정과 키트 수정을 합친다. 겹치면 null
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ak-merge-'));
  const [a, b, c] = ['cur', 'base', 'tpl'].map((n) => path.join(tmp, n));
  fs.writeFileSync(a, cur); fs.writeFileSync(b, baseText); fs.writeFileSync(c, tpl);
  let out = null, markers = null;
  try { out = execFileSync('git', ['merge-file', '-p', '-L', '지금 파일', '-L', '이전 템플릿', '-L', '새 템플릿', a, b, c], { windowsHide: true, encoding: 'utf8' }); }
  catch (e) { markers = String(e.stdout || ''); }
  fs.rmSync(tmp, { recursive: true, force: true });
  return { out, markers };
}
const norm = (b) => b.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');           // BOM·줄바꿈 차이는 무시
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const read = (f) => (fs.existsSync(f) ? norm(fs.readFileSync(f)) : null);

const KIND = (rel) => {
  if (rel === '.claude/settings.json') return 'json';
  if (rel === '.agents/project.conf') return 'conf';
  if (/^\.githooks\//.test(rel) || /^\.agents\/hooks\//.test(rel) || /(^|\/)_template(\.md|\/)/.test(rel)
      || ['.gitattributes', '.agents/.gitignore', 'specs/README.md', 'docs/design/README.md'].includes(rel)) return 'kit';
  return 'user';
};

function walk(dir, base = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), rel)); else out.push(rel);
  }
  return out.sort();
}

function loadManifest() {
  const m = {};
  const t = read(MANIFEST);
  if (t) for (const line of t.split('\n')) { const [h, ...p] = line.trim().split(/\s+/); if (h && p.length && !h.startsWith('#')) m[p.join(' ')] = h; }
  return m;
}
function saveManifest(m) {
  const lines = [`# agent-kit 기준점 (키트 ${KV}). 직접 고치지 마세요 — /upgrade-project 가 씁니다.`];
  for (const k of Object.keys(m).sort()) lines.push(`${m[k]}  ${k}`);
  fs.writeFileSync(MANIFEST, lines.join('\n') + '\n');
}

// ---- settings.json 병합: 템플릿에 있는데 프로젝트에 없는 규칙·훅만 더한다 -------------------
// 예외: RETIRED_HOOKS 의 명령은 키트가 예전에 넣었던 훅이라 지운다.
//   1.25.1: 서브에이전트 기록 훅 → ak claude 의 키트 플러그인(hooks/hooks.json)으로. 프로젝트에 있으면 키트 없는 PC 에서 매번 훅 오류
const RETIRED_HOOKS = ['node ~/.agent-kit/bin/subagent-hook.js'];
function planJson(cur, tpl) {
  let c, t;
  try { c = JSON.parse(cur); } catch (e) { return { error: `프로젝트 settings.json 이 올바른 JSON 이 아님: ${e.message}` }; }
  t = JSON.parse(tpl);
  const adds = [], notes = [];
  const cp = (c.permissions = c.permissions || {}), tp = t.permissions || {};
  for (const list of ['allow', 'ask', 'deny']) {
    for (const r of tp[list] || []) {
      const where = ['allow', 'ask', 'deny'].find((l) => (cp[l] || []).includes(r));
      if (where === list) continue;
      if (where) { notes.push(`'${r}' 은 템플릿에선 ${list}, 프로젝트에선 ${where} — 그대로 둠`); continue; }
      (cp[list] = cp[list] || []).push(r); adds.push(`${list}: ${r}`);
    }
  }
  if (tp.defaultMode && !cp.defaultMode) { cp.defaultMode = tp.defaultMode; adds.push(`defaultMode: ${tp.defaultMode}`); }
  const ch = (c.hooks = c.hooks || {});
  // 키트가 예전에 넣었다가 뺀 훅: 지운다 (같은 명령 문자열일 때만 — 사용자가 바꾼 훅은 건드리지 않음)
  for (const ev of Object.keys(ch)) {
    if (!Array.isArray(ch[ev])) continue;
    for (const g of ch[ev]) {
      const keep = (g.hooks || []).filter((h) => !RETIRED_HOOKS.includes(h.command));
      if (keep.length !== (g.hooks || []).length) { adds.push(`hook ${ev} 지움: ${RETIRED_HOOKS.find((r) => (g.hooks || []).some((h) => h.command === r))} (ak claude 플러그인으로 옮김)`); g.hooks = keep; }
    }
    ch[ev] = ch[ev].filter((g) => (g.hooks || []).length);
    if (!ch[ev].length) delete ch[ev];
  }
  for (const [ev, groups] of Object.entries(t.hooks || {})) {
    for (const g of groups) for (const h of g.hooks || []) {
      const owner = (ch[ev] || []).find((cg) => (cg.hooks || []).some((x) => x.command === h.command));
      if (owner) {   // 이미 있는 키트 훅: 조건(matcher)이 바뀌었으면 맞춘다 (그 묶음에 키트 훅만 있을 때)
        const kitOnly = (owner.hooks || []).every((x) => (g.hooks || []).some((y) => y.command === x.command));
        if (kitOnly && (owner.matcher || '') !== (g.matcher || '')) {
          adds.push(`hook ${ev} 조건: ${owner.matcher || '(전체)'} → ${g.matcher || '(전체)'}`);
          if (g.matcher) owner.matcher = g.matcher; else delete owner.matcher;
        }
        continue;
      }
      let cg = (ch[ev] = ch[ev] || []).find((x) => x.matcher === g.matcher);
      if (!cg) { cg = { ...g, hooks: [] }; ch[ev].push(cg); }
      cg.hooks.push(h); adds.push(`hook ${ev}${g.matcher ? `(${g.matcher})` : ''}: ${h.command}`);
    }
  }
  if (!Object.keys(c.hooks).length) delete c.hooks;
  return { adds, notes, result: JSON.stringify(c, null, 2) + '\n' };
}

// ---- project.conf: 없는 키만 (템플릿의 바로 위 주석과 함께) 추가 -------------------------
function planConf(cur, tpl) {
  const have = new Set(cur.split('\n').map((l) => (l.match(/^([A-Z_][A-Z0-9_]*)=/) || [])[1]).filter(Boolean));
  const tl = tpl.split('\n'), addBlocks = [], keys = [];
  tl.forEach((l, i) => {
    const m = l.match(/^([A-Z_][A-Z0-9_]*)=/);
    if (!m || have.has(m[1])) return;
    let j = i; while (j > 0 && tl[j - 1].startsWith('#')) j--;
    addBlocks.push(tl.slice(j, i + 1).join('\n')); keys.push(m[1]);
  });
  if (!keys.length) return { keys, result: cur };
  return { keys, result: cur.replace(/\n*$/, '\n') + `\n# --- agent-kit ${KV} 에서 추가된 설정 ---\n` + addBlocks.join('\n\n') + '\n' };
}

// a 의 모든 줄이 같은 순서로 b 에 들어 있으면 (빈 줄 무시) b 로 바꿔도 잃는 내용이 없다
function isSubseq(a, b) {
  a = a.filter((l) => l.trim()); b = b.filter((l) => l.trim());
  let j = 0; for (const l of b) if (j < a.length && l === a[j]) j++;
  return j === a.length;
}
const headings = (s) => (s.match(/^#{2,3} .+$/gm) || []).map((h) => h.replace(/\s+$/, ''));

// 사용자 문서지만 키트가 쓴 줄이 그대로 남아 있으면 새 문구로 바꾸는 것들 (줄 전체가 같을 때만)
const LINE_MIGRATIONS = {
  'AGENTS.md': [["이 프로젝트는 agent-kit 로 관리한다. 키트 작업 규칙(`~/.agent-kit/WORKFLOW.md` — 스펙 → 테스트 → 구현 → 리뷰)과 스킬은 `ak claude`·`ak codex`·`ak agy`·`ak copilot` 으로 연 세션에만 실린다. 지시에 그 규칙이 없고 프롬프트가 `ROLE:` 로 시작하지도 않는데 사용자가 키트 작업(스펙·승인·구현 위임 등)을 요청하면, `ak claude`(또는 `ak codex`·`ak agy`·`ak copilot`)로 다시 열라고 한 줄 알린다.", 4],  // 1.110.0: 제품 이름과 설치 폴더
    ['전역 작업 규칙(스펙 → 테스트 → 구현 → 리뷰 파이프라인)은 `~/.agent-kit/WORKFLOW.md` 를 따른다.', 4],   // 1.24: 키트 규칙은 ak 세션에만
    ['이 프로젝트는 agent-kit 로 관리한다. 키트 작업 규칙(`~/.agent-kit/WORKFLOW.md` — 스펙 → 테스트 → 구현 → 리뷰)과 스킬은 `ak claude`·`ak codex`·`ak agy` 로 연 세션에만 실린다. 지시에 그 규칙이 없고 프롬프트가 `ROLE:` 로 시작하지도 않는데 사용자가 키트 작업(스펙·승인·구현 위임 등)을 요청하면, `ak claude`(또는 `ak codex`·`ak agy`)로 다시 열라고 한 줄 알린다.', 4]],   // 1.69.7: ak copilot 추가
};
function migrateLines(rel, cur, tpl) {
  let out = cur; const done = [];
  for (const [old, tplLine] of LINE_MIGRATIONS[rel] || []) {
    const nl = tpl.split('\n')[tplLine - 1];
    const lines = out.split('\n'), i = lines.indexOf(old);
    if (i >= 0 && nl) { lines[i] = nl; out = lines.join('\n'); done.push(`"${old.slice(0, 24)}…" 줄을 새 문구로`); }
  }
  return { out, done };
}

// ---- 계획 세우기 -------------------------------------------------------------------------
const manifest = loadManifest();
const PV = (read(VERFILE) || '').trim();
// 작업 폴더(PROJECT_KIND="work" — 번역·기획서·보고서)는 개발용 문서를 지운 채 시작한다 → 없다고 다시 더하지 않는다
const WORK = /^PROJECT_KIND=["']?work["']?\s*$/m.test(read(path.join(ROOT, '.agents', 'project.conf')) || '');
const DEV_ONLY = (rel) => /^(docs\/|CHANGELOG\.md$|CONSTRAINTS\.md$|specs\/PRODUCT\.md$)/.test(rel);
const plan = [];
for (const rel of walk(TPL)) {
  const kind = KIND(rel);
  const tpl = read(path.join(TPL, rel));
  const cur = read(path.join(ROOT, rel));
  const base = manifest[rel];
  const it = { rel, kind, tplHash: hash(tpl) };
  if (cur === null && WORK && DEV_ONLY(rel)) { it.action = 'keep'; it.why = '작업 폴더 — 개발용 파일은 두지 않음'; }
  else if (cur === null) { it.action = 'add'; it.why = '새 파일'; }
  else if (kind === 'json') {
    const p = planJson(cur, tpl);
    if (p.error) { it.action = 'conflict'; it.why = p.error; }
    else if (p.adds.length) { it.action = 'merge'; it.why = `${p.adds.length}개 추가: ${p.adds.join(' / ')}`; it.result = p.result; }
    else { it.action = 'ok'; it.why = '추가할 규칙 없음'; }
    if (p.notes && p.notes.length) it.notes = p.notes;
  } else if (kind === 'conf') {
    const p = planConf(cur, tpl);
    if (p.keys.length) { it.action = 'merge'; it.why = `없는 설정 추가: ${p.keys.join(', ')}`; it.result = p.result; }
    else { it.action = 'ok'; it.why = '빠진 설정 없음'; }
  } else if (kind === 'user') {
    it.action = 'keep'; it.why = '사용자 문서 (건드리지 않음)';
    if (['AGENTS.md', 'specs/PRODUCT.md'].includes(rel) && !WORK) {   // 작업 폴더의 AGENTS.md 는 다른 틀(templates/workspace)
      const missing = headings(tpl).filter((h) => !headings(cur).includes(h));
      if (missing.length) { it.action = 'note'; it.why = `템플릿에 새로 생긴 절: ${missing.join(', ')} — 필요하면 내용을 채워 추가`; }
    }
    const mg = migrateLines(rel, cur, tpl);
    if (mg.done.length) {
      it.action = 'merge'; it.result = mg.out;
      it.why = `키트가 쓴 줄 갱신: ${mg.done.join(', ')}` + (it.why.startsWith('템플릿에 새로') ? ` / ${it.why}` : '');
    }
  } else if (cur === tpl) { it.action = 'ok'; it.why = '최신'; }
  else if (base && base === it.tplHash) { it.action = 'ok'; it.why = '템플릿 변화 없음 (사용자 수정 유지)'; }
  else if (base && hash(cur) === base) { it.action = 'replace'; it.why = '키트 파일 갱신 (사용자 수정 없음)'; }
  else {
    const baseText = read(path.join(BASEDIR, rel));
    const merged = baseText !== null ? merge3(cur, baseText, tpl).out : null;
    if (merged !== null) { it.action = 'merge'; it.why = '사용자 수정과 키트 수정을 자동으로 합침'; it.result = merged; }
    else if (isSubseq(cur.split('\n'), tpl.split('\n'))) { it.action = 'replace'; it.why = '새 버전이 지금 내용을 모두 포함 (키트가 줄만 추가)'; }
    else { it.action = 'conflict'; it.why = base ? '사용자가 고친 키트 파일 — 합치기 필요' : '기준점 없음(1.6.0 이전 프로젝트) — 차이를 보고 합치기 필요'; }
  }
  plan.push(it);
}

function changesBetween(from, to) {
  // 최신이 위에 있는 KIT_CHANGES.md 에서, 프로젝트 버전(from) 바로 위까지의 절을 모은다
  const t = read(path.join(KIT, 'KIT_CHANGES.md')) || '';
  const out = []; let on = false;
  for (const line of t.split('\n')) {
    const m = line.match(/^## (\S+)/);
    if (m) { if (m[1] === from || /이전/.test(line)) break; on = true; }
    if (on && line.trim()) out.push(line);
  }
  return from === to ? [] : out;
}

function printPlan() {
  const label = { add: '추가', replace: '갱신', merge: '병합', conflict: '충돌', note: '확인', ok: '최신', keep: '유지' };
  console.log(`프로젝트: ${ROOT}`);
  console.log(`키트 버전: 프로젝트 ${PV || '(기록 없음)'} → 설치 ${KV}`);
  const ch = changesBetween(PV, KV);
  if (ch.length) { console.log('\n변경 이력:'); ch.forEach((l) => console.log(`  ${l}`)); }
  console.log('\n파일:');
  for (const it of plan) {
    if (['ok', 'keep'].includes(it.action) && !has('--all')) continue;
    console.log(`  [${label[it.action]}] ${it.rel} — ${it.why}`);
    (it.notes || []).forEach((n) => console.log(`         참고: ${n}`));
  }
  const n = (a) => plan.filter((x) => x.action === a).length;
  console.log(`\n요약: 추가 ${n('add')}, 갱신 ${n('replace')}, 병합 ${n('merge')}, 충돌 ${n('conflict')}, 확인 ${n('note')} (최신·유지 ${n('ok') + n('keep')}개는 생략, --all 로 전체)`);
}

function writeFile(rel, content) {
  const f = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
  if (/^\.githooks\/|^\.agents\/hooks\//.test(rel)) { try { fs.chmodSync(f, 0o755); } catch (_) {} }
}

const sub = has('--init') ? 'init' : has('--apply') ? 'apply' : has('--resolved') ? 'resolved' : 'plan';

if (sub === 'plan') {
  if (has('--json')) console.log(JSON.stringify({ root: ROOT, projectVersion: PV || null, kitVersion: KV, changes: changesBetween(PV, KV), plan: plan.map(({ result, ...x }) => x) }, null, 2));
  else printPlan();
  process.exit(plan.some((x) => ['add', 'replace', 'merge', 'conflict'].includes(x.action)) || PV !== KV ? 10 : 0);
}

if (sub === 'init') {
  const m = {};
  for (const it of plan) if (it.kind !== 'user') { m[it.rel] = it.tplHash; saveBase(it.rel, read(path.join(TPL, it.rel))); }
  saveManifest(m); fs.writeFileSync(VERFILE, KV + '\n');
  console.log(`기준점 기록: 키트 ${KV} (.agents/kit-version, .agents/kit-manifest)`);
  process.exit(0);
}

// 적용 전 안전 확인: 메인 브랜치, 관리 대상 파일에 커밋 안 된 변경 없음
let branch = '';
try { branch = git(ROOT, 'symbolic-ref', '--short', 'HEAD'); } catch (_) {}
const conf = read(path.join(ROOT, '.agents', 'project.conf')) || '';
const MAIN = ((conf.match(/^MAIN_BRANCH="?([^"\n]+)"?/m) || [])[1] || 'main').trim();
if (branch !== MAIN) { console.error(`메인 체크아웃이 '${MAIN}' 브랜치가 아닙니다 (지금: ${branch || '분리된 HEAD'}). 메인으로 돌아와서 실행하세요.`); process.exit(2); }

if (sub === 'resolved') {
  const rels = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--project').map((a) => a.replace(/\\/g, '/').replace(/^\.\//, ''));
  if (!rels.length) { console.error('합침 완료로 표시할 파일 경로를 지정하세요 (--resolved <경로>)'); process.exit(2); }
  const m = loadManifest();
  for (const rel of rels) {
    const it = plan.find((x) => x.rel === rel);
    if (!it) { console.error(`템플릿에 없는 경로: ${rel}`); process.exit(2); }
    m[rel] = it.tplHash; saveBase(rel, read(path.join(TPL, rel)));
    for (const ext of ['.new', '.diff', '.merged']) { try { fs.unlinkSync(path.join(PENDING, rel + ext)); } catch (_) {} }
    console.log(`합침 완료로 표시: ${rel}`);
  }
  saveManifest(m);
  const left = fs.existsSync(PENDING) ? walk(PENDING).filter((f) => f.endsWith('.new')) : [];
  if (!left.length) {
    fs.rmSync(PENDING, { recursive: true, force: true });
    fs.writeFileSync(VERFILE, KV + '\n'); console.log(`남은 충돌 없음 → 키트 버전 ${KV} 기록`);
  } else console.log(`남은 충돌 ${left.length}개: ${left.map((f) => f.replace(/\.new$/, '')).join(', ')}`);
  process.exit(0);
}

// apply
const checkFiles = plan.filter((x) => x.kind !== 'user' || x.action === 'merge').map((x) => x.rel);
let dirty = '';
try { dirty = git(ROOT, 'status', '--porcelain', '--', ...checkFiles); }
catch (e) { console.error(`git 상태 확인에 실패해 적용을 중단합니다: ${e.message}`); process.exit(2); }
if (dirty) { console.error(`관리 대상 파일에 커밋 안 된 변경이 있습니다. 먼저 커밋하거나 되돌리세요:\n${dirty}`); process.exit(2); }

const m = loadManifest();
const conflicts = [];
for (const it of plan) {
  const tpl = read(path.join(TPL, it.rel));
  const mark = () => { if (it.kind !== 'user') { m[it.rel] = it.tplHash; saveBase(it.rel, tpl); } };
  if (it.action === 'add') { writeFile(it.rel, tpl); mark(); console.log(`+ ${it.rel}`); }
  else if (it.action === 'replace') { writeFile(it.rel, tpl); mark(); console.log(`~ ${it.rel}`); }
  else if (it.action === 'merge') { writeFile(it.rel, it.result); mark(); console.log(`~ ${it.rel} (${it.why})`); }
  else if (it.action === 'ok') mark();
  else if (it.action === 'conflict') {
    const nf = path.join(PENDING, it.rel + '.new');
    fs.mkdirSync(path.dirname(nf), { recursive: true });
    fs.writeFileSync(nf, tpl);
    let d = '';
    try { execFileSync('git', ['diff', '--no-index', '--no-color', path.join(ROOT, it.rel), nf], { windowsHide: true, encoding: 'utf8' }); }
    catch (e) { d = String(e.stdout || ''); }
    fs.writeFileSync(path.join(PENDING, it.rel + '.diff'), d);
    const bt = read(path.join(BASEDIR, it.rel));
    if (bt !== null) { const r = merge3(read(path.join(ROOT, it.rel)), bt, tpl); if (r.markers) fs.writeFileSync(path.join(PENDING, it.rel + '.merged'), r.markers); }
    conflicts.push(it.rel); console.log(`! ${it.rel} — 충돌: 새 버전 .agents/upgrade/${it.rel}.new, 차이 .agents/upgrade/${it.rel}.diff`);
  }
}
saveManifest(m);
// 대기 중인 충돌 파일은 커밋되지 않게
const gi = path.join(ROOT, '.agents', '.gitignore');
const giText = read(gi) || '';
if (conflicts.length && !giText.split('\n').includes('upgrade/')) {
  fs.appendFileSync(gi, (giText && !giText.endsWith('\n') ? '\n' : '') + 'upgrade/\n');
}
if (!conflicts.length) { fs.writeFileSync(VERFILE, KV + '\n'); fs.rmSync(PENDING, { recursive: true, force: true }); console.log(`\n완료: 키트 버전 ${KV} 기록`); }
else console.log(`\n충돌 ${conflicts.length}개가 남았습니다. 합친 뒤 --resolved <경로> 로 표시하면 키트 버전이 기록됩니다.`);
const notes = plan.filter((x) => x.action === 'note');
notes.forEach((x) => console.log(`확인: ${x.rel} — ${x.why}`));
process.exit(conflicts.length ? 10 : 0);
