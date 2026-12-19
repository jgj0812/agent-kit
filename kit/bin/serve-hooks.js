#!/usr/bin/env node
// AI공방 칸의 Claude 작업 상태 훅 ("작업 중·사람 필요·끝냄" → 칸 제목·왼쪽 목록·폰·웹 목록).
// 키트 규칙·스킬이 아니라 대문(AI공방) 기능: 키트 지휘자(conductor-launch.js)와 키트 없는 claude(agb claude)가 같이 쓴다.
//   require: claudeStateHooks(from) → Claude settings 의 hooks 객체 (from = kit | plain)
//   node serve-hooks.js claude-settings plain → 훅만 든 settings 파일을 쓰고 그 경로를 출력 (agb __exec 가 --settings 로 넘김)
// 훅은 serve-state.js 를 뒤에서(async) 부른다 — Claude 를 붙잡지 않고, AI공방 칸(AK_SERVE_SPAWN)이 아니면 아무것도 안 한다.
// Windows Claude 의 --settings 는 파일 경로로 넘긴다 (인라인 JSON 은 PowerShell 5.1 이 따옴표를 벗김)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const KIT = process.env.AGENT_KIT_HOME || path.join(os.homedir(), '.aigongbang');
const script = (name) => path.join(KIT, 'bin', name).replace(/\\/g, '/');

function claudeStateHooks(from = 'kit') {
  const nodeExe = process.execPath.replace(/\\/g, '/');
  const f = from === 'plain' ? 'plain' : 'kit';
  const hook = (st) => ({ type: 'command', command: `"${nodeExe}" "${script('serve-state.js')}" ${st} --from ${f} --app claude`, async: true, timeout: 10 });
  return {
    // 띄우자마자 "쉼" — 셸 칸에서 띄운 claude 도 시키기 전부터 칸 제목에 보이게 (compact 는 일하는 중에도 생기니 빼고)
    SessionStart: [{ matcher: 'startup|resume|clear|fork', hooks: [hook('idle')] }],
    UserPromptSubmit: [{ hooks: [hook('working')] }],
    PermissionRequest: [{ matcher: '*', hooks: [hook('blocked')] }],
    Notification: [{ matcher: 'permission_prompt|elicitation_dialog|elicitation_url_dialog|agent_needs_input', hooks: [hook('blocked')] }],
    PreToolUse: [{ matcher: 'AskUserQuestion', hooks: [hook('blocked')] }],
    // 권한을 허락하거나 질문에 답한 뒤 다시 "작업 중" (도구마다 부르지 않게 권한을 묻는 도구만)
    PostToolUse: [{ matcher: 'AskUserQuestion|Bash|Edit|Write|MultiEdit|NotebookEdit|WebFetch|WebSearch|mcp__.*', hooks: [hook('working')] }],
    Stop: [{ hooks: [hook('done')] }],
    // Claude 를 끝내면 표시를 지운다 (셸 칸에서 claude 를 띄웠다 끝낸 경우 칸 제목이 다시 "셸")
    SessionEnd: [{ hooks: [hook('clear')] }],
  };
}

function codexConversationConfig(from = 'kit') {
  const f = from === 'plain' ? 'plain' : 'kit';
  // Codex 는 훅 정의의 해시를 신뢰한다. fnm 의 터미널별 임시 실행 경로를 넣지 않는다.
  // AI공방 서버는 자식 세션의 PATH 에 Node.js 를 제공한다 (serve.js).
  const command = `node "${script('serve-state.js')}" conversation --from ${f} --app codex`;
  return `hooks.SessionStart=[{matcher="startup|resume|clear|compact",hooks=[{type="command",command=${JSON.stringify(command)},async=true,timeout=5}]}]`;
}

module.exports = { claudeStateHooks, codexConversationConfig };

if (require.main === module) {
  const [cmd, from] = process.argv.slice(2);
  if (cmd === 'codex-config') { process.stdout.write(codexConversationConfig(from) + '\n'); process.exit(0); }
  if (cmd !== 'claude-settings') { process.stderr.write('쓰는 법: serve-hooks.js claude-settings <kit|plain>\n'); process.exit(2); }
  const dir = path.join(KIT, 'state'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `claude-settings-serve-${from === 'kit' ? 'kit' : 'plain'}.json`);
  // 칸 여럿이 동시에 띄워도 반쯤 쓴 파일을 읽지 않게: 임시 파일에 쓰고 바꿔 넣는다
  const tmp = `${f}.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify({ hooks: claudeStateHooks(from) }, null, 2) + '\n');
  try { fs.renameSync(tmp, f); } catch (_) { try { fs.unlinkSync(tmp); } catch (__) {} if (!fs.existsSync(f)) process.exit(1); }
  process.stdout.write(f + '\n');
}
