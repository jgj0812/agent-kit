'use strict';
// 설치 도구의 원본을 사용한다. 엔진 실행, 권한 추가, 사용자 파일 삭제는 하지 않는다.
const fs = require('fs');
const { join, dirname, resolve } = require('path');
const json = value => JSON.stringify(value, null, 2) + '\n';
const object = x => x && typeof x === 'object' && !Array.isArray(x);
function read(file) {
  try { return fs.readFileSync(file, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
function parse(text, file) {
  if (text === null) return {};
  try {
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (object(data)) return data;
  } catch {}
  throw Error('JSON 형식을 확인하세요: ' + file);
}
function writablePath(file, root) {
  const norm = s => (process.platform === 'win32' ? s.toLowerCase() : s);
  const base = norm(resolve(root));
  for (let p = resolve(file); ; p = dirname(p)) {
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error('연결된 경로는 직접 확인하세요: ' + p);
    if (norm(p) === base) break;
    if (dirname(p) === p) throw Error('설정 폴더 밖 경로입니다: ' + file);
  }
}

module.exports = function repair(c, preview) {
  const plan = [], warnings = [], errors = [];
  const check = fn => { try { fn(); } catch (e) { errors.push(e.message); } };
  function change(root, file, before, after, label) {
    writablePath(file, root);
    if (typeof after !== 'string') throw Error('복구 원본이 없습니다: ' + file);
    plan.push({ root, file, before, after, label });
  }
  function missing(root, file, text, label) {
    if (read(file) === null) change(root, file, null, text, label);
  }
  const names = c.kitSkillNames() || [];
  const meta = c.pluginMeta();
  if (!names.length || meta.version === '?' || !meta.version) {
    console.error('✖ 키트 버전 또는 스킬 원본이 없습니다. 키트를 다시 설치하세요.');
    return 1;
  }
  for (const f of ['agents.conf', 'bin/usage-bar.js', 'bin/statusline.sh', 'bin/statusline.js', 'bin/codex-statusline.js', 'bin/statusline-toggle.js', 'bin/claude-approve-hook.js', 'bin/copilot-approve-hook.js', 'bin/copilot-guard-hook.js']) {
    if (!fs.existsSync(join(c.KIT, f))) warnings.push(f + ' 누락 — 키트를 다시 설치하세요.');
  }
  check(() => {
    const file = join(c.PLUGIN, '.claude-plugin', 'plugin.json');
    const prev = read(file);
    if (prev !== null) {
      const info = parse(prev, file);
      if (info.name !== meta.name || info.version !== meta.version) {
        warnings.push('Claude 플러그인 이름 또는 버전 불일치 — 재설치하세요: ' + file);
        return;
      }
    } else change(c.KIT, file, null, json(meta), 'Claude 플러그인 정보');
    const hooks = join(c.PLUGIN, 'hooks', 'hooks.json');
    if (!fs.existsSync(join(c.KIT, 'bin', 'subagent-hook.js'))) warnings.push('subagent-hook.js 누락 — 재설치하세요.');
    else if (!fs.existsSync(hooks)) missing(c.KIT, hooks, json(c.pluginHooks()), 'Claude 기록 훅');
    else if (json(parse(read(hooks), hooks)) !== json(c.pluginHooks())) warnings.push('Claude 기록 훅이 원본과 다릅니다: ' + hooks);
    for (const n of names) {
      const dest = join(c.PLUGIN, 'skills', n, 'SKILL.md');
      if (!fs.existsSync(dest)) missing(c.KIT, dest, read(join(c.SKILLS_SRC, n, 'SKILL.md')), 'Claude 스킬 ' + n);
    }
  });
  check(() => {
    const file = join(c.CLAUDE_HOME, 'CLAUDE.md');
    const prev = read(file);
    if (!prev) return;
    const next = prev.replace(/^# Agent Kit workflow[ \t]*\r?\n(?=@~\/\.agent-kit\/(?:WORKFLOW|LOCAL)\.md[ \t]*\r?$)/gm, '')
      .replace(/^@~\/\.agent-kit\/(?:WORKFLOW|LOCAL)\.md[ \t]*(?:\r?\n|$)/gm, '');
    if (next !== prev) change(c.CLAUDE_HOME, file, prev, next, '예전 키트 전역 참조 정리');
  });
  check(() => {
    const root = dirname(c.CONFIG);
    const original = read(c.CONFIG), config = original || '';
    const owned = names.filter(n => fs.existsSync(join(c.SKILLS_DST, n, c.MARK)));
    if (!owned.length && !/^# agent-kit:skills:start/m.test(config)) return;
    const allowed = names.filter(n => owned.includes(n) || !fs.existsSync(join(c.SKILLS_DST, n)));
    const block = c.skillBlock(allowed);
    const restoreBlock = !config.includes('agent-kit:skills:') && owned.length && !/\bskills\b|"""|'''/.test(config);
    if (restoreBlock) change(root, c.CONFIG, original, config + (config ? '\n' : '') + block, 'Codex 세션 전용 스킬 설정');
    const normalized = '\n' + config.replace(/\r\n/g, '\n') + '\n';
    const intact = normalized.includes('\n' + block) && !/"""|'''/.test(config) &&
      (config.match(/^# agent-kit:skills:/gm) || []).length === 2;
    if (!restoreBlock && !intact) {
      warnings.push('Codex 스킬 설정이 원본과 다릅니다. 사용자 설정을 확인하세요: ' + c.CONFIG);
      if (!owned.length) return;
    } else {
      for (const n of allowed) {
        const dir = join(c.SKILLS_DST, n);
        if (!owned.includes(n)) missing(root, join(dir, c.MARK), 'agent-kit ' + meta.version + '\n', 'Codex 스킬 표시 ' + n);
        else if (read(join(dir, c.MARK))?.trim() !== 'agent-kit ' + meta.version) {
          warnings.push('Codex 스킬 버전 불일치 — 재설치하세요: ' + n);
          continue;
        }
        missing(root, join(dir, 'SKILL.md'), c.codexSkill(read(join(c.SKILLS_SRC, n, 'SKILL.md')), n), 'Codex 스킬 ' + n);
      }
    }
    const rules = read(c.RULES);
    if (rules !== c.RULES_TEXT) warnings.push('Codex 권한 규칙은 자동 변경하지 않습니다. 확인 후 ak conductor-setup codex 실행: ' + c.RULES);
    const prev = read(c.HOOKS), data = parse(prev, c.HOOKS);
    if (data.hooks === undefined) data.hooks = {};
    if (!object(data.hooks)) throw Error('훅 형식 오류: ' + c.HOOKS);
    if (data.hooks.UserPromptSubmit === undefined) data.hooks.UserPromptSubmit = [];
    const groups = data.hooks.UserPromptSubmit;
    if (!Array.isArray(groups) || groups.some(g => !Array.isArray(g?.hooks))) throw Error('훅 형식 오류: ' + c.HOOKS);
    const found = groups.flatMap(g => g.hooks.filter(h => h?.command?.includes('codex-approve-hook.js'))
      .map(h => ({ ...h, disabled: g.enabled === false || h.enabled === false })));
    if (!fs.existsSync(c.HOOK_JS)) warnings.push('Codex 승인 훅 원본 누락 — 재설치하세요.');
    else if (!found.length) {
      groups.push(c.codexHook());
      change(root, c.HOOKS, prev, json(data), 'Codex 승인 훅');
    } else if (found.length !== 1 || found[0].command !== c.codexHook().hooks[0].command || found[0].disabled)
      warnings.push('Codex 승인 훅 설정을 확인하세요: ' + c.HOOKS);
  });
  check(() => {
    const root = dirname(c.AGY_HOOKS);
    const agent = read(c.AGY_AGENT), want = c.agyAgentText();
    const prev = read(c.AGY_HOOKS);
    if (agent === null && !prev?.includes('agy-approve-hook.js')) return;
    if (c.AGY_PLUGIN && c.agyPluginMeta) {
      const aMeta = c.agyPluginMeta();
      const pj = join(c.AGY_PLUGIN, 'plugin.json');
      const prevPj = read(pj);
      let pluginOk = true;
      if (prevPj !== null) {
        const info = parse(prevPj, pj);
        if (info.name !== aMeta.name || info.version !== aMeta.version) {
          warnings.push('agy 플러그인 이름 또는 버전 불일치 — 재설치하세요: ' + pj);
          pluginOk = false;
        }
      } else change(c.KIT, pj, null, json(aMeta), 'agy 플러그인 정보');
      if (pluginOk) {
        for (const n of names) {
          const dest = join(c.AGY_PLUGIN, 'skills', n, 'SKILL.md');
          if (!fs.existsSync(dest)) missing(c.KIT, dest, read(join(c.SKILLS_SRC, n, 'SKILL.md')), 'agy 스킬 ' + n);
        }
      }
    }
    const data = parse(prev, c.AGY_HOOKS);
    const entry = data[c.AGY_HOOK_NAME];
    const hook = c.commandHook(c.AGY_HOOK_JS);
    if (!want || (agent !== null && agent !== want)) warnings.push('agy 에이전트 설정을 확인하세요: ' + c.AGY_AGENT);
    else if (!fs.existsSync(c.AGY_HOOK_JS)) warnings.push('agy 승인 훅 원본 누락 — 재설치하세요.');
    else if (entry === undefined && agent === want) {
      data[c.AGY_HOOK_NAME] = { PreInvocation: [hook] };
      change(root, c.AGY_HOOKS, prev, json(data), 'agy 승인 훅');
    } else if (entry?.enabled === false || !entry?.PreInvocation?.some(h => h.command === hook.command))
      warnings.push('agy 승인 훅 설정을 확인하세요: ' + c.AGY_HOOKS);
    else missing(root, c.AGY_AGENT, want, 'agy 키트 에이전트');
  });
  check(() => {
    if (!c.COPILOT_PLUGIN || !fs.existsSync(c.COPILOT_PLUGIN)) return;
    const cMeta = c.copilotPluginMeta();
    const pj = join(c.COPILOT_PLUGIN, 'plugin.json');
    const prevPj = read(pj);
    let pluginOk = true;
    if (prevPj !== null) {
      const info = parse(prevPj, pj);
      if (info.name !== cMeta.name || info.version !== cMeta.version) {
        warnings.push('Copilot 플러그인 이름 또는 버전 불일치 — 재설치하세요: ' + pj);
        pluginOk = false;
      }
    } else change(c.KIT, pj, null, json(cMeta), 'Copilot 플러그인 정보');
    if (pluginOk) {
      const ag = join(c.COPILOT_PLUGIN, 'agents', 'agent-kit.agent.md');
      if (!fs.existsSync(ag)) missing(c.KIT, ag, c.copilotAgentText(), 'Copilot 키트 에이전트');
      const hk = join(c.COPILOT_PLUGIN, 'hooks.json');
      if (!fs.existsSync(hk)) missing(c.KIT, hk, json(c.copilotHooks()), 'Copilot 승인/안전 훅');
      else if (json(parse(read(hk), hk)) !== json(c.copilotHooks())) warnings.push('Copilot 훅 설정이 원본과 다릅니다: ' + hk);
      for (const n of names) {
        const dest = join(c.COPILOT_PLUGIN, 'skills', n, 'SKILL.md');
        if (!fs.existsSync(dest)) missing(c.KIT, dest, read(join(c.SKILLS_SRC, n, 'SKILL.md')), 'Copilot 스킬 ' + n);
      }
    }
  });

  console.log(preview ? '복구 미리보기 (파일 변경 없음)' : '키트 로컬 복구');
  let done = 0;
  for (const { root, file, before, after, label } of plan) {
    console.log('→ ' + label + (before === null ? ' (생성)' : ' (백업 후 변경)') + ' — ' + file);
    if (preview || errors.length) continue;
    check(() => {
      writablePath(file, root);
      if (read(file) !== before) throw Error('검사 중 파일이 바뀌었습니다: ' + file);
      fs.mkdirSync(dirname(file), { recursive: true });
      if (before !== null) console.log('  백업 ' + c.backup(file));
      fs.writeFileSync(file, after, { flag: before === null ? 'wx' : 'w' });
      if (read(file) !== after) throw Error('복구 후 재검사 실패: ' + file);
      done++;
    });
  }
  for (const msg of warnings) console.log('⚠ ' + msg);
  for (const msg of errors) console.error('✖ ' + msg);
  if (errors.length && !preview) console.error('복구를 중단했습니다. 오류를 확인한 뒤 다시 실행하세요.');
  console.log((preview ? '복구 예정 ' + plan.length : '복구·재검사 완료 ' + done) +
    '건, 직접 확인 ' + warnings.length + '건, 실패 ' + errors.length + '건');
  return errors.length ? 1 : warnings.length ? 10 : 0;
};
