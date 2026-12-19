#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# macOS·Linux 예약 실행기(launchd·cron)가 부르는 자리 비움 실행기.
# 지휘자(Claude Code·Codex·Antigravity)를 대화 없는 모드로 켜고 자리 비움 스킬을 실행한다.
# 한도·오류로 도중에 끝나면 마감 전이고 할 일이 남았을 때 잠시 기다렸다가 다시 켠다.
#
#   autopilot-run.sh --project <경로> [--duration 6h] [--conductor claude|codex|agy|copilot] [--max-restarts 6] [--retry-wait 30]
set -u

PROJECT=""
DURATION="6h"
CONDUCTOR="claude"
MAX_RESTARTS=6
RETRY_WAIT=30

while (( $# )); do
  case "$1" in
    --project) PROJECT="${2:-}"; shift 2;;
    --duration) DURATION="${2:-6h}"; shift 2;;
    --conductor) CONDUCTOR="${2:-claude}"; shift 2;;
    --max-restarts) MAX_RESTARTS="${2:-6}"; shift 2;;
    --retry-wait) RETRY_WAIT="${2:-30}"; shift 2;;
    -h|--help) sed -n '4,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0;;
    *) echo "모르는 옵션: $1" >&2; exit 2;;
  esac
done

[[ -n "$PROJECT" && -d "$PROJECT" ]] || { echo "--project 경로가 필요합니다: ${PROJECT:-비어 있음}" >&2; exit 2; }
[[ "$CONDUCTOR" =~ ^(claude|codex|agy|copilot)$ ]] || { echo "--conductor 는 claude·codex·agy·copilot 중 하나: $CONDUCTOR" >&2; exit 2; }
[[ "$MAX_RESTARTS" =~ ^[0-9]+$ && "$RETRY_WAIT" =~ ^[0-9]+$ ]] || { echo "--max-restarts·--retry-wait 는 정수여야 합니다" >&2; exit 2; }

PROJECT="$(cd "$PROJECT" && pwd)"
cd "$PROJECT" || exit 2

KIT_DIR="${AGENT_KIT_HOME:-$HOME/.aigongbang}"
# launchd·cron 은 최소 PATH 로 실행되므로 흔한 사용자 경로를 보충한다
for d in "$KIT_DIR/bin" "$HOME/.local/bin" "/opt/homebrew/bin" "/usr/local/bin" "$HOME/.npm-global/bin" "$HOME/.fnm/aliases/default/bin" "$HOME/.nvm/current/bin"; do
  [[ -d "$d" ]] || continue
  case ":$PATH:" in *":$d:"*) ;; *) PATH="$d:$PATH";; esac
done
export PATH
[[ -f "$KIT_DIR/bin/env.sh" ]] && source "$KIT_DIR/bin/env.sh" 2>/dev/null

DIR="$PROJECT/.agents/autopilot"
mkdir -p "$DIR"
LOG="$DIR/runner-$(date '+%Y%m%d-%H%M').log"
log() { printf '[%s] %s\n' "$(date '+%H:%M:%S')" "$*" | tee -a "$LOG"; }
echo "$$" > "$DIR/runner.pid"

ENGINE_BIN="$(command -v "$CONDUCTOR" 2>/dev/null || bash "$KIT_DIR/bin/delegate.sh" --which "$CONDUCTOR" 2>/dev/null || true)"
if [[ -z "$ENGINE_BIN" ]]; then
  log "$CONDUCTOR 를 찾지 못했습니다 (PATH=$PATH)"
  rm -f "$DIR/runner.pid"
  exit 2
fi

export AK_CONDUCTOR="$CONDUCTOR"
export BASH_DEFAULT_TIMEOUT_MS=600000
export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0

LAUNCH="$KIT_DIR/bin/conductor-launch.js"
if ! node "$LAUNCH" "$CONDUCTOR" >/dev/null 2>&1; then
  log "키트 지휘자 준비가 안 됨 (conductor-launch.js $CONDUCTOR) — node ~/.aigongbang/bin/conductor-setup.js $CONDUCTOR"
  rm -f "$DIR/runner.pid"
  exit 2
fi

EXTRA_ARGS=()
if [[ "$CONDUCTOR" == codex ]]; then
  wtd="$(dirname "$PROJECT")/$(basename "$PROJECT").worktrees"
  mkdir -p "$wtd"
  export AK_CODEX_ADDDIR=1
  EXTRA_ARGS=(exec '@KIT@' --json --sandbox workspace-write --add-dir "$wtd" -C "$PROJECT" -c approval_policy=never)
  cx_conf="${CODEX_HOME:-$HOME/.codex}/config.toml"
  if [[ -f "$cx_conf" ]] && grep -qF '[mcp_servers.agent-kit-statusline]' "$cx_conf" 2>/dev/null; then
    EXTRA_ARGS+=(-c 'mcp_servers.agent-kit-statusline.enabled=false')
  fi
  if [[ -f "$PROJECT/.agents/project.conf" ]] && grep -qE '^(SERVICES_UP="[^"]+"|GITHUB_FLOW="?(solo|team)"?)' "$PROJECT/.agents/project.conf" 2>/dev/null; then
    EXTRA_ARGS+=(-c 'sandbox_workspace_write.network_access=true')
  fi
elif [[ "$CONDUCTOR" == agy ]]; then
  wtd="$(dirname "$PROJECT")/$(basename "$PROJECT").worktrees"
  mkdir -p "$wtd"
  EXTRA_ARGS=('@KIT@' --mode accept-edits --add-dir "$wtd" --output-format stream-json)
elif [[ "$CONDUCTOR" == copilot ]]; then
  wtd="$(dirname "$PROJECT")/$(basename "$PROJECT").worktrees"
  mkdir -p "$wtd"
  EXTRA_ARGS=('@KIT@' --add-dir "$wtd" --no-ask-user --output-format json)
fi

AP_SH="$KIT_DIR/bin/autopilot.sh"
bash "$AP_SH" start "$DURATION" --scheduled --conductor "$CONDUCTOR" >/dev/null
LEFT="$(bash "$AP_SH" time-left 2>/dev/null | tail -1)"
log "시작: $PROJECT, 남은 시간 ${LEFT:-?}분, 지휘자=$CONDUCTOR ($ENGINE_BIN)"

cleanup() {
  rm -f "$DIR/runner.pid"
  local st
  st="$(bash "$AP_SH" status --json 2>/dev/null | tail -1)"
  if [[ "$st" == *'"active":true'* ]]; then
    bash "$AP_SH" finish "실행기 종료 (재시작 횟수 소진 또는 중단)" >/dev/null 2>&1 || true
  fi
  log "실행기 끝"
}
trap cleanup EXIT

for (( i=0; i<=MAX_RESTARTS; i++ )); do
  if (( i == 0 )); then args_txt="$DURATION --scheduled"; else args_txt="--scheduled --resume"; fi
  out="$DIR/$CONDUCTOR-$(date '+%Y%m%d-%H%M%S').jsonl"
  run_rc=0
  if [[ "$CONDUCTOR" == codex ]]; then
    prompt="\$ak:autopilot $args_txt"$'\n\n'"(사용자는 자리에 없다.)"
    log "Codex 실행 ($((i+1))회째): \$ak:autopilot $args_txt"
    node "$LAUNCH" codex --run "$ENGINE_BIN" "${EXTRA_ARGS[@]}" "$prompt" >"$out" 2>&1 || run_rc=$?
    log "Codex 종료 (코드 $run_rc)"
  elif [[ "$CONDUCTOR" == agy ]]; then
    prompt="/ak:autopilot $args_txt"$'\n\n'"(사용자는 자리에 없다.)"
    log "Antigravity 실행 ($((i+1))회째): /ak:autopilot $args_txt"
    node "$LAUNCH" agy --run "$ENGINE_BIN" "${EXTRA_ARGS[@]}" -p "$prompt" >"$out" 2>&1 || run_rc=$?
    log "Antigravity 종료 (코드 $run_rc)"
  elif [[ "$CONDUCTOR" == copilot ]]; then
    prompt="/ak:autopilot $args_txt"$'\n\n'"(사용자는 자리에 없다.)"
    log "Copilot 실행 ($((i+1))회째): /ak:autopilot $args_txt"
    node "$LAUNCH" copilot --run "$ENGINE_BIN" "${EXTRA_ARGS[@]}" -p "$prompt" >"$out" 2>&1 || run_rc=$?
    log "Copilot 종료 (코드 $run_rc)"
  else
    prompt="/ak:autopilot $args_txt"
    log "Claude Code 실행 ($((i+1))회째): $prompt"
    node "$LAUNCH" claude --run "$ENGINE_BIN" -p "$prompt" '@KIT@' --permission-mode acceptEdits --permission-prompts none --output-format stream-json --verbose >"$out" 2>&1 || run_rc=$?
    log "Claude Code 종료 (코드 $run_rc)"
  fi
  state="$(bash "$AP_SH" status --json 2>/dev/null | tail -1)"
  if [[ "$state" != *'"active":true'* ]]; then
    log "자리 비움 실행이 정상 종료됨"
    break
  fi
  if [[ "$state" == *'"stop":true'* ]]; then
    log "멈춤 요청 → 마무리"
    bash "$AP_SH" finish "멈춤 요청" >/dev/null 2>&1 || true
    break
  fi
  left="$(bash "$AP_SH" time-left 2>/dev/null | tail -1)"
  left="${left:-0}"
  if (( left <= RETRY_WAIT + 20 )); then
    bash "$AP_SH" finish "지휘자가 도중에 끝났고 다시 켤 시간이 없음" >/dev/null 2>&1 || true
    break
  fi
  bash "$AP_SH" note - 진행 "지휘자($CONDUCTOR)가 도중에 끝남(코드 $run_rc, 한도 또는 오류) → ${RETRY_WAIT}분 뒤 다시 시작" >/dev/null 2>&1 || true
  log "${RETRY_WAIT}분 뒤 다시 시작"
  sleep $(( RETRY_WAIT * 60 ))
done
exit 0
