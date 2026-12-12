#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# Claude Code UserPromptExpansion 훅: 사용자가 직접 "/approve <id>" 를 입력했을 때만 승인 토큰을 만든다.
# "/push"·"/merge [방식]" 도 같은 방식 → .agents/approvals/<push|merge>/main (뒤의 낱말은 옵션 — args 에만 남김) (pre-push 훅·ak github merge 가 확인)
# (ak claude 세션에서는 스킬이 플러그인이라 이름이 "ak:approve" 로 온다 — settings.json 의 matcher 도 ak:·agent-kit:·접두사 없음 모두 받는다)
# (에이전트가 Skill 도구로 스킬을 호출할 때는 이 이벤트가 발생하지 않는다.)
# 토큰: <저장소>/.agents/approvals/<id>  — git 훅이 승인 상태 변경 커밋을 허용할 때 확인한다.
INPUT="$(cat)"

field() {  # JSON 최상위 문자열 필드 추출 (node 우선, 없으면 sed 폴백)
  if command -v node >/dev/null 2>&1; then
    node -e 'try{const j=JSON.parse(process.argv[1]);const v=j&&j[process.argv[2]];if(typeof v==="string")process.stdout.write(v);}catch(_){}' "$INPUT" "$1" 2>/dev/null
  else
    printf '%s' "$INPUT" | tr -d '\n' | sed -n "s/.*\"$1\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p"
  fi
}

[[ "$(field expansion_type)" == "slash_command" ]] || exit 0
NAME="$(field command_name)"; NAME="${NAME##*:}"
[[ "$NAME" == approve || "$NAME" == push || "$NAME" == merge ]] || exit 0

ID="$(field command_args | awk '{print $1}')"
[[ "$NAME" != approve ]] && ID=main
[[ "$ID" =~ ^[A-Za-z0-9._-]+$ && "$ID" != "." && "$ID" != ".." ]] || exit 0

ROOT="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
[[ -n "$ROOT" ]] || exit 0
# worktree 안에서 실행됐어도 메인 체크아웃에 기록한다
COMMON="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"
[[ -n "$COMMON" ]] && ROOT="$(dirname "$COMMON")"

DIR="$ROOT/.agents/approvals"; [[ "$NAME" != approve ]] && DIR="$DIR/$NAME"
mkdir -p "$DIR"
printf 'approved-by=user\ncmd=%s\nat=%s\nargs=%s\n' "$NAME" "$(date '+%Y-%m-%d %H:%M:%S')" "$(field command_args)" > "$DIR/$ID"
exit 0
