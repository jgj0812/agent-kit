'use strict';
// conductor-setup.js — Codex 지휘자(스킬·config.toml 토글·승인 훅·안전 규칙·선택지 질문) 설정 모듈
const fs = require('fs');
const path = require('path');

const NOTE = '\n> **Codex 가 지휘자일 때**: `~/.agent-kit/CONDUCTOR-codex.md`(ak codex 세션에 함께 실림)대로 이 문서의 Claude 전용 표현(AskUserQuestion, 서브에이전트, `bash ~/.agent-kit/bin/...` 등)을 바꿔 읽는다.\n';

const RULES_TEXT = `# agent-kit — Codex 지휘자 규칙 (키트가 설치·갱신하는 파일. 직접 고치면 다음 설치 때 덮어씀)
# 고칠 것은 ~/.codex/rules/default.rules 에 따로 두세요.

# 키트 도구: 외부 에이전트 실행·Docker·Herdr 때문에 샌드박스 밖에서 실행
prefix_rule(pattern = [["ak", "ak.cmd"]], decision = "allow",
  justification = "agent-kit 도구 (delegate·services·team 등)",
  match = ["ak delegate implementer . p.md o.md", "ak.cmd team show"], not_match = ["git status"])

# Claude 지휘자의 금지 목록과 같은 것
prefix_rule(pattern = ["git", "push", ["--force", "-f", "--force-with-lease"]], decision = "forbidden",
  justification = "강제 push 는 키트에서 금지", match = ["git push --force", "git push -f origin main"])
prefix_rule(pattern = ["git", "reset", "--hard"], decision = "forbidden", justification = "되돌릴 수 없는 초기화는 사용자가 직접")
prefix_rule(pattern = ["git", "clean"], decision = "forbidden", justification = "추적 안 되는 파일 삭제는 사용자가 직접")
prefix_rule(pattern = ["git", "commit", ["--no-verify", "-n"]], decision = "forbidden",
  justification = "커밋 훅(승인 잠금·품질 바닥)을 건너뛰지 않는다", match = ["git commit --no-verify -m x"])
prefix_rule(pattern = ["git", "-c"], decision = "prompt", justification = "git 설정을 바꿔 실행 (훅 우회 가능)")
# ak serve: 원격 조종 서버는 사람이 직접 연다 (에이전트가 열면 자기 터미널에 승인을 칠 수 있게 됨)
prefix_rule(pattern = [["ak", "ak.cmd"], "serve"], decision = "forbidden",
  justification = "ak serve 는 사용자가 직접 연다", match = ["ak serve", "ak.cmd serve --https"], not_match = ["ak services up"])
prefix_rule(pattern = [["ak", "ak.cmd"], "attach"], decision = "forbidden",
  justification = "ak attach 는 사용자가 터미널에서 직접", match = ["ak attach", "ak attach abc"])
# agb (AI공방): 세션을 쥔 대문 — 서버·다시 붙기·세션 띄우기 모두 사용자가 직접 (하위 명령 가리지 않음)
prefix_rule(pattern = [["agb", "agb.cmd"]], decision = "forbidden",
  justification = "agb(AI공방)는 사용자가 터미널에서 직접 쓴다", match = ["agb", "agb serve", "agb.cmd attach x", "agb claude"])
# GitHub 에 쓰는 gh 명령: push·PR·머지는 사용자가 입력한 $push·$merge 뒤 ak github 이 한다 (읽기는 ak github gather)
prefix_rule(pattern = ["gh", "api"], decision = "forbidden", justification = "GitHub 쓰기는 ak github 으로만")
prefix_rule(pattern = ["gh", "pr", ["create", "merge", "close", "reopen", "edit", "comment", "review", "ready"]], decision = "forbidden",
  justification = "PR 만들기·머지는 사용자가 입력한 $push·$merge 뒤 ak github 이", match = ["gh pr merge 3 --squash"])
prefix_rule(pattern = ["gh", "issue", ["create", "close", "reopen", "edit", "comment", "delete", "transfer"]], decision = "forbidden", justification = "GitHub 쓰기는 사용자가 직접")
prefix_rule(pattern = ["gh", ["release", "repo", "workflow", "secret", "variable", "label", "gist"]], decision = "forbidden", justification = "GitHub 쓰기는 사용자가 직접")
prefix_rule(pattern = ["gh", "run", ["rerun", "cancel", "delete"]], decision = "forbidden", justification = "GitHub 쓰기는 사용자가 직접")

# 사용자 확인
prefix_rule(pattern = ["git", "push"], decision = "prompt", justification = "push 는 사용자 확인 후")
prefix_rule(pattern = ["git", "branch", "-D"], decision = "prompt", justification = "브랜치 강제 삭제")
prefix_rule(pattern = ["git", "worktree", "remove", "--force"], decision = "prompt", justification = "변경이 남은 worktree 삭제")
prefix_rule(pattern = ["git", "config"], decision = "prompt", justification = "git 설정 변경 (hooksPath 등)")
`;

const SK_START = '# agent-kit:skills:start — 키트 스킬은 ak codex 로 연 세션에서만 켠다 (conductor-setup.js codex 가 씀, 직접 고치지 마세요)';
const SK_END = '# agent-kit:skills:end';

function codexSkill(t, name) {
  const withPrefix = (body) => {
    if (!name) return body;
    return body.replace(/^(---\r?\n[\s\S]*?^name:[ \t]*)([^\r\n]+)/m, `$1"ak:${name}"`);
  };
  const s = withPrefix(t);
  const m = s.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
  return m ? s.slice(0, m[0].length) + NOTE + s.slice(m[0].length) : NOTE + s;
}

function skillBlock(names) {
  return `${SK_START}\n${names.map((n) => `[[skills.config]]\nname = "ak:${n}"\nenabled = false\n`).join('')}${SK_END}\n`;
}

function codexHook(ctx) {
  return { hooks: [{ ...ctx.commandHook(ctx.HOOK_JS), statusMessage: 'agent-kit 승인 확인' }] };
}

// Codex 는 스킬 폴더를 늘 읽는다 → config.toml 에서 키트 스킬을 꺼 두고, ak codex 가 -c skills.config=[...enabled=true] 로 그 세션만 켠다
function codexSkillToggle(ctx, names) {
  let t = fs.existsSync(ctx.CONFIG) ? fs.readFileSync(ctx.CONFIG, 'utf8').replace(/^\uFEFF/, '') : '';
  const re = /\n*# agent-kit:skills:start[^\n]*\n[\s\S]*?# agent-kit:skills:end[^\n]*\n?/;
  const block = skillBlock(names);
  if (ctx.CHECK) {
    const m = t.match(re);
    if (!m) ctx.bad(`Codex 설정(${ctx.CONFIG})에 키트 스킬 끄기 블록이 없음 — 그냥 codex 로 연 세션에도 키트 스킬이 보임. conductor-setup.js codex`);
    else if (m[0].trim() !== block.trim()) ctx.warn('Codex 설정의 키트 스킬 끄기 블록이 이 키트 버전과 다름 — conductor-setup.js codex');
    else ctx.ok('Codex 키트 스킬: 그냥 codex 에서는 꺼짐, ak codex 에서만 켜짐');
    return;
  }
  if (ctx.REMOVE && !re.test(t)) return;

  t = t.replace(re, '\n');
  if (!ctx.REMOVE && names.length) t = t.replace(/\s*$/, '') + '\n\n' + block;   // 맨 끝에 (표 머리로 시작하는 블록이라 앞 표를 건드리지 않음)
  fs.mkdirSync(ctx.CODEX, { recursive: true }); ctx.writeConfig(ctx.CONFIG, t.replace(/^\n+/, '').replace(/\n{3,}/g, '\n\n'));
  ctx.ok(ctx.REMOVE ? 'Codex 설정에서 키트 스킬 끄기 블록 지움' : `Codex 설정(${ctx.CONFIG})에서 키트 스킬 ${names.length}개를 꺼 둠 — ak codex 로 연 세션에서만 켜짐`);
}

function skills(ctx) {   // Codex: ~/.codex/skills 에 키트 스킬 (같은 이름의 사용자 스킬은 건드리지 않음)
  const names = ctx.kitSkillNames();
  if (!names) { ctx.bad(`스킬 원본이 없음: ${ctx.SKILLS_SRC} (키트를 다시 설치하세요)`); return; }
  if (!names.length && !ctx.REMOVE) throw Error('빈 스킬 원본: ' + ctx.SKILLS_SRC);
  let done = 0; const skipped = [], owned = [];
  for (const n of names) {
    const d = path.join(ctx.SKILLS_DST, n);
    const ours = !fs.existsSync(d) || fs.existsSync(path.join(d, ctx.MARK));
    if (ctx.updateWrite && !fs.existsSync(d)) throw Error('새 Codex 스킬 등록을 위해 릴리스 ZIP으로 재설치하세요.');
    if (ctx.CHECK) { if (!fs.existsSync(path.join(d, 'SKILL.md'))) skipped.push(n); else if (!ours) skipped.push(n + '(사용자 것)'); continue; }
    if (ctx.REMOVE) { if (ours && fs.existsSync(d)) { fs.rmSync(d, { recursive: true, force: true }); done++; } continue; }
    if (!ours) { skipped.push(n); continue; }
    owned.push(n); done++;
  }
  if (!ctx.CHECK && !ctx.REMOVE) {
    const files = ctx.sync.skills(ctx.SKILLS_SRC, owned, '', codexSkill);
    for (const n of owned) files.set(n + '/' + ctx.MARK, 'agent-kit ' + ctx.readVersion() + '\n');
    ctx.sync.sync(ctx.SKILLS_DST, files, ctx.MARK, ctx.updateWrite);
  }
  if (ctx.CHECK) {
    const mine = skipped.filter((x) => x.endsWith('(사용자 것)')), miss = skipped.filter((x) => !x.endsWith('(사용자 것)'));
    if (miss.length) ctx.bad(`Codex 용 키트 스킬 빠짐: ${miss.join(', ')} — conductor-setup.js codex`);
    else ctx.ok(`Codex 용 키트 스킬 ${names.length - mine.length}개 (${ctx.SKILLS_DST})`);
    if (mine.length) ctx.warn(`같은 이름의 사용자 스킬이 있어 키트 스킬 대신 쓰임: ${mine.join(', ')}`);
    const stale = names.find((n) => { try { return !fs.readFileSync(path.join(ctx.SKILLS_DST, n, ctx.MARK), 'utf8').includes(`agent-kit ${ctx.readVersion()}`); } catch (_) { return false; } });
    if (stale) ctx.warn('Codex 용 키트 스킬이 이 키트 버전보다 오래됨 — conductor-setup.js codex');
  } else if (ctx.REMOVE) ctx.ok(`Codex 용 키트 스킬 ${done}개 지움`);
  else {
    ctx.ok(`Codex 용 키트 스킬 ${done}개 설치 (${ctx.SKILLS_DST})`);
    if (skipped.length) ctx.warn(`같은 이름의 사용자 스킬이 있어 건너뜀: ${skipped.join(', ')}`);
  }
  if (ctx.updateWrite) return;
  const userOwned = names.filter((n) => fs.existsSync(path.join(ctx.SKILLS_DST, n)) && !fs.existsSync(path.join(ctx.SKILLS_DST, n, ctx.MARK)));   // 같은 이름의 사용자 스킬: 끄지 않는다
  codexSkillToggle(ctx, names.filter((n) => !userOwned.includes(n)));
}

function hooks(ctx) {
  let j = {};
  if (fs.existsSync(ctx.HOOKS)) {
    try { j = JSON.parse(fs.readFileSync(ctx.HOOKS, 'utf8').replace(/^\uFEFF/, '')); }
    catch (_) { ctx.bad(`${ctx.HOOKS} 가 올바른 JSON 이 아님 — 직접 확인하세요`); return; }
  }
  j.hooks = j.hooks || {};
  const list = j.hooks.UserPromptSubmit = j.hooks.UserPromptSubmit || [];
  const isOurs = (g) => (g.hooks || []).some((h) => String(h.command || '').includes('codex-approve-hook.js'));
  const has = list.some(isOurs);
  if (ctx.CHECK) { has ? ctx.ok('Codex 승인 훅 (UserPromptSubmit) — 처음 한 번 Codex 에서 /hooks 로 신뢰 필요') : ctx.bad('Codex 승인 훅 없음'); return; }
  const rest = list.filter((g) => !isOurs(g));
  if (!ctx.REMOVE) rest.push(codexHook(ctx));
  j.hooks.UserPromptSubmit = rest;
  if (!rest.length) delete j.hooks.UserPromptSubmit;
  fs.mkdirSync(path.dirname(ctx.HOOKS), { recursive: true });
  ctx.writeConfig(ctx.HOOKS, JSON.stringify(j, null, 2) + '\n');
  ctx.ok(ctx.REMOVE ? 'Codex 승인 훅 지움' : `Codex 승인 훅 등록 (${ctx.HOOKS}) — Codex 를 열고 /hooks 에서 한 번 신뢰해 주세요`);
}

function rules(ctx) {
  if (ctx.CHECK) {
    if (!fs.existsSync(ctx.RULES)) ctx.bad('Codex 규칙 파일 없음');
    else if (fs.readFileSync(ctx.RULES, 'utf8') !== RULES_TEXT) ctx.warn('Codex 규칙 파일이 이 키트 버전과 다름 (conductor-setup.js codex 로 갱신)');
    else ctx.ok(`Codex 규칙 (${ctx.RULES})`);
    return;
  }
  if (ctx.REMOVE) { fs.rmSync(ctx.RULES, { force: true }); ctx.ok('Codex 규칙 지움'); return; }
  fs.mkdirSync(path.dirname(ctx.RULES), { recursive: true }); fs.writeFileSync(ctx.RULES, RULES_TEXT);
  ctx.ok(`Codex 규칙 (${ctx.RULES}) — Codex 를 다시 시작하면 적용`);
}

function choices(ctx) {
  let t = fs.existsSync(ctx.CONFIG) ? fs.readFileSync(ctx.CONFIG, 'utf8').replace(/^\uFEFF/, '') : '';
  const on = /^\s*(features\.)?default_mode_request_user_input\s*=\s*true/m.test(t);
  if (ctx.CHECK) {
    ctx.ok('Codex 기본 모드 질문 설정 ' + (on ? '켜짐' : '꺼짐 (conductor-setup.js codex --choices 로 켬)') + ' — 실제 선택지 창은 세션에서 제공하는 질문 도구에 따라 달라집니다');
    return;
  }
  t = ctx.REMOVE ? ctx.tomlDel(t, 'features', 'default_mode_request_user_input') : ctx.tomlSet(t, 'features', 'default_mode_request_user_input', 'true');
  fs.mkdirSync(ctx.CODEX, { recursive: true }); ctx.writeConfig(ctx.CONFIG, t.replace(/^\n+/, ''));
  ctx.ok(ctx.REMOVE ? 'Codex 선택지 질문 창 끔' : 'Codex 선택지 질문 창 켬 (기본 모드에서 request_user_input) — Codex 를 다시 열면 적용. Codex 가 "개발 중 기능" 경고를 띄울 수 있음');
}

module.exports = { RULES_TEXT, codexSkill, skillBlock, codexHook, skills, hooks, rules, choices };
