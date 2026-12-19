'use strict';
// conductor-setup.js — Antigravity(agy) 지휘자(플러그인·에이전트·승인 훅·권한 규칙) 설정 모듈
const fs = require('fs');
const path = require('path');

// 명령 인자 자리: 셸 연결·치환 기호와 줄바꿈(\r \n)이 없는 문자열만 (agy-perms.js 와 같은 규칙)
const OLD_ARG = '[^;&|`$<>(){}]*';
const ARG = '[^;&|`$<>(){}\\r\\n]*';

// Claude 지휘자의 .claude/settings.json 허용·확인·금지 목록과 같은 것. agy 규칙은 명령 한 줄 전체와 맞춰 본다 (Go 정규식, 앞뒤 고정)
const AGY_PERMS = {
  allow: [
    `command(regex:ak(\\.cmd)?( ${ARG})?)`,                                                    // 키트 도구
    `command(regex:git (switch|merge|stash|worktree (add|list|prune)|branch (--list|-d))( ${ARG})?)`,   // 지휘자가 쓰는 git (status·add·commit 등은 agy-perms.js 의 기본 규칙)
    `command(regex:git worktree remove ${ARG})`,
  ],
  ask: [
    'command(regex:git push(\\s.*)?)',
    'command(regex:git branch -D(\\s.*)?)',
    'command(regex:git worktree remove (.*\\s)?--force(\\s.*)?)',
    'command(regex:git config(\\s.*)?)',
    'command(regex:git -c\\s.*)',
  ],
  deny: [
    'command(regex:git push (.*\\s)?(--force|-f|--force-with-lease)(\\s.*)?)',
    'command(regex:git reset (.*\\s)?--hard(\\s.*)?)',
    'command(regex:git clean(\\s.*)?)',
    'command(regex:git commit (--no-verify|-n)(\\s.*)?)',
    'command(regex:git commit .*\\s(--no-verify|-[a-zA-Z]*n)(\\s.*)?)',
    'command(regex:.*\\.agents[/\\\\]approvals.*)',                                            // 승인 토큰은 사용자 입력(/ak:approve·$approve)으로만
    'write_file(.agents/approvals)',                                                           // agy 권한 규칙은 write_file 이 쓰기·수정 모두 막음
    'command(regex:.*\\bak(\\.cmd)?\\s+(serve|attach)\\b.*)',                                             // ak serve 는 사용자가 직접 연다 (승인 잠금 보호)
    'command(regex:.*\\bserve-attach\\b.*)',
    'command(regex:.*\\bagb(\\.cmd)?(\\s.*)?)',                                                       // agb(AI공방)는 사용자가 직접 (하위 명령 가리지 않음)
    'command(regex:.*\\.agent-kit[/\\\\]+(bin|state)[/\\\\]+serve.*)',                       // ak serve 프로그램·열쇠(local.token). 프로젝트의 serve.js 등은 막지 않음
    'command(regex:.*\\.aigongbang[/\\\\]+(bin|state)[/\\\\]+serve.*)',                       // ak serve 프로그램·열쇠(local.token). 프로젝트의 serve.js 등은 막지 않음
    // GitHub 에 쓰는 gh 명령 (push·PR·머지는 사용자가 입력한 /push·/merge 뒤 ak github 이, 읽기는 ak github gather)
    'command(regex:gh api(\\s.*)?)',
    'command(regex:gh pr (create|merge|close|reopen|edit|comment|review|ready)(\\s.*)?)',
    'command(regex:gh issue (create|close|reopen|edit|comment|delete|transfer)(\\s.*)?)',
    'command(regex:gh (release|repo|workflow|secret|variable|label|gist)(\\s.*)?)',
    'command(regex:gh run (rerun|cancel|delete)(\\s.*)?)',
  ],
};
const AGY_KIT_RULE = `command(regex:git (status|diff|log|show|add|commit|rev-parse|ls-files|branch --show-current)( ${ARG})?)`;   // agy-perms.js KIT_RULES 와 같음
const AGY_OLD_RULES = [
  ...AGY_PERMS.allow.map((r) => r.replace(ARG, OLD_ARG)),
  AGY_KIT_RULE.replace(ARG, OLD_ARG),
  'command(regex:git commit .*\\s--no-verify(\\s.*)?)',
];

// 키트 에이전트: ak agy 가 --agent agent-kit 로 고른다. 규칙(WORKFLOW·LOCAL·CONDUCTOR-agy)과 도구 제한을 이 에이전트에만 싣는다.
// 스킬은 ak agy 가 --add-dir ~/.aigongbang/agy-plugin 으로 실어 /ak:<스킬> 슬래시 자동완성을 제공한다.
// tools 를 빼면 기본 도구(명령 실행·파일 수정·질문)가 빠지므로 직접 적는다. 없는 도구 이름이 있으면 agy 가 시작하지 못한다.
// 하위 에이전트·swarm·run_workflow 는 넣지 않는다 (위임은 ak delegate 로). MCP 도구(context7 등)는 따로 적지 않아도 붙는다.
const AGY_TOOLS = ['read_file', 'run_command', 'manage_task', 'update_steps', 'send_message', 'write_file', 'edit_file', 'search_web', 'ask_question'];
const AGY_RULE_FILES = ['WORKFLOW.md', 'LOCAL.md', 'CONDUCTOR-agy.md'];
const AGY_PLUGIN_TOOLS = [
  'agy-query.js', 'stats.js', 'review-stats.js', 'implementation.js', 'workflow.js',
  'project-config.js', 'parallel.js', 'checkpoint.js', 'evidence.js', 'steps.js',
  'design-check.js', 'project-tools.js', 'feature-state.js', 'playbook.js', 'role-meta.js',
];

function agyPluginMeta(ctx) {
  return { name: 'ak', version: ctx.readVersion(), description: 'AI공방 지휘자 스킬 (ak agy 로 연 세션에만 실림 — /ak:<스킬>)' };
}

function agyCrossDrive(ctx) {
  return path.isAbsolute(path.relative(path.dirname(ctx.AGY_AGENT), ctx.KIT));
}

function agyPluginRuleText(ctx, file) {
  const txt = fs.readFileSync(path.join(ctx.KIT, file), 'utf8').replace(/^\uFEFF/, '');
  return /^---\r?\n/.test(txt) ? txt : `---\ntrigger: always_on\n---\n\n${txt}`;
}

function agyPlugin(ctx) {
  const pj = path.join(ctx.AGY_PLUGIN, 'plugin.json'), names = ctx.kitSkillNames();
  const cross = agyCrossDrive(ctx);
  if (ctx.CHECK) {
    const v = ctx.readPluginVersion(pj);
    if (!v) ctx.bad(`agy 키트 스킬 플러그인이 없음 (${ctx.AGY_PLUGIN}) — conductor-setup.js agy`);
    else if (v !== ctx.readVersion()) ctx.warn(`agy 키트 스킬 플러그인(${v})이 이 키트 버전(${ctx.readVersion()})과 다름 — conductor-setup.js agy`);
    else if (!names?.length || names.some((n) => !fs.existsSync(path.join(ctx.AGY_PLUGIN, 'skills', n, 'SKILL.md')))) ctx.bad('agy 키트 플러그인 스킬 누락 — ak doctor --fix');
    else if (cross && !fs.existsSync(path.join(ctx.AGY_PLUGIN, 'rules', 'WORKFLOW.md'))) ctx.bad('agy 플러그인 규칙 파일 누락(다른 드라이브 폴백) — conductor-setup.js agy');
    else ctx.ok(`agy 키트 스킬 플러그인 (${ctx.AGY_PLUGIN}, /ak:* 스킬 ${names.length}개${cross ? ', 규칙 포함' : ''})`);
    return;
  }
  if (ctx.REMOVE) { fs.rmSync(ctx.AGY_PLUGIN_WS, { recursive: true, force: true }); ctx.ok('플러그인 지움: ' + ctx.AGY_PLUGIN_WS); return; }
  if (!names?.length) throw Error('스킬 원본 누락: ' + ctx.SKILLS_SRC);
  const files = ctx.sync.skills(ctx.SKILLS_SRC, names, '.agents/plugins/ak/skills/');
  for (const file of AGY_PLUGIN_TOOLS) files.set('tools/' + file, fs.readFileSync(path.join(ctx.KIT, 'bin', file)));
  for (const topic of require('./design-check').topics) {
    const guide = 'reference/design/' + topic + '.md';
    files.set(guide, fs.readFileSync(path.join(ctx.KIT, guide)));
  }
  // feature-state.js 가 단계 번호를 내장 플레이북에서 읽는다 (playbook.js → ../reference/playbooks)
  const pbDir = path.join(ctx.KIT, 'reference', 'playbooks');
  for (const name of fs.existsSync(pbDir) ? fs.readdirSync(pbDir) : []) {
    const pb = 'reference/playbooks/' + name + '/playbook.json';
    if (fs.existsSync(path.join(ctx.KIT, pb))) files.set(pb, fs.readFileSync(path.join(ctx.KIT, pb)));
  }
  if (cross) {
    for (const f of AGY_RULE_FILES) {
      if (fs.existsSync(path.join(ctx.KIT, f))) files.set('.agents/plugins/ak/rules/' + f, agyPluginRuleText(ctx, f));
    }
  }
  files.set(ctx.relativeTo(ctx.AGY_PLUGIN_WS, pj), JSON.stringify(agyPluginMeta(ctx), null, 2) + '\n');
  ctx.sync.sync(ctx.AGY_PLUGIN_WS, files, undefined, ctx.updateWrite);
  ctx.ok(`agy 키트 스킬 플러그인 ${names.length}개 스킬${cross ? ' + 규칙(다른 드라이브 폴백)' : ''} (${ctx.AGY_PLUGIN}) — ak agy 에서 /ak:<스킬> 자동완성`);
}

function agyAgentText(ctx) {
  // agy 는 에이전트 파일 기준 상대 경로만 읽는다 (절대 경로는 무시됨 — agy 1.5.28 에서 확인)
  const rel = (p) => path.relative(path.dirname(ctx.AGY_AGENT), p).replace(/\\/g, '/');
  if (agyCrossDrive(ctx)) {
    return ['---', 'name: agent-kit', 'description: AI공방 지휘자 (ak agy 로 시작). 키트 도구 제한을 싣는다 (규칙·스킬은 ak 플러그인이 싣는다).',
      `tools: [${AGY_TOOLS.join(', ')}]`, '---',
      '이 세션은 `ak agy` 로 연 AI공방 지휘자 세션이다. ak 플러그인의 규칙(WORKFLOW.md·CONDUCTOR-agy.md)을 따른다.', ''].join('\n');
  }
  const rules = AGY_RULE_FILES.filter((f) => fs.existsSync(path.join(ctx.KIT, f)));
  return ['---', 'name: agent-kit', 'description: AI공방 지휘자 (ak agy 로 시작). 키트 작업 규칙과 도구 제한을 싣는다.',
    `tools: [${AGY_TOOLS.join(', ')}]`, 'rules:', ...rules.map((f) => `  - ${rel(path.join(ctx.KIT, f))}`), '---',
    '이 세션은 `ak agy` 로 연 AI공방 지휘자 세션이다. rules 의 키트 작업 규칙(WORKFLOW.md)과 CONDUCTOR-agy.md 를 따른다.', ''].join('\n');
}

function agyAgent(ctx) {
  let cur = null; try { cur = fs.readFileSync(ctx.AGY_AGENT, 'utf8'); } catch (_) {}
  const want = agyAgentText(ctx);
  if (ctx.CHECK) {
    if (!cur) ctx.bad(`키트 에이전트 없음 (${ctx.AGY_AGENT}) — conductor-setup.js agy`);
    else if (want && cur !== want) ctx.warn('키트 에이전트가 이 키트 버전과 다름 — conductor-setup.js agy');
    else ctx.ok(`키트 에이전트 (${ctx.AGY_AGENT}) — ak agy 가 --agent agent-kit 로 고름`);
    return;
  }
  if (ctx.REMOVE) { if (cur !== null) { fs.rmSync(ctx.AGY_AGENT, { force: true }); ctx.ok('키트 에이전트 지움'); } return; }
  if (!want) { ctx.bad(`키트 폴더(${ctx.KIT})가 ${path.dirname(ctx.AGY_AGENT)} 와 다른 드라이브에 있어 agy 가 규칙·스킬을 읽지 못함 (agy 는 상대 경로만 읽음)`); return; }
  fs.mkdirSync(path.dirname(ctx.AGY_AGENT), { recursive: true }); fs.writeFileSync(ctx.AGY_AGENT, want);
  ctx.ok(`키트 에이전트 (${ctx.AGY_AGENT}) — 규칙·스킬은 ak agy 로 연 세션에만 실림`);
}

function agyHooks(ctx) {
  let j; try { j = ctx.readJson(ctx.AGY_HOOKS); } catch (_) { ctx.bad(`${ctx.AGY_HOOKS} 가 올바른 JSON 이 아님 — 직접 확인하세요`); return; }
  const h = j[ctx.AGY_HOOK_NAME];
  const has = !!(h && h.enabled !== false && (h.PreInvocation || []).some((x) => String(x.command || '').includes('agy-approve-hook.js')));
  if (ctx.CHECK) { has ? ctx.ok(`Antigravity 승인 훅 (PreInvocation, ${ctx.AGY_HOOKS})`) : ctx.bad('Antigravity 승인 훅 없음'); return; }
  if (ctx.REMOVE) { if (!h) return; delete j[ctx.AGY_HOOK_NAME]; }
  else j[ctx.AGY_HOOK_NAME] = { PreInvocation: [ctx.commandHook(ctx.AGY_HOOK_JS)] };
  fs.mkdirSync(ctx.AGY_CONFIG, { recursive: true });
  ctx.writeConfig(ctx.AGY_HOOKS, JSON.stringify(j, null, 2) + '\n');
  ctx.ok(ctx.REMOVE ? 'Antigravity 승인 훅 지움' : `Antigravity 승인 훅 등록 (${ctx.AGY_HOOKS}) — agy 를 다시 열면 적용`);
}

function agyPerms(ctx) {
  let j; try { j = ctx.readJson(ctx.AGY_SETTINGS); } catch (_) { ctx.bad(`${ctx.AGY_SETTINGS} 가 올바른 JSON 이 아님 — 직접 확인하세요`); return; }
  const p = j.permissions = j.permissions || {};
  const want = { allow: [...AGY_PERMS.allow, AGY_KIT_RULE], ask: AGY_PERMS.ask, deny: AGY_PERMS.deny };
  const missing = [];
  for (const k of Object.keys(want)) for (const r of want[k]) if (!(p[k] || []).includes(r)) missing.push(`${k}:${r}`);
  if (ctx.CHECK) {
    if (!missing.length) ctx.ok(`Antigravity 권한 규칙 (${ctx.AGY_SETTINGS})`);
    else if (missing.some((m) => m.startsWith('deny:'))) ctx.bad(`Antigravity 금지 규칙 빠짐 ${missing.filter((m) => m.startsWith('deny:')).length}개 (승인 토큰 보호·강제 push 등) — conductor-setup.js agy`);
    else ctx.warn(`Antigravity 권한 규칙 ${missing.length}개 빠짐 — conductor-setup.js agy`);
    return;
  }
  let changed = 0;
  for (const k of Object.keys(AGY_PERMS)) {   // 지울 때 git 기본 규칙(AGY_KIT_RULE)은 남긴다 (작업자 agy 도 씀)
    const cur = p[k] || [];
    if (ctx.REMOVE) {
      const drop = new Set([...AGY_PERMS[k], ...AGY_OLD_RULES.filter((r) => r !== AGY_KIT_RULE.replace(ARG, OLD_ARG))]);
      const rest = cur.filter((r) => !drop.has(r)); changed += cur.length - rest.length; p[k] = rest;
    } else {
      const cleaned = cur.filter((r) => !AGY_OLD_RULES.includes(r));
      const removed = cur.length - cleaned.length;
      const add = want[k].filter((r) => !cleaned.includes(r));
      changed += removed + add.length; p[k] = [...cleaned, ...add];
    }
  }
  if (!changed) { ctx.ok(ctx.REMOVE ? 'Antigravity 권한 규칙: 지울 것 없음' : `Antigravity 권한 규칙: 이미 있음 (${ctx.AGY_SETTINGS})`); return; }
  fs.mkdirSync(path.dirname(ctx.AGY_SETTINGS), { recursive: true });
  ctx.writeConfig(ctx.AGY_SETTINGS, JSON.stringify(j, null, 2) + '\n');
  ctx.ok(ctx.REMOVE ? `Antigravity 권한 규칙 ${changed}개 지움` : `Antigravity 권한 규칙 ${changed}개 추가 (허용: ak·git, 확인: push 등, 금지: 강제 push·승인 토큰 쓰기) — ${ctx.AGY_SETTINGS}`);
}

module.exports = { AGY_PERMS, agyPluginMeta, agyAgentText, agyPlugin, agyAgent, agyHooks, agyPerms };
