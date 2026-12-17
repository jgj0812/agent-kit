#!/usr/bin/env node
// GitHub Copilot CLI(copilot -p) 작업자 실행의 권한 인자를 만든다. delegate.sh 가 한 줄에 하나씩 받아 그대로 넘긴다.
//   node copilot-args.js <role> <workdir> [--services]
//
// copilot -p 는 사람에게 묻지 못하므로, 허용하지 않은 도구는 묻지 않고 거부된다 (agy 와 같은 조용한 거부 → delegate.sh 종료코드 4).
// --allow-all-tools(셸 명령을 샌드박스 없이 모두 허용)는 쓰지 않고, Claude·agy 작업자처럼 허용 목록으로만 연다:
//   - 파일 쓰기(write): 쓰는 역할만. Copilot 의 경로 검사로 작업 폴더(worktree) 안으로 제한된다
//   - 셸: 읽기용 git·rg, 그리고 프로젝트 AGENTS.md 명령표의 빌드·테스트·lint·의존성 명령 (테스트를 돌리는 역할만)
//   - 금지(허용보다 우선): push·commit·reset·clean·git 설정·gh, 의존 서비스를 키트가 띄운 실행이면 docker
//     커밋은 지휘자가 한다 — Copilot 규칙으로는 'git commit --no-verify' 만 골라 막을 수 없어서 커밋 자체를 막는다
//   - GitHub MCP(기본 내장)는 끈다: 작업자가 GitHub 에 PR·이슈를 만들지 않게
'use strict';
const { projectCommands, commandPrefix } = require('./project-commands');

const [role, workdir] = process.argv.slice(2);
const services = process.argv.includes('--services');
if (!role || !workdir) { console.error('사용법: copilot-args.js <role> <workdir> [--services]'); process.exit(2); }

// 역할 성질은 지침 머리말에서 (role-meta.js): readonly(리뷰·설계검토·되읽기·GitHub), runs_commands(테스트·구현·정리·리뷰)
const { meta } = require('./role-meta');
const { readonly: readOnly, runsCommands } = meta(role);

const allow = new Set(), deny = new Set();
if (!readOnly) allow.add('write');
for (const g of ['status', 'diff', 'log', 'show', 'rev-parse', 'ls-files']) allow.add(`shell(git ${g})`);
allow.add('shell(rg)');
allow.add('context7');   // 키트가 권하는 MCP (mcp.sh). 연결돼 있지 않으면 아무 영향 없음

if (runsCommands) {
  for (const { cmd } of projectCommands(workdir).cmds) {
    const p = commandPrefix(cmd);
    if (!p) continue;
    let words = p.prefix.split(' ');
    if (p.midToken) words = words.slice(0, -1);   // "go test ./<경로>" → "go test" 뒤 아무 인자
    if (!words.length || /[;&|`$<>(){}]/.test(words.join(' '))) continue;
    const c = words.join(' ');
    allow.add(`shell(${c})`); allow.add(`shell(${c}:*)`);
  }
}

for (const c of ['git push', 'git commit', 'git reset', 'git clean', 'git config', 'gh']) deny.add(`shell(${c})`);
if (services) deny.add('shell(docker)');
if (readOnly) deny.add('write');

const out = ['--no-ask-user', '--disable-builtin-mcps'];
for (const a of allow) out.push(`--allow-tool=${a}`);
for (const d of deny) out.push(`--deny-tool=${d}`);
process.stdout.write(out.join('\n') + '\n');
