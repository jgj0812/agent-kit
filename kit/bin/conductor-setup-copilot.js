'use strict';
// conductor-setup.js — GitHub Copilot 지휘자(세션 전용 플러그인·상태줄) 설정 모듈
const fs = require('fs');
const path = require('path');

function copilotPluginMeta(ctx) {
  return {
    name: 'ak',
    version: ctx.readVersion(),
    description: 'agent-kit 지휘자 플러그인 (ak copilot 로 연 세션에만 실림 — /ak:<스킬>)',
    agents: 'agents/',
    skills: 'skills/',
    hooks: 'hooks.json',
  };
}

function copilotHookEntry(script) {
  return { type: 'command', command: `node "${script.replace(/\\/g, '/')}"`, timeoutSec: 15 };
}

function copilotHooks(ctx) {
  return {
    version: 1,
    hooks: {
      userPromptSubmitted: [copilotHookEntry(ctx.COPILOT_APPROVE_JS)],
      preToolUse: [copilotHookEntry(ctx.COPILOT_GUARD_JS)],
    },
  };
}

function copilotAgentText(ctx) {
  const rd = (f) => {
    try { return fs.readFileSync(path.join(ctx.KIT, f), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim(); }
    catch (_) { return ''; }
  };
  const parts = ['# agent-kit 지휘자 세션', '이 세션은 `ak copilot` 으로 연 agent-kit 지휘자 세션이다. 아래 규칙을 따른다.', rd('WORKFLOW.md'), rd('LOCAL.md'), rd('CONDUCTOR-copilot.md')].filter(Boolean);
  return [
    '---',
    'description: agent-kit 지휘자 (ak copilot 로 시작). 키트 작업 규칙과 승인·안전 훅을 이 세션에만 싣는다.',
    'disable-model-invocation: true',
    'include-custom-instructions: true',
    '---',
    '',
    parts.join('\n\n'),
    '',
  ].join('\n');
}

function copilotPlugin(ctx) {
  const pj = path.join(ctx.COPILOT_PLUGIN, 'plugin.json');
  const ag = path.join(ctx.COPILOT_PLUGIN, 'agents', 'agent-kit.agent.md');
  const hk = path.join(ctx.COPILOT_PLUGIN, 'hooks.json');
  const names = ctx.kitSkillNames();
  if (ctx.CHECK) {
    const v = ctx.readPluginVersion(pj);
    if (!v) ctx.bad(`Copilot 키트 플러그인이 없음 (${ctx.COPILOT_PLUGIN}) — conductor-setup.js copilot`);
    else if (v !== ctx.readVersion()) ctx.warn(`Copilot 키트 플러그인(${v})이 이 키트 버전(${ctx.readVersion()})과 다름 — conductor-setup.js copilot`);
    else if (!fs.existsSync(ag)) ctx.bad(`Copilot 키트 에이전트 누락 (${ag}) — ak doctor --fix`);
    else if (!fs.existsSync(hk)) ctx.bad(`Copilot 키트 훅 누락 (${hk}) — ak doctor --fix`);
    else if (!names?.length || names.some((n) => !fs.existsSync(path.join(ctx.COPILOT_PLUGIN, 'skills', n, 'SKILL.md')))) ctx.bad('Copilot 키트 플러그인 스킬 누락 — ak doctor --fix');
    else ctx.ok(`Copilot 키트 플러그인 (${ctx.COPILOT_PLUGIN}, /ak:* 스킬 ${names.length}개 · 에이전트 · 승인/안전 훅)`);
    return;
  }
  if (ctx.REMOVE) { fs.rmSync(ctx.COPILOT_PLUGIN, { recursive: true, force: true }); ctx.ok('플러그인 지움: ' + ctx.COPILOT_PLUGIN); return; }
  if (!names?.length) throw Error('스킬 원본 누락: ' + ctx.SKILLS_SRC);
  const files = ctx.sync.skills(ctx.SKILLS_SRC, names, 'skills/');
  files.set(ctx.relativeTo(ctx.COPILOT_PLUGIN, ag), copilotAgentText(ctx));
  files.set(ctx.relativeTo(ctx.COPILOT_PLUGIN, hk), JSON.stringify(copilotHooks(ctx), null, 2) + '\n');
  files.set(ctx.relativeTo(ctx.COPILOT_PLUGIN, pj), JSON.stringify(copilotPluginMeta(ctx), null, 2) + '\n');
  ctx.sync.sync(ctx.COPILOT_PLUGIN, files, undefined, ctx.updateWrite);
  ctx.ok(`Copilot 키트 플러그인 ${names.length}개 스킬 + 에이전트 + 승인/안전 훅 (${ctx.COPILOT_PLUGIN}) — ak copilot 에서 /ak:<스킬> 자동완성`);
}

function copilotStatusLineCmd(ctx) {
  return `node "${path.join(ctx.KIT, 'bin', 'statusline.js').replace(/\\/g, '/')}" --engine copilot`;
}

function isKitCopilotStatusLine(sl) {
  const cmd = String((sl && sl.command) || '');
  return cmd.includes('statusline.js') && cmd.includes('--engine copilot');
}

function copilotStatusLine(ctx) {
  let j;
  try { j = ctx.readJson(ctx.COPILOT_SETTINGS); }
  catch (_) { ctx.bad(`${ctx.COPILOT_SETTINGS} 가 올바른 JSON 이 아님 — 직접 확인하세요`); return; }
  const cur = j.statusLine;
  const ours = isKitCopilotStatusLine(cur);
  if (ctx.CHECK) {
    if (ours) ctx.ok(`Copilot 상태줄 등록 (${ctx.COPILOT_SETTINGS} — ak copilot 세션에서만 출력)`);
    else if (cur) ctx.ok(`Copilot 상태줄: 사용자 커스텀 설정 유지 (${ctx.COPILOT_SETTINGS})`);
    else ctx.warn(`Copilot 상태줄 미등록 (${ctx.COPILOT_SETTINGS}) — node ~/.agent-kit/bin/conductor-setup.js copilot`);
    return;
  }
  if (ctx.REMOVE) {
    if (!ours) return;
    delete j.statusLine;
    if (Object.keys(j).length === 0) {
      ctx.backup(ctx.COPILOT_SETTINGS);
      fs.rmSync(ctx.COPILOT_SETTINGS, { force: true });
    } else {
      ctx.writeConfig(ctx.COPILOT_SETTINGS, JSON.stringify(j, null, 2) + '\n');
    }
    ctx.ok('Copilot 상태줄 지움');
    return;
  }
  if (cur && !ours) { ctx.warn(`Copilot 사용자 상태줄 설정이 이미 있어 건드리지 않음 (${ctx.COPILOT_SETTINGS})`); return; }
  j.statusLine = { type: 'command', command: copilotStatusLineCmd(ctx), refreshInterval: 30 };
  fs.mkdirSync(ctx.COPILOT_HOME, { recursive: true });
  ctx.writeConfig(ctx.COPILOT_SETTINGS, JSON.stringify(j, null, 2) + '\n');
  ctx.ok(`Copilot 상태줄 등록 (${ctx.COPILOT_SETTINGS} — ak copilot 세션에서만 출력, 일반 copilot 은 무출력)`);
}

module.exports = { copilotPluginMeta, copilotHooks, copilotAgentText, copilotPlugin, copilotStatusLine };
