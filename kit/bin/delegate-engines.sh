# delegate.sh 엔진별 실행 어댑터 모듈 (source 전용)
# 칸(Herdr) 없이 실행할 때는 표준 입력을 닫는다(< /dev/null). 지휘자 도구 셸(ak agy·ak codex·ak bg)처럼 터미널이 아닌 곳에서
# 부르면 codex exec 가 "Reading additional input from stdin..." 으로 입력 끝을 기다리며 제한시간까지 멈춘다.

# JSON 문자열 필드 추출 (jq 없이, 마지막으로 나온 값)
jfield() { local v; v="$(printf '%s' "$2" | sed -n "s/.*\"$1\":\"\(\([^\"\\\\]\|\\\\.\)*\)\".*/\1/p" | sed 's/\\n/ /g; s/\\"/"/g')"; printf '%s' "${v:0:${3:-160}}"; }

# codex exec --json 이벤트를 사람이 읽는 한 줄 요약으로 바꾼다. 모르는 이벤트는 무시(원본은 .jsonl 에 남음)
format_codex_events() {
  local line
  while IFS= read -r line; do
    printf '%s\n' "$line" >> "$JSONL_FILE"
    case "$line" in
      *'"thread.started"'*)                          log "세션 시작" ;;
      *'"item.started"'*'"command_execution"'*)      log "▶ 명령 실행: $(jfield command "$line" 150)" ;;
      *'"item.completed"'*'"command_execution"'*)    log "  └ 종료코드 $(printf '%s' "$line" | sed -n 's/.*"exit_code":\([0-9-]*\).*/\1/p')" ;;
      *'"item.completed"'*'"reasoning"'*)            log "🤔 $(jfield text "$line" 120)" ;;
      *'"item.completed"'*'"agent_message"'*)        log "💬 $(jfield text "$line" 200)" ;;
      *'"item.completed"'*'"file_change"'*)          log "✎ 파일 변경" ;;
      *'"item.completed"'*'"mcp_tool_call"'*)        log "🔧 도구 호출: $(jfield tool "$line" 80)" ;;
      *'"turn.completed"'*)                          log "✔ 응답 완료" ;;
      *'"turn.failed"'*|*'"type":"error"'*)          log "✖ 오류: $(jfield message "$line" 200)" ;;
    esac
  done
}

delegate_stream_cmd_q() {
  printf 'node %q --log %q --out %q --err %q --raw %q' "$KIT_DIR/bin/$1" "$LOG_FILE" "$OUT_FILE" "$ERR_FILE" "$JSONL_FILE"
}

run_engine_codex() {
  local CODEX SANDBOX EFFORT_VAR EFFORT EFFORT_ARGS=() NET_VAR NET NET_NOTE=""
  local MODEL_ARGS=() MODEL_Q="" TO_VAR TIMEOUT ARGS_Q
  CODEX="$(resolve_bin codex "${CODEX_BIN:-}")" || fail "codex 실행 파일을 찾지 못했습니다. bash ~/.aigongbang/bin/herdr-check.sh 또는 env.sh --check 로 확인하고, 필요하면 ~/.aigongbang/agents.conf 의 CODEX_BIN 을 지정하세요."
  SANDBOX="workspace-write"
  [[ $IS_REVIEWER == 1 ]] && SANDBOX="read-only"
  # 역할별 추론 강도: CODEX_EFFORT_<ROLE> (설정이 없으면 가벼운 역할(머리말 light: 되읽기·GitHub 정리)은 low, 다른 검토 역할은 medium, 나머지는 codex 기본값)
  EFFORT_VAR="CODEX_EFFORT_${KEY}"
  if [[ -n "${!EFFORT_VAR+x}" ]]; then EFFORT="${!EFFORT_VAR}"
  elif [[ $RM_LIGHT == 1 ]]; then EFFORT="low"
  elif [[ $IS_REVIEWER == 1 ]]; then EFFORT="medium"
  else EFFORT=""; fi
  [[ -n "$EFFORT" ]] && EFFORT_ARGS=(-c "model_reasoning_effort=\"$EFFORT\"")
  # codex exec 는 사람에게 승인을 물을 수 없어 승인이 필요한 요청을 거절한다 → 승인 정책을 never 로 (권한은 --sandbox 가 그대로 제한)
  # 프로젝트 AGENTS.md 가 32KB 를 넘으면 뒷부분(리뷰 체크리스트 등)이 잘려 읽히므로 한도를 늘린다
  [[ "${CODEX_EXTRA_ARGS:-}" == *approval_policy* ]] || EFFORT_ARGS+=(-c 'approval_policy="never"')
  [[ "${CODEX_EXTRA_ARGS:-}" == *project_doc_max_bytes* ]] || EFFORT_ARGS+=(-c "project_doc_max_bytes=${CODEX_PROJECT_DOC_MAX_BYTES:-131072}")
  # 네트워크: 샌드박스는 기본으로 네트워크(localhost 포함)를 막는다. CODEX_NETWORK_<ROLE>=on|off|auto
  #   auto(기본): 의존 서비스(SERVICES_*)를 띄운 테스트·구현 실행이면 켠다 — 테스트가 localhost 의 DB 에 접속해야 하므로
  NET_VAR="CODEX_NETWORK_${KEY}"; NET="${!NET_VAR:-auto}"
  if [[ "$SANDBOX" == workspace-write && ( "$NET" == on || ( "$NET" == auto && $SERVICES_ON == 1 ) ) ]]; then
    EFFORT_ARGS+=(-c 'sandbox_workspace_write.network_access=true'); NET_NOTE=", 네트워크 켬"
  fi
  # 키트 상태줄 제공자(MCP)는 지휘자 화면용이라 작업자 실행에서는 켜지 않는다
  grep -qF '[mcp_servers.agent-kit-statusline]' "${CODEX_HOME:-$HOME/.codex}/config.toml" 2>/dev/null && EFFORT_ARGS+=(-c 'mcp_servers.agent-kit-statusline.enabled=false')
  # 역할별 모델은 공통 설정(CODEX_EXTRA_ARGS 의 -m)보다 뒤에 붙여 우선하게 한다
  [[ -n "$MODEL" ]] && { MODEL_ARGS=(-m "$MODEL"); MODEL_Q="$(printf '%q ' "${MODEL_ARGS[@]}")"; }
  TO_VAR="CODEX_TIMEOUT_${KEY}"; TIMEOUT="${!TO_VAR:-${CODEX_TIMEOUT:-20m}}"   # 역할별: CODEX_TIMEOUT_<ROLE>
  log "codex 시작 (모델=${MODEL:-기본}, sandbox=$SANDBOX${NET_NOTE:-}, effort=${EFFORT:-기본}, 제한시간=$TIMEOUT)"
  RC=99
  if herdr_wanted; then
    # 패널에서는 사람이 읽는 기본 출력으로 실행 (--json 없이)
    ARGS_Q="$(printf '%q ' --sandbox "$SANDBOX" -C "$WORKDIR" -o "$OUT_FILE" ${EFFORT_ARGS[@]+"${EFFORT_ARGS[@]}"})"
    write_runner "$OUT_FILE.run.sh" "$(timeout_prefix "$TIMEOUT")$(printf '%q' "$CODEX") exec $ARGS_Q ${CODEX_EXTRA_ARGS:-} $MODEL_Q \"\$(cat $(printf '%q' "$FULL_PROMPT_FILE"))\" 2>&1 | tee $(printf '%q' "$ERR_FILE"); ( exit \${PIPESTATUS[0]} )"
    run_in_herdr "$OUT_FILE.run.sh" "$(to_seconds "$TIMEOUT")" || RC=99
  fi
  if [[ $RC == 99 ]]; then rm -f "$OUT_FILE.pane"
    # shellcheck disable=SC2086
    run_timeout "$TIMEOUT" "$CODEX" exec --json --sandbox "$SANDBOX" -C "$WORKDIR" -o "$OUT_FILE" \
      ${EFFORT_ARGS[@]+"${EFFORT_ARGS[@]}"} ${CODEX_EXTRA_ARGS:-} ${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"} \
      "$FULL_PROMPT" < /dev/null 2> "$ERR_FILE" | node "$KIT_DIR/bin/evidence.js" events | format_codex_events
    RC=${PIPESTATUS[0]}
  fi
}

run_engine_agy() {
  local TO_VAR TO_DEF agy_to MODE_ARGS=() AGY_ARGS=() MODEL_ARGS=() MODEL_Q="" ARGS_Q PROMPT_Q CMD STREAM_Q
  # 위임 실행에서는 agy 자체 업데이트 점검을 끈다: 점검기가 Windows 에서 새 터미널 창을 띄운다 (usage.js 참고).
  # 업데이트는 사용자가 직접 여는 ak agy 지휘자 세션에서 받는다. 값은 'true' 여야 한다
  local -x AGY_CLI_DISABLE_AUTO_UPDATE=true
  AGY="$(resolve_bin agy "${AGY_BIN:-}")" || fail "agy 실행 파일을 찾지 못했습니다. PowerShell 에서 (Get-Command agy).Source 로 경로를 확인해 ~/.aigongbang/agents.conf 의 AGY_BIN 에 넣어 주세요."
  # 역할별 제한시간: AGY_TIMEOUT_<ROLE>, 없으면 AGY_TIMEOUT (머리말 long_running 인 구현은 테스트를 여러 번 돌리므로 기본 60m)
  TO_VAR="AGY_TIMEOUT_${KEY}"; TO_DEF=30m; [[ $RM_LONG_RUNNING == 1 ]] && TO_DEF=60m
  agy_to="${!TO_VAR:-${AGY_TIMEOUT:-$TO_DEF}}"
  [[ $IS_REVIEWER == 1 && -n "${AGY_REVIEWER_MODE:-}" ]] && MODE_ARGS=(--mode "$AGY_REVIEWER_MODE")
  AGY_ARGS=(--print-timeout "${agy_to:-30m}" ${MODE_ARGS[@]+"${MODE_ARGS[@]}"})
  [[ -n "$MODEL" ]] && { MODEL_ARGS=(--model "$MODEL"); MODEL_Q="$(printf '%q ' "${MODEL_ARGS[@]}")"; }
  # 진행 화면: node 가 있으면 stream-json 이벤트를 실시간으로 풀어서 보여준다 (도구 실행, 응답 텍스트)
  STREAM=0
  if [[ "${AGY_STREAM:-auto}" != "off" ]] && command -v node >/dev/null 2>&1 && [[ -f "$KIT_DIR/bin/agy-stream.js" ]]; then STREAM=1; fi
  log "agy 시작 (모델=${MODEL:-기본}, 제한시간=${agy_to:-30m}, 진행 표시=$([[ $STREAM == 1 ]] && echo 실시간 || echo '끝날 때 한 번에'))"
  RC=99
  # agy 는 작업 폴더 지정 옵션 대신 현재 폴더를 쓰므로 cd 후 실행한다.
  if herdr_wanted; then
    ARGS_Q="$(printf '%q ' "${AGY_ARGS[@]}")"
    PROMPT_Q="\"\$(cat $(printf '%q' "$FULL_PROMPT_FILE"))\""
    if [[ $STREAM == 1 ]]; then
      STREAM_Q="$(delegate_stream_cmd_q agy-stream.js)"
      CMD="AGY_CLI_DISABLE_AUTO_UPDATE=true $(printf '%q' "$AGY") $ARGS_Q ${AGY_EXTRA_ARGS:-} $MODEL_Q --output-format stream-json -p $PROMPT_Q 2>>$(printf '%q' "$ERR_FILE") | $STREAM_Q; ( exit \$(( \${PIPESTATUS[0]} ? \${PIPESTATUS[0]} : \${PIPESTATUS[1]} )) )"
    else
      CMD="AGY_CLI_DISABLE_AUTO_UPDATE=true $(printf '%q' "$AGY") $ARGS_Q ${AGY_EXTRA_ARGS:-} $MODEL_Q -p $PROMPT_Q > >(tee $(printf '%q' "$OUT_FILE")) 2> >(tee $(printf '%q' "$ERR_FILE") >&2)"
    fi
    write_runner "$OUT_FILE.run.sh" "$CMD"
    run_in_herdr "$OUT_FILE.run.sh" "$(to_seconds "${agy_to:-30m}")" || RC=99
    sleep 1   # tee / node 가 파일을 다 쓸 때까지
  fi
  if [[ $RC == 99 ]]; then rm -f "$OUT_FILE.pane"
    if [[ $STREAM == 1 ]]; then
      # shellcheck disable=SC2086
      ( cd "$WORKDIR" && "$AGY" "${AGY_ARGS[@]}" ${AGY_EXTRA_ARGS:-} ${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"} --output-format stream-json -p "$FULL_PROMPT" < /dev/null ) 2>> "$ERR_FILE" \
        | node "$KIT_DIR/bin/agy-stream.js" --log "$LOG_FILE" --out "$OUT_FILE" --err "$ERR_FILE" --raw "$JSONL_FILE" > /dev/null
      RC=$(( PIPESTATUS[0] ? PIPESTATUS[0] : PIPESTATUS[1] ))
    else
      # shellcheck disable=SC2086
      ( cd "$WORKDIR" && "$AGY" "${AGY_ARGS[@]}" ${AGY_EXTRA_ARGS:-} ${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"} -p "$FULL_PROMPT" < /dev/null ) > "$OUT_FILE" 2> "$ERR_FILE"
      RC=$?
    fi
  fi
}

run_engine_copilot() {
  local COPILOT CP_ARGS=() EFFORT_VAR EFFORT MODEL_ARGS=() MODEL_Q="" TO_VAR TO_DEF CTIMEOUT
  local APPR_MAIN APPR_DIR APPR_STAMP CP_EXTRA=() CP_Q STREAM_Q PROMPT_Q CMD t
  # GitHub Copilot CLI: copilot -p (비대화형). 권한은 허용 목록으로만 연다 (copilot-args.js — --allow-all-tools 는 쓰지 않음)
  COPILOT="$(resolve_bin copilot "${COPILOT_BIN:-}")" || fail "copilot 실행 파일을 찾지 못했습니다. PowerShell 에서 (Get-Command copilot).Source 로 경로를 확인해 ~/.aigongbang/agents.conf 의 COPILOT_BIN 에 넣어 주세요."
  mapfile -t CP_ARGS < <(node "$KIT_DIR/bin/copilot-args.js" "$ROLE" "$WORKDIR" $( (( SERVICES_ON )) && echo --services) | tr -d '\r')
  [[ ${#CP_ARGS[@]} -gt 0 ]] || fail "copilot 권한 인자를 만들지 못했습니다 (node $KIT_DIR/bin/copilot-args.js)"
  # 역할별 추론 강도: COPILOT_EFFORT_<ROLE> (none|minimal|low|medium|high|xhigh|max, 없으면 가벼운 역할(머리말 light)은 low, 나머지는 모델 기본)
  EFFORT_VAR="COPILOT_EFFORT_${KEY}"
  if [[ -n "${!EFFORT_VAR+x}" ]]; then EFFORT="${!EFFORT_VAR}"
  elif [[ $RM_LIGHT == 1 ]]; then EFFORT="low"
  else EFFORT=""; fi
  [[ -n "$EFFORT" ]] && CP_ARGS+=(--reasoning-effort "$EFFORT")
  [[ -n "$MODEL" ]] && { MODEL_ARGS=(--model "$MODEL"); MODEL_Q="$(printf '%q ' "${MODEL_ARGS[@]}")"; }
  TO_VAR="COPILOT_TIMEOUT_${KEY}"; TO_DEF=30m; [[ $RM_LONG_RUNNING == 1 ]] && TO_DEF=60m
  CTIMEOUT="${!TO_VAR:-${COPILOT_TIMEOUT:-$TO_DEF}}"
  STREAM=0
  [[ "${COPILOT_STREAM:-auto}" != "off" ]] && command -v node >/dev/null 2>&1 && [[ -f "$KIT_DIR/bin/copilot-stream.js" ]] && STREAM=1
  # 승인 토큰 감시: Copilot 의 셸은 샌드박스가 없어 작업 폴더 밖에도 쓸 수 있다 → 실행 중에 생기거나 바뀐 토큰은 무효로 돌린다
  APPR_MAIN="$(cd "$WORKDIR" && git rev-parse --path-format=absolute --git-common-dir 2>/dev/null | sed 's#/\.git$##')"
  APPR_DIR="${APPR_MAIN:+$APPR_MAIN/.agents/approvals}"; APPR_STAMP="$OUT_FILE.apprstamp"; : > "$APPR_STAMP"
  log "copilot 시작 (모델=${MODEL:-기본}, 추론=${EFFORT:-기본}, 권한=$([[ $IS_REVIEWER == 1 ]] && echo '읽기 전용' || echo '파일 쓰기+허용 명령'), 제한시간=$CTIMEOUT)"
  RC=99
  # 덧붙일 옵션은 배열로 (괄호가 든 --allow-tool=shell(...) 도 칸 명령 문자열에서 깨지지 않게 따옴표 처리)
  read -r -a CP_EXTRA <<<"${COPILOT_EXTRA_ARGS:-}"; CP_ARGS+=(${CP_EXTRA[@]+"${CP_EXTRA[@]}"})
  CP_Q="$(printf '%q ' -C "$WORKDIR" "${CP_ARGS[@]}")"
  STREAM_Q="$(delegate_stream_cmd_q copilot-stream.js)"
  if herdr_wanted; then
    PROMPT_Q="\"\$(cat $(printf '%q' "$FULL_PROMPT_FILE"))\""
    if [[ $STREAM == 1 ]]; then
      CMD="$(timeout_prefix "$CTIMEOUT")$(printf '%q' "$COPILOT") $CP_Q $MODEL_Q --output-format json -p $PROMPT_Q 2>>$(printf '%q' "$ERR_FILE") | $STREAM_Q; ( exit \$(( \${PIPESTATUS[0]} ? \${PIPESTATUS[0]} : \${PIPESTATUS[1]} )) )"
    else
      CMD="$(timeout_prefix "$CTIMEOUT")$(printf '%q' "$COPILOT") $CP_Q $MODEL_Q -s -p $PROMPT_Q > >(tee $(printf '%q' "$OUT_FILE")) 2> >(tee $(printf '%q' "$ERR_FILE") >&2)"
    fi
    write_runner "$OUT_FILE.run.sh" "$CMD"
    run_in_herdr "$OUT_FILE.run.sh" "$(to_seconds "$CTIMEOUT")" || RC=99
    sleep 1
  fi
  if [[ $RC == 99 ]]; then rm -f "$OUT_FILE.pane"
    if [[ $STREAM == 1 ]]; then
      # shellcheck disable=SC2086
      run_timeout "$CTIMEOUT" "$COPILOT" -C "$WORKDIR" "${CP_ARGS[@]}" ${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"} --output-format json -p "$FULL_PROMPT" < /dev/null 2>> "$ERR_FILE" \
        | node "$KIT_DIR/bin/copilot-stream.js" --log "$LOG_FILE" --out "$OUT_FILE" --err "$ERR_FILE" --raw "$JSONL_FILE" > /dev/null
      RC=$(( PIPESTATUS[0] ? PIPESTATUS[0] : PIPESTATUS[1] ))
    else
      # shellcheck disable=SC2086
      run_timeout "$CTIMEOUT" "$COPILOT" -C "$WORKDIR" "${CP_ARGS[@]}" ${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"} -s -p "$FULL_PROMPT" < /dev/null > "$OUT_FILE" 2> "$ERR_FILE"
      RC=$?
    fi
  fi
  if [[ -n "$APPR_DIR" && -d "$APPR_DIR" ]]; then
    while IFS= read -r t; do
      [[ -n "$t" ]] || continue
      mv -f "$t" "$t.suspect-$(date +%Y%m%d-%H%M%S)" 2>/dev/null
      APPR_TAMPER="${APPR_TAMPER:+$APPR_TAMPER, }${t#"$APPR_DIR"/}"
    done < <(find "$APPR_DIR" -type f ! -name '*.suspect-*' -newer "$APPR_STAMP" 2>/dev/null)
    if [[ -n "${APPR_TAMPER:-}" ]]; then log "⚠ copilot 실행 중에 승인 토큰이 생기거나 바뀜 → 무효로 돌림: $APPR_TAMPER"; fi
  fi
  rm -f "$APPR_STAMP"
}

run_engine_claude() {
  local CLAUDE TO_VAR CTIMEOUT CL_ARGS=() MODEL_ARGS=() MODEL_Q="" CL_SET STREAM_Q CMD
  # Claude 가 지휘자가 아닐 때: claude -p 를 외부 엔진으로 (프로젝트 .claude/settings.json 의 허용 목록을 따른다)
  CLAUDE="$(command -v claude 2>/dev/null || command -v claude.exe 2>/dev/null)" || fail "claude 실행 파일을 찾지 못했습니다 (Claude Code 설치 확인)."
  TO_VAR="CLAUDE_TIMEOUT_${KEY}"; CTIMEOUT="${!TO_VAR:-${CLAUDE_TIMEOUT:-30m}}"
  if [[ $IS_REVIEWER == 1 ]]; then CL_ARGS=(--permission-mode default --disallowedTools "Edit,Write,NotebookEdit")
  else CL_ARGS=(--permission-mode acceptEdits); fi
  [[ -n "$MODEL" && "$MODEL" != inherit ]] && { MODEL_ARGS=(--model "$MODEL"); MODEL_Q="$(printf '%q ' "${MODEL_ARGS[@]}")"; }
  # 처음 보는 폴더(worktree·임시 폴더)는 Claude Code 가 "신뢰 안 된 폴더"로 보고 프로젝트 .claude/settings.json 의 허용 목록을 무시한다
  # → 그 폴더의 허용·거부 목록을 --settings 로 직접 넘긴다 (테스트 명령 등이 거부되지 않게)
  CL_SET="$OUT_FILE.claude-settings.json"
  if node -e 'const fs=require("fs"),p=require("path");const w=process.argv[1];const P={allow:[],deny:[],ask:[]};let n=0;
    for(const f of [".claude/settings.json",".claude/settings.local.json"]){try{const j=JSON.parse(fs.readFileSync(p.join(w,f),"utf8").replace(/^\uFEFF/,""));const q=j.permissions||{};for(const k of ["allow","deny","ask"])for(const r of q[k]||[]){P[k].push(r);n++}}catch(e){}}
    if(!n)process.exit(1);fs.writeFileSync(process.argv[2],JSON.stringify({permissions:P}))' "$WORKDIR" "$CL_SET" 2>/dev/null; then
    CL_ARGS+=(--settings "$CL_SET")
  fi
  log "claude -p 시작 (모델=${MODEL:-기본}, 권한=${CL_ARGS[1]}, 제한시간=$CTIMEOUT)"
  RC=99
  STREAM_Q="$(delegate_stream_cmd_q claude-stream.js)"
  if herdr_wanted; then
    CMD="cd $(printf '%q' "$WORKDIR") && $(timeout_prefix "$CTIMEOUT")env -u CLAUDECODE $(printf '%q' "$CLAUDE") -p $(printf '%q ' "${CL_ARGS[@]}") $MODEL_Q ${CLAUDE_EXTRA_ARGS:-} --output-format stream-json --verbose < $(printf '%q' "$FULL_PROMPT_FILE") 2>>$(printf '%q' "$ERR_FILE") | $STREAM_Q; ( exit \$(( \${PIPESTATUS[0]} ? \${PIPESTATUS[0]} : \${PIPESTATUS[1]} )) )"
    write_runner "$OUT_FILE.run.sh" "$CMD"
    run_in_herdr "$OUT_FILE.run.sh" "$(to_seconds "$CTIMEOUT")" || RC=99
    sleep 1
  fi
  if [[ $RC == 99 ]]; then rm -f "$OUT_FILE.pane"
    # shellcheck disable=SC2086
    ( cd "$WORKDIR" && run_timeout "$CTIMEOUT" env -u CLAUDECODE "$CLAUDE" -p "${CL_ARGS[@]}" ${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"} ${CLAUDE_EXTRA_ARGS:-} \
        --output-format stream-json --verbose < "$FULL_PROMPT_FILE" ) 2>> "$ERR_FILE" \
      | node "$KIT_DIR/bin/claude-stream.js" --log "$LOG_FILE" --out "$OUT_FILE" --err "$ERR_FILE" --raw "$JSONL_FILE" > /dev/null
    RC=$(( PIPESTATUS[0] ? PIPESTATUS[0] : PIPESTATUS[1] ))
  fi
}

run_engine_watch() {
  # Claude 서브에이전트 진행 화면 (subagent-hook.js 가 백그라운드로 부름). Herdr 가 아니면 아무것도 하지 않는다
  [[ -n "${AK_WATCH_CMD:-}" ]] || exit 2
  herdr_wanted || { LOGGED_END=1; exit 0; }
  write_runner "$OUT_FILE.run.sh" "$AK_WATCH_CMD"
  run_in_herdr "$OUT_FILE.run.sh" 86400 || true
  LOGGED_END=1; exit 0
}

run_engine_custom() {
  local CMD_VAR="CUSTOM_${KEY}_CMD" TEMPLATE CMD
  TEMPLATE="${!CMD_VAR:-}"
  [[ -n "$TEMPLATE" ]] || { echo "$CMD_VAR is empty in $CONF" >&2; exit 2; }
  CMD="${TEMPLATE//\{WORKDIR\}/$WORKDIR}"
  CMD="${CMD//\{PROMPT_FILE\}/$FULL_PROMPT_FILE}"
  CMD="${CMD//\{OUT_FILE\}/$OUT_FILE}"
  log "custom 명령 시작"
  bash -c "$CMD" < /dev/null 2> "$ERR_FILE"
  RC=$?
}

run_delegate_engine() {
  RC=0
  case "$ENGINE" in
    codex)   run_engine_codex ;;
    agy)     run_engine_agy ;;
    copilot) run_engine_copilot ;;
    claude)  run_engine_claude ;;
    watch)   run_engine_watch ;;
    custom)  run_engine_custom ;;
    *)
      echo "unknown engine '$ENGINE' for role '$ROLE' (use claude|codex|agy|copilot|custom)" >&2
      exit 2
      ;;
  esac
}
