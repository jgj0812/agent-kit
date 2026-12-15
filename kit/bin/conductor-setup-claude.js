'use strict';
// conductor-setup.js — Claude Code 지휘자 플러그인 설정 모듈
const fs = require('fs');
const path = require('path');

function pluginMeta(ctx) {
  return { name: 'ak', version: ctx.readVersion(), description: 'agent-kit 지휘자 스킬 (ak claude 로 연 세션에만 실림 — /ak:<스킬>)' };
}

function pluginHooks(ctx) {
  const sub = { hooks: [ctx.commandHook(path.join(ctx.KIT, 'bin', 'subagent-hook.js'))] };
  const appr = { matcher: '^(ak:|agent-kit:)?(approve|push|merge)$', hooks: [ctx.commandHook(path.join(ctx.KIT, 'bin', 'claude-approve-hook.js'))] };
  return { hooks: { SubagentStart: [sub], SubagentStop: [sub], UserPromptExpansion: [appr] } };
}

function claudePlugin(ctx) {   // Claude Code: 키트 스킬 플러그인 (ak claude 가 --plugin-dir 로 그 세션에만 싣는다. 스킬은 /spec 처럼 이름만으로 부름)
  const pj = path.join(ctx.PLUGIN, '.claude-plugin', 'plugin.json'), names = ctx.kitSkillNames();
  if (ctx.CHECK) {
    const v = ctx.readPluginVersion(pj);
    if (!v) ctx.bad(`키트 스킬 플러그인이 없음 (${ctx.PLUGIN}) — conductor-setup.js claude`);
    else if (v !== ctx.readVersion()) ctx.warn(`키트 스킬 플러그인(${v})이 이 키트 버전(${ctx.readVersion()})과 다름 — conductor-setup.js claude`);
    else if (!fs.existsSync(path.join(ctx.PLUGIN, 'hooks', 'hooks.json'))) ctx.warn('키트 스킬 플러그인에 서브에이전트 기록 훅이 없음 — conductor-setup.js claude');
    else if (!names?.length || names.some((n) => !fs.existsSync(path.join(ctx.PLUGIN, 'skills', n, 'SKILL.md')))) ctx.bad('키트 플러그인 스킬 누락 — ak doctor --fix');
    else ctx.ok(`키트 스킬 플러그인 (${ctx.PLUGIN}, 스킬 ${names.length}개)`);
    return;
  }
  if (ctx.REMOVE) { fs.rmSync(ctx.PLUGIN, { recursive: true, force: true }); ctx.ok('플러그인 지움: ' + ctx.PLUGIN); return; }
  if (!names?.length) throw Error('스킬 원본 누락: ' + ctx.SKILLS_SRC);
  const files = ctx.sync.skills(ctx.SKILLS_SRC, names, 'skills/');
  files.set('hooks/hooks.json', JSON.stringify(pluginHooks(ctx), null, 2) + '\n');
  files.set(ctx.relativeTo(ctx.PLUGIN, pj), JSON.stringify(pluginMeta(ctx), null, 2) + '\n');
  ctx.sync.sync(ctx.PLUGIN, files, undefined, ctx.updateWrite);
  ctx.ok(`키트 스킬 플러그인 ${names.length}개 스킬 + 서브에이전트 기록 훅 (${ctx.PLUGIN}) — ak claude 로 연 세션에만 실림`);
}

module.exports = { pluginMeta, pluginHooks, claudePlugin };
