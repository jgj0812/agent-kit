#!/usr/bin/env node
// 다른 에이전트를 지휘자로 쓸 수 있게 설치·점검한다 (지금은 codex).
//   conductor-setup.js codex            설치·갱신: 스킬(~/.agents/skills), 승인 훅(~/.codex/hooks.json), 규칙(~/.codex/rules/agent-kit.rules)
//   conductor-setup.js codex --check    상태만 (doctor 용, 문제 있으면 종료코드 1)
//   conductor-setup.js codex --remove   키트가 넣은 것만 지움
//   conductor-setup.js codex --statusline [--remove]   Codex 상태줄에 키트 사용량 표시 (codex-statusline.js 를 MCP 제공자로 등록)
//   conductor-setup.js codex --choices [--remove]      기본 모드에서도 선택지 질문 창(request_user_input) 켜기 (Codex 개발 중 기능)
// 스킬 원본: ~/.agent-kit/skills (설치 스크립트가 claude/skills 를 복사해 둔 것)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit');
const CODEX = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const SKILLS_DST = path.join(os.homedir(), '.agents', 'skills');
const SKILLS_SRC = path.join(KIT, 'skills');
const HOOKS = path.join(CODEX, 'hooks.json');
const RULES = path.join(CODEX, 'rules', 'agent-kit.rules');
const MARK = '.agent-kit-skill';   // 키트가 설치한 스킬 폴더 표시 (사용자 스킬은 건드리지 않는다)
const HOOK_JS = path.join(KIT, 'bin', 'codex-approve-hook.js');
const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--')) || 'codex';
const CHECK = args.includes('--check'), REMOVE = args.includes('--remove'), STATUSLINE = args.includes('--statusline'), CHOICES = args.includes('--choices');
const CONFIG = path.join(CODEX, 'config.toml');
const SL_SERVER = 'agent-kit-statusline';
if (target !== 'codex') { console.error(`지원하지 않는 지휘자: ${target} (지금은 codex 만)`); process.exit(2); }

const NOTE = '\n> **Codex 가 지휘자일 때**: 먼저 `~/.agent-kit/CONDUCTOR-codex.md` 를 읽고, 이 문서의 Claude 전용 표현(AskUserQuestion, 서브에이전트, `bash ~/.agent-kit/bin/...` 등)을 거기 적힌 대로 바꿔 읽는다.\n';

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

# 사용자 확인
prefix_rule(pattern = ["git", "push"], decision = "prompt", justification = "push 는 사용자 확인 후")
prefix_rule(pattern = ["git", "branch", "-D"], decision = "prompt", justification = "브랜치 강제 삭제")
prefix_rule(pattern = ["git", "worktree", "remove", "--force"], decision = "prompt", justification = "변경이 남은 worktree 삭제")
prefix_rule(pattern = ["git", "config"], decision = "prompt", justification = "git 설정 변경 (hooksPath 등)")
`;

const ok = (m) => console.log(`✔ ${m}`), warn = (m) => console.log(`⚠ ${m}`);
let problems = 0;
const bad = (m) => { problems++; console.log(`✖ ${m}`); };

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else if (e.name === 'SKILL.md') {
      let t = fs.readFileSync(s, 'utf8');
      const m = t.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/);
      t = m ? t.slice(0, m[0].length) + NOTE + t.slice(m[0].length) : NOTE + t;
      fs.writeFileSync(d, t);
    } else fs.copyFileSync(s, d);
  }
}
function skills() {
  if (!fs.existsSync(SKILLS_SRC)) { bad(`스킬 원본이 없음: ${SKILLS_SRC} (키트를 다시 설치하세요)`); return; }
  const names = fs.readdirSync(SKILLS_SRC, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(SKILLS_SRC, e.name, 'SKILL.md'))).map((e) => e.name);
  let done = 0, skipped = [];
  for (const n of names) {
    const d = path.join(SKILLS_DST, n);
    const ours = !fs.existsSync(d) || fs.existsSync(path.join(d, MARK));
    if (CHECK) { if (!fs.existsSync(path.join(d, 'SKILL.md'))) skipped.push(n); else if (!ours) skipped.push(n + '(사용자 것)'); continue; }
    if (REMOVE) { if (ours && fs.existsSync(d)) { fs.rmSync(d, { recursive: true, force: true }); done++; } continue; }
    if (!ours) { skipped.push(n); continue; }
    fs.rmSync(d, { recursive: true, force: true }); copyDir(path.join(SKILLS_SRC, n), d);
    fs.writeFileSync(path.join(d, MARK), `agent-kit ${readVersion()}\n`); done++;
  }
  if (CHECK) {
    const mine = skipped.filter((x) => x.endsWith('(사용자 것)')), miss = skipped.filter((x) => !x.endsWith('(사용자 것)'));
    if (miss.length) bad(`Codex 스킬 빠짐: ${miss.join(', ')} — conductor-setup.js codex`); else ok(`Codex 스킬 ${names.length - mine.length}개 (${SKILLS_DST})`);
    if (mine.length) warn(`같은 이름의 사용자 스킬이 있어 키트 스킬 대신 쓰임: ${mine.join(', ')}`);
    return;
  }
  if (REMOVE) { ok(`Codex 스킬 ${done}개 지움`); return; }
  ok(`Codex 스킬 ${done}개 설치 (${SKILLS_DST})`);
  if (skipped.length) warn(`같은 이름의 사용자 스킬이 있어 건너뜀: ${skipped.join(', ')}`);
}
function readVersion() { try { return fs.readFileSync(path.join(KIT, 'VERSION'), 'utf8').trim(); } catch (e) { return '?'; } }
function hookCmd() {
  const p = HOOK_JS.replace(/\\/g, '/');
  return `node "${p}"`;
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
  if (!REMOVE) rest.push({ hooks: [{ type: 'command', command: hookCmd(), timeout: 10, statusMessage: 'agent-kit 승인 확인' }] });
  j.hooks.UserPromptSubmit = rest;
  if (!rest.length) delete j.hooks.UserPromptSubmit;
  fs.mkdirSync(path.dirname(HOOKS), { recursive: true });
  if (fs.existsSync(HOOKS)) fs.copyFileSync(HOOKS, HOOKS + '.bak');
  fs.writeFileSync(HOOKS, JSON.stringify(j, null, 2) + '\n');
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
function tomlSet(text, table, key, value) {   // [table] 의 key = value 로 맞춘다 (있으면 바꾸고 없으면 넣는다)
  const lines = text.split(/\r?\n/);
  const hdr = lines.findIndex((l) => l.trim() === `[${table}]`);
  if (hdr >= 0) {
    let end = lines.findIndex((l, i) => i > hdr && /^\s*\[/.test(l)); if (end < 0) end = lines.length;
    const k = lines.findIndex((l, i) => i > hdr && i < end && new RegExp(`^\\s*${key}\\s*=`).test(l));
    if (k >= 0) lines[k] = `${key} = ${value}`; else lines.splice(hdr + 1, 0, `${key} = ${value}`);
    return lines.join('\n');
  }
  const dotted = new RegExp(`^\\s*${table.replace('.', '\\.')}\\.`);
  if (lines.some((l) => dotted.test(l))) {   // 맨 위의 점 표기(tui.status_line = ...)를 쓰는 파일: 같은 방식으로
    const k = lines.findIndex((l) => new RegExp(`^\\s*${table}\\.${key}\\s*=`).test(l));
    if (k >= 0) lines[k] = `${table}.${key} = ${value}`;
    else { const first = lines.findIndex((l) => /^\s*\[/.test(l)); lines.splice(first < 0 ? lines.length : first, 0, `${table}.${key} = ${value}`); }
    return lines.join('\n');
  }
  return text.replace(/\s*$/, '') + `\n\n[${table}]\n${key} = ${value}\n`;
}
function tomlDel(text, table, key) {
  const lines = text.split(/\r?\n/); let cur = '';
  return lines.filter((l) => { const h = l.match(/^\s*\[([^\]]+)\]\s*$/); if (h) cur = h[1].trim();
    return !(cur === table && new RegExp(`^\\s*${key}\\s*=`).test(l)) && !new RegExp(`^\\s*${table}\\.${key}\\s*=`).test(l); }).join('\n');
}
function tomlDropTable(text, table) {
  const lines = text.split(/\r?\n/); let skip = false;
  return lines.filter((l) => { const h = l.match(/^\s*\[([^\]]+)\]\s*$/); if (h) skip = h[1].trim() === table; return !skip; }).join('\n');
}
function statusline() {
  let t = ''; try { t = fs.readFileSync(CONFIG, 'utf8').replace(/^\uFEFF/, ''); } catch (_) {}
  const has = t.includes(`[mcp_servers.${SL_SERVER}]`), sel = /status_line_provider\s*=.*agent-kit-statusline/.test(t);
  if (CHECK) {
    if (!has) { ok('Codex 상태줄: 키트 제공자 등록 안 함 (원하면 conductor-setup.js codex --statusline)'); return; }
    sel ? ok('Codex 상태줄: 키트 제공자 사용 중 (Claude·Codex·Agy 사용량)') : warn('Codex 상태줄: 키트 제공자가 등록됐지만 선택 안 됨 — Codex 의 /statusline 에서 고르세요');
    return;
  }
  if (fs.existsSync(CONFIG)) fs.copyFileSync(CONFIG, CONFIG + '.bak');
  if (REMOVE) {
    t = tomlDropTable(t, `mcp_servers.${SL_SERVER}`);
    if (sel) t = tomlDel(t, 'tui', 'status_line_provider');
    fs.writeFileSync(CONFIG, t.replace(/\n{3,}/g, '\n\n')); ok('Codex 상태줄 제공자 지움 (기본 상태줄로)'); return;
  }
  const js = path.join(KIT, 'bin', 'codex-statusline.js').replace(/\\/g, '/');
  if (!has) t = t.replace(/\s*$/, '') + `\n\n[mcp_servers.${SL_SERVER}]\ncommand = "node"\nargs = ["${js}"]\nstartup_timeout_sec = 10\n`;
  t = tomlSet(t, 'features', 'tui_extensions_statusline', 'true');   // 0.171~ 미리보기에서 필요 (정식 버전은 기본으로 켜짐)
  t = tomlSet(t, 'tui', 'status_line_provider', `{ server = "${SL_SERVER}", tool = "statusline" }`);
  fs.mkdirSync(CODEX, { recursive: true }); fs.writeFileSync(CONFIG, t.replace(/^\n+/, ''));
  ok(`Codex 상태줄 제공자 등록·선택 (${CONFIG}) — Codex 를 다시 열고 새 대화를 시작하면 적용`);
}

function choices() {
  let t = ''; try { t = fs.readFileSync(CONFIG, 'utf8').replace(/^\uFEFF/, ''); } catch (_) {}
  const on = /^\s*(features\.)?default_mode_request_user_input\s*=\s*true/m.test(t);
  if (CHECK) { on ? ok('Codex 선택지 질문 창: 켜짐') : ok('Codex 선택지 질문 창: 꺼짐 (번호 목록으로 물음 — 켜려면 conductor-setup.js codex --choices)'); return; }
  if (fs.existsSync(CONFIG)) fs.copyFileSync(CONFIG, CONFIG + '.bak');
  t = REMOVE ? tomlDel(t, 'features', 'default_mode_request_user_input') : tomlSet(t, 'features', 'default_mode_request_user_input', 'true');
  fs.mkdirSync(CODEX, { recursive: true }); fs.writeFileSync(CONFIG, t.replace(/^\n+/, ''));
  ok(REMOVE ? 'Codex 선택지 질문 창 끔' : 'Codex 선택지 질문 창 켬 (기본 모드에서 request_user_input) — Codex 를 다시 열면 적용. Codex 가 "개발 중 기능" 경고를 띄울 수 있음');
}

if (STATUSLINE) { statusline(); process.exit(problems ? 1 : 0); }
if (CHOICES) { choices(); process.exit(problems ? 1 : 0); }
function team() {   // Codex 지휘용 역할 배정 (agents.codex.conf): 없으면 codex-conductor 프리셋으로 만든다 (있으면 그대로)
  const f = path.join(KIT, 'agents.codex.conf');
  if (CHECK) { const p = fs.existsSync(f) ? (fs.readFileSync(f, 'utf8').match(/^# 프리셋: (.*)$/m) || [])[1] : null;
    ok(p ? `Codex 지휘용 역할 배정: ${p}` : 'Codex 지휘용 역할 배정: 없음 (Claude Code 와 같은 배정)'); return; }
  if (REMOVE || fs.existsSync(f)) return;
  try {
    require('child_process').execFileSync(require('./gitbash')(), [path.join(KIT, 'bin', 'team.sh'), 'conductor', 'codex', 'codex-conductor'], { stdio: 'ignore', env: { ...process.env, CHERE_INVOKING: '1' } });
    ok('Codex 지휘용 역할 배정 만듦 (프리셋 codex-conductor: 구현·문서 agy, 테스트·리뷰·검토 Claude) — 바꾸기: ak team conductor codex <프리셋|off>');
  } catch (_) { warn('Codex 지휘용 역할 배정을 만들지 못함 — ak team conductor codex codex-conductor'); }
}

skills(); hooks(); rules(); team(); if (CHECK) { statusline(); choices(); } if (!REMOVE) akOnPath();
process.exit(CHECK && problems ? 1 : 0);
