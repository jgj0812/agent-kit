#!/usr/bin/env node
// GitHub Copilot CLI preToolUse 훅 — 승인 토큰 보호 및 위험 명령 차단 (fail-closed).
// stdin JSON: { sessionId, timestamp, cwd, toolName, toolArgs }
// stdout JSON: { permissionDecision: "deny"|"ask", permissionDecisionReason: "..." } 또는 {}
'use strict';
let buf = '';
process.stdin.on('data', (d) => (buf += d));
process.stdin.on('end', () => {
  try {
    const res = evaluate(buf);
    process.stdout.write(JSON.stringify(res) + '\n');
  } catch (e) {
    process.stdout.write(JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: 'AI공방 안전 훅 파싱 오류' }) + '\n');
  }
  process.exit(0);
});
setTimeout(() => { process.stdout.write('{}\n'); process.exit(0); }, 5000).unref();

function parseArgs(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch (_) { return { raw }; }
  }
  return {};
}

function evaluate(input) {
  const h = JSON.parse(String(input || '{}').replace(/^\uFEFF/, '') || '{}');
  const tool = String(h.toolName || h.tool_name || '');
  const args = parseArgs(h.toolArgs !== undefined ? h.toolArgs : h.tool_input);
  const serialized = typeof args === 'string' ? args : JSON.stringify(args);

  // 1) 읽기 전용 도구는 그대로 통과
  if (/^(view|read|rg|glob|grep|search|list_|get_|web_fetch|fetch_|ask_user|update_todo|sql|session_|skill|report_intent)/i.test(tool)) {
    return {};
  }

  // 2) 승인 토큰 경로(.agents/approvals) 쓰기/편집/명령 접근 전면 차단
  if (/(?:^|[\s"'`(/\\])\.agents[/\\]+approvals(?:$|[\s"'`)/\\])/i.test(serialized) || /\.agents[/\\]+approvals/i.test(serialized)) {
    return {
      permissionDecision: 'deny',
      permissionDecisionReason: '승인 토큰(.agents/approvals)은 사용자가 직접 입력한 /ak:approve·/ak:push·/ak:merge 로만 생성됩니다.',
    };
  }

  // 3) 셸 도구 명령 검사 (Windows: powershell, Unix: bash/shell)
  if (/^(powershell|pwsh|bash|sh|shell|cmd|run_command|terminal)$/i.test(tool)) {
    const cmd = String(args.command || args.cmd || args.script || args.input || args.raw || '');
    if (!cmd) return {};

    // 절대 금지 (deny)
    const denyRules = [
      [/\bgit\s+commit\b[\s\S]*?(?:^|\s)(--no-verify|-n)(?:\s|$)/i, '커밋 훅(승인 잠금·품질 바닥)을 건너뛰는 --no-verify/-n 은 금지되어 있습니다.'],
      [/\bgit\s+push\b[\s\S]*?(?:^|\s)(--force|-f|--force-with-lease)(?:\s|$)/i, '강제 push 는 AI공방에서 금지되어 있습니다.'],
      [/\bgit\s+reset\s+--hard\b/i, '되돌릴 수 없는 git reset --hard 는 사용자가 직접 실행해야 합니다.'],
      [/\bgit\s+clean\b/i, '추적 안 되는 파일을 삭제하는 git clean 은 사용자가 직접 실행해야 합니다.'],
      [/\bgh\s+api\b/i, 'GitHub 쓰기 가능한 gh api 는 금지되어 있습니다 (읽기는 ak github gather 사용).'],
      [/\bgh\s+pr\s+(create|merge|close|reopen|edit|comment|review|ready)\b/i, 'PR 생성·머지는 사용자가 /ak:push·/ak:merge 를 입력한 뒤 ak github 으로만 합니다.'],
      [/\bgh\s+issue\s+(create|close|reopen|edit|comment|delete|transfer)\b/i, 'GitHub 이슈 쓰기는 사용자가 직접 합니다.'],
      [/\bgh\s+(release|repo|workflow|secret|variable|label|gist)\b/i, 'GitHub 저장소 설정·릴리스 쓰기는 사용자가 직접 합니다.'],
      [/\bgh\s+run\s+(rerun|cancel|delete)\b/i, 'GitHub Actions 실행 변경은 사용자가 직접 합니다.'],
      [/\bak(?:\.cmd)?\s+(?:serve|attach)\b|\bserve-attach\b|\.(?:agent-kit|aigongbang)[\/\\]+(?:bin|state)[\/\\]+serve|(?:^|[\s;&|(`'"\/\\])agb(?:\.cmd)?(?=\s|$|[;&|)'"])/i, 'AI공방(agb)·ak serve·ak attach(원격 조종)는 사용자가 직접 씁니다 (승인 잠금 보호).'],
    ];
    for (const [re, reason] of denyRules) {
      if (re.test(cmd)) return { permissionDecision: 'deny', permissionDecisionReason: reason };
    }

    // 사용자 확인 (ask)
    const askRules = [
      [/\bgit\s+push\b/i, 'git push 는 사용자 확인이 필요합니다 (/ak:push 권장).'],
      [/\bgit\s+branch\s+-D\b/, '브랜치 강제 삭제(git branch -D)는 사용자 확인이 필요합니다.'],
      [/\bgit\s+worktree\s+remove\s+--force\b/i, '변경이 남은 worktree 강제 삭제는 사용자 확인이 필요합니다.'],
      [/\bgit\s+config\b/i, 'git 설정 변경(hooksPath 등)은 사용자 확인이 필요합니다.'],
      [/\bgit\s+-c\b/i, 'git -c 옵션 실행은 사용자 확인이 필요합니다.'],
    ];
    for (const [re, reason] of askRules) {
      if (re.test(cmd)) return { permissionDecision: 'ask', permissionDecisionReason: reason };
    }
  }

  return {};
}
