#!/usr/bin/env node
// 키트 지휘자 세션을 여는 인자 (ak claude·ak codex·ak agy·ak copilot 과 자리 비움 실행기가 쓴다).
// 키트 규칙·스킬은 이 인자로 연 세션에만 실린다 — 그냥 claude·codex·agy·copilot 으로 열면 원래 동작 그대로.
//   conductor-launch.js <claude|codex|agy|copilot>     인자를 한 줄에 하나씩 출력 (값에 줄바꿈 없음)
//     claude : --plugin-dir <키트 스킬 플러그인> --append-system-prompt-file <WORKFLOW.md + LOCAL.md>
//     codex  : -c developer_instructions=<WORKFLOW.md + LOCAL.md + CONDUCTOR-codex.md> -c skills.config=[{name=…,enabled=true}…]
//     agy    : --agent agent-kit --add-dir <키트 스킬 플러그인 워크스페이스> [--settings <세션 전용 상태줄 파일>]
//     copilot: --plugin-dir <키트 플러그인> --agent ak:agent-kit --disable-builtin-mcps --allow-tool=… --deny-tool=…
//   conductor-launch.js <엔진> --run <실행 파일> [인자... @KIT@ ...]   키트 인자를 @KIT@ 자리(없으면 맨 앞)에 넣어 실행하고 그 종료코드로 끝난다.
//     Windows PowerShell 5.1 은 따옴표가 든 인자(지침 문자열)를 네이티브 프로그램에 제대로 넘기지 못한다 → 자리 비움 실행기는 이것으로 실행.
// 준비가 안 돼 있으면(설치·conductor-setup 전) 종료코드 3 과 안내.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.agent-kit');
const engine = process.argv[2];
const read = (f) => { try { return fs.readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n'); } catch (_) { return ''; } };
const fail = (m) => { console.error(m); process.exit(3); };
// 지휘자 지침 = WORKFLOW.md + LOCAL.md (+ 지휘자별 바꿔 읽기)
function instructions(extra) {
  const wf = read(path.join(KIT, 'WORKFLOW.md'));
  if (!wf) fail(`WORKFLOW.md 없음: ${path.join(KIT, 'WORKFLOW.md')} (키트를 다시 설치하세요)`);
  const parts = ['# agent-kit 지휘자 세션\n이 세션은 `ak` 로 연 agent-kit 지휘자 세션이다. 아래 규칙을 따른다.', wf, read(path.join(KIT, 'LOCAL.md'))];
  if (extra) parts.push(read(path.join(KIT, extra)));
  return parts.filter((x) => x && x.trim()).join('\n\n');
}
const out = [];
const showUsage = !process.argv.includes('--run') && !fs.existsSync(path.join(KIT, 'state', engine + '-statusline.off'));
const script = name => path.join(KIT, 'bin', name).replace(/\\/g, '/');
if (engine === 'claude') {
  const plugin = path.join(KIT, 'claude-plugin');
  if (!fs.existsSync(path.join(plugin, '.claude-plugin', 'plugin.json'))) fail(`키트 스킬 플러그인이 없음: ${plugin} — node ~/.agent-kit/bin/conductor-setup.js claude`);
  const dir = path.join(KIT, 'state'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'conductor-claude.md'); fs.writeFileSync(f, instructions() + '\n');
  out.push('--plugin-dir', plugin, '--append-system-prompt-file', f);
  // agb serve 아래 지휘자면(AK_SERVE_SPAWN) 작업 상태 훅도 건다 → 칸 제목·폰·웹 목록에 "작업 중·사람 필요·끝냄" (serve-state.js).
  // 훅은 뒤에서(async) 돌아 Claude 를 붙잡지 않는다. 다른 세션이 같은 파일을 덮지 않게 파일을 따로 둔다
  const serve = !!process.env.AK_SERVE_SPAWN && !process.env.AK_SERVE_WORKER;
  if (showUsage || serve) {
    const sf = path.join(dir, serve ? 'claude-settings-serve.json' : 'claude-settings.json');
    const nodeExe = process.execPath.replace(/\\/g, '/');
    const settings = {};
    if (showUsage) settings.statusLine = { type: 'command', command: `"${nodeExe}" "${script('statusline.js')}" --engine claude` };
    if (serve) {
      const hook = (st) => ({ type: 'command', command: `"${nodeExe}" "${script('serve-state.js')}" ${st}`, async: true, timeout: 10 });
      settings.hooks = {
        UserPromptSubmit: [{ hooks: [hook('working')] }],
        PermissionRequest: [{ matcher: '*', hooks: [hook('blocked')] }],
        Notification: [{ matcher: 'permission_prompt|elicitation_dialog|elicitation_url_dialog|agent_needs_input', hooks: [hook('blocked')] }],
        PreToolUse: [{ matcher: 'AskUserQuestion', hooks: [hook('blocked')] }],
        // 권한을 허락하거나 질문에 답한 뒤 다시 "작업 중" (도구마다 부르지 않게 권한을 묻는 도구만)
        PostToolUse: [{ matcher: 'AskUserQuestion|Bash|Edit|Write|MultiEdit|NotebookEdit|WebFetch|WebSearch|mcp__.*', hooks: [hook('working')] }],
        Stop: [{ hooks: [hook('done')] }],
      };
    }
    fs.writeFileSync(sf, JSON.stringify(settings, null, 2) + '\n');
    out.push('--settings', sf);
  }
} else if (engine === 'codex') {
  // Codex 는 스킬 폴더(~/.codex/skills)를 늘 읽는다 → conductor-setup.js codex 가 config.toml 에서 키트 스킬을 꺼 두고,
  // 여기서 이름마다 enabled=true 로 이 세션에서만 다시 켠다. 지침은 TOML 문자열(JSON 문자열과 같은 이스케이프)로 넘긴다.
  // 한글은 그대로 둔다 (\\u 이스케이프하면 Windows 명령줄 길이 한도 약 3.2만 자를 넘음)
  const dir = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'skills');
  const folders = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => /^[a-z0-9-]+$/.test(n) && fs.existsSync(path.join(dir, n, '.agent-kit-skill'))).sort() : [];
  if (!folders.length) fail(`Codex 용 키트 스킬이 없음: ${dir} — node ~/.agent-kit/bin/conductor-setup.js codex`);
  const names = folders.map((n) => {
    const md = read(path.join(dir, n, 'SKILL.md'));
    const m = md.match(/^---\n[\s\S]*?^name:[ \t]*(?:"([^"]+)"|'([^']+)'|([^\s#]+))/m);
    return (m && (m[1] || m[2] || m[3])) || `ak:${n}`;
  });
  const devInstr = JSON.stringify(instructions('CONDUCTOR-codex.md'));
  if (process.platform === 'win32' && devInstr.length > 28000) {
    console.error(`⚠ Codex 지침 길이(${devInstr.length}자)가 Windows 명령줄 한도(약 32,767자)에 가깝습니다 — ~/.agent-kit/LOCAL.md 를 줄이세요`);
  }
  out.push('-c', `developer_instructions=${devInstr}`);
  out.push('-c', `skills.config=[${names.map((n) => `{name=${JSON.stringify(n)},enabled=true}`).join(',')}]`);
  out.push('-c', 'project_doc_max_bytes=65536');
  if (showUsage) out.push('-c', 'features.tui_extensions_statusline=true',
    '-c', 'mcp_servers.agent-kit-statusline={command="node",args=[' + JSON.stringify(script('codex-statusline.js')) + '],startup_timeout_sec=10}',
    '-c', 'tui.status_line_provider={server="agent-kit-statusline",tool="statusline"}');
} else if (engine === 'agy') {
  const agent = path.join(process.env.AGY_CONFIG_HOME || path.join(os.homedir(), '.gemini', 'config'), 'agents', 'agent-kit.md');
  if (!fs.existsSync(agent)) fail(`키트 에이전트가 없음: ${agent} — node ~/.agent-kit/bin/conductor-setup.js agy`);
  const agyPluginWs = path.join(KIT, 'agy-plugin');
  if (!fs.existsSync(path.join(agyPluginWs, '.agents', 'plugins', 'ak', 'plugin.json'))) {
    fail(`agy 키트 스킬 플러그인이 없음: ${agyPluginWs} — node ~/.agent-kit/bin/conductor-setup.js agy`);
  }
  // agy는 첫 번째 명시된 작업 공간을 터미널 시작 폴더로 선택할 수 있다.
  out.push('--agent', 'agent-kit', '--add-dir', process.cwd(), '--add-dir', agyPluginWs);
  if (showUsage) {
    const dir = path.join(KIT, 'state'); fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, 'agy-settings.json');
    // Windows 의 agy statusline_runner 는 command 안의 큰따옴표를 이스케이프해 node 에 그대로 넘긴다 → 큰따옴표 없이 구성
    const sl = script('statusline.js');
    const cmd = process.platform === 'win32'
      ? (/\s/.test(sl) ? 'ak-statusline-agy.cmd' : `node ${sl} --engine agy`)
      : `node "${sl}" --engine agy`;
    fs.writeFileSync(f, JSON.stringify({
      statusLine: {
        type: 'command',
        command: cmd,
        enabled: true,
        stack_with_default: false,
        padding: 0,
      },
    }, null, 2) + '\n');
    out.push('--settings', f);
  }
} else if (engine === 'copilot') {
  const plugin = path.join(KIT, 'copilot-plugin');
  if (!fs.existsSync(path.join(plugin, 'plugin.json'))) fail(`Copilot 키트 플러그인이 없음: ${plugin} — node ~/.agent-kit/bin/conductor-setup.js copilot`);
  // LOCAL.md 변경이 재설치 없이 바로 반영되도록 에이전트 지침 파일을 매 시작 시 최신화한다
  const agentFile = path.join(plugin, 'agents', 'agent-kit.agent.md');
  fs.mkdirSync(path.dirname(agentFile), { recursive: true });
  const body = instructions('CONDUCTOR-copilot.md');
  fs.writeFileSync(agentFile, [
    '---',
    'description: agent-kit 지휘자 (ak copilot 로 시작). 키트 작업 규칙과 승인·안전 훅을 이 세션에만 싣는다.',
    'disable-model-invocation: true',
    'include-custom-instructions: true',
    '---',
    '',
    body,
    '',
  ].join('\n'));
  out.push('--plugin-dir', plugin, '--agent', 'ak:agent-kit', '--disable-builtin-mcps');
  // 기본 허용·금지 규칙 (세부 차단: --no-verify·강제 push·승인 토큰 셸 접근·git push/config 확인은 플러그인 preToolUse 훅이 처리)
  const allow = [
    'write', 'shell(ak)', 'shell(ak:*)', 'context7',
    'shell(git status)', 'shell(git diff)', 'shell(git log)', 'shell(git show)',
    'shell(git add)', 'shell(git commit)', 'shell(git switch)', 'shell(git checkout)',
    'shell(git branch)', 'shell(git merge)', 'shell(git worktree)',
    'shell(git rev-parse)', 'shell(git ls-files)', 'shell(git fetch)',
  ];
  const deny = ['write(.agents/approvals/**)', 'shell(git reset)', 'shell(git clean)', 'shell(gh)'];
  for (const a of allow) out.push(`--allow-tool=${a}`);
  for (const d of deny) out.push(`--deny-tool=${d}`);
} else { console.error('사용법: conductor-launch.js <claude|codex|agy|copilot>'); process.exit(2); }
const ri = process.argv.indexOf('--run');
if (ri < 0) { process.stdout.write(out.join('\n') + '\n'); process.exit(0); }
const exe = process.argv[ri + 1], rest = process.argv.slice(ri + 2);
if (!exe) { console.error('--run 뒤에 실행 파일을 주세요'); process.exit(2); }
const at = rest.indexOf('@KIT@');
const argv = at < 0 ? [...out, ...rest] : [...rest.slice(0, at), ...out, ...rest.slice(at + 1)];
// Windows: Git Bash 에서 뜬 엔진은 PATH 앞쪽이 Git 의 usr\bin 이라, 엔진이 PowerShell 로 부르는 tar 가 GNU tar 가 된다
// (C:\ 경로를 원격 주소로 읽어 Codex 자체 업데이트 등이 실패) → Windows tar 를 부르는 tar.cmd 폴더를 맨 앞에 둔다
function engineEnv() {
  const env = { ...process.env };
  const shim = path.join(__dirname, 'winshim');
  if (process.platform !== 'win32' || !fs.existsSync(path.join(shim, 'tar.cmd'))) return env;
  const pk = Object.keys(env).find((k) => /^path$/i.test(k)) || 'PATH';
  const parts = String(env[pk] || '').split(';').filter((p) => p && path.resolve(p).toLowerCase() !== shim.toLowerCase());
  env[pk] = [shim, ...parts].join(';');
  return env;
}
function runChild(exePath, args) {
  const cp = require('child_process');
  const opts = { stdio: 'inherit', windowsHide: true, env: engineEnv() };
  if (process.platform !== 'win32') return cp.spawnSync(exePath, args, opts);
  let target = exePath;
  if (/\.(ps1|cmd|bat)$/i.test(target)) {
    const exeSib = target.replace(/\.(ps1|cmd|bat)$/i, '.exe');
    if (fs.existsSync(exeSib)) target = exeSib;
  }
  if (/\.ps1$/i.test(target)) {
    const cmdSib = target.replace(/\.ps1$/i, '.cmd');
    if (fs.existsSync(cmdSib)) target = cmdSib;
    else return cp.spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', target, ...args], opts);
  }
  if (/\.(cmd|bat)$/i.test(target)) {
    // npm .cmd 래퍼는 node 대상 JS 경로를 직접 실행해 cmd.exe 따옴표 깨짐과 Node 22 EINVAL 을 피한다
    try {
      const txt = fs.readFileSync(target, 'utf8');
      const m = txt.match(/"(?:%~?dp0%|%dp0%)[\\/]([^"\r\n]+\.(?:c?js|mjs))"/i);
      if (m) {
        const js = path.resolve(path.dirname(target), m[1]);
        if (fs.existsSync(js)) return cp.spawnSync(process.execPath, [js, ...args], { ...opts, windowsHide: true });
      }
    } catch (_) {}
    return cp.spawnSync(target, args, { ...opts, shell: true, windowsHide: true });
  }
  return cp.spawnSync(target, args, { ...opts, windowsHide: true });
}
const r = runChild(exe, argv);
if (r.error) { console.error(`실행 실패: ${exe} — ${r.error.message}`); process.exit(2); }
process.exit(r.status === null ? 1 : r.status);
