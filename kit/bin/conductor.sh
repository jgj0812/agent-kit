# 지금 지휘자 판별과 지휘자별 배정 파일 (team.sh·delegate.sh 가 source 한다)
#   AK_CONDUCTOR(ak claude·ak codex·ak agy·자리 비움 실행기가 정함) > Claude Code 셸(CLAUDECODE=1)
#   > Antigravity 셸(ANTIGRAVITY_AGENT=1) > Codex 셸(CODEX_THREAD_ID) > claude
ak_conductor() {
  if [[ -n "${AK_CONDUCTOR:-}" ]]; then echo "$AK_CONDUCTOR"
  elif [[ "${CLAUDECODE:-}" == 1 ]]; then echo claude
  elif [[ "${ANTIGRAVITY_AGENT:-}" == 1 ]]; then echo agy
  elif [[ -n "${CODEX_THREAD_ID:-}" ]]; then echo codex
  else echo claude; fi
}
ak_conductor_label() { case "${1:-$(ak_conductor)}" in codex) echo Codex;; agy) echo Antigravity;; copilot) echo Copilot;; *) echo "Claude Code";; esac; }
ak_overlay_file() {   # Codex·Antigravity·Copilot 지휘 중이고 agents.<지휘자>.conf 가 있으면 그 경로
  local c; c="$(ak_conductor)"
  [[ $c == codex || $c == agy || $c == copilot ]] || return 0
  local f="${AGENT_KIT_HOME:-$HOME/.aigongbang}/agents.$c.conf"
  [[ -f "$f" ]] && echo "$f"
  return 0
}
