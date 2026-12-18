# delegate.sh 공용 실행 파일 탐색·Herdr 패널/App 배치 모듈 (source 전용)
# delegate.sh·herdr-check.sh·runs.sh·usage.sh 가 source 한다.
source "$(dirname "${BASH_SOURCE[0]}")/role-meta.sh"   # role_label 이 지침 머리말을 읽는다

# 실행 파일 찾기: Git Bash 에서 안 보이는 Windows 설치(npm 의 .cmd, 앱 실행 별칭 .exe 등)까지 찾는다
# 설정에 CODEX_BIN / AGY_BIN / COPILOT_BIN 이 있으면 그 경로를 우선 쓴다
resolve_bin() {  # $1 = 이름, $2 = 설정된 경로(선택)
  local name="$1" given="${2:-}" c
  if [[ -n "$given" ]]; then
    c="$(cygpath -u "$given" 2>/dev/null || printf '%s' "$given")"
    [[ -f "$c" ]] && { printf '%s' "$c"; return 0; }
  fi
  for c in "$name" "$name.cmd" "$name.exe"; do
    command -v "$c" >/dev/null 2>&1 && { command -v "$c"; return 0; }
  done
  # fnm/nvm 같은 Node 버전 관리자로 npm 전역 설치한 경우: 창마다 바뀌는 임시 PATH 대신 "기본 버전" 고정 경로를 쓴다
  local d fnm_dirs=()
  for d in "${FNM_DIR:-}" "${APPDATA:-}/fnm" "${LOCALAPPDATA:-}/fnm" "$HOME/.fnm" "$HOME/.local/share/fnm"; do
    [[ -n "$d" && "$d" != "/fnm" ]] && fnm_dirs+=("$d/aliases/default" "$d/aliases/default/bin")
  done
  local cands=("${APPDATA:-}/npm/$name.cmd" "${LOCALAPPDATA:-}/Microsoft/WindowsApps/$name.exe"
           "${LOCALAPPDATA:-}/Programs/$name/$name.exe" "$HOME/.local/bin/$name" "$HOME/.cargo/bin/$name"
           "${LOCALAPPDATA:-}/Programs/herdr-core/$name.exe" "${LOCALAPPDATA:-}/Programs/herdr-core/bin/$name.exe"
           "${LOCALAPPDATA:-}/Programs/herdr-app/$name.exe" "${LOCALAPPDATA:-}/GitHubCopilotCLI/$name.exe"
           "${NVM_SYMLINK:-/nonexistent}/$name.cmd")
  for d in "${fnm_dirs[@]+"${fnm_dirs[@]}"}"; do cands+=("$d/$name.cmd" "$d/$name"); done
  for c in "${cands[@]}"; do
    c="$(cygpath -u "$c" 2>/dev/null || printf '%s' "$c")"
    [[ -e "$c" ]] && { printf '%s' "$c"; return 0; }
  done
  return 1
}

winpath() { cygpath -m "$1" 2>/dev/null || printf '%s' "$1"; }

# HERDR_PANE_ID 는 셸이 시작될 때 정해진다. 그 뒤 Herdr 가 작업공간 id 를 바꾸면(작업공간을 닫거나 다시 붙음 등)
# 지휘자(Claude Code·Codex)가 물려준 값이 사라진 패널을 가리켜 칸을 열지 못한다 → 지금 있는 패널로 고친다
herdr_fix_pane() {
  herdr pane get "$HERDR_PANE_ID" >/dev/null 2>&1 && return 0
  local ids same new=""
  ids="$(herdr api snapshot 2>/dev/null | grep -oE '"[A-Za-z0-9_-]+:p[0-9]+"' | tr -d '"' | sort -u)"
  [[ -n "$ids" ]] || return 1
  same="$(grep -E ":${HERDR_PANE_ID##*:}\$" <<<"$ids")"
  if [[ -n "$same" && $(grep -c . <<<"$same") -eq 1 ]]; then new="$same"
  elif [[ $(grep -c . <<<"$ids") -eq 1 ]]; then new="$ids"; fi
  if [[ -z "$new" ]]; then
    echo "[agent-kit] Herdr 패널 '$HERDR_PANE_ID' 이 없습니다 (작업공간 id 가 바뀐 듯). 칸 없이 백그라운드로 실행합니다 — 지휘자를 새 패널에서 다시 열면 고쳐집니다." >&2
    return 1
  fi
  echo "[agent-kit] Herdr 패널 id 가 바뀌어 있어 맞춤: $HERDR_PANE_ID → $new" >&2
  export HERDR_PANE_ID="$new"; return 0
}

# 작업자 칸을 어디에 열지: ak serve 지휘자 세션이면 serve 세션(폰·웹·ak attach 로 보임) → Herdr 안이면 Herdr 칸 → 아니면 백그라운드(1 반환)
herdr_wanted() {
  if [[ "${USE_SERVE:-auto}" != "off" && "${AK_NO_HERDR:-}" != "1" && -n "${AK_SERVE_SPAWN:-}" && -n "${AK_SERVE_SESSION:-}" ]] \
     && command -v node >/dev/null 2>&1 && [[ -f "$KIT_DIR/bin/serve-worker.js" ]]; then
    HERDR_KIND=serve; return 0
  fi
  [[ "${USE_HERDR:-auto}" != "off" && "${AK_NO_HERDR:-}" != "1" ]] || return 1
  if [[ "${HERDR_ENV:-}" == "1" && -n "${HERDR_PANE_ID:-}" ]] && command -v herdr >/dev/null 2>&1; then
    [[ -n "${HERDR_PANE_CHECKED:-}" ]] || { herdr_fix_pane || return 1; HERDR_PANE_CHECKED=1; }
    HERDR_KIND=tui; return 0
  fi
  if [[ -n "${HC_TERMINAL_ID:-}" ]] && HC="$(resolve_bin hc "${HC_BIN:-}")"; then
    HERDR_KIND=core; return 0
  fi
  return 1
}

# Herdr App(herdr-core): 패널 분할 대신 지휘자 터미널의 자식 터미널을 새로 만든다 (사이드바에 표시됨)
# 지휘자 터미널의 라벨 값 (herdr.space / herdr.tab)
hc_parent_label() { "$HC" get "$HC_TERMINAL_ID" --json 2>/dev/null | grep -oE "\"$1\":\"[^\"]*\"" | head -1 | sed 's/^.*":"//; s/"$//'; }

# 배치 방식에 맞는 hc run 옵션: child(지휘자 아래 자식) | same-tab(지휘자와 같은 탭) | new-tab(같은 스페이스의 새 탭)
hc_placement_args() {
  local mode="${1:-${HC_PLACEMENT:-new-tab}}" sp tb
  [[ "$mode" == "child" ]] && return 0
  [[ "$mode" == "split" ]] && mode=same-tab
  sp="$(hc_parent_label herdr.space)"; tb="$(hc_parent_label herdr.tab)"
  [[ -n "$sp" ]] || { echo "[agent-kit] 지휘자 터미널의 herdr.space 라벨을 못 찾아 child 방식으로 엽니다" >&2; return 0; }
  if [[ "$mode" == "new-tab" ]]; then tb="tb$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"; fi
  # agents 탭: 스페이스마다 고정된 탭 id 를 써서 모든 실행이 같은 탭에 모이게 한다
  if [[ "$mode" == "agents-tab" ]]; then tb="tbagents$(printf '%s' "$sp" | cksum | cut -d' ' -f1)"; fi
  printf '%s\n' --label "herdr.space=$sp"
  if [[ -n "$tb" ]]; then printf '%s\n' --label "herdr.tab=$tb"; fi
}

# hc 이름 규칙: 1-32자, a-z 0-9 - _
hc_name() { local b; b="$(printf '%s' "$1" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9_-' '-' | cut -c1-24)"; b="${b%%-}"; printf '%s-%s' "${b:-run}" "$(date +%H%M%S)"; }

# Herdr App(herdr-core): 지휘자 터미널의 자식 터미널을 만들어 실행한다 → 성공하면 이름 출력
start_in_hc() {  # $1 = runner
  local runner="$1" name out bash_exe place=()
  name="$(hc_name "$(basename "$OUT_FILE" .out.md)")"
  bash_exe="$(winpath "$(command -v bash 2>/dev/null || echo "$BASH")")"; [[ -z "$(command -v cygpath)" || "$bash_exe" == *.exe ]] || bash_exe="$bash_exe.exe"
  mapfile -t place < <(hc_placement_args "$PLACE_NOW")
  # --no-notify: 끝났을 때 지휘자(Claude Code) 입력창에 알림을 넣지 않는다 (완료는 DONE 파일로 감지)
  # --outlive-parent: 지휘자 Claude Code 를 다시 시작해도 작업이 계속되게 한다 (결과는 /resume 이 이어받음)
  # 부모 관계: new-tab 은 기본적으로 독립 터미널(--no-parent)로 띄운다. 지휘자 아래 자식으로 묶이지 않고,
  # 지휘자 Claude Code 가 재시작돼도 영향이 없다. HC_PARENT="yes" 로 바꾸면 자식으로 연다.
  local rel=(--outlive-parent)
  if [[ "${HC_PARENT:-auto}" == "no" || ( "${HC_PARENT:-auto}" == "auto" && "$PLACE_NOW" != "child" && "$PLACE_NOW" != "split" ) ]]; then rel=(--no-parent); fi
  out="$("$HC" run --bg --no-notify "${rel[@]}" --name "$name" --cwd "$(winpath "$WORKDIR")" \
          ${place[@]+"${place[@]}"} ${HC_RUN_EXTRA_ARGS:-} -- "$bash_exe" "$(winpath "$runner")" 2>&1)" \
    || { log "hc run 실패: ${out:0:200}"; return 1; }
  printf '%s' "$name"
}

# 패널에 보낼 명령: 패널 셸이 PowerShell 이면 Git Bash 의 bash.exe 를 절대경로로 부른다
# (PowerShell 의 'bash' 는 WSL 의 bash.exe 일 수 있어서). HERDR_PANE_SHELL=auto|powershell|posix
pane_command() {  # $1 = runner 경로
  local shell="${HERDR_PANE_SHELL:-auto}" bash_exe
  if [[ "$shell" == "auto" ]]; then command -v cygpath >/dev/null 2>&1 && shell=powershell || shell=posix; fi
  if [[ "$shell" == "powershell" ]]; then
    bash_exe="$(winpath "$(command -v bash 2>/dev/null || echo "$BASH")")"
    [[ "$bash_exe" == *.exe ]] || bash_exe="$bash_exe.exe"
    printf "& '%s' '%s'; exit" "${bash_exe//\'/\'\'}" "$(winpath "$1" | sed "s/'/''/g")"
  else
    printf 'bash %q; exit' "$1"     # runner 가 끝나면(결과를 보여 준 뒤) 셸도 끝내 칸이 닫히게
  fi
}

# 패널 id 모양: 현재 패널 id 의 숫자를 일반화한 패턴 (예: w1:p1 → w[0-9]+:p[0-9]+), 기본은 <문자>:p<숫자>
pane_re() { printf '%s' "${HERDR_PANE_ID:-w1:p1}" | sed -E 's/[][\\.^$*+?(){}|]/\\&/g; s/[0-9]+/[0-9]+/g'; }

herdr_pane_ids() {  # 세션의 모든 패널 id
  herdr api snapshot 2>/dev/null | grep -oE "\"($(pane_re)|[A-Za-z0-9_-]+:p[0-9]+)\"" | tr -d '"' | sort -u
}

role_label() { if [[ -n "${ROLE:-}" ]]; then role_meta_label "$ROLE"; fi; }   # 지침 머리말 label (role-meta.sh)

# 지금 떠 있는 키트 칸 (runner 가 살아 있거나, 끝났지만 결과를 보여 주는 중) — .pane 표시 파일로 센다
open_splits() {
  local n=0 f pid
  for f in "$PANE_DIR"/*.pane; do [[ -f "$f" ]] || continue
    grep -q '^where=split' "$f" || continue
    pid="$(sed -n 's/^pid=//p' "$f")"
    if [[ -n "$pid" ]] && ! kill -0 "$pid" 2>/dev/null && ! ps -p "$pid" >/dev/null 2>&1; then rm -f "$f"; continue; fi
    # runner 가 끝내 시작하지 못한 표시 파일 (10분 넘게 pid 없음) 은 버린다
    if [[ -z "$pid" && -n "$(find "$f" -mmin +10 2>/dev/null)" ]]; then rm -f "$f"; continue; fi
    n=$((n+1)); done
  echo "$n"
}

last_split_pane() {   # 가장 최근에 연 지휘자 옆 작업자 칸 (자기 자신·아직 칸 id 가 없는 것 제외)
  local f p
  while IFS= read -r f; do
    [[ -f "$f" && "$f" != "$OUT_FILE.pane" ]] || continue
    grep -q '^where=split' "$f" || continue
    p="$(sed -n 's/^pane=//p' "$f")"; [[ -n "$p" ]] && { echo "$p"; return; }
  done < <(ls -1t "$PANE_DIR"/*.pane 2>/dev/null)
}

decide_place() {
  case "$PLACEMENT" in
    smart) (( $(open_splits) < ${HERDR_MAX_SPLITS:-2} )) && echo split || echo agents-tab;;
    split|same-tab) echo split;;
    agents-tab|new-tab|child) echo "$PLACEMENT";;
    *) echo split;;
  esac
}

# agents 탭은 2×2 격자로 채운다:  1 │ 2      2 = 1 을 오른쪽으로, 3 = 1 을 아래로, 4 = 2 를 아래로 나눈 칸
#                                 ──┼──      네 칸이 다 차 있으면 'agents 2' 탭을 새로 만든다
#                                 3 │ 4
agents_slot() {   # → "탭번호 자리 나눌칸 방향" (나눌칸이 - 이면 새 탭)
  local t pos alive=() line tab ps pane
  [[ -f "$AGENTS_TAB_FILE" ]] || : > "$AGENTS_TAB_FILE"
  # 닫힌 칸은 표에서 지운다
  local tmp; tmp="$(mktemp)"
  while IFS=$'\t' read -r tab ps pane; do [[ -n "$pane" ]] && herdr pane get "$pane" >/dev/null 2>&1 && printf '%s\t%s\t%s\n' "$tab" "$ps" "$pane"; done < "$AGENTS_TAB_FILE" > "$tmp"
  mv -f "$tmp" "$AGENTS_TAB_FILE"
  for t in 1 2 3 4 5 6 7 8 9; do
    local p1 p2 p3 p4 any
    p1="$(awk -F'\t' -v t=$t '$1==t&&$2==1{print $3}' "$AGENTS_TAB_FILE")"; p2="$(awk -F'\t' -v t=$t '$1==t&&$2==2{print $3}' "$AGENTS_TAB_FILE")"
    p3="$(awk -F'\t' -v t=$t '$1==t&&$2==3{print $3}' "$AGENTS_TAB_FILE")"; p4="$(awk -F'\t' -v t=$t '$1==t&&$2==4{print $3}' "$AGENTS_TAB_FILE")"
    any="${p1:-${p2:-${p3:-$p4}}}"
    [[ -z "$any" ]] && { echo "$t 1 - -"; return; }                      # 빈 탭 번호 → 새 탭
    [[ -n "$p1" && -n "$p2" && -n "$p3" && -n "$p4" ]] && continue          # 꽉 참 → 다음 탭
    if   [[ -z "$p2" && -n "$p1" ]]; then echo "$t 2 $p1 right"
    elif [[ -z "$p3" && -n "$p1" ]]; then echo "$t 3 $p1 down"
    elif [[ -z "$p4" && -n "$p2" ]]; then echo "$t 4 $p2 down"
    # 원래 나눌 칸이 이미 닫혔으면, 남은 칸 중 하나를 나눈다
    elif [[ -z "$p1" ]]; then echo "$t 1 ${p2:-${p3:-$p4}} $([[ -n "$p3" && -z "$p2" ]] && echo right || echo down)"
    elif [[ -z "$p2" ]]; then echo "$t 2 ${p4:-$p1} right"
    elif [[ -z "$p3" ]]; then echo "$t 3 ${p4:-$p1} down"
    else echo "$t 4 ${p3:-$p2} right"; fi
    return
  done
  echo "1 1 - -"
}

# 사용법: run_in_herdr <runner.sh> <제한초>   → RC 설정. 패널을 못 열면 99 반환(백그라운드로 대체)
run_in_herdr() {
  if [[ "$HERDR_KIND" == "serve" ]]; then run_in_serve "$@"; return $?; fi
  local runner="$1" limit="$2" before after out new="" waited=0 where
  # 여러 작업이 동시에 자리를 고르지 않게 잠금 (mkdir 은 원자적). 칸을 다 연 뒤 푼다
  PLACE_LOCK="$PANE_DIR/.herdr-place.lock"; local w=0 LOCK_HELD=0
  until mkdir "$PLACE_LOCK" 2>/dev/null; do sleep 0.3; w=$((w+1)); (( w > 100 )) && { rm -rf "$PLACE_LOCK"; mkdir "$PLACE_LOCK" 2>/dev/null; break; }; done
  LOCK_HELD=1
  trap 'if (( ${LOCK_HELD:-0} )); then rmdir "$PLACE_LOCK" 2>/dev/null; LOCK_HELD=0; fi; trap - RETURN' RETURN
  PLACE_NOW="$(decide_place)"
  # 떠 있는 칸 표시 (smart 배치가 칸 수를 세는 데 쓰고, runner 가 pid 를 채우고 칸을 닫을 때 지운다)
  printf 'where=%s\npane=\npid=\ntitle=%s\n' "$PLACE_NOW" "$RUN_TITLE" > "$OUT_FILE.pane"
  if [[ "$HERDR_KIND" == "core" ]]; then
    new="$(start_in_hc "$runner")" || return 99
    case "$PLACE_NOW" in
      split)      where="지휘자 옆 칸 '$RUN_TITLE'" ;;
      agents-tab) where="'agents' 탭의 칸 '$RUN_TITLE'" ;;
      new-tab)    where="새 탭 '$RUN_TITLE'" ;;
      *)          where="사이드바 Agents 의 지휘자 아래 (▾ 로 펼치기)" ;;
    esac
  else
    local ws tabout base dir
    ws="$(herdr pane get "$HERDR_PANE_ID" 2>/dev/null | grep -oE '"workspace_id":"[^"]+"' | head -1 | sed 's/.*":"//; s/"$//')"
    [[ -n "$ws" ]] || ws="${HERDR_PANE_ID%%:*}"
    new_tab() {   # $1 = 탭 이름 → 첫 칸 id
      tabout="$(herdr tab create --workspace "$ws" --cwd "$(winpath "$WORKDIR")" --label "$1" --no-focus 2>&1)"
      local p; p="$(grep -oE '"root_pane"[^}]*"pane_id":"[^"]+"' <<<"$tabout" | grep -oE '"pane_id":"[^"]+"' | head -1 | sed 's/.*":"//; s/"$//')"
      [[ -n "$p" ]] || p="$(grep -oE '"pane_id":"[^"]+"' <<<"$tabout" | head -1 | sed 's/.*":"//; s/"$//')"
      printf '%s' "$p"
    }
    split_of() {   # $1 = 나눌 칸, $2 = 방향 → 새 칸 id
      before="$(herdr_pane_ids)"
      out="$(herdr pane split "$1" --direction "$2" 2>&1)" || { log "herdr 칸 나누기 실패 ($1 $2): ${out:0:120}"; return 1; }
      local p; p="$(grep -oE "$(pane_re)|[A-Za-z0-9_-]+:p[0-9]+" <<<"$out" | grep -vxF "$1" | head -1)"
      if [[ -z "$p" ]]; then sleep 0.5; after="$(herdr_pane_ids)"; p="$(comm -13 <(printf '%s\n' "$before") <(printf '%s\n' "$after") | head -1)"; fi
      [[ -n "$p" ]] && printf '%s' "$p"
    }
    case "$PLACE_NOW" in
      split)
        # 첫 작업자는 지휘자 오른쪽, 그다음부터는 마지막 작업자 칸 아래로 (지휘자 칸 크기는 그대로)
        base="$(last_split_pane)"
        if [[ -n "$base" ]] && herdr pane get "$base" >/dev/null 2>&1; then new="$(split_of "$base" down)"
        else new="$(split_of "$HERDR_PANE_ID" "${HERDR_SPLIT_DIRECTION:-right}")"; fi
        where="지휘자 옆 칸 $new" ;;
      agents-tab)
        local slot tno pos sbase sdir tname
        slot="$(agents_slot)"; read -r tno pos sbase sdir <<<"$slot"
        tname="agents"; (( tno > 1 )) && tname="agents $tno"
        if [[ "$sbase" == - ]]; then new="$(new_tab "$tname")"; else new="$(split_of "$sbase" "$sdir")"; fi
        [[ -n "$new" ]] && printf '%s\t%s\t%s\n' "$tno" "$pos" "$new" >> "$AGENTS_TAB_FILE"
        where="'$tname' 탭의 $pos번 자리 칸 $new" ;;
      new-tab) new="$(new_tab "$RUN_TITLE")"; where="새 탭 '$RUN_TITLE'" ;;
    esac
    if [[ -z "$new" ]]; then log "Herdr 에 칸을 열지 못해 지휘자 옆으로 대신함: ${tabout:-${out:-}}"; new="$(split_of "$HERDR_PANE_ID" right)"; where="지휘자 옆 칸 $new"; PLACE_NOW=split; fi
    [[ -n "$new" ]] || return 99
    herdr pane run "$new" "$(pane_command "$runner")" >/dev/null 2>&1 || { log "herdr pane run 실패 ($new)"; return 99; }
  fi
  set_kv_file "$OUT_FILE.pane" pane "$new"
  if (( LOCK_HELD )); then rmdir "$PLACE_LOCK" 2>/dev/null; LOCK_HELD=0; fi
  log "Herdr 에서 실행 중 — $where"
  echo "[agent-kit] $ROLE($ENGINE) 실행 중 — $where" >&2
  local info
  while [[ ! -f "$DONE_FILE" ]]; do
    sleep 2; waited=$((waited+2))
    if (( waited > limit + 120 )); then log "패널 완료 신호 없음 (패널이 닫혔거나 멈춤)"; RC=124; return 0; fi
    # Herdr App: 자식 터미널이 완료 신호 없이 끝났는지 20초마다 확인 (예전엔 시간 초과까지 기다렸음)
    if [[ "$HERDR_KIND" == "core" ]] && (( waited % 20 == 0 )); then
      info="$("$HC" get "$new" --json 2>&1)"
      if [[ $? -ne 0 ]] || grep -qE '"exit_code":-?[0-9]' <<<"$info"; then
        sleep 3; [[ -f "$DONE_FILE" ]] && break
        log "✖ 자식 터미널 '$new' 이 완료 신호 없이 끝남: $(grep -oE '"(exit_code|reason|signal|state)":("[^"]*"|-?[0-9]+|null)' <<<"$info" | tr '\n' ' ' | cut -c1-200)"
        RC=1; return 0
      fi
    fi
  done
  RC="$(tr -dc '0-9' < "$DONE_FILE")"; RC="${RC:-1}"
  return 0
}

# ak serve 작업자 세션으로 실행: 서버가 runner 를 새 터미널 세션(지휘자 아래 작업자)으로 띄운다 → 폰·웹 목록, ak attach <id> 로 본다
# 서버를 다시 켜도 작업자는 계속 돈다(세션 지킴이). 완료는 Herdr 처럼 DONE 파일로 기다린다. 못 띄우면 99 (백그라운드로 대체)
run_in_serve() {
  local runner="$1" limit="$2" out id st src waited=0
  printf 'where=serve\npane=\npid=\ntitle=%s\n' "$RUN_TITLE" > "$OUT_FILE.pane"   # runs.sh 가 제목·"칸 열림" 을 보여 준다
  out="$(node "$KIT_DIR/bin/serve-worker.js" start --runner "$(winpath "$runner")" --cwd "$(winpath "$WORKDIR")" --engine "$ENGINE" --title "$RUN_TITLE" 2>&1)" \
    || { log "ak serve 작업자 세션을 열지 못해 백그라운드로 실행: ${out:0:200}"; return 99; }
  id="$(tail -n 1 <<<"$out" | tr -dc '0-9a-f')"
  [[ ${#id} == 12 ]] || { log "ak serve 작업자 id 를 못 받음: ${out:0:200}"; return 99; }
  set_kv_file "$OUT_FILE.pane" pane "serve:$id"
  log "ak serve 작업자 세션에서 실행 중 — $id"
  echo "[agent-kit] $ROLE($ENGINE) 실행 중 — ak serve 작업자 세션 $id (폰·웹 목록에서 지휘자 아래, 또는 ak attach $id)" >&2
  while [[ ! -f "$DONE_FILE" ]]; do
    sleep 2; waited=$((waited+2))
    if (( waited > limit + 120 )); then log "작업자 세션 완료 신호 없음 (멈춤)"; RC=124; return 0; fi
    # 작업자가 완료 신호 없이 끝났는지 20초마다 확인 (서버가 잠시 꺼져 있으면 그냥 기다린다)
    if (( waited % 20 == 0 )); then
      st="$(node "$KIT_DIR/bin/serve-worker.js" status "$id" 2>&1)"; src=$?
      if [[ $src == 4 ]] || grep -q '"status":"exited"' <<<"$st"; then
        sleep 3; [[ -f "$DONE_FILE" ]] && break
        log "✖ 작업자 세션 $id 이 완료 신호 없이 끝남: ${st:0:200}"
        RC=1; return 0
      fi
    fi
  done
  RC="$(tr -dc '0-9' < "$DONE_FILE")"; RC="${RC:-1}"
  return 0
}

to_seconds() { local v="$1"; case "$v" in *h) echo $(( ${v%h}*3600 ));; *m) echo $(( ${v%m}*60 ));; *s) echo "${v%s}";; *) echo "$v";; esac; }

# Herdr 에이전트 상태 보고 (OSC 7501, Program Status Protocol).
# Herdr App 은 이 보고를 보내는 터미널만 Agents 목록에 에이전트로 표시한다. codex exec / agy -p 같은 비대화형 실행은
# 스스로 보고하지 않으므로 runner 가 대신 보고한다. 형식: ESC ] 7501 ; state=<s>:app=<app>[:msg=<base64>] ESC \
agent_app_name() { case "$ENGINE" in codex) echo codex ;; agy) echo antigravity ;; copilot) echo copilot ;; watch|claude) echo claude ;; *) echo "$ENGINE" ;; esac; }

# runner 스크립트 작성: 패널에서 보기 좋게 머리말·꼬리말을 붙이고 종료코드를 DONE_FILE 에 남긴다
write_runner() {  # $1 = runner 경로, $2 = 실행할 명령(문자열)
  # Herdr App(herdr-core)은 지휘자가 아니라 백그라운드 서버가 터미널을 띄우므로 지휘자의 환경 변수가 전달되지 않는다.
  # (agy·codex 의 로그인 정보 위치를 가리키는 USERPROFILE, APPDATA 등이 빠지면 인증에 실패한다)
  # → 지휘자의 환경을 파일로 저장해 두고 runner 가 시작할 때 읽은 뒤 바로 지운다 (API 키 등이 남지 않도록)
  local envf="$OUT_FILE.env" envline=""
  if [[ "$HERDR_KIND" == "core" ]]; then
    ( umask 077; export -p | grep -vE '^declare -x (BASH[A-Z_]*|SHLVL|PWD|OLDPWD|_|SHELLOPTS|TERM|TERM_PROGRAM[A-Z_]*|COLUMNS|LINES|PS[0-9]|PROMPT_COMMAND|HC_[A-Z_]*|HERDR_[A-Z_]*|WT_[A-Z_]*|CLAUDECODE|CLAUDE_CODE_[A-Z_]*)(=|$)' > "$envf" )
    envline="source $(printf '%q' "$envf") 2>/dev/null; rm -f $(printf '%q' "$envf")"
  fi
  cat > "$1" <<RUNNER
#!/usr/bin/env bash
$envline
# 지휘자와 같은 PATH (Git Bash 의 /usr/bin 이 앞에 와야 Windows 의 timeout.exe 대신 GNU timeout 이 쓰인다)
export PATH=$(printf '%q' "/usr/bin:$PATH")
export LANG=C.UTF-8 LC_ALL=C.UTF-8 PYTHONUTF8=1
command -v chcp.com >/dev/null 2>&1 && chcp.com 65001 >/dev/null 2>&1   # 패널 콘솔 코드 페이지를 UTF-8 로
echo \$\$ > $(printf '%q' "$OUT_FILE.runner.pid")
[[ -f $(printf '%q' "$OUT_FILE.pane") ]] && { _pf=$(printf '%q' "$OUT_FILE.pane"); awk -v v="\$\$" 'index(\$0,"pid=")==1{print "pid=" v;next}{print}' "\$_pf" > "\$_pf.tmp.\$\$" && mv -f "\$_pf.tmp.\$\$" "\$_pf"; } 2>/dev/null
cd $(printf '%q' "$WORKDIR") || { echo 1 > $(printf '%q' "$DONE_FILE"); exit 1; }
# 터미널(탭) 제목을 작업 이름으로: Herdr 탭·패널 이름에 표시된다
printf '\033]0;%s\007' $(printf '%q' "$RUN_TITLE")
# 에이전트 상태 보고: Herdr Agents 목록에 $(agent_app_name) 으로 표시되게 한다 (USE_AGENT_STATUS=off 로 끌 수 있음)
ak_status() {  # \$1 = state(working|done|error|idle|clear), \$2 = 메시지(선택)
  [[ "${USE_AGENT_STATUS:-on}" == "off" ]] && return 0
  local m=""; [[ -n "\${2:-}" ]] && m=":msg=\$(printf '%s' "\$2" | base64 -w0 2>/dev/null || printf '%s' "\$2" | base64 | tr -d '\n')"
  printf '\033]7501;state=%s:app=%s%s\033\\' "\$1" $(printf '%q' "$(agent_app_name)") "\$m"
  # 터미널용 Herdr(TUI): OSC 7501 대신 herdr CLI 로 보고한다 (working → idle 이 '완료'로 표시됨)
  if [[ "\${HERDR_ENV:-}" == "1" && -n "\${HERDR_PANE_ID:-}" ]]; then
    local st="\$1"; case "\$st" in done|error|clear) st=idle ;; esac
    "\${HERDR_BIN_PATH:-herdr}" pane report-agent "\$HERDR_PANE_ID" --source custom:agent-kit \
      --agent $(printf '%q' "$(agent_app_name)-kit") --state "\$st" --message "\${2:-\$1}" \
      --seq "\$(date +%s%3N 2>/dev/null | grep -E '^[0-9]{13}$' || echo "\$(date +%s)000")" >/dev/null 2>&1 || true
  fi
}
ak_status working $(printf '%q' "$RUN_TITLE")
[[ "${USE_AGENT_STATUS:-on}" != "off" ]] && export AK_STATUS_APP=$(printf '%q' "$(agent_app_name)")   # agy-stream.js 가 진행 중 메시지를 갱신
printf '\033[1;36m━━ %s ━━\033[0m\n작업 폴더: %s\n시작: %s\n\n' $(printf '%q' "$RUN_TITLE") $(printf '%q' "$WORKDIR") "\$(date '+%m-%d %H:%M:%S')" | tee $(printf '%q' "$OUT_FILE.screen")
# 화면에 나온 내용을 .screen 파일에도 남긴다 → 칸이 닫힌 뒤에도 runs.sh show 로 다시 볼 수 있다
{
$2
} 2>&1 | tee -a $(printf '%q' "$OUT_FILE.screen")
rc=\${PIPESTATUS[0]}
if [[ "\$rc" == 0 ]]; then ak_status done "완료"; else ak_status error "종료 코드 \$rc"; fi
printf '\n\033[1;36m━━ 종료 (코드 %s, %s) ━━\033[0m\n' "\$rc" "\$(date '+%H:%M:%S')" | tee -a $(printf '%q' "$OUT_FILE.screen")
echo "\$rc" > $(printf '%q' "$DONE_FILE")
# 결과를 볼 수 있게 칸을 잠시 열어 둔다: 성공은 HERDR_KEEP_OPEN_OK 초(기본 300 = 5분), 실패는 HERDR_KEEP_OPEN_FAIL 초(0 = Enter 를 누를 때까지)
# 닫힌 뒤에도: bash ~/.agent-kit/bin/runs.sh show $(printf '%q' "$(basename "$OUT_FILE" .out.md)")
keep=\$([[ "\$rc" == 0 ]] && echo ${HERDR_KEEP_OPEN_OK:-300} || echo ${HERDR_KEEP_OPEN_FAIL:-0})
# ak serve 작업자: 기다리지 않고 끝낸다 (끝난 화면은 목록에 "끝남"으로 남아 다시 볼 수 있다)
if [[ -t 0 && -z "\${AK_SERVE_WORKER:-}" ]]; then
  if [[ "\$keep" == 0 ]]; then read -r -p '실패 — 확인 후 Enter 를 누르면 닫힙니다 ' _ || true
  else read -r -t "\$keep" -p "Enter 를 누르면 닫힙니다 (자동으로 \$(( keep / 60 ))분 뒤 닫힘) " _ || true; fi
fi
rm -f $(printf '%q' "$OUT_FILE.pane")
RUNNER
}
