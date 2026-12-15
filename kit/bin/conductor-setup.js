#!/usr/bin/env node
// 키트 지휘자 세션(ak claude·ak codex·ak agy)에 필요한 것을 설치·점검한다.
// 키트 규칙·스킬은 ak 로 연 세션에만 실린다 (conductor-launch.js). 그냥 claude·codex·agy 로 열면 원래 동작 그대로.
//   conductor-setup.js claude [--check|--remove]   Claude Code: 키트 스킬 플러그인(~/.agent-kit/claude-plugin, ak claude 가 --plugin-dir 로 실음)
//   conductor-setup.js codex [--check|--remove]    Codex: 스킬(~/.codex/skills — config.toml 에서 꺼 두고 ak codex 가 그 세션만 켬),
//                                                  승인 훅(~/.codex/hooks.json), 안전 규칙(~/.codex/rules/agent-kit.rules), 역할 배정
//   conductor-setup.js <claude|codex|agy> --statusline [--remove]   해당 지휘자 상태줄 켜기·끄기 (ak <엔진> 세션만)
//   conductor-setup.js codex --choices [--remove]      기본 모드에서도 선택지 질문 창(request_user_input) 켜기 (Codex 개발 중 기능)
//   conductor-setup.js agy [--check|--remove]      Antigravity: 스킬 플러그인(~/.agent-kit/agy-plugin, ak agy 가 --add-dir 로 실음 → /ak:<스킬>),
//                                                  키트 에이전트(~/.gemini/config/agents/agent-kit.md — 규칙·도구 제한),
//                                                  승인 훅(~/.gemini/config/hooks.json), 권한 규칙(~/.gemini/antigravity-cli/settings.json), 역할 배정
//   conductor-setup.js copilot [--check|--remove]  GitHub Copilot: 세션 전용 플러그인(~/.agent-kit/copilot-plugin — 에이전트·/ak:* 스킬·승인/안전 훅), 역할 배정
//   conductor-setup.js legacy [--check]            1.23 까지 전역에 넣던 키트 규칙·스킬을 지운다 (~/.claude/CLAUDE.md 의 @~/.agent-kit 줄,
//                                                  ~/.claude/skills·~/.agents/skills 의 키트 스킬, ~/.codex/AGENTS.md·~/.gemini/GEMINI.md 의 키트 블록)
// 승인 훅·안전 규칙은 ak 없이 연 세션에도 남는다 (승인 잠금·금지 명령은 항상 켜 둔다).
// 스킬 원본: ~/.agent-kit/skills (설치 스크립트가 claude/skills 를 복사해 둔 것)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit');
const CODEX = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const CLAUDE_HOME = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const SKILLS_DST = path.join(CODEX, 'skills');                          // Codex 전용 스킬 폴더 (agy 는 읽지 않음)
const LEGACY_SKILLS = path.join(os.homedir(), '.agents', 'skills');     // 1.23 까지: Codex·agy 가 함께 읽는 폴더
const SKILLS_SRC = path.join(KIT, 'skills');
const PLUGIN = path.join(KIT, 'claude-plugin');
const AGY_PLUGIN_WS = path.join(KIT, 'agy-plugin');
const AGY_PLUGIN = path.join(AGY_PLUGIN_WS, '.agents', 'plugins', 'ak');
const COPILOT_HOME = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot');
const COPILOT_SETTINGS = path.join(COPILOT_HOME, 'settings.json');
const COPILOT_PLUGIN = path.join(KIT, 'copilot-plugin');
const COPILOT_APPROVE_JS = path.join(KIT, 'bin', 'copilot-approve-hook.js');
const COPILOT_GUARD_JS = path.join(KIT, 'bin', 'copilot-guard-hook.js');
const HOOKS = path.join(CODEX, 'hooks.json');
const RULES = path.join(CODEX, 'rules', 'agent-kit.rules');
const MARK = '.agent-kit-skill';   // 키트가 설치한 스킬 폴더 표시 (사용자 스킬은 건드리지 않는다)
const HOOK_JS = path.join(KIT, 'bin', 'codex-approve-hook.js');
const args = require.main === module ? process.argv.slice(2) : [];
const target = args.find((a) => !a.startsWith('--')) || 'codex';
const CHECK = args.includes('--check'), REMOVE = args.includes('--remove'), STATUSLINE = args.includes('--statusline'), CHOICES = args.includes('--choices');
const CONFIG = path.join(CODEX, 'config.toml');
if (!['claude', 'codex', 'agy', 'copilot', 'legacy', 'repair'].includes(target)) { console.error(`지원하지 않는 대상: ${target} (claude, codex, agy, copilot, legacy)`); process.exit(2); }
const LABEL = { claude: 'Claude Code', codex: 'Codex', agy: 'Antigravity', copilot: 'Copilot', legacy: '' }[target];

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

const ok = (m) => console.log(`✔ ${m}`), warn = (m) => console.log(`⚠ ${m}`);
let problems = 0;
const bad = (m) => { problems++; console.log(`✖ ${m}`); };

function codexSkill(t, name) {
  const withPrefix = (body) => {
    if (!name) return body;
    return body.replace(/^(---\r?\n[\s\S]*?^name:[ \t]*)([^\r\n]+)/m, `$1"ak:${name}"`);
  };
  const s = withPrefix(t);
  const m = s.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
  return m ? s.slice(0, m[0].length) + NOTE + s.slice(m[0].length) : NOTE + s;
}
const sync = require('./skill-sync');
let updateWrite;
function kitSkillNames() {
  if (!fs.existsSync(SKILLS_SRC)) return null;
  const inventory = path.join(SKILLS_SRC, '.agent-kit-files.json');
  if (!REMOVE && fs.existsSync(inventory)) {
    const expected = Object.keys(JSON.parse(fs.readFileSync(inventory, 'utf8')));
    for (const rel of expected) {
      if (!fs.existsSync(path.join(SKILLS_SRC, rel))) {
        bad('스킬 원본 누락 — 키트를 다시 설치하세요: ' + rel);
        return null;
      }
    }
  }
  return fs.readdirSync(SKILLS_SRC, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(SKILLS_SRC, e.name, 'SKILL.md'))).map((e) => e.name).sort();
}
function skills() {   // Codex: ~/.codex/skills 에 키트 스킬 (같은 이름의 사용자 스킬은 건드리지 않음)
  const names = kitSkillNames();
  if (!names) { bad(`스킬 원본이 없음: ${SKILLS_SRC} (키트를 다시 설치하세요)`); return; }
  if (!names.length && !REMOVE) throw Error('빈 스킬 원본: ' + SKILLS_SRC);
  let done = 0; const skipped = [], owned = [];
  for (const n of names) {
    const d = path.join(SKILLS_DST, n);
    const ours = !fs.existsSync(d) || fs.existsSync(path.join(d, MARK));
    if (updateWrite && !fs.existsSync(d)) throw Error('새 Codex 스킬 등록을 위해 릴리스 ZIP으로 재설치하세요.');
    if (CHECK) { if (!fs.existsSync(path.join(d, 'SKILL.md'))) skipped.push(n); else if (!ours) skipped.push(n + '(사용자 것)'); continue; }
    if (REMOVE) { if (ours && fs.existsSync(d)) { fs.rmSync(d, { recursive: true, force: true }); done++; } continue; }
    if (!ours) { skipped.push(n); continue; }
    owned.push(n); done++;
  }
  if (!CHECK && !REMOVE) {
    const files = sync.skills(SKILLS_SRC, owned, '', codexSkill);
    for (const n of owned) files.set(n + '/' + MARK, 'agent-kit ' + readVersion() + '\n');
    sync.sync(SKILLS_DST, files, MARK, updateWrite);
  }
  if (CHECK) {
    const mine = skipped.filter((x) => x.endsWith('(사용자 것)')), miss = skipped.filter((x) => !x.endsWith('(사용자 것)'));
    if (miss.length) bad(`Codex 용 키트 스킬 빠짐: ${miss.join(', ')} — conductor-setup.js codex`); else ok(`Codex 용 키트 스킬 ${names.length - mine.length}개 (${SKILLS_DST})`);
    if (mine.length) warn(`같은 이름의 사용자 스킬이 있어 키트 스킬 대신 쓰임: ${mine.join(', ')}`);
    const stale = names.find((n) => { try { return !fs.readFileSync(path.join(SKILLS_DST, n, MARK), 'utf8').includes(`agent-kit ${readVersion()}`); } catch (_) { return false; } });
    if (stale) warn('Codex 용 키트 스킬이 이 키트 버전보다 오래됨 — conductor-setup.js codex');
  } else if (REMOVE) ok(`Codex 용 키트 스킬 ${done}개 지움`);
  else { ok(`Codex 용 키트 스킬 ${done}개 설치 (${SKILLS_DST})`); if (skipped.length) warn(`같은 이름의 사용자 스킬이 있어 건너뜀: ${skipped.join(', ')}`); }
  if (updateWrite) return;
  const userOwned = names.filter((n) => fs.existsSync(path.join(SKILLS_DST, n)) && !fs.existsSync(path.join(SKILLS_DST, n, MARK)));   // 같은 이름의 사용자 스킬: 끄지 않는다
  codexSkillToggle(names.filter((n) => !userOwned.includes(n)));
}
// Codex 는 스킬 폴더를 늘 읽는다 → config.toml 에서 키트 스킬을 꺼 두고, ak codex 가 -c skills.config=[...enabled=true] 로 그 세션만 켠다
const SK_START = '# agent-kit:skills:start — 키트 스킬은 ak codex 로 연 세션에서만 켠다 (conductor-setup.js codex 가 씀, 직접 고치지 마세요)';
const SK_END = '# agent-kit:skills:end';
function codexSkillToggle(names) {
  let t = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'utf8').replace(/^\uFEFF/, '') : '';
  const re = /\n*# agent-kit:skills:start[^\n]*\n[\s\S]*?# agent-kit:skills:end[^\n]*\n?/;
  const block = skillBlock(names);
  if (CHECK) {
    const m = t.match(re);
    if (!m) bad(`Codex 설정(${CONFIG})에 키트 스킬 끄기 블록이 없음 — 그냥 codex 로 연 세션에도 키트 스킬이 보임. conductor-setup.js codex`);
    else if (m[0].trim() !== block.trim()) warn('Codex 설정의 키트 스킬 끄기 블록이 이 키트 버전과 다름 — conductor-setup.js codex');
    else ok('Codex 키트 스킬: 그냥 codex 에서는 꺼짐, ak codex 에서만 켜짐');
    return;
  }
  if (REMOVE && !re.test(t)) return;

  t = t.replace(re, '\n');
  if (!REMOVE && names.length) t = t.replace(/\s*$/, '') + '\n\n' + block;   // 맨 끝에 (표 머리로 시작하는 블록이라 앞 표를 건드리지 않음)
  fs.mkdirSync(CODEX, { recursive: true }); writeConfig(CONFIG, t.replace(/^\n+/, '').replace(/\n{3,}/g, '\n\n'));
  ok(REMOVE ? 'Codex 설정에서 키트 스킬 끄기 블록 지움' : `Codex 설정(${CONFIG})에서 키트 스킬 ${names.length}개를 꺼 둠 — ak codex 로 연 세션에서만 켜짐`);
}
function pluginMeta() {
  return { name: 'ak', version: readVersion(), description: 'agent-kit 지휘자 스킬 (ak claude 로 연 세션에만 실림 — /ak:<스킬>)' };
}
function agyPluginMeta() {
  return { name: 'ak', version: readVersion(), description: 'agent-kit 지휘자 스킬 (ak agy 로 연 세션에만 실림 — /ak:<스킬>)' };
}
function copilotPluginMeta() {
  return {
    name: 'ak',
    version: readVersion(),
    description: 'agent-kit 지휘자 플러그인 (ak copilot 로 연 세션에만 실림 — /ak:<스킬>)',
    agents: 'agents/',
    skills: 'skills/',
    hooks: 'hooks.json',
  };
}
function copilotHookEntry(script) {
  return { type: 'command', command: `node "${script.replace(/\\/g, '/')}"`, timeoutSec: 15 };
}
function copilotHooks() {
  return {
    version: 1,
    hooks: {
      userPromptSubmitted: [copilotHookEntry(COPILOT_APPROVE_JS)],
      preToolUse: [copilotHookEntry(COPILOT_GUARD_JS)],
    },
  };
}
function copilotAgentText() {
  const rd = (f) => { try { return fs.readFileSync(path.join(KIT, f), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim(); } catch (_) { return ''; } };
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
function copilotPlugin() {
  const pj = path.join(COPILOT_PLUGIN, 'plugin.json');
  const ag = path.join(COPILOT_PLUGIN, 'agents', 'agent-kit.agent.md');
  const hk = path.join(COPILOT_PLUGIN, 'hooks.json');
  const names = kitSkillNames();
  if (CHECK) {
    let v = null; try { v = JSON.parse(fs.readFileSync(pj, 'utf8')).version; } catch (_) {}
    if (!v) bad(`Copilot 키트 플러그인이 없음 (${COPILOT_PLUGIN}) — conductor-setup.js copilot`);
    else if (v !== readVersion()) warn(`Copilot 키트 플러그인(${v})이 이 키트 버전(${readVersion()})과 다름 — conductor-setup.js copilot`);
    else if (!fs.existsSync(ag)) bad(`Copilot 키트 에이전트 누락 (${ag}) — ak doctor --fix`);
    else if (!fs.existsSync(hk)) bad(`Copilot 키트 훅 누락 (${hk}) — ak doctor --fix`);
    else if (!names?.length || names.some((n) => !fs.existsSync(path.join(COPILOT_PLUGIN, 'skills', n, 'SKILL.md')))) bad('Copilot 키트 플러그인 스킬 누락 — ak doctor --fix');
    else ok(`Copilot 키트 플러그인 (${COPILOT_PLUGIN}, /ak:* 스킬 ${names.length}개 · 에이전트 · 승인/안전 훅)`);
    return;
  }
  if (REMOVE) { fs.rmSync(COPILOT_PLUGIN, { recursive: true, force: true }); ok('플러그인 지움: ' + COPILOT_PLUGIN); return; }
  if (!names?.length) throw Error('스킬 원본 누락: ' + SKILLS_SRC);
  const relative = f => path.relative(COPILOT_PLUGIN, f).split(path.sep).join('/');
  const files = sync.skills(SKILLS_SRC, names, 'skills/');
  files.set(relative(ag), copilotAgentText());
  files.set(relative(hk), JSON.stringify(copilotHooks(), null, 2) + '\n');
  files.set(relative(pj), JSON.stringify(copilotPluginMeta(), null, 2) + '\n');
  sync.sync(COPILOT_PLUGIN, files, undefined, updateWrite);
  ok(`Copilot 키트 플러그인 ${names.length}개 스킬 + 에이전트 + 승인/안전 훅 (${COPILOT_PLUGIN}) — ak copilot 에서 /ak:<스킬> 자동완성`);
}
function copilotStatusLineCmd() {
  return `node "${path.join(KIT, 'bin', 'statusline.js').replace(/\\/g, '/')}" --engine copilot`;
}
function isKitCopilotStatusLine(sl) {
  const cmd = String((sl && sl.command) || '');
  return cmd.includes('statusline.js') && cmd.includes('--engine copilot');
}
function copilotStatusLine() {
  let j;
  try { j = readJson(COPILOT_SETTINGS); } catch (e) { bad(`${COPILOT_SETTINGS} 가 올바른 JSON 이 아님 — 직접 확인하세요`); return; }
  const cur = j.statusLine;
  const ours = isKitCopilotStatusLine(cur);
  if (CHECK) {
    if (ours) ok(`Copilot 상태줄 등록 (${COPILOT_SETTINGS} — ak copilot 세션에서만 출력)`);
    else if (cur) ok(`Copilot 상태줄: 사용자 커스텀 설정 유지 (${COPILOT_SETTINGS})`);
    else warn(`Copilot 상태줄 미등록 (${COPILOT_SETTINGS}) — node ~/.agent-kit/bin/conductor-setup.js copilot`);
    return;
  }
  if (REMOVE) {
    if (!ours) return;
    delete j.statusLine;
    if (Object.keys(j).length === 0) {
      backup(COPILOT_SETTINGS);
      fs.rmSync(COPILOT_SETTINGS, { force: true });
    } else {
      writeConfig(COPILOT_SETTINGS, JSON.stringify(j, null, 2) + '\n');
    }
    ok('Copilot 상태줄 지움');
    return;
  }
  if (cur && !ours) { warn(`Copilot 사용자 상태줄 설정이 이미 있어 건드리지 않음 (${COPILOT_SETTINGS})`); return; }
  j.statusLine = { type: 'command', command: copilotStatusLineCmd(), refreshInterval: 30 };
  fs.mkdirSync(COPILOT_HOME, { recursive: true });
  writeConfig(COPILOT_SETTINGS, JSON.stringify(j, null, 2) + '\n');
  ok(`Copilot 상태줄 등록 (${COPILOT_SETTINGS} — ak copilot 세션에서만 출력, 일반 copilot 은 무출력)`);
}
function commandHook(script) {
  return { type: 'command', command: `node "${script.replace(/\\/g, '/')}"`, timeout: 10 };
}
function pluginHooks() {
  const sub = { hooks: [commandHook(path.join(KIT, 'bin', 'subagent-hook.js'))] };
  const appr = { matcher: '^(ak:|agent-kit:)?(approve|push|merge)$', hooks: [commandHook(path.join(KIT, 'bin', 'claude-approve-hook.js'))] };
  return { hooks: { SubagentStart: [sub], SubagentStop: [sub], UserPromptExpansion: [appr] } };
}
function codexHook() {
  return { hooks: [{ ...commandHook(HOOK_JS), statusMessage: 'agent-kit 승인 확인' }] };
}
function claudePlugin() {   // Claude Code: 키트 스킬 플러그인 (ak claude 가 --plugin-dir 로 그 세션에만 싣는다. 스킬은 /spec 처럼 이름만으로 부름)
  const pj = path.join(PLUGIN, '.claude-plugin', 'plugin.json'), names = kitSkillNames();
  if (CHECK) {
    let v = null; try { v = JSON.parse(fs.readFileSync(pj, 'utf8')).version; } catch (_) {}
    if (!v) bad(`키트 스킬 플러그인이 없음 (${PLUGIN}) — conductor-setup.js claude`);
    else if (v !== readVersion()) warn(`키트 스킬 플러그인(${v})이 이 키트 버전(${readVersion()})과 다름 — conductor-setup.js claude`);
    else if (!fs.existsSync(path.join(PLUGIN, 'hooks', 'hooks.json'))) warn(`키트 스킬 플러그인에 서브에이전트 기록 훅이 없음 — conductor-setup.js claude`);
    else if (!names?.length || names.some(n => !fs.existsSync(path.join(PLUGIN, 'skills', n, 'SKILL.md')))) bad('키트 플러그인 스킬 누락 — ak doctor --fix');
    else ok(`키트 스킬 플러그인 (${PLUGIN}, 스킬 ${names.length}개)`);
    return;
  }
  if (REMOVE) { fs.rmSync(PLUGIN, { recursive: true, force: true }); ok('플러그인 지움: ' + PLUGIN); return; }
  if (!names?.length) throw Error('스킬 원본 누락: ' + SKILLS_SRC);
  const relative = f => path.relative(PLUGIN, f).split(path.sep).join('/');
  const files = sync.skills(SKILLS_SRC, names, 'skills/');
  files.set('hooks/hooks.json', JSON.stringify(pluginHooks(), null, 2) + '\n');
  files.set(relative(pj), JSON.stringify(pluginMeta(), null, 2) + '\n');
  sync.sync(PLUGIN, files, undefined, updateWrite);
  ok(`키트 스킬 플러그인 ${names.length}개 스킬 + 서브에이전트 기록 훅 (${PLUGIN}) — ak claude 로 연 세션에만 실림`);
}
function readVersion() { try { return fs.readFileSync(path.join(KIT, 'VERSION'), 'utf8').trim(); } catch (e) { return '?'; } }
function skillBlock(names) {
  return `${SK_START}\n${names.map((n) => `[[skills.config]]\nname = "ak:${n}"\nenabled = false\n`).join('')}${SK_END}\n`;
}
function hooks() {
  let j = {};
  if (fs.existsSync(HOOKS)) { try { j = JSON.parse(fs.readFileSync(HOOKS, 'utf8').replace(/^﻿/, '')); } catch (e) { bad(`${HOOKS} 가 올바른 JSON 이 아님 — 직접 확인하세요`); return; } }
  j.hooks = j.hooks || {};
  const list = j.hooks.UserPromptSubmit = j.hooks.UserPromptSubmit || [];
  const isOurs = (g) => (g.hooks || []).some((h) => String(h.command || '').includes('codex-approve-hook.js'));
  const has = list.some(isOurs);
  if (CHECK) { has ? ok('Codex 승인 훅 (UserPromptSubmit) — 처음 한 번 Codex 에서 /hooks 로 신뢰 필요') : bad('Codex 승인 훅 없음'); return; }
  const rest = list.filter((g) => !isOurs(g));
  if (!REMOVE) rest.push(codexHook());
  j.hooks.UserPromptSubmit = rest;
  if (!rest.length) delete j.hooks.UserPromptSubmit;
  fs.mkdirSync(path.dirname(HOOKS), { recursive: true });

  writeConfig(HOOKS, JSON.stringify(j, null, 2) + '\n');
  ok(REMOVE ? 'Codex 승인 훅 지움' : `Codex 승인 훅 등록 (${HOOKS}) — Codex 를 열고 /hooks 에서 한 번 신뢰해 주세요`);
}
function rules() {
  if (CHECK) {
    if (!fs.existsSync(RULES)) bad('Codex 규칙 파일 없음');
    else if (fs.readFileSync(RULES, 'utf8') !== RULES_TEXT) warn('Codex 규칙 파일이 이 키트 버전과 다름 (conductor-setup.js codex 로 갱신)');
    else ok(`Codex 규칙 (${RULES})`);
    return;
  }
  if (REMOVE) { fs.rmSync(RULES, { force: true }); ok('Codex 규칙 지움'); return; }
  fs.mkdirSync(path.dirname(RULES), { recursive: true }); fs.writeFileSync(RULES, RULES_TEXT);
  ok(`Codex 규칙 (${RULES}) — Codex 를 다시 시작하면 적용`);
}
function akOnPath() {
  const dirs = (process.env.PATH || '').split(path.delimiter);
  const found = dirs.some((d) => fs.existsSync(path.join(d, process.platform === 'win32' ? 'ak.cmd' : 'ak')));
  found ? ok('ak 명령 (PATH)') : (CHECK ? bad : warn)(`ak 가 PATH 에 없음 — ${path.join(KIT, 'bin')} 를 PATH 에 추가 (Windows 는 install.ps1 이 함)`);
}

// ---- 상태줄 (config.toml 편집: 표 머리·점 표기 둘 다 고려, 바꾸기 전 .bak) ----------------
function reEsc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function tomlSet(text, table, key, value) {   // [table] 의 key = value 로 맞춘다 (있으면 바꾸고 없으면 넣는다)
  const lines = text.split(/\r?\n/);
  const hdr = lines.findIndex((l) => l.trim() === `[${table}]`);
  const keyRe = new RegExp(`^\\s*${reEsc(key)}\\s*=`);
  if (hdr >= 0) {
    let end = lines.findIndex((l, i) => i > hdr && /^\s*\[/.test(l)); if (end < 0) end = lines.length;
    const k = lines.findIndex((l, i) => i > hdr && i < end && keyRe.test(l));
    if (k >= 0) lines[k] = `${key} = ${value}`; else lines.splice(hdr + 1, 0, `${key} = ${value}`);
    return lines.join('\n');
  }
  const dotted = new RegExp(`^\\s*${reEsc(table)}\\.`);
  if (lines.some((l) => dotted.test(l))) {   // 맨 위의 점 표기(tui.status_line = ...)를 쓰는 파일: 같은 방식으로
    const k = lines.findIndex((l) => new RegExp(`^\\s*${reEsc(table)}\\.${reEsc(key)}\\s*=`).test(l));
    if (k >= 0) lines[k] = `${table}.${key} = ${value}`;
    else { const first = lines.findIndex((l) => /^\s*\[/.test(l)); lines.splice(first < 0 ? lines.length : first, 0, `${table}.${key} = ${value}`); }
    return lines.join('\n');
  }
  return text.replace(/\s*$/, '') + `\n\n[${table}]\n${key} = ${value}\n`;
}
function tomlDel(text, table, key) {
  const lines = text.split(/\r?\n/); let cur = '';
  const keyRe = new RegExp(`^\\s*${reEsc(key)}\\s*=`);
  const dotRe = new RegExp(`^\\s*${reEsc(table)}\\.${reEsc(key)}\\s*=`);
  return lines.filter((l) => { const h = l.match(/^\s*\[([^\]]+)\]\s*$/); if (h) cur = h[1].trim();
    return !(cur === table && keyRe.test(l)) && !dotRe.test(l); }).join('\n');
}
function setStatusline(engine, enabled) {
  const file = path.join(KIT, 'state', engine + '-statusline.off');
  if (enabled) fs.rmSync(file, { force: true });
  else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); }
}
function statusline(engine = target) {
  if (!CHECK) setStatusline(engine, !REMOVE);
  const off = fs.existsSync(path.join(KIT, 'state', engine + '-statusline.off'));
  ok(`ak ${engine} 상태줄 ` + (off ? '꺼짐' : '켜짐'));
}

// 이전 설치 프로그램이 만든 항목만 제거한다.
function migrateStatuslines() {
  const file = path.join(CLAUDE_HOME, 'settings.json');
  if (fs.existsSync(file)) {
    let settings;
    try { settings = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch { warn('Claude 설정을 읽지 못해 기존 상태줄 유지: ' + file); }
    const sl = settings?.statusLine;
    if (sl?.type === 'command' && Object.keys(sl).length === 2 &&
        sl.command === 'bash "' + path.join(KIT, 'bin', 'statusline.sh').replace(/\\/g, '/') + '"') {
      delete settings.statusLine;
      writeConfig(file, JSON.stringify(settings, null, 2) + '\n');
    }
  }
  if (!fs.existsSync(CONFIG)) return;
  const before = fs.readFileSync(CONFIG, 'utf8');
  if (!before.includes('agent-kit-statusline')) return;
  // 설치기가 쓴 두 항목을 한 쌍으로만 제거한다. 주석은 그대로 둔다.
  const lines = before.match(/[^\n]*\n|[^\n]+$/g);
  let table = '';
  const server = [], provider = [];
  let custom = /"""|'''/.test(before);
  lines.forEach((line, i) => {
    const s = line.trim();
    if (!s || s.startsWith('#')) return;
    if (s.startsWith('[')) {
      table = s;
      if (s.includes('agent-kit-statusline') && s !== '[mcp_servers.agent-kit-statusline]') custom = true;
    }
    if (table === '[mcp_servers.agent-kit-statusline]') server.push(i);
    else if ((table === '[tui]' && s.startsWith('status_line_provider')) ||
             (!table && s.startsWith('tui.status_line_provider'))) {
      if (/^(?:tui\.)?status_line_provider *= *\{ *server *= *"agent-kit-statusline", *tool *= *"statusline" *\}$/.test(s)) provider.push(i);
    }
  });
  const block = server.map(i => lines[i].trim()).join('\n');
  if (custom || provider.length !== 1 ||
      !/^\[mcp_servers\.agent-kit-statusline\]\ncommand = "node"\nargs = \["[^"\n]*\/codex-statusline\.js"\]\nstartup_timeout_sec = 10$/.test(block)) {
    warn('수정된 Codex 상태줄 설정을 유지했습니다: ' + CONFIG);
    return;
  }
  for (const i of [...server, ...provider]) lines[i] = '';
  writeConfig(CONFIG, lines.join(''));
}

function choices() {
  let t = fs.existsSync(CONFIG) ? fs.readFileSync(CONFIG, 'utf8').replace(/^\uFEFF/, '') : '';
  const on = /^\s*(features\.)?default_mode_request_user_input\s*=\s*true/m.test(t);
  if (CHECK) { ok('Codex 기본 모드 질문 설정 ' + (on ? '켜짐' : '꺼짐 (conductor-setup.js codex --choices 로 켬)') + ' — 실제 선택지 창은 세션에서 제공하는 질문 도구에 따라 달라집니다'); return; }

  t = REMOVE ? tomlDel(t, 'features', 'default_mode_request_user_input') : tomlSet(t, 'features', 'default_mode_request_user_input', 'true');
  fs.mkdirSync(CODEX, { recursive: true }); writeConfig(CONFIG, t.replace(/^\n+/, ''));
  ok(REMOVE ? 'Codex 선택지 질문 창 끔' : 'Codex 선택지 질문 창 켬 (기본 모드에서 request_user_input) — Codex 를 다시 열면 적용. Codex 가 "개발 중 기능" 경고를 띄울 수 있음');
}

if (CHOICES && target !== 'codex') { console.error('--choices 는 codex 지휘자용입니다'); process.exit(2); }
if (STATUSLINE && !['claude', 'codex', 'agy', 'copilot', 'legacy'].includes(target)) { console.error('--statusline 은 claude·codex·agy·copilot·legacy 용입니다'); process.exit(2); }
if (STATUSLINE && target !== 'legacy') { statusline(target); process.exit(problems ? 1 : 0); }
if (CHOICES) { choices(); process.exit(problems ? 1 : 0); }

// ---- Antigravity(agy) 지휘자 ---------------------------------------------------------------
const GEMINI = path.join(os.homedir(), '.gemini');
const AGY_CONFIG = process.env.AGY_CONFIG_HOME || path.join(GEMINI, 'config');                 // 전역 훅·스킬·MCP
const AGY_HOOKS = path.join(AGY_CONFIG, 'hooks.json');
const AGY_SETTINGS = process.env.AGY_SETTINGS || path.join(GEMINI, 'antigravity-cli', 'settings.json');   // 권한 (agy-perms.js 와 같은 파일)
const AGY_HOOK_NAME = 'agent-kit';
const AGY_HOOK_JS = path.join(KIT, 'bin', 'agy-approve-hook.js');
const MD_START = '<!-- agent-kit:start -->', MD_END = '<!-- agent-kit:end -->';
// 명령 인자 자리: 셸 연결·치환 기호와 줄바꿈(\r \n)이 없는 문자열만 (agy-perms.js 와 같은 규칙)
const OLD_ARG = "[^;&|`$<>(){}]*";
const ARG = "[^;&|`$<>(){}\\r\\n]*";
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

function readJson(f) {
  if (!fs.existsSync(f)) return {};
  const raw = fs.readFileSync(f, 'utf8').replace(/^﻿/, '');
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}
function backup(f) {
  if (!fs.existsSync(f)) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (let i = 0; ; i++) {
    const dest = f + '.bak' + (i ? '-' + stamp + '-' + i : '');
    try { fs.copyFileSync(f, dest, fs.constants.COPYFILE_EXCL); return dest; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}
function writeConfig(f, text) {
  if (fs.existsSync(f) && fs.readFileSync(f, 'utf8') === text) return;
  backup(f);
  fs.writeFileSync(f, text);
}

function agyHooks() {
  let j; try { j = readJson(AGY_HOOKS); } catch (e) { bad(`${AGY_HOOKS} 가 올바른 JSON 이 아님 — 직접 확인하세요`); return; }
  const h = j[AGY_HOOK_NAME];
  const has = !!(h && h.enabled !== false && (h.PreInvocation || []).some((x) => String(x.command || '').includes('agy-approve-hook.js')));
  if (CHECK) { has ? ok(`Antigravity 승인 훅 (PreInvocation, ${AGY_HOOKS})`) : bad('Antigravity 승인 훅 없음'); return; }
  if (REMOVE) { if (!h) return; delete j[AGY_HOOK_NAME]; }
  else j[AGY_HOOK_NAME] = { PreInvocation: [commandHook(AGY_HOOK_JS)] };
  fs.mkdirSync(AGY_CONFIG, { recursive: true });
  writeConfig(AGY_HOOKS, JSON.stringify(j, null, 2) + '\n');
  ok(REMOVE ? 'Antigravity 승인 훅 지움' : `Antigravity 승인 훅 등록 (${AGY_HOOKS}) — agy 를 다시 열면 적용`);
}
function agyPerms() {
  let j; try { j = readJson(AGY_SETTINGS); } catch (e) { bad(`${AGY_SETTINGS} 가 올바른 JSON 이 아님 — 직접 확인하세요`); return; }
  const p = j.permissions = j.permissions || {};
  const want = { allow: [...AGY_PERMS.allow, AGY_KIT_RULE], ask: AGY_PERMS.ask, deny: AGY_PERMS.deny };
  const missing = [];
  for (const k of Object.keys(want)) for (const r of want[k]) if (!(p[k] || []).includes(r)) missing.push(`${k}:${r}`);
  if (CHECK) {
    if (!missing.length) ok(`Antigravity 권한 규칙 (${AGY_SETTINGS})`);
    else if (missing.some((m) => m.startsWith('deny:'))) bad(`Antigravity 금지 규칙 빠짐 ${missing.filter((m) => m.startsWith('deny:')).length}개 (승인 토큰 보호·강제 push 등) — conductor-setup.js agy`);
    else warn(`Antigravity 권한 규칙 ${missing.length}개 빠짐 — conductor-setup.js agy`);
    return;
  }
  let changed = 0;
  for (const k of Object.keys(AGY_PERMS)) {   // 지울 때 git 기본 규칙(AGY_KIT_RULE)은 남긴다 (작업자 agy 도 씀)
    const cur = p[k] || [];
    if (REMOVE) {
      const drop = new Set([...AGY_PERMS[k], ...AGY_OLD_RULES.filter((r) => r !== AGY_KIT_RULE.replace(ARG, OLD_ARG))]);
      const rest = cur.filter((r) => !drop.has(r)); changed += cur.length - rest.length; p[k] = rest;
    } else {
      const cleaned = cur.filter((r) => !AGY_OLD_RULES.includes(r));
      const removed = cur.length - cleaned.length;
      const add = want[k].filter((r) => !cleaned.includes(r));
      changed += removed + add.length; p[k] = [...cleaned, ...add];
    }
  }
  if (!changed) { ok(REMOVE ? 'Antigravity 권한 규칙: 지울 것 없음' : `Antigravity 권한 규칙: 이미 있음 (${AGY_SETTINGS})`); return; }
  fs.mkdirSync(path.dirname(AGY_SETTINGS), { recursive: true });
  writeConfig(AGY_SETTINGS, JSON.stringify(j, null, 2) + '\n');
  ok(REMOVE ? `Antigravity 권한 규칙 ${changed}개 지움` : `Antigravity 권한 규칙 ${changed}개 추가 (허용: ak·git, 확인: push 등, 금지: 강제 push·승인 토큰 쓰기) — ${AGY_SETTINGS}`);
}
// 키트 에이전트: ak agy 가 --agent agent-kit 로 고른다. 규칙(WORKFLOW·LOCAL·CONDUCTOR-agy)과 도구 제한을 이 에이전트에만 싣는다.
// 스킬은 ak agy 가 --add-dir ~/.agent-kit/agy-plugin 으로 실어 /ak:<스킬> 슬래시 자동완성을 제공한다.
// tools 를 빼면 기본 도구(명령 실행·파일 수정·질문)가 빠지므로 직접 적는다. 없는 도구 이름이 있으면 agy 가 시작하지 못한다.
// 하위 에이전트·swarm·run_workflow 는 넣지 않는다 (위임은 ak delegate 로). MCP 도구(context7 등)는 따로 적지 않아도 붙는다.
const AGY_AGENT = path.join(AGY_CONFIG, 'agents', 'agent-kit.md');
const AGY_TOOLS = ['read_file', 'run_command', 'manage_task', 'update_steps', 'send_message', 'write_file', 'edit_file', 'search_web', 'ask_question'];
const AGY_RULE_FILES = ['WORKFLOW.md', 'LOCAL.md', 'CONDUCTOR-agy.md'];
function agyCrossDrive() {
  return path.isAbsolute(path.relative(path.dirname(AGY_AGENT), KIT));
}
function agyPluginRuleText(file) {
  const txt = fs.readFileSync(path.join(KIT, file), 'utf8').replace(/^\uFEFF/, '');
  return /^---\r?\n/.test(txt) ? txt : `---\ntrigger: always_on\n---\n\n${txt}`;
}
function agyPlugin() {
  const pj = path.join(AGY_PLUGIN, 'plugin.json'), names = kitSkillNames();
  const cross = agyCrossDrive();
  if (CHECK) {
    let v = null; try { v = JSON.parse(fs.readFileSync(pj, 'utf8')).version; } catch (_) {}
    if (!v) bad(`agy 키트 스킬 플러그인이 없음 (${AGY_PLUGIN}) — conductor-setup.js agy`);
    else if (v !== readVersion()) warn(`agy 키트 스킬 플러그인(${v})이 이 키트 버전(${readVersion()})과 다름 — conductor-setup.js agy`);
    else if (!names?.length || names.some((n) => !fs.existsSync(path.join(AGY_PLUGIN, 'skills', n, 'SKILL.md')))) bad('agy 키트 플러그인 스킬 누락 — ak doctor --fix');
    else if (cross && !fs.existsSync(path.join(AGY_PLUGIN, 'rules', 'WORKFLOW.md'))) bad('agy 플러그인 규칙 파일 누락(다른 드라이브 폴백) — conductor-setup.js agy');
    else ok(`agy 키트 스킬 플러그인 (${AGY_PLUGIN}, /ak:* 스킬 ${names.length}개${cross ? ', 규칙 포함' : ''})`);
    return;
  }
  if (REMOVE) { fs.rmSync(AGY_PLUGIN_WS, { recursive: true, force: true }); ok('플러그인 지움: ' + AGY_PLUGIN_WS); return; }
  if (!names?.length) throw Error('스킬 원본 누락: ' + SKILLS_SRC);
  const relative = f => path.relative(AGY_PLUGIN_WS, f).split(path.sep).join('/');
  const files = sync.skills(SKILLS_SRC, names, '.agents/plugins/ak/skills/');
  for (const file of ['agy-query.js', 'stats.js', 'review-stats.js', 'implementation.js', 'workflow.js', 'project-config.js', 'parallel.js', 'checkpoint.js', 'evidence.js', 'steps.js', 'design-check.js', 'project-tools.js', 'feature-state.js'])
    files.set('tools/' + file, fs.readFileSync(path.join(KIT, 'bin', file)));
  for (const topic of require('./design-check').topics) {
    const guide='reference/design/'+topic+'.md';
    files.set(guide, fs.readFileSync(path.join(KIT, guide)));
  }
  if (cross) for (const f of AGY_RULE_FILES) {
    if (fs.existsSync(path.join(KIT, f))) files.set('.agents/plugins/ak/rules/' + f, agyPluginRuleText(f));
  }
  files.set(relative(pj), JSON.stringify(agyPluginMeta(), null, 2) + '\n');
  sync.sync(AGY_PLUGIN_WS, files, undefined, updateWrite);
  ok(`agy 키트 스킬 플러그인 ${names.length}개 스킬${cross ? ' + 규칙(다른 드라이브 폴백)' : ''} (${AGY_PLUGIN}) — ak agy 에서 /ak:<스킬> 자동완성`);
}
function agyAgentText() {
  // agy 는 에이전트 파일 기준 상대 경로만 읽는다 (절대 경로는 무시됨 — agy 1.5.28 에서 확인)
  const rel = (p) => path.relative(path.dirname(AGY_AGENT), p).replace(/\\/g, '/');
  if (agyCrossDrive()) {
    return ['---', 'name: agent-kit', 'description: agent-kit 지휘자 (ak agy 로 시작). 키트 도구 제한을 싣는다 (규칙·스킬은 ak 플러그인이 싣는다).',
      `tools: [${AGY_TOOLS.join(', ')}]`, '---',
      '이 세션은 `ak agy` 로 연 agent-kit 지휘자 세션이다. ak 플러그인의 규칙(WORKFLOW.md·CONDUCTOR-agy.md)을 따른다.', ''].join('\n');
  }
  const rules = AGY_RULE_FILES.filter((f) => fs.existsSync(path.join(KIT, f)));
  return ['---', 'name: agent-kit', 'description: agent-kit 지휘자 (ak agy 로 시작). 키트 작업 규칙과 도구 제한을 싣는다.',
    `tools: [${AGY_TOOLS.join(', ')}]`, 'rules:', ...rules.map((f) => `  - ${rel(path.join(KIT, f))}`), '---',
    '이 세션은 `ak agy` 로 연 agent-kit 지휘자 세션이다. rules 의 키트 작업 규칙(WORKFLOW.md)과 CONDUCTOR-agy.md 를 따른다.', ''].join('\n');
}
function agyAgent() {
  let cur = null; try { cur = fs.readFileSync(AGY_AGENT, 'utf8'); } catch (_) {}
  const want = agyAgentText();
  if (CHECK) {
    if (!cur) bad(`키트 에이전트 없음 (${AGY_AGENT}) — conductor-setup.js agy`);
    else if (want && cur !== want) warn('키트 에이전트가 이 키트 버전과 다름 — conductor-setup.js agy');
    else ok(`키트 에이전트 (${AGY_AGENT}) — ak agy 가 --agent agent-kit 로 고름`);
    return;
  }
  if (REMOVE) { if (cur !== null) { fs.rmSync(AGY_AGENT, { force: true }); ok('키트 에이전트 지움'); } return; }
  if (!want) { bad(`키트 폴더(${KIT})가 ${path.dirname(AGY_AGENT)} 와 다른 드라이브에 있어 agy 가 규칙·스킬을 읽지 못함 (agy 는 상대 경로만 읽음)`); return; }
  fs.mkdirSync(path.dirname(AGY_AGENT), { recursive: true }); fs.writeFileSync(AGY_AGENT, want);
  ok(`키트 에이전트 (${AGY_AGENT}) — 규칙·스킬은 ak agy 로 연 세션에만 실림`);
}

// ---- 1.23 까지의 전역 설치 정리: 키트 규칙·스킬이 ak 없이 연 세션에도 실리던 것 ----------------------
const MD_RE = new RegExp(`\\n*${MD_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${MD_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`);
function legacyItems() {   // [설명, 지우는 함수]
  const items = [];
  const names = kitSkillNames() || [];
  const cm = path.join(CLAUDE_HOME, 'CLAUDE.md');
  let t = null; try { t = fs.readFileSync(cm, 'utf8'); } catch (_) {}
  const KIT_LINE = /^(# Agent Kit workflow|@~\/\.agent-kit\/(WORKFLOW|LOCAL)\.md)\s*$/;
  if (t !== null && t.split(/\r?\n/).some((l) => KIT_LINE.test(l))) items.push([`${cm} 의 @~/.agent-kit 줄`, () => {
    backup(cm);
    const rest = t.split(/\r?\n/).filter((l) => !KIT_LINE.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (rest) fs.writeFileSync(cm, rest + '\n'); else fs.rmSync(cm, { force: true });
  }]);
  // ~/.claude/skills: 표시가 없던 시절에 설치됨 → 키트 스킬 이름이고 내용이 키트를 가리키는 것만
  const cs = path.join(CLAUDE_HOME, 'skills');
  // 키트 스킬 = 키트를 가리키는 내용(.agent-kit)이거나, 설명(description) 줄이 지금 키트 스킬과 같음 (approve 처럼 경로를 안 쓰는 스킬)
  const desc = (t) => (t.match(/^description:.*$/m) || [''])[0].trim();
  const oldClaude = names.filter((n) => { try {
    const t = fs.readFileSync(path.join(cs, n, 'SKILL.md'), 'utf8');
    return /\.agent-kit/.test(t) || (desc(t) && desc(t) === desc(fs.readFileSync(path.join(SKILLS_SRC, n, 'SKILL.md'), 'utf8')));
  } catch (_) { return false; } });
  if (oldClaude.length) items.push([`${cs} 의 키트 스킬 ${oldClaude.length}개`, () => oldClaude.forEach((n) => fs.rmSync(path.join(cs, n), { recursive: true, force: true }))]);
  const oldShared = fs.existsSync(LEGACY_SKILLS) ? fs.readdirSync(LEGACY_SKILLS).filter((n) => fs.existsSync(path.join(LEGACY_SKILLS, n, MARK))) : [];
  if (oldShared.length) items.push([`${LEGACY_SKILLS} 의 키트 스킬 ${oldShared.length}개 (Codex·agy 가 늘 읽던 곳)`, () => oldShared.forEach((n) => fs.rmSync(path.join(LEGACY_SKILLS, n), { recursive: true, force: true }))]);
  for (const f of [path.join(CODEX, 'AGENTS.md'), path.join(GEMINI, 'GEMINI.md')]) {
    let s = null; try { s = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch (_) {}
    if (s !== null && MD_RE.test(s)) items.push([`${f} 의 키트 블록`, () => {
      backup(f);
      const rest = s.replace(MD_RE, '\n').replace(/\n{3,}/g, '\n\n').trim();
      if (rest) fs.writeFileSync(f, rest + '\n'); else fs.rmSync(f, { force: true });
    }]);
  }
  return items;
}
function legacy() {
  const items = legacyItems();
  if (CHECK) {
    if (!items.length) ok('ak 없이 연 세션에 실리는 키트 규칙·스킬 없음');
    else warn(`예전 방식으로 전역에 남은 키트 규칙·스킬 (ak 없이 연 세션에도 실림): ${items.map((i) => i[0]).join(', ')} — conductor-setup.js legacy`);
    return;
  }
  for (const [what, fn] of items) { fn(); ok(`지움: ${what}`); }
  if (!items.length) ok('정리할 예전 전역 설치 없음');
}
function team() {   // 지휘자별 역할 배정 (agents.<지휘자>.conf): 없으면 <지휘자>-conductor 프리셋으로 만든다 (있으면 그대로)
  const f = path.join(KIT, `agents.${target}.conf`), preset = `${target}-conductor`;
  if (CHECK) { const p = fs.existsSync(f) ? (fs.readFileSync(f, 'utf8').match(/^# 프리셋: (.*)$/m) || [])[1] : null;
    ok(p ? `${LABEL} 지휘용 역할 배정: ${p}` : `${LABEL} 지휘용 역할 배정: 없음 (Claude Code 와 같은 배정)`); return; }
  if (REMOVE || fs.existsSync(f)) return;
  const what = target === 'agy' ? '구현·문서·정리 codex, 테스트·리뷰·검토 Claude'
    : target === 'copilot' ? '구현·문서·정리 codex, 테스트·리뷰·검토 Claude, GitHub copilot'
    : '구현·문서 agy, 테스트·리뷰·검토 Claude';
  try {
    require('child_process').execFileSync(require('./gitbash')(), [path.join(KIT, 'bin', 'team.sh'), 'conductor', target, preset], { windowsHide: true, stdio: 'ignore', env: { ...process.env, CHERE_INVOKING: '1' } });
    ok(`${LABEL} 지휘용 역할 배정 만듦 (프리셋 ${preset}: ${what}) — 바꾸기: ak team conductor ${target} <프리셋|off>`);
  } catch (_) { warn(`${LABEL} 지휘용 역할 배정을 만들지 못함 — ak team conductor ${target} ${preset}`); }
}

if (require.main !== module) {
  // 등록한 엔진의 생성 파일만 갱신한다. 전역 설정과 PATH는 유지한다.
  module.exports = function refresh(write) {
    updateWrite = write;
    try {
      if (fs.existsSync(PLUGIN)) claudePlugin();
      if (fs.existsSync(AGY_PLUGIN_WS)) agyPlugin();
      if (fs.existsSync(COPILOT_PLUGIN)) copilotPlugin();
      if (fs.existsSync(path.join(SKILLS_DST, '.agent-kit-files.json'))) skills();
      if (problems) throw Error('엔진별 스킬 갱신 실패');
    } finally { updateWrite = undefined; }
  };
} else if (target === 'repair') {
  if (args.length !== 2 || !['0', '1'].includes(args[1])) { console.error('사용법: ak doctor --fix [--dry-run]'); process.exit(2); }
  process.exitCode = require('./doctor-repair')({
    KIT, PLUGIN, AGY_PLUGIN_WS, AGY_PLUGIN, COPILOT_PLUGIN, SKILLS_SRC, CLAUDE_HOME, CONFIG, HOOKS, RULES, RULES_TEXT, SKILLS_DST, MARK,
    AGY_HOOKS, AGY_HOOK_NAME, AGY_HOOK_JS, AGY_AGENT, HOOK_JS, COPILOT_APPROVE_JS, COPILOT_GUARD_JS, skillBlock, codexSkill,
    pluginMeta, agyPluginMeta, copilotPluginMeta, pluginHooks, copilotHooks, copilotAgentText, kitSkillNames, codexHook, commandHook, agyAgentText, backup
  }, args[1] === '1');
} else if (target === 'legacy') {
  if (!CHECK && !REMOVE) {
    migrateStatuslines();
    if (args.includes('--no-statusline')) for (const e of ['claude', 'codex', 'agy', 'copilot']) setStatusline(e, false);
    else if (args.includes('--statusline')) for (const e of ['claude', 'codex', 'agy', 'copilot']) setStatusline(e, true);
  }
  legacy();
}
else if (target === 'claude') { claudePlugin(); if (CHECK) statusline('claude'); }
else if (target === 'agy') { agyPlugin(); agyAgent(); agyHooks(); agyPerms(); team(); if (CHECK) statusline('agy'); }
else if (target === 'copilot') { copilotPlugin(); copilotStatusLine(); team(); if (CHECK) statusline('copilot'); }
else { skills(); hooks(); rules(); team(); if (CHECK) { statusline('codex'); choices(); } }
if (require.main === module && target !== 'repair') {
  if (!REMOVE && target !== 'legacy') akOnPath();
  process.exitCode = problems ? 1 : 0;
}
