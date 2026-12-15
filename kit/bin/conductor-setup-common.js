'use strict';
// conductor-setup.js 공통 경로·설정 I/O·TOML·상태줄·팀 설정 모듈
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const sync = require('./skill-sync');

const LABELS = { claude: 'Claude Code', codex: 'Codex', agy: 'Antigravity', copilot: 'Copilot', legacy: '' };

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
  return lines.filter((l) => {
    const h = l.match(/^\s*\[([^\]]+)\]\s*$/); if (h) cur = h[1].trim();
    return !(cur === table && keyRe.test(l)) && !dotRe.test(l);
  }).join('\n');
}

function readJson(f) {
  if (!fs.existsSync(f)) return {};
  const raw = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '');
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

function commandHook(script) {
  return { type: 'command', command: `node "${script.replace(/\\/g, '/')}"`, timeout: 10 };
}

function relativeTo(root, file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function readPluginVersion(pj) {
  try { return JSON.parse(fs.readFileSync(pj, 'utf8')).version; } catch (_) { return null; }
}

function createContext(args = []) {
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
  const CONFIG = path.join(CODEX, 'config.toml');
  const GEMINI = path.join(os.homedir(), '.gemini');
  const AGY_CONFIG = process.env.AGY_CONFIG_HOME || path.join(GEMINI, 'config');                 // 전역 훅·스킬·MCP
  const AGY_HOOKS = path.join(AGY_CONFIG, 'hooks.json');
  const AGY_SETTINGS = process.env.AGY_SETTINGS || path.join(GEMINI, 'antigravity-cli', 'settings.json');   // 권한 (agy-perms.js 와 같은 파일)
  const AGY_HOOK_NAME = 'agent-kit';
  const AGY_HOOK_JS = path.join(KIT, 'bin', 'agy-approve-hook.js');
  const AGY_AGENT = path.join(AGY_CONFIG, 'agents', 'agent-kit.md');

  const target = args.find((a) => !a.startsWith('--')) || 'codex';
  const ctx = {
    KIT, CODEX, CLAUDE_HOME, SKILLS_DST, LEGACY_SKILLS, SKILLS_SRC,
    PLUGIN, AGY_PLUGIN_WS, AGY_PLUGIN,
    COPILOT_HOME, COPILOT_SETTINGS, COPILOT_PLUGIN, COPILOT_APPROVE_JS, COPILOT_GUARD_JS,
    HOOKS, RULES, MARK, HOOK_JS, CONFIG,
    GEMINI, AGY_CONFIG, AGY_HOOKS, AGY_SETTINGS, AGY_HOOK_NAME, AGY_HOOK_JS, AGY_AGENT,
    args, target,
    CHECK: args.includes('--check'),
    REMOVE: args.includes('--remove'),
    STATUSLINE: args.includes('--statusline'),
    CHOICES: args.includes('--choices'),
    LABEL: LABELS[target],
    problems: 0,
    updateWrite: undefined,
    sync,
    readJson,
    backup,
    writeConfig,
    commandHook,
    relativeTo,
    readPluginVersion,
    tomlSet,
    tomlDel,
    ok(m) { console.log(`✔ ${m}`); },
    warn(m) { console.log(`⚠ ${m}`); },
    bad(m) { ctx.problems++; console.log(`✖ ${m}`); },
    readVersion() {
      try { return fs.readFileSync(path.join(KIT, 'VERSION'), 'utf8').trim(); } catch (_) { return '?'; }
    },
    kitSkillNames() {
      if (!fs.existsSync(SKILLS_SRC)) return null;
      const inventory = path.join(SKILLS_SRC, '.agent-kit-files.json');
      if (!ctx.REMOVE && fs.existsSync(inventory)) {
        const expected = Object.keys(JSON.parse(fs.readFileSync(inventory, 'utf8')));
        for (const rel of expected) {
          if (!fs.existsSync(path.join(SKILLS_SRC, rel))) {
            ctx.bad('스킬 원본 누락 — 키트를 다시 설치하세요: ' + rel);
            return null;
          }
        }
      }
      return fs.readdirSync(SKILLS_SRC, { withFileTypes: true })
        .filter((e) => e.isDirectory() && fs.existsSync(path.join(SKILLS_SRC, e.name, 'SKILL.md')))
        .map((e) => e.name).sort();
    },
    setStatusline(engine, enabled) {
      const file = path.join(KIT, 'state', engine + '-statusline.off');
      if (enabled) fs.rmSync(file, { force: true });
      else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); }
    },
    statusline(engine = ctx.target) {
      if (!ctx.CHECK) ctx.setStatusline(engine, !ctx.REMOVE);
      const off = fs.existsSync(path.join(KIT, 'state', engine + '-statusline.off'));
      ctx.ok(`ak ${engine} 상태줄 ` + (off ? '꺼짐' : '켜짐'));
    },
    akOnPath() {
      const dirs = (process.env.PATH || '').split(path.delimiter);
      const found = dirs.some((d) => fs.existsSync(path.join(d, process.platform === 'win32' ? 'ak.cmd' : 'ak')));
      found ? ctx.ok('ak 명령 (PATH)') : (ctx.CHECK ? ctx.bad : ctx.warn)(`ak 가 PATH 에 없음 — ${path.join(KIT, 'bin')} 를 PATH 에 추가 (Windows 는 install.ps1 이 함)`);
    },
    team() {   // 지휘자별 역할 배정 (agents.<지휘자>.conf): 없으면 <지휘자>-conductor 프리셋으로 만든다 (있으면 그대로)
      const f = path.join(KIT, `agents.${ctx.target}.conf`), preset = `${ctx.target}-conductor`;
      if (ctx.CHECK) {
        const p = fs.existsSync(f) ? (fs.readFileSync(f, 'utf8').match(/^# 프리셋: (.*)$/m) || [])[1] : null;
        ctx.ok(p ? `${ctx.LABEL} 지휘용 역할 배정: ${p}` : `${ctx.LABEL} 지휘용 역할 배정: 없음 (Claude Code 와 같은 배정)`);
        return;
      }
      if (ctx.REMOVE || fs.existsSync(f)) return;
      const what = ctx.target === 'agy' ? '구현·문서·정리 codex, 테스트·리뷰·검토 Claude'
        : ctx.target === 'copilot' ? '구현·문서·정리 codex, 테스트·리뷰·검토 Claude, GitHub copilot'
        : '구현·문서 agy, 테스트·리뷰·검토 Claude';
      try {
        execFileSync(require('./gitbash')(), [path.join(KIT, 'bin', 'team.sh'), 'conductor', ctx.target, preset], {
          windowsHide: true, stdio: 'ignore', env: { ...process.env, CHERE_INVOKING: '1' },
        });
        ctx.ok(`${ctx.LABEL} 지휘용 역할 배정 만듦 (프리셋 ${preset}: ${what}) — 바꾸기: ak team conductor ${ctx.target} <프리셋|off>`);
      } catch (_) {
        ctx.warn(`${ctx.LABEL} 지휘용 역할 배정을 만들지 못함 — ak team conductor ${ctx.target} ${preset}`);
      }
    },
  };
  return ctx;
}

module.exports = { createContext, tomlSet, tomlDel, readJson, backup, writeConfig, commandHook };
