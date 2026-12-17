'use strict';
// 역할 지침 머리말 읽기 (node 쪽). 형식과 키는 role-meta.sh 와 같다 — 키를 더하면 둘 다 고친다.
//   node role-meta.js <역할>   → 키=값 줄 (자체 시험이 role-meta.sh 결과와 대조)
const fs = require('fs');
const path = require('path');

const KIT = process.env.AGENT_KIT_HOME || path.join(__dirname, '..');
const cache = new Map();

function parse(text, name) {
  const lines = text.replace(/^\uFEFF/, '').split('\n').map((l) => l.replace(/\r$/, ''));
  const kv = {};
  let closed = false;
  if (lines[0] === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i] === '---') { closed = true; break; }
      const m = lines[i].match(/^([a-z_]+):[ \t]*(.*)$/);
      if (m) kv[m[1]] = m[2].trimEnd();
    }
  }
  const bool = (v) => v === 'true';
  if (!closed) {
    return { has: false, label: name, readonly: /reviewer$/.test(name) || name === 'spec-reader' || name === 'github',
      writeScope: '', needsServices: false, runsCommands: false, light: false, longRunning: false, defaultEngine: '' };
  }
  return { has: true, label: kv.label || name, readonly: bool(kv.readonly), writeScope: kv.write_scope || '',
    needsServices: bool(kv.needs_services), runsCommands: bool(kv.runs_commands), light: bool(kv.light),
    longRunning: bool(kv.long_running), defaultEngine: kv.default_engine || '' };
}

// 역할 지침 경로: 키트 roles/ 가 먼저, 없으면 내장 플레이북의 roles/ (role-meta.sh 의 role_file_of 와 같음)
function fileOf(role, kit = KIT) {
  const own = path.join(kit, 'roles', role + '.md');
  if (fs.existsSync(own)) return own;
  const base = path.join(kit, 'reference', 'playbooks');
  let names = [];
  try { names = fs.readdirSync(base).sort(); } catch (e) { /* 플레이북 없음 */ }
  for (const n of names) {
    const f = path.join(base, n, 'roles', role + '.md');
    if (fs.existsSync(f)) return f;
  }
  return own;
}

function meta(role, kit = KIT) {
  const key = kit + '\0' + role;
  if (!cache.has(key)) {
    let text = '';
    if (/^[a-z0-9][a-z0-9-]*$/.test(role || '')) {
      try { text = fs.readFileSync(fileOf(role, kit), 'utf8'); } catch (e) { /* 지침이 없으면 이름 규칙 */ }
    }
    cache.set(key, parse(text, role || ''));
  }
  return cache.get(key);
}

const label = (role, kit) => (role ? meta(role, kit).label : '');

module.exports = { parse, meta, label, fileOf };

if (require.main === module) {
  const role = process.argv[2];
  if (!role) { console.error('사용법: role-meta.js <역할>'); process.exit(2); }
  const m = meta(role);
  const b = (v) => (v ? 1 : 0);
  process.stdout.write([`has=${b(m.has)}`, `label=${m.label}`, `readonly=${b(m.readonly)}`, `write_scope=${m.writeScope}`,
    `needs_services=${b(m.needsServices)}`, `runs_commands=${b(m.runsCommands)}`, `light=${b(m.light)}`,
    `long_running=${b(m.longRunning)}`, `default_engine=${m.defaultEngine}`].join('\n') + '\n');
}
