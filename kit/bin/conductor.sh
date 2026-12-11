# 지금 지휘자 판별과 지휘자별 배정 파일 (team.sh·delegate.sh 가 source 한다)
#   AK_CONDUCTOR(ak codex·자리 비움 실행기가 정함) > Claude Code 셸(CLAUDECODE=1) > Codex 셸(CODEX_THREAD_ID) > claude
ak_conductor() {
  if [[ -n "${AK_CONDUCTOR:-}" ]]; then echo "$AK_CONDUCTOR"
  elif [[ "${CLAUDECODE:-}" == 1 ]]; then echo claude
  elif [[ -n "${CODEX_THREAD_ID:-}" ]]; then echo codex
  else echo claude; fi
}
ak_overlay_file() {   # Codex 지휘 중이고 agents.codex.conf 가 있으면 그 경로
  local f="${AGENT_KIT_HOME:-$HOME/.agent-kit}/agents.codex.conf"
  [[ "$(ak_conductor)" == codex && -f "$f" ]] && echo "$f"
  return 0
}
