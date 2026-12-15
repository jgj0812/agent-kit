# delegate.sh 장애 대체·재시도·통계 기록 모듈 (source 전용)
# 바깥 실행이 엔진을 고르고, 실제 일은 AK_FB_CHILD=1 로 delegate.sh 자기 자신을 다시 불러 한다.
#  - agents.conf 의 DISABLED_ENGINES(team.sh disable)에 든 엔진이면 처음부터 대신할 엔진으로.
#  - 엔진 실행 실패(1)·사용량 기준 초과(8)이고 작업 폴더가 그대로면: 자리 비움 중(AUTO_FALLBACK=autopilot, 기본) 또는
#    AUTO_FALLBACK=always 이면 다음 엔진으로 다시 맡기고, 아니면 대신할 엔진을 알려 주고 끝낸다 (지휘자가 사용자에게 묻는다).
#  - 테스트 작성자 ≠ 구현자 규칙은 이 기능에서 다른 역할이 "실제로" 쓴 엔진(<결과파일>.engine) 기준으로 지킨다.
#  - 실제로 맡은 엔진은 <결과파일>.engine 에 남는다. AK_ENGINE 을 직접 준 실행(/doctor 등)은 대체하지 않는다.

delegate_run_with_fallback() {
  local self="$1"
  local ENG_FILE="$OUT_FILE.engine"
  local FB_MAIN FB_AUTO=0 retries=0 FB_PRE FB_ENG="$ENGINE" FB_TRIED="" FB_EXPLICIT="${AK_ENGINE:-}"
  local STATS_DIR="" attempt=0 stats_before="" stats_start="" stats_model_var="" stats_model=""
  local FB_BEFORE="" rc=0 n=""

  FB_MAIN="$(cd "$WORKDIR" 2>/dev/null && git rev-parse --path-format=absolute --git-common-dir 2>/dev/null | sed 's#/\.git$##')"
  case "${AUTO_FALLBACK:-autopilot}" in
    always) FB_AUTO=1;;
    autopilot) [[ -n "$FB_MAIN" && -f "$FB_MAIN/.agents/autopilot/current.env" ]] && FB_AUTO=1;;
  esac
  : > "$LOG_FILE"   # 지난 실행의 대체 안내가 이번 실행에 섞이지 않게 (실제 실행이 헤더를 쓰고 이 실행의 안내를 다시 붙인다)
  if [[ -n "${BUDGET_RETRIES:-}" && ! "$BUDGET_RETRIES" =~ ^[0-9]+$ ]]; then echo "BUDGET_RETRIES 설정 확인" >&2; exit 2; fi

  checkpoint_run() {
    [[ "$ROLE" != doctor && "$FB_PRE" != "$OUT_FILE" && -d "$FB_MAIN/.agents" ]] || return 0
    local id; id="$(basename "$FB_PRE")"
    [[ -f "$FB_MAIN/specs/$id/spec.md" ]] || return 0
    (cd "$WORKDIR" && node "$KIT_DIR/bin/checkpoint.js" save "$id" "$@" >/dev/null) || echo "복구 지점 기록 실패" >&2
  }
  FB_PRE="${OUT_FILE%-$ROLE.out.md}"
  fb_used() {   # 역할 → 이 기능에서 실제로 쓴 엔진 (기록이 없으면 지금 배정)
    if [[ "$FB_PRE" != "$OUT_FILE" && -f "$FB_PRE-$1.out.md.engine" ]]; then head -1 "$FB_PRE-$1.out.md.engine" | tr -d '\r'
    elif [[ "$FB_PRE" == */parallel/*/T*/* && -f "$FB_MAIN/.agents/runs/${FB_PRE##*/}-$1.out.md.engine" ]]; then
      head -1 "$FB_MAIN/.agents/runs/${FB_PRE##*/}-$1.out.md.engine" | tr -d '\r'
    else bash "$KIT_DIR/bin/team.sh" get "$1" 2>/dev/null | cut -f1; fi
  }
  fb_next() {   # $1 = 이미 시도한 엔진들(쉼표). 자동으로 넘길 때는 경고 없는 배정만 (리뷰어 = 구현자 같은 것은 사람이 정함)
    bash "$KIT_DIR/bin/team.sh" fallback "$ROLE" --exclude "$1" --tw "$(fb_used test-writer)" --im "$(fb_used implementer)" --rv "$(fb_used reviewer)" \
      $( (( FB_AUTO )) && [[ "${2:-}" == auto ]] && echo --strict ) 2>/dev/null
  }
  fb_snap() { git -C "$WORKDIR" status --porcelain 2>/dev/null; git -C "$WORKDIR" rev-parse HEAD 2>/dev/null; }
  fb_note() {
    echo "ℹ $*" >&2; printf '[%s] ℹ %s\n' "$(date '+%H:%M:%S')" "$*" >> "$LOG_FILE"
    (( FB_AUTO )) && [[ -n "$FB_MAIN" && -f "$FB_MAIN/.agents/autopilot/current.env" ]] && \
      (cd "$WORKDIR" && bash "$KIT_DIR/bin/autopilot.sh" note "$(basename "$FB_PRE")" 대체 "$*" >/dev/null 2>&1)
    true
  }

  # 통계는 프로젝트의 Git 제외 경로에만 쓴다. 진단·감시와 키트 밖 실행은 제외한다.
  if [[ "$ROLE" != doctor && -n "$FB_MAIN" && -d "$FB_MAIN/.agents" && "${STATS_ENABLED:-on}" != off ]] &&
     command -v node >/dev/null && git -C "$FB_MAIN" check-ignore -q .agents/runs/stats.jsonl 2>/dev/null; then
    STATS_DIR="$FB_MAIN/.agents/runs"
  fi
  if [[ -z "$FB_EXPLICIT" && " ${DISABLED_ENGINES:-} " == *" $FB_ENG "* ]]; then
    n="$(fb_next "$FB_ENG")" || { echo "✖ $ROLE 의 엔진 '$FB_ENG' 가 꺼져 있고 대신할 엔진이 없습니다 (team.sh show)" >&2; exit 2; }
    fb_note "$ROLE: '$FB_ENG' 는 꺼져 있음(team.sh disable) → $n 이(가) 맡음"; FB_TRIED="$FB_ENG"; FB_ENG="$n"
  fi
  while :; do
    echo "$FB_ENG" > "$ENG_FILE"
    FB_BEFORE="$(fb_snap)"
    if [[ -n "$STATS_DIR" ]]; then
      attempt=$((attempt+1))
      stats_before="$(git --no-optional-locks -C "$WORKDIR" status --porcelain --untracked-files=all 2>/dev/null)" || stats_before="?"
      stats_start="$(date +%s)"
    fi
    checkpoint_run before "$ROLE"
    if [[ "$FB_ENG" == "$ENGINE" ]]; then AK_FB_CHILD=1 AK_ENGINE="$FB_ENG" bash "$self" "$ROLE" "$WORKDIR" "$PROMPT_FILE" "$OUT_FILE"; rc=$?
    else AK_FB_CHILD=1 AK_ENGINE="$FB_ENG" AK_MODEL="" bash "$self" "$ROLE" "$WORKDIR" "$PROMPT_FILE" "$OUT_FILE"; rc=$?; fi
    checkpoint_run after "$ROLE" "$rc"
    if [[ -n "$STATS_DIR" ]]; then
      # 사후 검사까지 반영한 종료코드를 기록한다. 다음 시도가 원본 이벤트를 덮어쓰기 전이다.
      stats_model_var="$(printf %s "$FB_ENG" | tr a-z A-Z)_MODEL_${KEY}"
      stats_model="${!stats_model_var:-}"
      if [[ "$FB_ENG" == "$ENGINE" ]]; then stats_model="$MODEL"; fi
      printf '%s' "$stats_before" | node "$KIT_DIR/bin/stats-record.js" "$STATS_DIR" "$WORKDIR" "$OUT_FILE" \
        "$ROLE" "$ENGINE" "$FB_ENG" "$stats_start" "$(date +%s)" "$attempt" "$rc" "${STATS_RETENTION_DAYS:-0}" "$stats_model" \
        >/dev/null 2>&1 || echo "⚠ 위임 통계를 저장하지 못했습니다." >&2
    fi
    [[ -n "$FB_EXPLICIT" ]] && exit $rc
    case $rc in 1|8) ;; *) exit $rc;; esac
    FB_TRIED="${FB_TRIED:+$FB_TRIED,}$FB_ENG"
    if [[ "$(fb_snap)" != "$FB_BEFORE" ]]; then
      fb_note "$ROLE: '$FB_ENG' 실행이 실패했지만 작업 폴더에 변경이 남아 있어 다른 엔진으로 넘기지 않음 — 변경을 확인하세요"; exit $rc
    fi
    n="$(fb_next "$FB_TRIED" auto)" || { fb_note "$ROLE: '$FB_ENG' 실행 실패, 규칙을 지키며 대신할 엔진 없음 (시도: $FB_TRIED) — 사람이 정해야 함"; exit $rc; }
    if [[ -n "${BUDGET_RETRIES:-}" ]] && (( retries >= 10#$BUDGET_RETRIES )); then fb_note "재시도 예산 소진"; exit "$rc"; fi
    retries=$((retries+1))
    if (( FB_AUTO )); then
      fb_note "$ROLE: '$FB_ENG' 실행 실패(종료코드 $rc) → $n 이(가) 대신 맡음$([[ $n == claude ]] && echo ' (Claude 서브에이전트)')"; FB_ENG="$n"
    else
      fb_note "$ROLE: '$FB_ENG' 실행 실패(종료코드 $rc). 대신 맡을 수 있는 엔진: $n — 이번만: AK_ENGINE=$n 로 다시 실행 / 계속 못 쓰면: team.sh disable $FB_ENG"
      exit $rc
    fi
  done
}
