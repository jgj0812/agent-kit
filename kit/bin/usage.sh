#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# AI 남은 사용량 보기:  bash ~/.agent-kit/bin/usage.sh [--json] [--engine claude|codex|agy|copilot] [--check]
DIR="$(cd "$(dirname "$0")" && pwd)"
KIT_DIR="$(dirname "$DIR")"
[[ -f "$KIT_DIR/agents.conf" ]] && source <(tr -d '\r' < "$KIT_DIR/agents.conf")
source "$DIR/env.sh"
eval "$(sed -n '/^resolve_bin()/,/^}/p' "$DIR/delegate.sh")"
AK_AGY="$(resolve_bin agy "${AGY_BIN:-}" 2>/dev/null)" && export AK_AGY
[[ -n "${CODEX_HOME:-}" ]] && export CODEX_HOME
[[ -n "${COPILOT_HOME:-}" ]] && export COPILOT_HOME
[[ -n "${COPILOT_MONTHLY_AIC:-}" ]] && export COPILOT_MONTHLY_AIC
export USAGE_WARN_PERCENT="${USAGE_WARN_PERCENT:-90}"
command -v node >/dev/null 2>&1 || { echo "node 를 찾지 못했습니다: bash ~/.agent-kit/bin/env.sh --check" >&2; exit 1; }
exec node "$DIR/usage.js" "$@"
