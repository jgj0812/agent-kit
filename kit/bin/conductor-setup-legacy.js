'use strict';
// conductor-setup.js — 1.23 이전 전역 설치 정리 및 기존 상태줄 마이그레이션 모듈
const fs = require('fs');
const path = require('path');

const MD_START = '<!-- agent-kit:start -->';
const MD_END = '<!-- agent-kit:end -->';
const MD_RE = new RegExp(`\\n*${MD_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${MD_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`);

// 이전 설치 프로그램이 만든 항목만 제거한다.
function migrateStatuslines(ctx) {
  const file = path.join(ctx.CLAUDE_HOME, 'settings.json');
  if (fs.existsSync(file)) {
    let settings;
    try { settings = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch { ctx.warn('Claude 설정을 읽지 못해 기존 상태줄 유지: ' + file); }
    const sl = settings?.statusLine;
    if (sl?.type === 'command' && Object.keys(sl).length === 2 &&
        sl.command === 'bash "' + path.join(ctx.KIT, 'bin', 'statusline.sh').replace(/\\/g, '/') + '"') {
      delete settings.statusLine;
      ctx.writeConfig(file, JSON.stringify(settings, null, 2) + '\n');
    }
  }
  if (!fs.existsSync(ctx.CONFIG)) return;
  const before = fs.readFileSync(ctx.CONFIG, 'utf8');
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
  const block = server.map((i) => lines[i].trim()).join('\n');
  if (custom || provider.length !== 1 ||
      !/^\[mcp_servers\.agent-kit-statusline\]\ncommand = "node"\nargs = \["[^"\n]*\/codex-statusline\.js"\]\nstartup_timeout_sec = 10$/.test(block)) {
    ctx.warn('수정된 Codex 상태줄 설정을 유지했습니다: ' + ctx.CONFIG);
    return;
  }
  for (const i of [...server, ...provider]) lines[i] = '';
  ctx.writeConfig(ctx.CONFIG, lines.join(''));
}

function legacyItems(ctx) {   // [설명, 지우는 함수]
  const items = [];
  const names = ctx.kitSkillNames() || [];
  const cm = path.join(ctx.CLAUDE_HOME, 'CLAUDE.md');
  let t = null; try { t = fs.readFileSync(cm, 'utf8'); } catch (_) {}
  const KIT_LINE = /^(# Agent Kit workflow|@~\/\.agent-kit\/(WORKFLOW|LOCAL)\.md)\s*$/;
  if (t !== null && t.split(/\r?\n/).some((l) => KIT_LINE.test(l))) {
    items.push([`${cm} 의 @~/.agent-kit 줄`, () => {
      ctx.backup(cm);
      const rest = t.split(/\r?\n/).filter((l) => !KIT_LINE.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (rest) fs.writeFileSync(cm, rest + '\n'); else fs.rmSync(cm, { force: true });
    }]);
  }
  // ~/.claude/skills: 표시가 없던 시절에 설치됨 → 키트 스킬 이름이고 내용이 키트를 가리키는 것만
  const cs = path.join(ctx.CLAUDE_HOME, 'skills');
  // 키트 스킬 = 키트를 가리키는 내용(.agent-kit)이거나, 설명(description) 줄이 지금 키트 스킬과 같음 (approve 처럼 경로를 안 쓰는 스킬)
  const desc = (s) => (s.match(/^description:.*$/m) || [''])[0].trim();
  const oldClaude = names.filter((n) => {
    try {
      const body = fs.readFileSync(path.join(cs, n, 'SKILL.md'), 'utf8');
      return /\.agent-kit/.test(body) || (desc(body) && desc(body) === desc(fs.readFileSync(path.join(ctx.SKILLS_SRC, n, 'SKILL.md'), 'utf8')));
    } catch (_) { return false; }
  });
  if (oldClaude.length) items.push([`${cs} 의 키트 스킬 ${oldClaude.length}개`, () => oldClaude.forEach((n) => fs.rmSync(path.join(cs, n), { recursive: true, force: true }))]);
  const oldShared = fs.existsSync(ctx.LEGACY_SKILLS) ? fs.readdirSync(ctx.LEGACY_SKILLS).filter((n) => fs.existsSync(path.join(ctx.LEGACY_SKILLS, n, ctx.MARK))) : [];
  if (oldShared.length) items.push([`${ctx.LEGACY_SKILLS} 의 키트 스킬 ${oldShared.length}개 (Codex·agy 가 늘 읽던 곳)`, () => oldShared.forEach((n) => fs.rmSync(path.join(ctx.LEGACY_SKILLS, n), { recursive: true, force: true }))]);
  for (const f of [path.join(ctx.CODEX, 'AGENTS.md'), path.join(ctx.GEMINI, 'GEMINI.md')]) {
    let s = null; try { s = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch (_) {}
    if (s !== null && MD_RE.test(s)) {
      items.push([`${f} 의 키트 블록`, () => {
        ctx.backup(f);
        const rest = s.replace(MD_RE, '\n').replace(/\n{3,}/g, '\n\n').trim();
        if (rest) fs.writeFileSync(f, rest + '\n'); else fs.rmSync(f, { force: true });
      }]);
    }
  }
  return items;
}

function legacy(ctx) {
  const items = legacyItems(ctx);
  if (ctx.CHECK) {
    if (!items.length) ctx.ok('ak 없이 연 세션에 실리는 키트 규칙·스킬 없음');
    else ctx.warn(`예전 방식으로 전역에 남은 키트 규칙·스킬 (ak 없이 연 세션에도 실림): ${items.map((i) => i[0]).join(', ')} — conductor-setup.js legacy`);
    return;
  }
  for (const [what, fn] of items) { fn(); ctx.ok(`지움: ${what}`); }
  if (!items.length) ctx.ok('정리할 예전 전역 설치 없음');
}

module.exports = { migrateStatuslines, legacyItems, legacy };
