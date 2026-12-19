#!/usr/bin/env node
// 키트 지휘자 세션(ak claude·ak codex·ak agy)에 필요한 것을 설치·점검한다.
// 키트 규칙·스킬은 ak 로 연 세션에만 실린다 (conductor-launch.js). 그냥 claude·codex·agy 로 열면 원래 동작 그대로.
//   conductor-setup.js claude [--check|--remove]   Claude Code: 키트 스킬 플러그인(~/.aigongbang/claude-plugin, ak claude 가 --plugin-dir 로 실음)
//   conductor-setup.js codex [--check|--remove]    Codex: 스킬(~/.codex/skills — config.toml 에서 꺼 두고 ak codex 가 그 세션만 켬),
//                                                  승인 훅(~/.codex/hooks.json), 안전 규칙(~/.codex/rules/agent-kit.rules), 역할 배정
//   conductor-setup.js <claude|codex|agy> --statusline [--remove]   해당 지휘자 상태줄 켜기·끄기 (ak <엔진> 세션만)
//   conductor-setup.js codex --choices [--remove]      기본 모드에서도 선택지 질문 창(request_user_input) 켜기 (Codex 개발 중 기능)
//   conductor-setup.js agy [--check|--remove]      Antigravity: 스킬 플러그인(~/.aigongbang/agy-plugin, ak agy 가 --add-dir 로 실음 → /ak:<스킬>),
//                                                  키트 에이전트(~/.gemini/config/agents/agent-kit.md — 규칙·도구 제한),
//                                                  승인 훅(~/.gemini/config/hooks.json), 권한 규칙(~/.gemini/antigravity-cli/settings.json), 역할 배정
//   conductor-setup.js copilot [--check|--remove]  GitHub Copilot: 세션 전용 플러그인(~/.aigongbang/copilot-plugin — 에이전트·/ak:* 스킬·승인/안전 훅), 역할 배정
//   conductor-setup.js legacy [--check]            1.23 까지 전역에 넣던 키트 규칙·스킬을 지운다 (~/.claude/CLAUDE.md 의 @~/.agent-kit 줄,
//                                                  ~/.claude/skills·~/.agents/skills 의 키트 스킬, ~/.codex/AGENTS.md·~/.gemini/GEMINI.md 의 키트 블록)
// 승인 훅·안전 규칙은 ak 없이 연 세션에도 남는다 (승인 잠금·금지 명령은 항상 켜 둔다).
// 스킬 원본: ~/.aigongbang/skills (설치 스크립트가 skills/ 를 복사해 둔 것)
'use strict';
const fs = require('fs');
const path = require('path');
const { createContext } = require('./conductor-setup-common');
const claude = require('./conductor-setup-claude');
const codex = require('./conductor-setup-codex');
const agy = require('./conductor-setup-agy');
const copilot = require('./conductor-setup-copilot');
const legacyMod = require('./conductor-setup-legacy');

function repairContext(ctx) {
  return {
    KIT: ctx.KIT,
    PLUGIN: ctx.PLUGIN,
    AGY_PLUGIN_WS: ctx.AGY_PLUGIN_WS,
    AGY_PLUGIN: ctx.AGY_PLUGIN,
    COPILOT_PLUGIN: ctx.COPILOT_PLUGIN,
    SKILLS_SRC: ctx.SKILLS_SRC,
    CLAUDE_HOME: ctx.CLAUDE_HOME,
    CONFIG: ctx.CONFIG,
    HOOKS: ctx.HOOKS,
    RULES: ctx.RULES,
    RULES_TEXT: codex.RULES_TEXT,
    SKILLS_DST: ctx.SKILLS_DST,
    MARK: ctx.MARK,
    AGY_HOOKS: ctx.AGY_HOOKS,
    AGY_HOOK_NAME: ctx.AGY_HOOK_NAME,
    AGY_HOOK_JS: ctx.AGY_HOOK_JS,
    AGY_AGENT: ctx.AGY_AGENT,
    HOOK_JS: ctx.HOOK_JS,
    COPILOT_APPROVE_JS: ctx.COPILOT_APPROVE_JS,
    COPILOT_GUARD_JS: ctx.COPILOT_GUARD_JS,
    skillBlock: codex.skillBlock,
    codexSkill: codex.codexSkill,
    pluginMeta: () => claude.pluginMeta(ctx),
    agyPluginMeta: () => agy.agyPluginMeta(ctx),
    copilotPluginMeta: () => copilot.copilotPluginMeta(ctx),
    pluginHooks: () => claude.pluginHooks(ctx),
    copilotHooks: () => copilot.copilotHooks(ctx),
    copilotAgentText: () => copilot.copilotAgentText(ctx),
    kitSkillNames: () => ctx.kitSkillNames(),
    codexHook: () => codex.codexHook(ctx),
    commandHook: ctx.commandHook,
    agyAgentText: () => agy.agyAgentText(ctx),
    backup: ctx.backup,
  };
}

function refresh(write) {
  // 등록한 엔진의 생성 파일만 갱신한다. 전역 설정과 PATH는 유지한다.
  const kit = path.dirname(__dirname);
  const home = require('os').homedir();
  if (kit === path.join(home, '.agent-kit')) require('./install-home').prepare(home, true);
  const ctx = createContext([], kit);
  ctx.updateWrite = write;
  try {
    if (fs.existsSync(ctx.PLUGIN)) claude.claudePlugin(ctx);
    if (fs.existsSync(ctx.AGY_PLUGIN_WS)) agy.agyPlugin(ctx);
    if (fs.existsSync(ctx.COPILOT_PLUGIN)) copilot.copilotPlugin(ctx);
    if (fs.existsSync(path.join(ctx.SKILLS_DST, '.agent-kit-files.json'))) codex.skills(ctx);
    if (ctx.problems) throw Error('엔진별 스킬 갱신 실패');
  } finally {
    ctx.updateWrite = undefined;
  }
}

function runCli(args) {
  const ctx = createContext(args);
  if (!['claude', 'codex', 'agy', 'copilot', 'legacy', 'repair'].includes(ctx.target)) {
    console.error(`지원하지 않는 대상: ${ctx.target} (claude, codex, agy, copilot, legacy)`);
    process.exit(2);
  }
  if (ctx.CHOICES && ctx.target !== 'codex') { console.error('--choices 는 codex 지휘자용입니다'); process.exit(2); }
  if (ctx.STATUSLINE && !['claude', 'codex', 'agy', 'copilot', 'legacy'].includes(ctx.target)) {
    console.error('--statusline 은 claude·codex·agy·copilot·legacy 용입니다');
    process.exit(2);
  }
  if (ctx.STATUSLINE && ctx.target !== 'legacy') { ctx.statusline(ctx.target); process.exit(ctx.problems ? 1 : 0); }
  if (ctx.CHOICES) { codex.choices(ctx); process.exit(ctx.problems ? 1 : 0); }

  if (ctx.target === 'repair') {
    if (args.length !== 2 || !['0', '1'].includes(args[1])) { console.error('사용법: ak doctor --fix [--dry-run]'); process.exit(2); }
    process.exitCode = require('./doctor-repair')(repairContext(ctx), args[1] === '1');
    return;
  }
  if (ctx.target === 'legacy') {
    if (!ctx.CHECK && !ctx.REMOVE) {
      legacyMod.migrateStatuslines(ctx);
      if (args.includes('--no-statusline')) for (const e of ['claude', 'codex', 'agy', 'copilot']) ctx.setStatusline(e, false);
      else if (args.includes('--statusline')) for (const e of ['claude', 'codex', 'agy', 'copilot']) ctx.setStatusline(e, true);
    }
    legacyMod.legacy(ctx);
  } else if (ctx.target === 'claude') {
    claude.claudePlugin(ctx);
    if (ctx.CHECK) ctx.statusline('claude');
  } else if (ctx.target === 'agy') {
    agy.agyPlugin(ctx);
    agy.agyAgent(ctx);
    agy.agyHooks(ctx);
    agy.agyPerms(ctx);
    ctx.team();
    if (ctx.CHECK) ctx.statusline('agy');
  } else if (ctx.target === 'copilot') {
    copilot.copilotPlugin(ctx);
    copilot.copilotStatusLine(ctx);
    ctx.team();
    if (ctx.CHECK) ctx.statusline('copilot');
  } else {
    codex.skills(ctx);
    codex.hooks(ctx);
    codex.rules(ctx);
    ctx.team();
    if (ctx.CHECK) { ctx.statusline('codex'); codex.choices(ctx); }
  }
  if (!ctx.REMOVE && ctx.target !== 'legacy') ctx.akOnPath();
  process.exitCode = ctx.problems ? 1 : 0;
}

if (require.main !== module) module.exports = refresh;
else runCli(process.argv.slice(2));
