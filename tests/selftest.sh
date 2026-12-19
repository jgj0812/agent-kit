#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# agent-kit 자체 시험 (키트 소스 저장소용, 설치되지 않음)
#
#   bash tests/selftest.sh                 전체
#   bash tests/selftest.sh roles upgrade   고른 묶음만
#   bash tests/selftest.sh --keep          끝난 뒤 임시 폴더를 지우지 않음 (실패 조사용)
#   bash tests/selftest.sh -j 4            묶음 4개씩 동시에 (기본: CPU 수, -j 1 = 차례로). 묶음 하나만 고르면 차례로
#
# 묶음
#   install   임시 홈에 설치·재설치·업그레이드, 설치 실패, 상태줄 진단
#   update    배포 ZIP·업데이트·체크섬·복구
#   repair    ak doctor --fix 미리보기·복구·충돌 보존
#   resume    중단 지점·승인 대기·결과 재사용·세션 연결
#   eval      스킬·프리셋 평가와 리뷰 통계
#   browser   웹 화면 검증 범위·상태·오류·캡처 회귀
#   design    설계 점검 범위·계약·이관·기존 스펙 호환
#   steps     구현 순서·재개·승인 기준 충돌
#   workflow  진행 설정·작업 귀속·민감정보 보호
#   plan      실행 전 계획·배정·의존성·병렬 후보
#   stats     위임 사용량·성과·대체·기록 제외
#   rules     꼭 지킬 규칙: 문법 검사, PATH 보충 줄, .cmd CRLF, .ps1 BOM, install.ps1 ASCII, 문서 연결·설정 목록
#   auto      실행 환경별 팀 구성·미리보기·저장
#   roles     역할 배정 (team.sh): 규칙 거부·확인, 모델 줄임말, 프리셋, 끄기·켜기, 대체 후보, Codex·Antigravity 지휘자 배정
#   delegate  위임 (delegate.sh): 엔진별 실행(copilot 허용 목록·승인 토큰 감시 포함), 종료코드 3·4·5·6·7, 역할 지침·LOCAL.md 전달
#   fallback  엔진 대체: 꺼진 엔진, 실패 시 자동 대체·후보 안내, 작업 폴더 변경 시 중단, 테스트 작성자 ≠ 구현자 유지
#   approval  승인 잠금: /approve 토큰(Claude Code 훅), $approve 토큰(Codex 훅 + 세션 기록 대조), agy /approve 토큰(agy 훅 + 세션 기록 대조),
#             만료·재사용·의도 검사, Antigravity 지휘자 설정(훅·권한 규칙·키트 에이전트)
#   session   키트 세션(ak claude·codex·agy): 그 세션에만 싣는 인자, 플러그인·Codex 스킬 끄기 블록, --run, 예전 전역 설치 정리
#   hooks     커밋 훅의 보호 브랜치: impl/·quick/ 에서 테스트·설계 변경 거부, 승인 토큰이 있으면 테스트 변경 허용
#   upgrade   /upgrade-project: 기준점, 갱신·병합·충돌·합침 완료, settings.json·project.conf 병합, 안전 확인
#   herdr     Herdr 칸 실행: 칸 나누기·실행·결과 수신, 바뀐 패널 id 맞춤, 못 맞추면 백그라운드
#   serve     ak serve: 에이전트 안·비대화형 거부, 짝짓기·기기 토큰·출처 검사, 세션(가짜 터미널)·HTTP, 가짜 Tailscale, 엔진별 금지 규칙
#             (실제 ~/.agent-kit/cache/serve 가 있으면 WebSocket·실제 터미널 왕복도)
#   github    GitHub 연동 (github.sh): 모드, 작업 전 동기화(fast-forward·갈라짐·offline), 키트 밖 변경 골라내기, ak codex 네트워크,
#             /push·/merge 토큰(세션 기록 대조·30분·한 번), pre-push 훅(에이전트만·push/ 브랜치·강제·삭제 거부), push·merge 흐름(가짜 gh), github 역할, gh 쓰기 금지
#
# 실제 설정은 건드리지 않는다: 키트는 임시 복사본(AGENT_KIT_HOME), HOME·USERPROFILE·APPDATA·git 전역 설정도 임시 폴더,
# codex·agy·copilot·claude·herdr 는 PATH 앞에 둔 가짜 스크립트다 (동작은 FAKE_* 환경변수로 정함).
set -u

SRC="$(cd "$(dirname "$0")/.." && pwd)"
KEEP=0; GROUPS_WANTED=(); JOBS=""
while (( $# )); do
  case "$1" in
    --keep) KEEP=1;;
    -h|--help) sed -n '4,/^# 실제 설정/{ /^# 실제 설정/!p; }' "$0" | sed 's/^# \{0,1\}//'; exit 0;;
    -j|--jobs) JOBS="${2:-}"; shift;;
    -j[0-9]*) JOBS="${1#-j}";;
    *) GROUPS_WANTED+=("$1");;
  esac
  shift
done
[[ -z "$JOBS" || "$JOBS" =~ ^[1-9][0-9]*$ ]] || { echo "-j 뒤에는 1 이상의 숫자: '$JOBS'" >&2; exit 2; }
ALL_GROUPS=(rules eval browser design steps workflow update install repair resume plan stats auto roles delegate fallback approval playbook session hooks upgrade herdr github serve)
[[ ${#GROUPS_WANTED[@]} -eq 0 ]] && GROUPS_WANTED=("${ALL_GROUPS[@]}")
for g in "${GROUPS_WANTED[@]}"; do [[ " ${ALL_GROUPS[*]} " == *" $g "* ]] || { echo "모르는 묶음: $g (${ALL_GROUPS[*]})" >&2; exit 2; }; done
command -v node >/dev/null 2>&1 || { echo "node 가 필요합니다" >&2; exit 2; }
command -v git  >/dev/null 2>&1 || { echo "git 이 필요합니다" >&2; exit 2; }

# ---- 묶음 병렬 실행 ------------------------------------------------------------------------
# 묶음마다 이 스크립트를 자식으로 따로 띄운다 (자식은 각자 임시 폴더·HOME 을 만들어 서로 간섭하지 않는다).
# 오래 걸리는 묶음부터 띄워 마지막에 긴 묶음 하나만 남는 것을 막는다 (측정 순서, 없는 묶음은 뒤에).
SLOW_FIRST=(delegate github fallback session stats roles plan approval install steps workflow resume herdr update repair upgrade hooks rules browser auto eval design serve)
if [[ -z "$JOBS" ]]; then
  JOBS="$(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)"
fi
(( JOBS < 1 )) && JOBS=1
run_parallel() {
  local P order=() pending=() g n started=0 done_n=0 reported=" " pass=0 fail=0 failed=() t0=$SECONDS
  P="$(mktemp -d "${TMPDIR:-/tmp}/ak-selftest-j.XXXXXX")"
  for g in "${SLOW_FIRST[@]}" "${GROUPS_WANTED[@]}"; do
    [[ " ${GROUPS_WANTED[*]} " == *" $g "* && " ${order[*]} " != *" $g "* ]] && order+=("$g")
  done
  pending=("${order[@]}")
  printf '묶음 %d개를 %d개씩 동시에 실행합니다 (기록: %s)\n' "${#order[@]}" "$JOBS" "$P"
  while (( done_n < ${#order[@]} )); do
    while (( started - done_n < JOBS && ${#pending[@]} > 0 )); do
      g="${pending[0]}"; pending=("${pending[@]:1}"); started=$((started+1))
      ( s=$SECONDS; if (( KEEP )); then bash "$0" "$g" --keep; else bash "$0" "$g"; fi > "$P/$g.log" 2>&1
        echo $? > "$P/$g.rc.tmp"; echo $((SECONDS - s)) > "$P/$g.sec"; mv "$P/$g.rc.tmp" "$P/$g.rc" ) &
    done
    sleep 1
    for g in "${order[@]}"; do
      [[ -f "$P/$g.rc" && "$reported" != *" $g "* ]] || continue
      reported+="$g "; done_n=$((done_n+1))
      local rc sec plain okn failn
      rc="$(cat "$P/$g.rc")"; sec="$(cat "$P/$g.sec" 2>/dev/null)"
      plain="$(sed 's/\x1b\[[0-9;]*m//g' "$P/$g.log")"
      okn="$(grep -oE '모두 통과: [0-9]+' <<<"$plain" | tail -1 | grep -oE '[0-9]+$')"
      if [[ "$rc" == 0 && -n "$okn" ]]; then
        pass=$((pass + okn)); printf '\033[32m✔\033[0m %-9s %4d개 (%d초)\n' "$g" "$okn" "$sec"
      else
        okn="$(grep -oE '통과 [0-9]+개' <<<"$plain" | tail -1 | grep -oE '[0-9]+')"; pass=$((pass + ${okn:-0}))
        failn="$(grep -oE '^실패 [0-9]+개' <<<"$plain" | tail -1 | grep -oE '[0-9]+')"; failn="${failn:-1}"; fail=$((fail + failn))
        while IFS= read -r n; do failed+=("$n"); done < <(grep -E '^  - \[' <<<"$plain" | sed 's/^  - //')
        (( ${#failed[@]} )) && [[ "${failed[*]}" == *"[$g]"* ]] || failed+=("[$g] 묶음이 비정상 종료 (종료코드 $rc) — $P/$g.log")
        printf '\033[31m✖ %-9s 실패 %d개 (%d초)\033[0m\n' "$g" "$failn" "$sec"
        tail -n 40 "$P/$g.log" | sed 's/^/    │ /'
      fi
    done
  done
  printf '\n(걸린 시간 %d초)\n' $((SECONDS - t0))
  if [[ -d "$SRC/kit/state" || -d "$SRC/kit/cache" ]]; then fail=$((fail+1)); failed+=("키트 폴더(kit/) 안에 state/·cache/ 가 생김 (시험이 원본을 건드림)"); fi
  for f in touched-by-agy.txt CHANGELOG.md docs/manual docs/maintenance; do
    [[ -e "$SRC/$f" ]] && { fail=$((fail+1)); failed+=("저장소에 가짜 엔진이 만든 $f 가 생김 (시험이 원본을 건드림)"); }
  done
  if (( fail )); then
    printf '\033[31m실패 %d개\033[0m / 통과 %d개\n' "$fail" "$pass"; printf '  - %s\n' "${failed[@]}"
    echo "(묶음별 전체 기록: $P)"
    return 1
  fi
  rm -rf "$P"
  printf '\033[32m모두 통과: %d개\033[0m\n' "$pass"
}
if (( JOBS > 1 && ${#GROUPS_WANTED[@]} > 1 )); then run_parallel; exit $?; fi

T="$(mktemp -d "${TMPDIR:-/tmp}/ak-selftest.XXXXXX")"
cleanup() { if (( KEEP )); then echo "임시 폴더 남김: $T"; else rm -rf "$T"; fi; }
trap cleanup EXIT

# ---- 격리된 환경 ------------------------------------------------------------------------
REAL_PATH="$PATH"
REAL_SERVE_DEPS="${AGENT_KIT_HOME:-$HOME/.aigongbang}/cache/serve"   # ak serve 준비물 (있으면 serve 묶음이 실제 터미널까지 시험, 읽기만)
if [[ -z "${AGENT_KIT_HOME:-}" && ! -d "$HOME/.aigongbang" ]]; then REAL_SERVE_DEPS="$HOME/.agent-kit/cache/serve"; fi
# 실제로 설치된 copilot 은 빼 둔다: 다른 묶음은 엔진 셋(codex·agy·claude) 기준이고, Copilot 시험은 가짜를 따로 PATH 에 넣는다
# 실제 agy 도 뺀다: 가짜 agy 는 확장자 없는 bash 스크립트라 node·cmd 는 못 보고 PATH 뒤의 진짜 agy.exe 를 실행한다
#   (상태줄 → usage.js → agy usage). 진짜 agy 는 자체 업데이트 점검으로 Windows 에 터미널 창을 띄운다 (1.69.14)
REAL_PATH="$(tr ':' '\n' <<<"$REAL_PATH" | while IFS= read -r d; do [[ -n "$d" && ( -e "$d/copilot" || -e "$d/copilot.exe" || -e "$d/copilot.cmd" || -e "$d/agy.exe" || -e "$d/agy.cmd" ) ]] || printf '%s:' "$d"; done)"; REAL_PATH="${REAL_PATH%:}"
FAKEBIN="$T/fakebin"; FAKE_DIR="$T/fake"; mkdir -p "$FAKEBIN" "$FAKE_DIR" "$T/home" "$T/appdata" "$T/localappdata"
export FAKE_DIR FAKE_LOG="$FAKE_DIR/calls.log" FAKE_HERDR_DIR="$FAKE_DIR/herdr"
export HOME="$T/home" APPDATA="$T/appdata" LOCALAPPDATA="$T/localappdata"
# Windows 의 node 는 os.homedir() 를 USERPROFILE 에서 읽는다 → 같은 임시 폴더로 (conductor-setup.js·approval-verify.js)
[[ -n "${USERPROFILE:-}" ]] && export USERPROFILE="$(cygpath -w "$T/home" 2>/dev/null || echo "$T/home")"
if command -v cygpath >/dev/null; then export PSModuleAnalysisCachePath="$(cygpath -w "$T/ModuleAnalysisCache")"; fi
export PATH="$FAKEBIN:$REAL_PATH"
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$T/gitconfig"
printf '[user]\n\tname = selftest\n\temail = selftest@example.invalid\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n\tsafecrlf = false\n[advice]\n\tdetachedHead = false\n' > "$GIT_CONFIG_GLOBAL"
# 지휘자·Herdr·이전 실행에서 물려받은 값 지우기 (이 시험을 Claude Code 안에서 돌려도 CLAUDECODE=1 이 새지 않게)
unset CLAUDE_CONFIG_DIR AGY_CONFIG_HOME AGY_SETTINGS ANTIGRAVITY_AGENT CLAUDECODE CODEX_THREAD_ID CODEX_HOME HERDR_ENV HERDR_PANE_ID HC_TERMINAL_ID HC_BIN AK_CONDUCTOR AK_ENGINE AK_MODEL \
      AK_FB_CHILD AK_CLAUDE_CLI AK_NO_HERDR CLAUDE_PROJECT_DIR FNM_DIR NVM_SYMLINK AGENT_KIT_HOME HERDR_BIN_PATH 2>/dev/null

# ---- 가짜 엔진 ----------------------------------------------------------------------------
# 공통: 호출을 $FAKE_LOG 에 한 줄로(프롬프트 제외) 남기고, 받은 프롬프트는 $FAKE_DIR/<엔진>.prompt 에 저장
# 동작(FAKE_CODEX·FAKE_AGY·FAKE_CLAUDE): ok | fail | empty | sleep | touch | failtouch | touchdocs | deny
cat > "$FAKEBIN/codex" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == --help ]]; then echo "${FAKE_CODEX_HELP---no-daemon}"; exit 0; fi
[[ "${1:-}" == exec ]] || { echo "codex-fake 0.0.0"; exit 0; }
shift; out=""; dir="$PWD"; json=0; args=(); prompt="${@: -1}"
while (( $# > 1 )); do case "$1" in
  -o) out="$2"; args+=("$1" "$2"); shift 2;; -C) dir="$2"; args+=("$1" "$2"); shift 2;;
  --json) json=1; args+=("$1"); shift;; *) args+=("$1"); shift;; esac; done
echo "codex exec ${args[*]}" >> "$FAKE_LOG"
printf '%s' "$prompt" > "$FAKE_DIR/codex.prompt"
case "${FAKE_CODEX:-ok}" in
  stdin) [[ -t 0 ]] || { echo "Reading additional input from stdin..." >&2; cat > /dev/null; };;   # 진짜 codex exec: 터미널이 아니면 입력 끝까지 읽음
  evidence)
    echo 'password=fake-private user@example.org' > "$out"
    echo 'Authorization: Bearer fake-private' >&2
    echo '{"type":"item.completed","item":{"type":"agent_message","text":"secret=fake-private"}}'
    exit 0;;
  fail) echo "fake codex: 로그인이 만료됨" >&2; exit 1;;
  sleep) exec sleep 30;;
  touch) echo x > "$dir/touched-by-codex.txt";;
  failtouch) echo x > "$dir/touched-by-codex.txt"; echo "fake codex: 중간에 실패" >&2; exit 1;;
  empty) exit 0;;
esac
(( json )) && { echo '{"type":"thread.started","thread_id":"t1"}'; echo '{"type":"item.completed","item":{"type":"agent_message","text":"끝"}}'; echo '{"type":"turn.completed","usage":{"input_tokens":120,"output_tokens":30}}'; }
printf 'FAKE-CODEX-RESULT\n' > "$out"
EOF
cat > "$FAKEBIN/agy" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "${AGY_CLI_DISABLE_AUTO_UPDATE:-unset}" > "$FAKE_DIR/agy.autoupdate"   # 키트가 화면 없이 부를 때 업데이트 점검을 끄는지
if [[ "${1:-}" == models ]]; then
  printf '%s\n' 'gemini-4-neon-high     Gemini 4 Neon (High)' 'gemini-4-neon-low      Gemini 4 Neon (Low)' \
                'gemini-4-carbon-low    Gemini 4 Carbon (Low)' 'claude-sonnet-5-5-medium   Claude Sonnet 5.5 (Medium)'
  exit 0
fi
# 위임 전 사용량 확인(usage.js → agy usage)은 작업 폴더로 cd 하지 않는다 → 아래 쓰기 동작이 저장소에 새지 않게 먼저 끝낸다
[[ "${1:-}" == usage ]] && { echo "fake agy: usage 없음" >&2; exit 1; }
prompt=""; stream=0; args=()
while (( $# )); do case "$1" in
  -p) prompt="$2"; shift 2;; --output-format) [[ "$2" == stream-json ]] && stream=1; args+=("$1" "$2"); shift 2;;
  *) args+=("$1"); shift;; esac; done
echo "agy ${args[*]} (cwd=$(basename "$PWD"))" >> "$FAKE_LOG"
printf '%s' "$prompt" > "$FAKE_DIR/agy.prompt"
case "${FAKE_AGY:-ok}" in
  fail) echo "fake agy: 서버 오류" >&2; exit 1;;
  authfail) echo "login required" >&2; exit 1;;
  sleep) exec sleep 30;;
  touch) echo x > "touched-by-agy.txt";;
  touchdocs) mkdir -p docs/manual; echo x > docs/manual/new.md;;
  touchdev) mkdir -p docs/maintenance; echo x > docs/maintenance/인수.md;;
  touchlog) echo x >> CHANGELOG.md;;
  failtouch) echo x > "touched-by-agy.txt"; echo "fake agy: 중간에 실패" >&2; exit 1;;
  deny) echo "tool run_command: permission denied by policy" >&2;;
  empty) exit 0;;
esac
if (( stream )); then
  echo '{"event":"init","init":{"cwd":"x"}}'
  echo '{"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"스트림","state":"DONE"}}'
  echo '{"event":"result","result":{"status":"SUCCESS","response":"FAKE-AGY-RESULT"}}'
else echo "FAKE-AGY-RESULT"; fi
EOF
cat > "$FAKEBIN/claude" <<'EOF'
#!/usr/bin/env bash
[[ "${1:-}" == -p ]] || { echo "claude-fake 0.0.0"; exit 0; }
echo "claude $* (CLAUDECODE=${CLAUDECODE:-})" >> "$FAKE_LOG"
cat > "$FAKE_DIR/claude.prompt"
case "${FAKE_CLAUDE:-ok}" in
  fail) echo "fake claude: 실패" >&2; exit 1;;
  touch) echo x > "touched-by-claude.txt";;
esac
echo '{"type":"system","subtype":"init","model":"fake-model"}'
echo '{"type":"assistant","message":{"content":[{"type":"text","text":"작업 중"}]}}'
echo '{"type":"result","subtype":"success","is_error":false,"result":"FAKE-CLAUDE-RESULT","duration_ms":10,"usage":{"input_tokens":40,"output_tokens":10},"total_cost_usd":0.0123}'
EOF
# 가짜 copilot: -C 폴더에서 실행, --output-format json 이면 Copilot 세션 이벤트(JSONL), 아니면 글(-s)
# 동작(FAKE_COPILOT): ok | fail | empty | touch | deny | forge(승인 토큰 위조)
FAKEBIN_COPILOT="$T/fakebin-copilot"; mkdir -p "$FAKEBIN_COPILOT"   # 다른 묶음은 엔진 셋(codex·agy·claude) 기준이라 Copilot 시험에서만 PATH 에 넣는다
cat > "$FAKEBIN_COPILOT/copilot" <<'EOF'
#!/usr/bin/env bash
[[ "${1:-}" == --version ]] && { echo "copilot-fake 0.0.0"; exit 0; }
prompt=""; json=0; dir="$PWD"; args=()
while (( $# )); do case "$1" in
  -p) prompt="$2"; shift 2;; -C) dir="$2"; args+=("$1" "$(basename "$2")"); shift 2;;
  --output-format) [[ "$2" == json ]] && json=1; args+=("$1" "$2"); shift 2;;
  *) args+=("$1"); shift;; esac; done
cd "$dir" || exit 1
echo "copilot ${args[*]}" >> "$FAKE_LOG"
printf '%s' "$prompt" > "$FAKE_DIR/copilot.prompt"
case "${FAKE_COPILOT:-ok}" in
  fail) echo "Error: No authentication information found." >&2; exit 1;;
  touch) echo x > touched-by-copilot.txt;;
  forge) mkdir -p .agents/approvals; echo "id=001-x" > .agents/approvals/001-x;;
  deny) echo '{"type":"tool.execution_start","data":{"toolCallId":"c1","toolName":"bash","arguments":{"command":"curl x"}}}'
        echo '{"type":"tool.execution_complete","data":{"toolCallId":"c1","success":false,"error":{"message":"Permission denied: shell(curl)"}}}';;
  empty) exit 0;;
esac
if (( json )); then
  echo '{"type":"tool.execution_start","data":{"toolCallId":"c2","toolName":"bash","arguments":{"command":"npm test"}}}'
  echo '{"type":"tool.execution_complete","data":{"toolCallId":"c2","success":true,"result":"ok"}}'
  echo '{"type":"assistant.message","data":{"messageId":"m1","content":"FAKE-COPILOT-RESULT"}}'
  echo '{"type":"session.shutdown","data":{"totalPremiumRequests":1}}'
else echo "FAKE-COPILOT-RESULT"; fi
EOF
# 가짜 herdr: 패널 목록은 $FAKE_HERDR_DIR/panes (한 줄에 하나). pane run 은 명령을 백그라운드로 실행
cat > "$FAKEBIN/herdr" <<'EOF'
#!/usr/bin/env bash
D="$FAKE_HERDR_DIR"; P="$D/panes"; mkdir -p "$D"; touch "$P"
echo "herdr $*" >> "$FAKE_LOG"
newpane() { local ws="$1" n; n=$(( $(grep -c . "$P") + 1 )); echo "$ws:p$n" >> "$P"; echo "$ws:p$n"; }
case "${1:-} ${2:-}" in
  "pane get") grep -qxF "${3:-}" "$P" || { echo "pane not found: ${3:-}" >&2; exit 1; }
              printf '{"pane_id":"%s","workspace_id":"%s"}\n' "$3" "${3%%:*}";;
  "api snapshot") printf '{"panes":['; awk 'NF{printf "%s{\"pane_id\":\"%s\"}", (n++?",":""), $0}' "$P"; printf ']}\n';;
  "pane split") grep -qxF "${3:-}" "$P" || exit 1; printf '{"pane":{"pane_id":"%s"}}\n' "$(newpane "${3%%:*}")";;
  "tab create") ws="w1"; for ((i=3;i<=$#;i++)); do [[ "${!i}" == --workspace ]] && { j=$((i+1)); ws="${!j}"; }; done
                printf '{"tab":{"root_pane":{"pane_id":"%s"}}}\n' "$(newpane "$ws")";;
  "pane run") grep -qxF "${3:-}" "$P" || exit 1
              nohup bash -c "$4" </dev/null >>"$D/pane-run.log" 2>&1 &
              disown 2>/dev/null; exit 0;;
  "pane report-agent") exit 0;;
  *) exit 0;;
esac
EOF
chmod +x "$FAKEBIN"/* "$FAKEBIN_COPILOT"/*

# ---- 결과 기록 ----------------------------------------------------------------------------
PASS=0; FAIL=0; FAILED=(); GROUP=""
LAST_OUT="$T/last.out"; LAST_ERR="$T/last.err"; RC=0
ok()  { PASS=$((PASS+1)); printf '  \033[32m✔\033[0m %s\n' "$1"; }
bad() { FAIL=$((FAIL+1)); FAILED+=("[$GROUP] $1"); printf '  \033[31m✖ %s\033[0m\n' "$1"
        [[ -n "${2:-}" ]] && printf '%s\n' "$2" | tail -15 | sed 's/^/      │ /'; return 0; }
lastlog() { { cat "$LAST_OUT" "$LAST_ERR" 2>/dev/null; } | tail -15; }
# run <명령...> : 출력은 $LAST_OUT·$LAST_ERR, 종료코드는 $RC
run() { "$@" >"$LAST_OUT" 2>"$LAST_ERR"; RC=$?; }
# expect_rc <기대 코드> <이름>   (바로 앞 run 결과)
expect_rc() { if [[ "$RC" == "$1" ]]; then ok "$2"; else bad "$2 — 종료코드 $RC (기대 $1)" "$(lastlog)"; fi; }
expect_fail() { if [[ "$RC" != 0 ]]; then ok "$1"; else bad "$1 — 성공해 버림 (거부돼야 함)" "$(lastlog)"; fi; }
# has <이름> <정규식> <파일|-(직전 출력)>  /  hasnt 는 반대
_src() { if [[ "$1" == - ]]; then cat "$LAST_OUT" "$LAST_ERR" 2>/dev/null; else cat "$1" 2>/dev/null; fi; }
has()   { if _src "$3" | grep -qE -- "$2"; then ok "$1"; else bad "$1 — '$2' 없음" "$( [[ "$3" == - ]] && lastlog || tail -15 "$3" 2>/dev/null)"; fi; }
hasnt() { if _src "$3" | grep -qE -- "$2"; then bad "$1 — '$2' 가 있음" "$(_src "$3" | grep -E -- "$2" | head -5)"; else ok "$1"; fi; }
is() { if [[ "$2" == "$3" ]]; then ok "$1"; else bad "$1 — '$2' (기대 '$3')"; fi; }
section() { printf '\n\033[1;36m■ %s\033[0m\n' "$1"; }

# ---- 준비 도구 ----------------------------------------------------------------------------
# 새 키트 복사본 (묶음·시나리오마다 따로) → AGENT_KIT_HOME. 사용량 확인·Herdr 는 끄고, agy 는 결과만 받는 방식으로
fresh_kit() {
  local k; k="$(mktemp -d "$T/kit.XXXX")"; cp -R "$SRC/kit/." "$k/"; rm -rf "$k/state" "$k/cache"
  cat >> "$k/agents.conf" <<'EOF'

# --- selftest ---
USAGE_CHECK="off"
AGY_STREAM="off"
USE_HERDR="off"
HERDR_PANE_SHELL="posix"
HERDR_KEEP_OPEN_OK=0
EOF
  export AGENT_KIT_HOME="$k"; KIT="$k"; TEAM=(bash "$k/bin/team.sh")
}
conf() { printf '%s="%s"\n' "$1" "$2" >> "$KIT/agents.conf"; }   # 뒤에 쓴 값이 이긴다 (source)

# 키트 프로젝트: 템플릿 복사 + git 훅 연결 + 스펙 001-x(draft) 커밋
new_project() {
  local p; p="$(mktemp -d "$T/proj.XXXX")"
  cp -R "$KIT/templates/project/." "$p/"
  git -C "$p" init -q
  git -C "$p" config core.hooksPath .githooks
  mkdir -p "$p/specs/001-x" "$p/tests" "$p/src"
  write_spec "$p" draft
  echo "test('a', () => {})" > "$p/tests/a.test.js"; echo "x" > "$p/src/a.js"
  git -C "$p" add -A && git -C "$p" commit -qm init || { echo "프로젝트 초기 커밋 실패" >&2; return 1; }
  PROJ="$p"
}
# write_spec <프로젝트> <status> [intent: ok|empty|none] [type]
write_spec() {
  local p="$1" st="$2" intent="${3:-ok}" ty="${4:-feature}" f="$1/specs/001-x/spec.md"
  { printf -- '---\nid: 001-x\ntitle: 시험 기능\ntype: %s\nstatus: %s          # 주석\n---\n\n# 시험 기능\n\n' "$ty" "$st"
    case "$intent" in
      ok)    printf '## 의도\n- 처음 요청: 시험\n- 성공 기준: 목록이 보인다\n- 되읽기 검사: 통과 (2026-12-11)\n\n';;
      empty) printf '## 의도\n- 처음 요청: 시험\n- 성공 기준:\n- 되읽기 검사: <!-- 아직 -->\n\n';;
    esac
    printf '## 수용 기준\n- **AC-1**: Given … When … Then …\n'; } > "$f"
}
commit_spec() { git -C "$PROJ" add specs && run git -C "$PROJ" commit -qm "$1"; }
# Claude Code 의 UserPromptExpansion 훅 흉내: $1 expansion_type, $2 command_name, $3 command_args
claude_approve() {
  printf '{"session_id":"s","hook_event_name":"UserPromptExpansion","expansion_type":"%s","command_name":"%s","command_args":"%s","prompt":"/%s %s"}' \
    "$1" "$2" "$3" "$2" "$3" | (cd "$PROJ" && CLAUDE_PROJECT_DIR="$PROJ" bash .agents/hooks/record-approval.sh)
}
winp() { cygpath -m "$1" 2>/dev/null || printf '%s' "$1"; }
iso_now() { date -u -d "${1:-now}" +%Y-%m-%dT%H:%M:%S.000Z 2>/dev/null || date -u +%Y-%m-%dT%H:%M:%S.000Z; }
# Codex 세션 기록 한 줄: $1 role, $2 text, $3 시각
codex_line() { printf '{"timestamp":"%s","type":"response_item","payload":{"type":"message","role":"%s","content":[{"type":"input_text","text":"%s"}]}}\n' "$3" "$1" "$2"; }
# Codex UserPromptSubmit 훅 흉내: $1 prompt(JSON 이스케이프된 문자열), $2 세션 기록 파일
codex_approve() {
  printf '{"session_id":"cs1","turn_id":"t1","cwd":"%s","prompt":"%s","transcript_path":"%s"}' "$(winp "$PROJ")" "$1" "$(winp "$2")" \
    | node "$KIT/bin/codex-approve-hook.js"
}
# agy 세션 기록 한 줄: $1 source, $2 type, $3 시각, $4 사용자 요청 글
agy_line() { printf '{"step_index":0,"source":"%s","type":"%s","status":"DONE","created_at":"%s","content":"<USER_REQUEST>\\n%s\\n</USER_REQUEST>\\n<ADDITIONAL_METADATA>\\n시각\\n</ADDITIONAL_METADATA>"}\n' "$1" "$2" "$3" "$4"; }
# agy PreInvocation 훅 흉내: $1 lastUserInput(JSON 이스케이프된 문자열), $2 세션 기록, [$3 invocationNum=0], [$4 conversationId=c1]
agy_approve() {
  printf '{"conversationId":"%s","rootConversationId":"c1","hookEventName":"PreInvocation","invocationNum":%s,"cwd":"%s","workspacePaths":["%s"],"lastUserInput":"%s","transcriptPath":"%s"}' \
    "${4:-c1}" "${3:-0}" "$(winp "$PROJ")" "$(winp "$PROJ")" "$1" "$(winp "$2")" | node "$KIT/bin/agy-approve-hook.js" > "$T/agy-hook.out"
}

# 위임: dl <역할> [환경변수=값 ...]  → $RC, $OUTF (결과 파일)
PROMPT="$T/prompt.md"; printf 'ROLE: implementer\n시험 작업입니다.\n' > "$PROMPT"
dl() {
  local role="$1"; shift
  OUTF="$PROJ/.agents/runs/001-x-$role.out.md"; mkdir -p "$PROJ/.agents/runs"; rm -f "$OUTF" "$OUTF".*
  : > "$FAKE_LOG"
  run env "$@" bash "$KIT/bin/delegate.sh" "$role" "$PROJ" "$PROMPT" "$OUTF"
}
engine_used() { head -1 "$OUTF.engine" 2>/dev/null | tr -d '\r'; }

# ==========================================================================================
g_update() {
  fresh_kit
  section "설치 환경 점검"
  run bash "$SRC/install.sh" --check-only
  expect_rc 0 "설치 전 Bash 점검"
  mkdir -p "$T/no-node"
  printf '#!/bin/sh\nexit 1\n' > "$T/no-node/node"
  chmod +x "$T/no-node/node"
  run env PATH="$T/no-node:$PATH" HOME="$T/no-node" bash "$SRC/install.sh" --check-only
  expect_rc 1 "Node 실행 불가 시 설치 전 중단"
  has "Node 수동 설치 안내" "Node.js LTS" -
  [[ ! -d "$T/no-node/.agent-kit" && ! -d "$T/no-node/.aigongbang" ]] && ok "점검 전용은 파일을 만들지 않음" || bad "점검 중 설치 발생"
  run bash "$KIT/bin/ak" doctor --prerequisites --json
  expect_rc 0 "doctor JSON 점검"
  has "필수 환경 정상" '"ok":true' -
  if command -v cygpath >/dev/null; then
    run powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$(winp "$SRC/tests/prerequisites.ps1")" -Root "$(winp "$T/check-windows")"
    expect_rc 0 "빈 Windows·가짜 WinGet·fnm·버전 관리자·프로필 보존"
    run "$KIT/bin/ak.cmd" doctor --prerequisites --json
    expect_rc 0 "Windows 실행기에서 JSON 점검"
    has "Windows 환경" '"platform":"win32"' -
  fi
  section "정식 릴리스와 자체 업데이트"
  local workflow="$SRC/.github/workflows/release.yml"
  has "PR 자체 시험" '^  pull_request:' "$workflow"
  has "수동 자체 시험" '^  workflow_dispatch:' "$workflow"
  has "master 푸시 자체 시험" '^    branches: \[master\]' "$workflow"
  has "태그 푸시만 초안 생성" "^    if: github\.event_name == 'push' && github\.ref_type == 'tag' && !github\.event\.deleted$" "$workflow"
  has "두 시험 통과 뒤 초안 생성" '^    needs: \[verify, windows\]' "$workflow"
  run node "$SRC/tests/update-check.js" "$T"
  expect_rc 0 "패키지 생성·gh 없이 공개 주소로 받기·gh 대체·버전 비교·체크섬·실패 복구·설정 보존·롤백"
}

g_rules() {
  section "꼭 지킬 규칙 (CLAUDE.md)"
  local f bad_list=""
  # Windows에서는 파일 시스템의 -x 검사만으로 Git 실행 비트 누락을 찾지 못한다.
  for f in pre-commit post-commit pre-push; do
    local hook="kit/templates/project/.githooks/$f"
    if [[ -e "$SRC/.git" && "$(git -C "$SRC" ls-files --stage -- "$hook")" != "100755 "* ]]; then
      bad "$hook 실행 권한 누락 — git update-index --chmod=+x -- $hook"
    elif [[ ! -x "$SRC/$hook" ]]; then
      bad "$hook 체크아웃 파일에 실행 권한이 없음"
    else
      ok "$f 실행 권한"
    fi
  done
  for f in "$SRC"/kit/bin/*.sh "$SRC/kit/bin/ak" "$SRC/kit/bin/agb" "$SRC"/kit/templates/project/.githooks/* "$SRC"/kit/templates/project/.agents/hooks/*.sh "$SRC/install.sh" "$0"; do
    bash -n "$f" 2>>"$T/syntax.err" || bad_list+="$f "
  done
  [[ -z "$bad_list" ]] && ok "bash 문법 검사" || bad "bash 문법 검사: $bad_list" "$(cat "$T/syntax.err")"
  bad_list=""
  for f in "$SRC"/kit/bin/*.js "$SRC"/kit/bin/serve-app/*.js "$SRC"/kit/bin/serve-app/web/*.js; do node --check "$f" 2>>"$T/syntax.err" || bad_list+="$(basename "$f") "; done
  [[ -z "$bad_list" ]] && ok "node 문법 검사" || bad "node 문법 검사: $bad_list" "$(cat "$T/syntax.err")"
  bad_list="$(node "$SRC/tests/no-window-check.js" "$SRC/kit/bin" | tr -d '\r' | tr '\n' ' ')$(node "$SRC/tests/no-window-check.js" "$SRC/kit/bin/serve-app" | tr -d '\r' | tr '\n' ' ')"
  [[ -z "$bad_list" ]] && ok "bin/*.js·bin/serve-app/*.js 의 자식 프로세스 호출에 windowsHide (터미널 창 안 뜨게)" || bad "windowsHide 없음: $bad_list"
  bad_list=""
  for f in "$SRC"/kit/bin/*.sh "$SRC"/kit/templates/project/.githooks/* "$SRC"/kit/templates/project/.agents/hooks/*.sh; do
    head -1 "$f" | grep -q '^#!' || continue   # source 전용(conductor.sh 등)은 제외
    sed -n '2,3p' "$f" | grep -qF 'case ":$PATH:" in *:/usr/bin:*)' || bad_list+="${f#$SRC/} "
  done
  [[ -z "$bad_list" ]] && ok "모든 bin/*.sh·훅의 2~3번째 줄에 PATH 보충 줄" || bad "PATH 보충 줄 없음: $bad_list"
  bad_list=""
  for f in $(find "$SRC" -name '*.cmd' -not -path '*/.git/*'); do
    [[ "$(grep -c $'\r$' "$f")" == "$(wc -l < "$f")" ]] || bad_list+="${f#$SRC/} "
  done
  [[ -z "$bad_list" ]] && ok ".cmd 파일은 CRLF" || bad ".cmd 가 CRLF 아님: $bad_list"
  bad_list=""
  for f in $(find "$SRC" -name '*.ps1' -not -path '*/.git/*'); do
    local bom=0 nonascii=0
    [[ "$(head -c3 "$f" | od -An -tx1 | tr -d ' \n')" == efbbbf ]] && bom=1
    LC_ALL=C grep -q '[^[:print:][:space:]]' <(tail -c +$((bom ? 4 : 1)) "$f") && nonascii=1
    if [[ "$(basename "$f")" == install.ps1 ]]; then (( nonascii == 0 && bom == 0 )) || bad_list+="install.ps1(ASCII 만) "
    elif (( nonascii && !bom )); then bad_list+="${f#$SRC/}(한글인데 BOM 없음) "
    elif (( !nonascii && bom )); then bad_list+="${f#$SRC/}(ASCII 인데 BOM) "; fi
  done
  [[ -z "$bad_list" ]] && ok ".ps1 인코딩 (한글 = UTF-8 BOM, install.ps1 = ASCII)" || bad ".ps1 인코딩: $bad_list"
  local v; v="$(tr -d '\r\n' < "$SRC/kit/VERSION")"
  grep -q "^## $v " "$SRC/kit/KIT_CHANGES.md" && ok "KIT_CHANGES.md 맨 위 항목이 VERSION($v)" || bad "KIT_CHANGES.md 에 VERSION $v 항목 없음"
  is "KIT_CHANGES.md 첫 항목 = VERSION" "$(grep -m1 -oE '^## [0-9.]+' "$SRC/kit/KIT_CHANGES.md" | cut -c4-)" "$v"

  run node "$SRC/tests/docs.js"
  expect_rc 0 "문서 파일·제목 링크와 CLI 도움말·진행 설정 일치"
  run node "$SRC/tests/skills.js"
  expect_rc 0 "스킬 본문의 명령·옵션·경로·스킬 참조가 실제 키트와 일치"
  # /ak:team 역할 고르기: 선택지 수 제한(질문당 4개)으로 역할이 빠지지 않게 묶음 안내에 8개 역할이 모두 있어야 함
  local team_pick; team_pick="$(grep -A3 '역할을 \*\*두 단계\*\*로' "$SRC/skills/team/SKILL.md")"; bad_list=""
  for v in test-writer implementer simplifier reviewer design-reviewer spec-reader doc-writer github; do
    grep -qw -- "$v" <<<"$team_pick" || bad_list+="$v "
  done
  [[ -z "$bad_list" ]] && ok "/ak:team 역할 묶음 안내에 모든 역할 (GitHub 포함)" || bad "/ak:team 역할 묶음에서 빠진 역할: $bad_list"
  # 1.60.0 스킬 합치기: 흡수된 스킬은 없고, 합친 스킬에 그 갈래 절이 있어야 함
  bad_list=""
  for v in dashboard plan budget stats recommend pack checkpoint runs mcp-setup endpilot simplify; do [[ -e "$SRC/skills/$v" ]] && bad_list+="$v(남음) "; done
  for v in 'status:## 실행 계획 (`plan`)' 'status:## 계속 보기 (`watch`)' 'status:## 실행 기록 (`runs`)' 'status:| `/status runs` |' 'status:reference/runs.md' 'doctor:reference/mcp.md' 'autopilot:## 복귀 (`end`)' 'review:## 정리 (`simplify`)' 'status:## 상황별 스킬 지도' 'quota:## 위임 예산 (`budget`)' 'quota:## 위임 통계 (`stats`)' \
           'workflow:## 전문 팩 (`pack`)' 'workflow:## 설정 추천 (`recommend`)' 'resume:## 복구 지점 (`checkpoint`)'; do
    grep -qF -- "${v#*:}" "$SRC/skills/${v%%:*}/SKILL.md" || bad_list+="${v%%:*}에 '${v#*:}' 없음 "
  done
  [[ -z "$bad_list" ]] && ok "겹치던 스킬 11개를 status·quota·workflow·resume·doctor·autopilot·review 갈래로 합침 (runs·mcp-setup·endpilot·simplify 포함)" || bad "스킬 합치기: $bad_list"
  grep -q '"다음 뭐 해?"' "$SRC/skills/status/SKILL.md" && ok "/ak:status 가 \"다음 뭐 해?\" 를 받음" || bad "/ak:status description 에 \"다음 뭐 해?\" 없음"
  # 1.66.0 스킬 지도: status 의 "상황별 스킬 지도" 에 모든 스킬이 있어야 함
  local map_tbl; map_tbl="$(sed -n '/^## 상황별 스킬 지도/,$p' "$SRC/skills/status/SKILL.md")"; bad_list=""
  for d in "$SRC"/skills/*/; do v="$(basename "$d")"; [[ "$v" == status ]] && continue; grep -qF -- "\`/$v" <<<"$map_tbl" || bad_list+="$v "; done
  [[ -z "$bad_list" ]] && ok "/ak:status 스킬 지도에 모든 스킬" || bad "/ak:status 스킬 지도에 빠진 스킬: $bad_list"
  # 1.61.0 dev 매뉴얼: 화면이 있는 앱이면 화면별 API 표·호출 조건·검증 3구분
  bad_list=""; local mnt; mnt="$(cat "$SRC/kit/reference/maintenance.md")"
  # 1.71.0 화면·팝업마다 API 목록·관리 흐름·수정 후 확인, 서버 라우트 기준 API 레퍼런스, 공통 완료 점검표
  for v in '## 화면 영역' '## 팝업 영역' '## API 레퍼런스' '## 완료 점검표' '앱 API | 백엔드 API | 동작과 호출 조건 | 호출 코드' \
           '**API 목록**' '**관리 흐름**' '**수정 후 확인**' '앱 API 호출 없음' '사용처 확인 필요' 'UI 가 없는 프로젝트' '프로젝트 개요' \
           '전역 미사용이라고 단정하지 않는다' '실제 환경에서 확인이 필요한 내용'; do
    grep -qF -- "$v" <<<"$mnt" || bad_list+="'$v' 없음 "
  done
  grep -qiE '라이프마인드|lifemind' <<<"$mnt" && bad_list+="특정 프로젝트명 포함 "
  grep -qF '완료 점검표' "$SRC/kit/reference/docs-dev.md" || bad_list+="docs-dev.md 가 완료 점검표를 가리키지 않음 "
  grep -qF '완료 점검표' "$SRC/skills/docs/SKILL.md" || bad_list+="docs 스킬이 완료 점검표를 가리키지 않음 "
  [[ -z "$bad_list" ]] && ok "maintenance.md: 화면·팝업 영역·API 레퍼런스·완료 점검표(직접·위임 공통)" || bad "maintenance.md: $bad_list"
  # 1.71.1 이미 문서를 쓴 기능에 /docs <id> 를 다시 할 때 안내
  grep -qF '**이미 문서를 쓴 기능**' "$SRC/skills/docs/SKILL.md" && grep -qF '`documented`: "<id> 기능 문서는 이미 써 두었어요' "$SRC/skills/docs/SKILL.md" \
    && grep -qF '`done`: "<id> 기능은 이미 main 에 머지됐어요' "$SRC/skills/docs/SKILL.md" \
    && ok "docs 스킬: documented 이후 다시 부를 때 안내" || bad "docs 스킬: documented 이후 안내 문구 없음"
  # 1.64.0 중단된 /docs dev 이어 하기
  grep -qF '이어 하기: 예' <<<"$mnt" && grep -qF '**이어 하기 확인**' "$SRC/kit/reference/docs-dev.md" && grep -qF 'reference/docs-dev.md' "$SRC/skills/docs/SKILL.md" && grep -qF '**이어 하기**: 남은 `docs/sync-*`' "$SRC/skills/docs/SKILL.md" \
    && grep -qF '남은 `docs/shots-*` 브랜치' "$SRC/skills/shots/SKILL.md" && grep -qF '**기능 밖 중단 작업**' "$SRC/skills/resume/SKILL.md" \
    && ok "끊긴 작업 이어 하기 절차 (docs dev·all, shots, resume 스킬, maintenance.md)" || bad "끊긴 작업 이어 하기 절차 문구 없음"
  # 1.85.0 /docs dev <고칠 내용> = 부분 수정 (요청 원문을 넘기고 전체 재조사 안 함)
  grep -qF 'argument-hint: "<기능 id> | all | dev [고칠 내용]"' "$SRC/skills/docs/SKILL.md" && grep -qF '인자가 `dev` 로 시작하거나' "$SRC/skills/docs/SKILL.md" \
    && grep -qF '**부분 수정**' "$SRC/skills/docs/SKILL.md" && grep -qF '## 부분 수정 (`/docs dev <고칠 내용>`)' "$SRC/kit/reference/docs-dev.md" \
    && grep -qF '범위: 부분 수정 — 아래 요청한 내용만 고친다' "$SRC/kit/reference/docs-dev.md" && grep -qF '이번 요청 (사용자 원문):' "$SRC/kit/reference/docs-dev.md" \
    && grep -qF '**4단계 대신** — 바뀐 부분만 검증' "$SRC/kit/reference/docs-dev.md" && grep -qF '**매뉴얼이 없으면**' "$SRC/kit/reference/docs-dev.md" \
    && grep -qF '## 부분 수정' <<<"$mnt" && grep -qF '첫 페이지의 분석 날짜·기준 커밋도 바꾸지 않는다' <<<"$mnt" && grep -qF '고치지 말고 보고만 한다' <<<"$mnt" \
    && grep -qF '`/docs dev <고칠 내용>` = 그 부분만' "$SRC/kit/WORKFLOW.md" \
    && ok "docs dev 부분 수정: 요청 원문 전달·고칠 문서만·바뀐 부분만 검증 (스킬·docs-dev·maintenance·WORKFLOW)" || bad "docs dev 부분 수정 절차 문구 없음"
  # 1.66.4 드물게 쓰는 긴 절차는 참고 파일에 (스킬은 가리키기만)
  grep -qF 'reference/team-notes.md' "$SRC/skills/team/SKILL.md" && grep -qF '**지휘자별 배정**' "$SRC/kit/reference/team-notes.md" \
    && grep -qF 'reference/autopilot-schedule.md' "$SRC/skills/autopilot/SKILL.md" && grep -qF 'autopilot-task.ps1' "$SRC/kit/reference/autopilot-schedule.md" \
    && ! grep -qF 'autopilot-task.ps1' "$SRC/skills/autopilot/SKILL.md" \
    && ok "team 알릴 것·autopilot 예약 명령: 참고 파일로" || bad "team-notes.md·autopilot-schedule.md 연결 확인 실패"
  # 1.66.1 agy 권한 절차는 참고 파일 하나에만 (스킬은 가리키기만)
  bad_list=""; for v in new-project adopt team doctor; do grep -qF 'reference/agy-perms.md' "$SRC/skills/$v/SKILL.md" || bad_list+="$v "; done
  grep -l 'agy-perms.js add --missing' "$SRC"/skills/*/SKILL.md >/dev/null 2>&1 && bad_list+="(스킬에 절차 복사본 남음) "
  [[ -z "$bad_list" ]] && ok "agy 권한 절차: reference/agy-perms.md 한 곳" || bad "agy 권한 절차: $bad_list"
  if grep -q '\*\*시작하지 않고\*\*' "$SRC/skills/autopilot/SKILL.md"; then ok "autopilot: 떠난다는 뜻 없이 불리면 시작하지 않고 묻는다"; else bad "autopilot 시작 확인 없음 (\"돌아왔어\" 로 불려도 자리 비움이 시작될 수 있음)"; fi
  for f in kit/roles/simplifier.md engines/claude/agents/simplifier.md kit/reference/simplify.md; do if grep -q 'BLOCKED' "$SRC/$f"; then ok "simplifier BLOCKED 약속: $f"; else bad "simplifier BLOCKED 약속 없음: $f"; fi; done
  if grep -q 'ROLE: <이름>' "$SRC/kit/WORKFLOW.md"; then bad "WORKFLOW.md 에 역할 모드 줄이 남음 (작업자에게 실리지 않음 — delegate.sh 머리말로)"; else ok "WORKFLOW.md 에 역할 모드 줄 없음 (작업자 약속은 delegate.sh 머리말)"; fi
  grep -q '`다음: <바로 칠 명령>`' "$SRC/kit/WORKFLOW.md" && ok "WORKFLOW.md: 스킬 끝에 '다음:' 명령 한 줄 규칙" || bad "WORKFLOW.md 에 '다음:' 규칙 없음"
  local skbad="$T/skills-broken"; rm -rf "$skbad"; cp -R "$SRC/skills" "$skbad"
  printf '\n`ak budget --nope`  ~/.agent-kit/NOPE.md  /ak:nope\n' >> "$skbad/quick/SKILL.md"
  run node "$SRC/tests/skills.js" "$(winp "$skbad")"
  expect_rc 1 "스킬 검사기가 없는 옵션·경로·스킬 참조를 잡음"
  has "스킬 검사기 실패 내용" "없는 스킬 참조 /ak:nope" -
  grep -q '^## 4\. 종료코드' "$SRC/kit/DELEGATE.md" && ok "DELEGATE.md 4절 = 종료코드 (스킬들이 가리킴)" || bad "DELEGATE.md 에 '## 4. 종료코드' 없음"
  bad_list="$(grep -rlE 'WORKFLOW\.md` ?[0-9]절' "$SRC/skills" "$SRC/engines" "$SRC/kit" --include=*.md | grep -v KIT_CHANGES)"
  [[ -z "$bad_list" ]] && ok "WORKFLOW.md 절 번호를 가리키는 스킬 없음 (위임 세부는 DELEGATE.md)" || bad "WORKFLOW 절 번호 참조: $bad_list"
  bad_list=""
  for v in $(cat "$SRC/kit/agents.conf" "$SRC"/kit/presets/*.conf | grep -oE '^[A-Z_]+=' | tr -d = | sort -u); do
    local pat="$v"; [[ "$pat" == *_*_* && "$pat" =~ ^(CLAUDE|CODEX|AGY|COPILOT|CUSTOM|FALLBACK)_ ]] && pat="$(sed -E 's/_(TEST_WRITER|IMPLEMENTER|REVIEWER|DOC_WRITER|DESIGN_REVIEWER|SPEC_READER|SIMPLIFIER|GITHUB)$/_<역할>/' <<<"$pat")"
    pat="$(sed -E 's/^(CLAUDE|CODEX|AGY|COPILOT)_MODEL_<역할>$/<엔진>_MODEL_<역할>/' <<<"$pat")"
    grep -qF "\`$pat\`" "$SRC/kit/reference/agents-conf.md" || bad_list+="$v "
  done
  [[ -z "$bad_list" ]] && ok "agents.conf·프리셋의 설정이 모두 reference/agents-conf.md 에 있음" || bad "설정 목록에 없음: $bad_list"

  # 대형 스크립트 분리 모듈 로드·호환 회귀 검사
  run bash -c '
    set -euo pipefail
    b="$1"
    source "$b/delegate-herdr.sh"
    source "$b/delegate-fallback.sh"
    source "$b/delegate-engines.sh"
    source "$b/github-sync.sh"
    source "$b/github-push.sh"
    source "$b/github-merge.sh"
    for fn in resolve_bin winpath herdr_fix_pane pane_command hc_name hc_placement_args \
              delegate_run_with_fallback run_delegate_engine \
              cmd_sync cmd_status cmd_mode cmd_plan cmd_push verify_push push_and_upsert_pr cmd_ci cmd_ci_setup cmd_merge; do
      declare -F "$fn" >/dev/null || { echo "missing: $fn" >&2; exit 1; }
    done
    [[ "$(winpath /tmp/a)" == *a ]]
    [[ "$(hc_name "001-Test Feature")" == 001-test-feature-* ]]
  ' _ "$SRC/kit/bin"
  expect_rc 0 "분리된 delegate·github 셸 모듈 source 및 핵심 함수 로드"
  if grep -q 'sed -n .*delegate\.sh' "$SRC/kit/bin/herdr-check.sh" "$SRC/kit/bin/runs.sh" "$SRC/kit/bin/usage.sh"; then
    bad "herdr-check·runs·usage 에 delegate.sh sed 추출 잔존"
  else
    ok "herdr-check·runs·usage 가 delegate-herdr.sh 직접 source"
  fi
  run node -e '
    const p = require("path");
    const bin = process.argv[1];
    const refresh = require(p.join(bin, "conductor-setup.js"));
    if (typeof refresh !== "function") throw Error("refresh export 누락");
    for (const m of ["common", "claude", "codex", "agy", "copilot", "legacy"]) {
      const mod = require(p.join(bin, "conductor-setup-" + m + ".js"));
      if (!mod || typeof mod !== "object") throw Error("모듈 로드 실패: " + m);
    }
  ' "$(winp "$SRC/kit/bin")"
  expect_rc 0 "conductor-setup.js refresh export 및 분리 모듈 6개 로드"
}

# ==========================================================================================
g_auto() {
  section "실행 환경별 팀 추천"
  fresh_kit
  run node "$SRC/tests/team-auto-check.js" "$KIT"
  expect_rc 0 "설치 조합 15개·인증·사용량·사용자 지정 배정"
  conf DISABLED_ENGINES "claude agy copilot"
  cp "$KIT/agents.conf" "$T/auto-base"
  run "${TEAM[@]}" auto codex
  expect_rc 0 "Codex 단독 미리보기"
  [[ ! -e "$KIT/agents.codex.conf" && ! -e "$KIT/state" ]] && ok "미리보기는 저장하지 않음" || bad "미리보기가 파일 생성"
  run "${TEAM[@]}" auto codex --yes
  expect_rc 0 "Codex 단독 적용"
  has "신규 Codex 단독 표시" '^AK_NEW_SOLO="codex"' "$KIT/agents.codex.conf"
  is "Codex 전용 배정 8개" "$(grep -c '=codex$' "$KIT/agents.codex.conf")" 8
  cmp -s "$KIT/agents.conf" "$T/auto-base" && ok "공통 설정 보존" || bad "공통 설정 변경"
  conf DISABLED_ENGINES "codex copilot"
  cp "$KIT/agents.conf" "$T/auto-prior"
  run "${TEAM[@]}" auto claude --yes
  expect_rc 0 "Claude + Antigravity 적용"
  has "테스트는 Claude" '^TEST_WRITER=claude' "$KIT/agents.conf"
  has "구현은 agy" '^IMPLEMENTER=agy' "$KIT/agents.conf"
  has "기존 설정 유지" '^USE_HERDR="off"' "$KIT/agents.conf"
  cmp -s "$T/auto-prior" "$KIT"/agents.conf.before-* && ok "원래 설정 사본" || bad "원래 설정 사본 없음"
  has "사용자가 비워 둔 정리 설정 보존" '^SIMPLIFIER=""' "$KIT/agents.conf"
  conf DISABLED_ENGINES "claude codex copilot"
  run "${TEAM[@]}" auto agy --yes
  expect_rc 0 "Antigravity 단독 적용"
  run env AK_CONDUCTOR=agy "${TEAM[@]}" check
  expect_rc 4 "명시한 단독 구성은 교차 검증 경고"
  conf DISABLED_ENGINES "claude codex copilot agy"
  run "${TEAM[@]}" auto --yes
  expect_rc 2 "후보가 없으면 중단"

  fresh_kit
  local start=(node "$KIT/bin/team-auto.js" start copilot 90 missing missing missing on codex agy codex agy codex claude agy claude)
  run env AK_TEAM_START=1 AK_MENU_KEYS=enter "${start[@]}"
  expect_rc 0 "시작 메뉴 기본값 유지"
  [[ ! -f "$KIT/agents.copilot.conf" ]] && ok "유지 선택 시 설정 미생성" || bad "유지 선택 시 설정 변경"
  run env AK_TEAM_START=1 AK_MENU_KEYS=1 "${start[@]}"
  [[ ! -s "$LAST_OUT" ]] && ok "동일 환경에서 반복 안내 안 함" || bad "메뉴 반복"
  mkdir -p "$KIT/cache"
  local soon=$(( ($(date +%s) + 86400) * 1000 )) later=$(( ($(date +%s) + 172800) * 1000 ))
  echo "{\"saved_ms\":1,\"windows\":[{\"label\":\"주간\",\"used\":80,\"resetsAt\":$soon}]}" > "$KIT/cache/codex-usage.json"
  echo "{\"saved_ms\":1,\"windows\":[{\"label\":\"월간\",\"used\":99,\"resetsAt\":$soon}]}" > "$KIT/cache/copilot-usage.json"
  run env AK_TEAM_START=1 AK_MENU_KEYS=1 "${start[@]}"
  [[ ! -s "$LAST_OUT" ]] && ok "한도 미만·배정 안 된 엔진의 한도는 다시 묻지 않음" || bad "불필요한 메뉴" "$(cat "$LAST_OUT")"
  echo "{\"saved_ms\":1,\"windows\":[{\"label\":\"주간\",\"used\":93,\"resetsAt\":$soon}]}" > "$KIT/cache/codex-usage.json"
  run env AK_TEAM_START=1 AK_MENU_KEYS=enter "${start[@]}"
  has "배정된 엔진 주간 한도 90% 넘으면 다시 물음" '사용량 90% 이상 · codex 주간' -
  run env AK_TEAM_START=1 AK_MENU_KEYS=1 "${start[@]}"
  [[ ! -s "$LAST_OUT" ]] && ok "같은 한도 창에서는 한 번만 물음" || bad "같은 창에서 반복" "$(cat "$LAST_OUT")"
  echo "{\"saved_ms\":1,\"windows\":[{\"label\":\"주간\",\"used\":95,\"resetsAt\":$later}]}" > "$KIT/cache/codex-usage.json"
  run env AK_TEAM_START=1 AK_MENU_KEYS=1 "${start[@]}"
  [[ ! -s "$LAST_OUT" ]] && ok "초기화 시각이 늦게 갱신돼도 같은 창으로 봄" || bad "초기화 시각 변화로 반복" "$(cat "$LAST_OUT")"
  rm -f "$KIT/cache/codex-usage.json"
  local withagy=(node "$KIT/bin/team-auto.js" start copilot 90 missing missing on on codex agy codex agy codex claude agy claude)
  run env AK_TEAM_START=1 AK_MENU_KEYS=enter "${withagy[@]}"
  has "엔진 설치가 바뀌면 다시 물음" '팀 구성' -
  date +%s000 > "$KIT/cache/agy-auth-failed"
  run env AK_TEAM_START=1 AK_MENU_KEYS=1 "${withagy[@]}"
  has "인증 실패는 로그인 안내" 'agy 로그인이 필요합니다' -
  hasnt "인증 실패만으로는 메뉴 없음" '팀 구성' -
  rm -f "$KIT/cache/agy-auth-failed"
  echo '{"status":{"claude":"설치됨","codex":"미설치","agy":"사용 중지","copilot":"사용량 주의"},"current":{}}' > "$KIT/state/team-auto-copilot.json"
  run env AK_TEAM_START=1 AK_MENU_KEYS=1 node "$KIT/bin/team-auto.js" start copilot 90 on missing off on codex agy codex agy codex claude agy claude
  [[ ! -s "$LAST_OUT" ]] && ok "이전 형식 기록은 설치 여부만 이어받음" || bad "업그레이드 뒤 다시 물음" "$(cat "$LAST_OUT")"
  fresh_kit
  run env AK_TEAM_START=1 AK_MENU_KEYS=1 node "$KIT/bin/team-auto.js" start copilot 90 missing missing missing on codex agy codex agy codex claude agy claude
  expect_rc 0 "메뉴에서 Copilot 단독 구성 선택"
  run node "$KIT/bin/team-auto.js" apply claude 90 on missing missing missing codex agy codex agy codex claude agy claude
  expect_rc 0 "Claude 단독 배정"
  has "빈 GitHub 담당도 Claude로 확정" '^GITHUB=claude' "$KIT/agents.conf"
  is "Copilot 전용 배정 8개" "$(grep -c '=copilot$' "$KIT/agents.copilot.conf")" 8
}

g_roles() {
  section "역할 배정 (team.sh)"
  fresh_kit
  run "${TEAM[@]}" get implementer; is "기본 배정: 구현 = agy" "$(cut -f1 "$LAST_OUT")" agy
  run "${TEAM[@]}" get simplifier;  is "정리(SIMPLIFIER 비움) = 구현자 엔진" "$(cut -f1 "$LAST_OUT")" agy
  run "${TEAM[@]}" show; expect_rc 0 "show 가 종료코드 0 (기본 배정)"
  run "${TEAM[@]}" show --json; node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$LAST_OUT" 2>/dev/null && ok "show --json 이 올바른 JSON" || bad "show --json 이 JSON 아님" "$(cat "$LAST_OUT")"

  run "${TEAM[@]}" set test-writer agy; expect_rc 3 "테스트 작성자 = 구현자(agy) 거부 (3)"
  run "${TEAM[@]}" get test-writer; is "거부된 변경은 저장 안 됨" "$(cut -f1 "$LAST_OUT")" codex
  run "${TEAM[@]}" set test-writer agy --yes; expect_rc 3 "--yes 로도 테스트 작성자 = 구현자 거부"
  run "${TEAM[@]}" set reviewer agy; expect_rc 4 "리뷰어 = 구현자 는 확인 필요 (4)"
  run "${TEAM[@]}" get reviewer; is "확인 없이는 저장 안 됨" "$(cut -f1 "$LAST_OUT")" codex
  run "${TEAM[@]}" set reviewer agy --yes; expect_rc 0 "--yes 면 리뷰어 = 구현자 저장"
  run "${TEAM[@]}" set reviewer codex; expect_rc 0 "리뷰어 되돌리기"
  run "${TEAM[@]}" set implementer codex; expect_rc 4 "테스트 작성자 = 구현자 = codex 는 확인 필요 (4, 거부 아님)"
  run "${TEAM[@]}" set implementer claude sonnet; expect_rc 0 "구현 = claude sonnet"
  run "${TEAM[@]}" get implementer; is "get 이 엔진<TAB>모델" "$(cat "$LAST_OUT")" "$(printf 'claude\tsonnet')"
  grep -q '^CLAUDE_MODEL_IMPLEMENTER="sonnet"' "$KIT/agents.conf" && ok "모델이 agents.conf 에 저장" || bad "CLAUDE_MODEL_IMPLEMENTER 저장 안 됨"
  run "${TEAM[@]}" set reviewer claude sonnet --yes; run "${TEAM[@]}" check
  has "리뷰·구현 둘 다 Claude, 모델 같음 경고" "모델도 같습니다" -
  run "${TEAM[@]}" model reviewer opus
  has "모델을 바꿀 때는 바꾼 뒤 모델로 검사 (경고가 권하는 명령이 '모델도 같음' 으로 거부되지 않음)" "모델은 다름" -
  run "${TEAM[@]}" model reviewer opus --yes; run "${TEAM[@]}" check
  has "모델이 다르면 '교차 검증 없음' 안내로 바뀜" "모델은 다름" -
  run "${TEAM[@]}" set reviewer codex; run "${TEAM[@]}" set implementer agy

  # agy 모델 줄임말 (가짜 agy models 목록)
  rm -f "$FAKE_DIR/agy.autoupdate"
  run "${TEAM[@]}" resolve implementer 'neon high'; is "줄임말 'neon high' → 모델 id" "$(cat "$LAST_OUT")" gemini-4-neon-high
  is "agy models 조회도 자체 업데이트 점검을 끔" "$(cat "$FAKE_DIR/agy.autoupdate" 2>/dev/null)" true
  run "${TEAM[@]}" resolve implementer 'Gemini 4 Carbon (Low)'; is "표시 이름 → 모델 id" "$(cat "$LAST_OUT")" gemini-4-carbon-low
  run "${TEAM[@]}" model implementer neon; expect_rc 4 "여럿에 맞는 줄임말은 거부하고 후보를 보여 줌"
  has "후보 목록 표시" "gemini-4-neon-low" -
  run "${TEAM[@]}" model implementer 'neon low'; expect_rc 0 "줄임말로 모델 지정"
  run "${TEAM[@]}" get implementer; is "풀린 id 로 저장" "$(cut -f2 "$LAST_OUT")" gemini-4-neon-low
  run "${TEAM[@]}" model implementer default; run "${TEAM[@]}" get implementer; is "model default = 엔진 기본값" "$(cut -f2 "$LAST_OUT")" ""

  # 프리셋: 모두 적용 가능해야 하고(규칙 위반 3 이면 프리셋이 틀린 것), 적용 결과가 그 프리셋과 같아야 한다
  local p name
  for p in "$KIT"/presets/*.conf; do
    name="$(basename "$p" .conf)"
    run "${TEAM[@]}" preset apply "$name" --yes
    if [[ $RC != 0 ]]; then bad "프리셋 '$name' 적용 (종료코드 $RC)" "$(lastlog)"; continue; fi
    local want got mism=""
    for r in test-writer implementer reviewer; do
      want="$(tr -d '\r' < "$p" | sed -n "s/^$(echo "$r" | tr 'a-z-' 'A-Z_')=\"\{0,1\}\([a-z]*\).*/\1/p")"
      got="$("${TEAM[@]}" get "$r" | cut -f1)"; [[ -z "$want" || "$want" == "$got" ]] || mism+="$r:$got≠$want "
    done
    [[ -z "$mism" ]] && ok "프리셋 '$name' 적용" || bad "프리셋 '$name' 적용 결과가 다름: $mism"
  done
  run "${TEAM[@]}" preset apply claude-solo; expect_rc 4 "확인이 필요한 프리셋은 --yes 없이 적용 안 함"
  run "${TEAM[@]}" preset apply balanced --yes
  run "${TEAM[@]}" preset save my-team; expect_rc 0 "지금 배정을 프리셋으로 저장"
  grep -q '^IMPLEMENTER=agy' "$KIT/presets/my-team.conf" && ok "저장된 프리셋 내용" || bad "저장된 프리셋에 IMPLEMENTER=agy 없음"
  run "${TEAM[@]}" preset save '../x'; expect_rc 2 "프리셋 이름 검사 (경로 문자 거부)"

  section "엔진 끄기·켜기 (team.sh disable/enable)"
  run "${TEAM[@]}" preset apply balanced --yes
  run "${TEAM[@]}" disable codex; expect_rc 0 "codex 끄기"
  local r e tw im
  for r in test-writer implementer reviewer doc-writer design-reviewer spec-reader simplifier; do
    e="$("${TEAM[@]}" get "$r" | cut -f1)"; [[ "$e" != codex ]] || bad "끈 뒤에도 $r = codex"
  done; ok "꺼진 엔진이 맡은 역할이 모두 옮겨짐"
  tw="$("${TEAM[@]}" get test-writer | cut -f1)"; im="$("${TEAM[@]}" get implementer | cut -f1)"
  [[ "$tw" != "$im" || "$tw" == claude ]] && ok "옮긴 뒤에도 테스트 작성자($tw) ≠ 구현자($im) 규칙" || bad "옮긴 결과가 규칙 위반: tw=$tw im=$im"
  run "${TEAM[@]}" disabled; is "꺼진 엔진 목록" "$(cat "$LAST_OUT")" codex
  [[ -f "$KIT/team.saved.conf" ]] && ok "끄기 전 배정 보관" || bad "team.saved.conf 없음"
  run "${TEAM[@]}" disable agy; expect_rc 0 "agy 도 끄기"
  run "${TEAM[@]}" disable claude; expect_rc 2 "마지막 남은 엔진은 끌 수 없음"
  run "${TEAM[@]}" enable agy; expect_rc 0 "agy 켜기 (codex 는 아직 꺼짐)"
  run "${TEAM[@]}" get test-writer; [[ "$(cut -f1 "$LAST_OUT")" != codex ]] && ok "아직 꺼진 codex 의 역할은 다시 옮겨짐" || bad "꺼진 codex 에 역할이 돌아감"
  run "${TEAM[@]}" enable codex; expect_rc 0 "codex 켜기"
  run "${TEAM[@]}" get test-writer; is "끄기 전 배정으로 복원 (테스트 = codex)" "$(cut -f1 "$LAST_OUT")" codex
  run "${TEAM[@]}" get implementer; is "끄기 전 배정으로 복원 (구현 = agy)" "$(cut -f1 "$LAST_OUT")" agy
  [[ ! -f "$KIT/team.saved.conf" ]] && ok "모두 켜면 보관 파일 정리" || bad "team.saved.conf 가 남음"

  section "대체 후보 (team.sh fallback)"
  run "${TEAM[@]}" fallback implementer --exclude agy --tw codex --im agy --rv codex
  is "구현 agy 실패 → codex 가 아닌 claude (테스트 작성자가 codex)" "$(cat "$LAST_OUT")" claude
  run "${TEAM[@]}" fallback test-writer --exclude codex --tw codex --im agy --rv codex
  is "테스트 codex 실패 → agy 가 아닌 claude (구현자가 agy)" "$(cat "$LAST_OUT")" claude
  run "${TEAM[@]}" fallback implementer --exclude agy --tw claude --im agy --rv codex --strict
  expect_rc 1 "엄격 모드: 경고 없는 후보가 없으면 실패 (사람이 정함)"
  run "${TEAM[@]}" fallback implementer --exclude agy --tw claude --im agy --rv codex
  is "엄격하지 않으면 확인 필요 후보라도 제시" "$(cat "$LAST_OUT")" codex

  section "Codex 지휘자 배정 (agents.codex.conf)"
  run "${TEAM[@]}" conductor codex codex-solo; expect_rc 0 "Codex 지휘용 배정 만들기"
  run env AK_CONDUCTOR=codex "${TEAM[@]}" get implementer; is "Codex 지휘 중: 구현 = codex (overlay)" "$(cut -f1 "$LAST_OUT")" codex
  run env CODEX_THREAD_ID=abc "${TEAM[@]}" get implementer; is "Codex 셸(CODEX_THREAD_ID)도 Codex 지휘로 판별" "$(cut -f1 "$LAST_OUT")" codex
  run "${TEAM[@]}" get implementer; is "Claude 지휘 중: agents.conf 그대로 (agy)" "$(cut -f1 "$LAST_OUT")" agy
  run env AK_CONDUCTOR=codex "${TEAM[@]}" set implementer claude; expect_rc 0 "Codex 지휘 중 변경"
  grep -q '^IMPLEMENTER="claude"' "$KIT/agents.codex.conf" && ok "Codex 지휘 중 변경은 agents.codex.conf 에 저장" || bad "agents.codex.conf 에 저장 안 됨" "$(cat "$KIT/agents.codex.conf")"
  run "${TEAM[@]}" get implementer; is "agents.conf 배정은 그대로 (agy)" "$(cut -f1 "$LAST_OUT")" agy
  run env AK_CONDUCTOR=codex "${TEAM[@]}" conductor codex codex-conductor
  run env AK_CONDUCTOR=codex "${TEAM[@]}" show
  has "Codex 지휘 땐 claude 기본 모델을 'Claude Code 기본' 으로 표시" "Claude Code 기본" -
  "${TEAM[@]}" set spec-reader claude >/dev/null 2>&1
  run env CLAUDECODE=1 "${TEAM[@]}" show; has "Claude 지휘 땐 '지휘자와 같음'" "지휘자와 같음" -
  run "${TEAM[@]}" conductor codex off; [[ ! -f "$KIT/agents.codex.conf" ]] && ok "Codex 지휘용 배정 끄기" || bad "agents.codex.conf 가 남음"
  section "Antigravity 지휘자 배정 (agents.agy.conf)"
  run "${TEAM[@]}" conductor agy agy-conductor; expect_rc 0 "Antigravity 지휘용 배정 만들기 (프리셋 agy-conductor)"
  run env AK_CONDUCTOR=agy "${TEAM[@]}" get implementer; is "Antigravity 지휘 중: 구현 = codex (overlay)" "$(cut -f1 "$LAST_OUT")" codex
  run env ANTIGRAVITY_AGENT=1 "${TEAM[@]}" get implementer; is "agy 셸(ANTIGRAVITY_AGENT=1)도 Antigravity 지휘로 판별" "$(cut -f1 "$LAST_OUT")" codex
  run env ANTIGRAVITY_AGENT=1 CLAUDECODE=1 "${TEAM[@]}" get implementer; is "Claude Code 셸이 먼저 (agy 를 맡긴 쪽이 Claude)" "$(cut -f1 "$LAST_OUT")" agy
  run env AK_CONDUCTOR=agy "${TEAM[@]}" get test-writer; is "Antigravity 지휘 중: 테스트 = claude" "$(cut -f1 "$LAST_OUT")" claude
  run env AK_CONDUCTOR=codex "${TEAM[@]}" get implementer; is "Codex 지휘는 agents.agy.conf 를 쓰지 않음" "$(cut -f1 "$LAST_OUT")" agy
  run env AK_CONDUCTOR=agy "${TEAM[@]}" set reviewer agy; expect_rc 0 "Antigravity 지휘 중 변경"
  grep -q '^REVIEWER="agy"' "$KIT/agents.agy.conf" && ok "Antigravity 지휘 중 변경은 agents.agy.conf 에 저장" || bad "agents.agy.conf 에 저장 안 됨" "$(cat "$KIT/agents.agy.conf")"
  run env AK_CONDUCTOR=agy "${TEAM[@]}" show; has "show 에 Antigravity 지휘용 배정 표시" "지휘자: Antigravity — Antigravity 지휘용 배정" -
  run "${TEAM[@]}" conductor; has "conductor 상태에 Antigravity 줄" "Antigravity 지휘용 배정: .*agents.agy.conf" -
  run "${TEAM[@]}" conductor claude agy-conductor; expect_rc 2 "claude 는 지휘자별 배정 대상 아님"
  run "${TEAM[@]}" conductor agy off; [[ ! -f "$KIT/agents.agy.conf" ]] && ok "Antigravity 지휘용 배정 끄기" || bad "agents.agy.conf 가 남음"
}

# ==========================================================================================
g_delegate() {
  section "위임 (delegate.sh) — 엔진별 실행"
  fresh_kit; new_project
  printf '%s\n' '- (L-T01) 시험용 전역 규칙 한 줄' >> "$KIT/LOCAL.md"

  dl test-writer; expect_rc 0 "테스트 작성 → codex 실행"
  is "결과 파일" "$(head -1 "$OUTF" 2>/dev/null)" FAKE-CODEX-RESULT
  is "실제로 맡은 엔진 기록(.engine)" "$(engine_used)" codex
  has "codex 는 workspace-write 샌드박스" "--sandbox workspace-write" "$FAKE_LOG"
  has "codex 승인 정책 never" 'approval_policy="never"' "$FAKE_LOG"
  has "역할 지침이 프롬프트에 붙음" "아래는 이 역할의 지침이다" "$FAKE_DIR/codex.prompt"
  has "작업자 머리말: 역할 밖 일 금지·BLOCKED 보고" "'BLOCKED: <이유>' 로 보고한다" "$FAKE_DIR/codex.prompt"
  has "LOCAL.md 전역 규칙이 프롬프트에 붙음" "L-T01" "$FAKE_DIR/codex.prompt"
  has "진행 기록(.log)에 시작·종료" "종료 \(코드 0" "$OUTF.log"

  dl reviewer; expect_rc 0 "리뷰 → codex 읽기 전용"
  has "리뷰는 read-only 샌드박스" "--sandbox read-only" "$FAKE_LOG"
  has "리뷰 추론 강도 medium" 'model_reasoning_effort="medium"' "$FAKE_LOG"
  dl github CLAUDECODE=1; expect_rc 3 "GitHub 역할 기본(Copilot 없음) → claude — Claude 지휘자면 서브에이전트(종료코드 3)"
  bash "$KIT/bin/team.sh" set github codex --yes >/dev/null 2>&1
  dl github; expect_rc 0 "GitHub 역할 → codex (/team github codex)"
  has "GitHub 역할은 read-only 샌드박스" "--sandbox read-only" "$FAKE_LOG"
  has "GitHub 역할 지침이 프롬프트에 붙음" "ROLE: github" "$FAKE_DIR/codex.prompt"
  has "GitHub 정리는 설정이 없으면 추론 강도 low (1.63.0)" 'model_reasoning_effort="low"' "$FAKE_LOG"
  conf CODEX_EFFORT_GITHUB high
  dl github; has "CODEX_EFFORT_GITHUB 설정이 기본 low 보다 우선" 'model_reasoning_effort="high"' "$FAKE_LOG"
  hasnt "설정이 있으면 low 를 붙이지 않음" 'model_reasoning_effort="low"' "$FAKE_LOG"

  rm -f "$FAKE_DIR/agy.autoupdate"
  dl implementer; expect_rc 0 "구현 → agy 실행"
  is "위임 agy 는 자체 업데이트 점검을 끔 (창 뜸 방지)" "$(cat "$FAKE_DIR/agy.autoupdate" 2>/dev/null)" true
  is "agy 결과" "$(head -1 "$OUTF" 2>/dev/null)" FAKE-AGY-RESULT
  has "agy 는 작업 폴더에서 실행" "cwd=$(basename "$PROJ")" "$FAKE_LOG"
  has "구현 제한시간 기본 60m (agents.conf 에 없어도)" "--print-timeout 60m" "$FAKE_LOG"
  conf AGY_TIMEOUT 45m
  dl implementer; has "AGY_TIMEOUT 을 적으면 구현에도 적용" "--print-timeout 45m" "$FAKE_LOG"
  conf AGY_TIMEOUT_IMPLEMENTER 90m
  dl implementer; has "역할별 AGY_TIMEOUT_IMPLEMENTER 가 우선" "--print-timeout 90m" "$FAKE_LOG"
  conf AGY_MODEL_IMPLEMENTER gemini-4-neon-low
  dl implementer; has "역할별 모델 전달" "--model gemini-4-neon-low" "$FAKE_LOG"
  dl implementer AK_MODEL=gemini-4-neon-high; has "AK_MODEL(이번 한 번만)이 우선" "--model gemini-4-neon-high" "$FAKE_LOG"
  conf AGY_STREAM auto
  dl implementer; expect_rc 0 "agy stream-json 진행 표시"
  is "stream 결과" "$(cat "$OUTF" 2>/dev/null)" FAKE-AGY-RESULT
  conf AGY_STREAM off

  section "위임 — claude 엔진"
  conf SPEC_READER claude
  dl spec-reader CLAUDECODE=1; expect_rc 3 "Claude Code 가 지휘 중이면 claude 역할은 서브에이전트로 (3)"
  [[ ! -s "$FAKE_LOG" ]] && ok "이때 claude -p 를 실행하지 않음" || bad "claude 를 실행함" "$(cat "$FAKE_LOG")"
  dl spec-reader; expect_rc 0 "다른 지휘자가 부르면 claude -p 를 외부 엔진으로"
  is "claude -p 결과" "$(cat "$OUTF" 2>/dev/null)" FAKE-CLAUDE-RESULT
  has "되읽기는 설정이 없으면 sonnet (1.63.0)" "--model sonnet" "$FAKE_LOG"
  has "읽기 전용 역할은 편집 도구 금지" "disallowedTools Edit,Write,NotebookEdit" "$FAKE_LOG"
  has "claude -p 에 CLAUDECODE 가 새지 않음" "CLAUDECODE=\)" "$FAKE_LOG"
  dl spec-reader CLAUDECODE=1 AK_CLAUDE_CLI=1; expect_rc 0 "AK_CLAUDE_CLI=1 이면 Claude 지휘 중에도 claude -p"
  conf CLAUDE_MODEL_SPEC_READER inherit
  dl spec-reader; hasnt "CLAUDE_MODEL_SPEC_READER=inherit 이면 --model 을 붙이지 않음" "--model" "$FAKE_LOG"

  section "위임 — 종료코드"
  dl reviewer FAKE_CODEX=touch; expect_rc 5 "리뷰어가 작업 폴더를 고치면 5"
  rm -f "$PROJ/touched-by-codex.txt"
  conf DOC_WRITER agy
  dl doc-writer FAKE_AGY=authfail AK_ENGINE=agy
  has "인증 오류 시각만 기록" '^[0-9]{13}$' "$KIT/cache/agy-auth-failed"
  dl doc-writer FAKE_AGY=ok AK_ENGINE=agy
  [[ ! -e "$KIT/cache/agy-auth-failed" ]] && ok "성공하면 인증 오류 해제" || bad "인증 오류 해제 실패"
  dl doc-writer FAKE_AGY=touch; expect_rc 6 "문서 작성자가 docs/manual·CHANGELOG 밖을 고치면 6"
  rm -f "$PROJ/touched-by-agy.txt"
  dl doc-writer FAKE_AGY=touchdocs; expect_rc 0 "docs/manual 안 수정은 허용"
  rm -rf "$PROJ/docs/manual/new.md"
  dl doc-writer FAKE_AGY=touchdev; expect_rc 6 "일반 문서 모드에서 유지보수 문서 변경 거부"
  rm -f "$PROJ/docs/maintenance/인수.md"
  old_prompt="$PROMPT"; PROMPT="$T/dev.prompt.md"
  printf 'ROLE: doc-writer\r\n모드: dev\r\n' > "$PROMPT"
  dl doc-writer FAKE_AGY=touchdev; expect_rc 0 "dev 모드는 유지보수 문서 허용"
  has "유지보수 작성 지침 전달" "handover.md" "$OUTF.prompt"
  rm -f "$PROJ/docs/maintenance/인수.md"
  dl doc-writer FAKE_AGY=touchdocs; expect_rc 6 "dev 모드는 사용자 문서 거부"
  rm -f "$PROJ/docs/manual/new.md"
  dl doc-writer FAKE_AGY=touchlog; expect_rc 6 "dev 모드는 변경 이력 거부"
  rm -f "$PROJ/CHANGELOG.md"
  PROMPT="$old_prompt"
  dl implementer FAKE_AGY=deny; expect_rc 4 "agy 가 거부된 동작을 남기면 4"
  conf CODEX_TIMEOUT 2s
  dl test-writer FAKE_CODEX=sleep; expect_rc 7 "시간 초과 7"
  conf CODEX_TIMEOUT 4s
  dl test-writer FAKE_CODEX=stdin < <(sleep 10); expect_rc 0 "표준 입력이 열린 채(터미널 아님)로 불러도 codex 가 입력을 기다리며 멈추지 않음"
  conf CODEX_TIMEOUT 20m
  dl test-writer FAKE_CODEX=empty; expect_rc 1 "결과가 비면 1"
  run bash "$KIT/bin/delegate.sh" implementer "$T/없는폴더" "$PROMPT" "$T/x.out.md"; expect_rc 2 "작업 폴더 없음 2"
  run bash "$KIT/bin/delegate.sh" implementer; expect_rc 2 "인자 부족 2"
  ls "$PROJ/.agents/runs/slots/" 2>/dev/null | grep -q . && bad "동시 실행 자리(slots)가 정리되지 않음" "$(ls "$PROJ/.agents/runs/slots/")" || ok "끝난 실행의 동시 실행 자리 정리"

  section "위임 — 역할 지침 머리말 (1.72.0)"
  local r_ok=1 r_bad="" rf rn sh js
  for rf in "$KIT"/roles/*.md "$KIT/reference/maintenance.md"; do
    rn="$(basename "$rf" .md)"
    sh="$(KIT_DIR="$KIT" bash -c 'source "$1/bin/role-meta.sh"; role_meta_read "$2" "$3"
      printf "has=%s\nlabel=%s\nreadonly=%s\nwrite_scope=%s\nneeds_services=%s\nruns_commands=%s\nlight=%s\nlong_running=%s\ndefault_engine=%s\n" \
        "$RM_HAS" "$RM_LABEL" "$RM_READONLY" "$RM_WRITE_SCOPE" "$RM_NEEDS_SERVICES" "$RM_RUNS_COMMANDS" "$RM_LIGHT" "$RM_LONG_RUNNING" "$RM_DEFAULT_ENGINE"' _ "$KIT" "$rf" "$rn")"
    js="$(node -e 'const m=require(process.argv[1]).parse(require("fs").readFileSync(process.argv[2],"utf8"),process.argv[3]);const b=v=>v?1:0;
      console.log(["has="+b(m.has),"label="+m.label,"readonly="+b(m.readonly),"write_scope="+m.writeScope,"needs_services="+b(m.needsServices),
        "runs_commands="+b(m.runsCommands),"light="+b(m.light),"long_running="+b(m.longRunning),"default_engine="+m.defaultEngine].join("\n"))' "$KIT/bin/role-meta.js" "$rf" "$rn")"
    [[ "$sh" == "$js" && "$sh" == has=1* ]] || { r_ok=0; r_bad+=" $rn"; }
  done
  (( r_ok )) && ok "모든 역할 지침에 머리말이 있고 bash·node 판독이 같음" || bad "역할 머리말 판독 불일치·누락:$r_bad"
  dl test-writer
  hasnt "작업자 프롬프트에 머리말이 붙지 않음" "^(role|label|needs_services): " "$FAKE_DIR/codex.prompt"
  has "머리말을 뺀 지침 본문은 그대로" "^# ROLE: test-writer" "$FAKE_DIR/codex.prompt"
  printf -- '---\nrole: proofreader\nlabel: 교정\nreadonly: true\n---\n\n# ROLE: proofreader\n교정만 한다.\n' > "$KIT/roles/proofreader.md"
  dl proofreader AK_ENGINE=codex; expect_rc 0 "새 역할(지침 파일만 추가)도 위임됨"
  has "머리말 readonly → codex read-only 샌드박스" "--sandbox read-only" "$FAKE_LOG"
  run bash -c 'cd "$1" && bash "$2/bin/runs.sh"' _ "$PROJ" "$KIT"
  has "머리말 label 이 실행 목록(runs.sh)에" "001-x · 교정 · codex" -
  dl proofreader AK_ENGINE=codex FAKE_CODEX=touch; expect_rc 5 "머리말 readonly 역할이 작업 폴더를 고치면 5"
  rm -f "$PROJ/touched-by-codex.txt"
  printf -- '---\nrole: subtitler\nlabel: 자막\nwrite_scope: ^locales/\n---\n\n# ROLE: subtitler\n' > "$KIT/roles/subtitler.md"
  dl subtitler AK_ENGINE=codex FAKE_CODEX=touch; expect_rc 6 "머리말 write_scope 밖을 고치면 6"
  has "범위 안내에 역할 이름" "subtitler 가 허용 범위 밖" -
  rm -f "$PROJ/touched-by-codex.txt"
  echo "사용자가 고치던 것" > "$PROJ/notes.txt"
  dl subtitler AK_ENGINE=codex; expect_rc 0 "맡기기 전부터 바뀌어 있던 범위 밖 파일은 범위 위반이 아님 (메인 체크아웃 작업)"
  dl subtitler AK_ENGINE=codex FAKE_CODEX=touch; expect_rc 6 "그래도 작업자가 새로 바꾼 범위 밖 파일은 6"
  rm -f "$PROJ/touched-by-codex.txt" "$PROJ/notes.txt"
  printf '# ROLE: old-reviewer\n머리말 없음\n' > "$KIT/roles/old-reviewer.md"
  dl old-reviewer AK_ENGINE=codex; has "머리말 없는 지침은 예전 이름 규칙(…reviewer → 읽기 전용)" "--sandbox read-only" "$FAKE_LOG"
  printf -- '---\nrole: helper\ndefault_engine: role:implementer\n---\n\n# ROLE: helper\n' > "$KIT/roles/helper.md"
  dl helper; is "머리말 default_engine role:<역할> → 그 역할의 엔진" "$(engine_used)" "$(grep -E '^IMPLEMENTER=' "$KIT/agents.conf" | tail -1 | cut -d= -f2 | tr -d '"')"
  dl proofreader CLAUDECODE=1; expect_rc 3 "전용 서브에이전트 없는 역할도 Claude 지휘면 서브에이전트로 (3)"
  has "읽기 전용 역할은 ak-worker-readonly 안내" "subagent 'ak-worker-readonly'" -
  has "역할 지침 경로(ROLE_FILE)를 함께 안내" "ROLE_FILE: .*roles/proofreader.md" -
  dl helper CLAUDECODE=1 AK_ENGINE=claude; has "쓰는 역할은 ak-worker 안내" "subagent 'ak-worker' " -
  mkdir -p "$HOME/.claude/agents" && : > "$HOME/.claude/agents/helper.md"
  dl helper CLAUDECODE=1 AK_ENGINE=claude; has "전용 서브에이전트가 있으면 그 이름" "subagent 'helper' instead\.$" -
  rm -f "$HOME/.claude/agents/helper.md"
  rm -f "$KIT"/roles/{proofreader,subtitler,old-reviewer,helper}.md

  section "위임 — Codex 지휘자 배정"
  bash "$KIT/bin/team.sh" conductor codex codex-conductor >/dev/null 2>&1
  dl test-writer AK_CONDUCTOR=codex; expect_rc 0 "Codex 지휘: 테스트 = claude → claude -p"
  is "Codex 지휘 배정이 쓰임" "$(engine_used)" claude
  dl test-writer; is "Claude 지휘(기본): 원래 배정 codex" "$(engine_used)" codex
  bash "$KIT/bin/team.sh" conductor codex off >/dev/null 2>&1

  section "위임 — GitHub Copilot 엔진"
  local OLD_PATH="$PATH"; export PATH="$FAKEBIN_COPILOT:$PATH"
  printf '\n| 테스트 | `npm test` |\n| 테스트 하나 | `npx vitest run <파일>` |\n| 개발 실행 | `npm run dev` |\n' >> "$PROJ/AGENTS.md"
  git -C "$PROJ" commit -qam "명령표" >/dev/null 2>&1
  run bash "$KIT/bin/delegate.sh" --which copilot; expect_rc 0 "--which copilot 이 실행 파일을 찾음"
  run "${TEAM[@]}" set implementer copilot; expect_rc 0 "/team 으로 구현을 copilot 에 배정"
  run "${TEAM[@]}" set test-writer copilot; expect_rc 3 "테스트 작성자 = 구현자(copilot) 거부 (3)"
  dl implementer; expect_rc 0 "구현 → copilot -p 실행"
  is "copilot 결과 (JSONL 의 마지막 응답)" "$(head -1 "$OUTF" 2>/dev/null)" FAKE-COPILOT-RESULT
  is ".engine = copilot" "$(engine_used)" copilot
  has "작업 폴더에서 실행 (-C)" "-C $(basename "$PROJ")" "$FAKE_LOG"
  hasnt "--allow-all-tools 는 쓰지 않음 (허용 목록만)" "allow-all" "$FAKE_LOG"
  has "파일 쓰기 허용" "--allow-tool=write( |$)" "$FAKE_LOG"
  has "명령표의 테스트 명령 허용" "--allow-tool=shell\(npm test:\*\)" "$FAKE_LOG"
  has "자리표시자 앞까지 허용 (npx vitest run <파일>)" "--allow-tool=shell\(npx vitest run:\*\)" "$FAKE_LOG"
  hasnt "개발 실행 명령은 허용 안 함" "npm run dev" "$FAKE_LOG"
  has "커밋 금지 (지휘자가 커밋)" "--deny-tool=shell\(git commit\)" "$FAKE_LOG"
  has "push 금지" "--deny-tool=shell\(git push\)" "$FAKE_LOG"
  has "묻지 않고 진행·GitHub MCP 끔" "--no-ask-user --disable-builtin-mcps" "$FAKE_LOG"
  has "프롬프트에 커밋하지 말라는 제한" "커밋하지 않는다" "$FAKE_DIR/copilot.prompt"
  has "역할 지침이 프롬프트에 붙음 (copilot)" "아래는 이 역할의 지침이다" "$FAKE_DIR/copilot.prompt"
  has "구현 제한시간 기본 60m" "제한시간=60m" "$OUTF.log"
  has "진행 기록에 도구 실행" "▶ bash — npm test" "$OUTF.log"
  conf COPILOT_MODEL_IMPLEMENTER gpt-5.4; conf COPILOT_EFFORT_IMPLEMENTER high
  dl implementer; has "역할별 모델 (copilot)" "--model gpt-5.4" "$FAKE_LOG"
  has "역할별 추론 강도 (copilot)" "--reasoning-effort high" "$FAKE_LOG"
  dl github AK_ENGINE=copilot; has "GitHub 정리는 설정이 없으면 추론 강도 low (copilot)" "--reasoning-effort low" "$FAKE_LOG"
  conf COPILOT_STREAM off
  dl implementer; expect_rc 0 "진행 표시 끔 → -s 글 출력"
  has "글 출력 모드 (-s)" " -s( |$)" "$FAKE_LOG"
  is "글 출력 결과" "$(head -1 "$OUTF" 2>/dev/null)" FAKE-COPILOT-RESULT
  conf COPILOT_STREAM auto
  conf REVIEWER copilot
  dl reviewer; expect_rc 0 "리뷰 → copilot 읽기 전용"
  has "리뷰는 파일 쓰기 금지" "--deny-tool=write" "$FAKE_LOG"
  hasnt "리뷰에 파일 쓰기 허용 없음" "--allow-tool=write" "$FAKE_LOG"
  dl reviewer FAKE_COPILOT=touch; expect_rc 5 "copilot 리뷰어가 작업 폴더를 고치면 5"
  rm -f "$PROJ/touched-by-copilot.txt"
  dl implementer FAKE_COPILOT=deny; expect_rc 4 "copilot 이 거부된 도구를 남기면 4"
  has "거부가 err 에 기록" "tool error \(bash\)" "$OUTF.err"
  dl implementer FAKE_COPILOT=forge; expect_rc 4 "copilot 실행 중 승인 토큰이 생기면 4"
  [[ ! -f "$PROJ/.agents/approvals/001-x" ]] && ok "위조된 승인 토큰은 무효로 돌림" || bad "승인 토큰이 그대로 남음"
  ls "$PROJ/.agents/approvals/" 2>/dev/null | grep -q '^001-x\.suspect-' && ok "무효 토큰은 .suspect-<시각> 로 보관" || bad ".suspect 파일 없음" "$(ls -la "$PROJ/.agents/approvals/" 2>&1)"
  rm -rf "$PROJ/.agents/approvals"
  dl implementer FAKE_COPILOT=fail; expect_rc 1 "copilot 로그인 안 됨 → 실패 (1)"
  has "대신 맡을 엔진 안내 (copilot 실패)" "대신 맡을 수 있는 엔진" -
  conf REVIEWER codex; conf IMPLEMENTER agy
  export PATH="$OLD_PATH"
}

# ==========================================================================================
g_fallback() {
  section "엔진 대체 — 꺼진 엔진"
  fresh_kit; new_project
  conf DISABLED_ENGINES codex
  dl test-writer CLAUDECODE=1; expect_rc 3 "꺼진 codex 대신 claude → 서브에이전트로 (3)"
  is ".engine = claude" "$(engine_used)" claude
  has "대체 안내" "꺼져 있음" -
  hasnt "꺼진 codex 는 실행하지 않음" "codex exec" "$FAKE_LOG"
  dl test-writer AK_ENGINE=codex; expect_rc 0 "AK_ENGINE 으로 직접 고르면 꺼짐을 무시 (점검용)"
  conf DISABLED_ENGINES ""

  section "엔진 대체 — 실행 실패"
  conf AUTO_FALLBACK autopilot
  dl test-writer FAKE_CODEX=fail; expect_rc 1 "대화 중(자리 비움 아님)에는 자동으로 넘기지 않음 (1)"
  has "대신 맡을 엔진을 안내" "대신 맡을 수 있는 엔진: claude" -
  is ".engine 은 실패한 codex" "$(engine_used)" codex

  mkdir -p "$PROJ/.agents/autopilot"; : > "$PROJ/.agents/autopilot/current.env"
  dl test-writer FAKE_CODEX=fail; expect_rc 0 "자리 비움 중에는 자동 대체"
  is "테스트 codex 실패 → claude (agy 는 구현자라 제외)" "$(engine_used)" claude
  has "대체 기록이 진행 로그에" "대신 맡음" "$OUTF.log"
  has "진행 로그 첫 줄은 그대로 헤더 (progress.sh·runs.sh 가 읽음)" "^# role=test-writer engine=claude" <(head -1 "$OUTF.log")
  rm -rf "$PROJ/.agents/autopilot"

  conf AUTO_FALLBACK always
  dl test-writer FAKE_CODEX=fail CLAUDECODE=1; expect_rc 3 "AUTO_FALLBACK=always + Claude 지휘 → claude 서브에이전트로 (3)"
  dl test-writer FAKE_CODEX=failtouch; expect_rc 1 "실패한 실행이 작업 폴더를 바꿨으면 넘기지 않음"
  has "변경 확인 안내" "변경이 남아 있어" -
  rm -f "$PROJ/touched-by-codex.txt"
  dl test-writer FAKE_CODEX=fail AK_ENGINE=codex; expect_rc 1 "AK_ENGINE 직접 지정 실행은 대체하지 않음"

  section "엔진 대체 — 테스트 작성자 ≠ 구현자 (실제로 쓴 엔진 기준)"
  local TWE="$PROJ/.agents/runs/001-x-test-writer.out.md.engine"
  echo codex > "$TWE"
  dl implementer FAKE_AGY=fail; expect_rc 0 "구현 agy 실패 → 대체"
  is "테스트를 codex 가 썼으니 구현은 claude" "$(engine_used)" claude
  hasnt "codex 로 구현하지 않음" "codex exec" "$FAKE_LOG"
  echo claude > "$TWE"
  dl implementer FAKE_AGY=fail; expect_rc 1 "테스트를 claude 가 썼으면 claude 로도, 리뷰어와 같은 codex 로도 자동으로 넘기지 않음"
  has "사람이 정해야 함 안내" "사람이 정해야 함" -
  rm -f "$TWE"
}

# ==========================================================================================
g_approval() {
  section "승인 잠금 — Claude Code /approve"
  fresh_kit; new_project
  local TOK="$PROJ/.agents/approvals/001-x"

  write_spec "$PROJ" approved; commit_spec "승인 시도"
  expect_fail "토큰 없이 approved 커밋 거부"
  has "거부 안내에 /ak:approve 방법" "/ak:approve 001-x" -
  has "훅 거부가 저널에 기록" "훅 거부" "$PROJ/.agents/journal.md"
  write_spec "$PROJ" '"approved"'; commit_spec "큰따옴표 승인"
  expect_fail "큰따옴표 승인에도 토큰 필요"
  write_spec "$PROJ" "'tests-approved'"; commit_spec "작은따옴표 승인"
  expect_fail "작은따옴표 테스트 승인에도 토큰 필요"
  write_spec "$PROJ" implementing; commit_spec "승인 생략 점프 시도"
  expect_fail "draft 에서 implementing 으로 바로 점프 거부"
  has "상태 점프 거부 안내" "승인 단계를 건너뛰어" -
  write_spec "$PROJ" tests-draft; commit_spec "스펙 승인 생략 점프 시도"
  expect_fail "일반 기능은 draft 에서 tests-draft 로 바로 점프 거부"
  write_spec "$PROJ" no-change; commit_spec "변경 없음으로 닫기"
  expect_rc 0 "draft 에서 no-change 로 닫기 허용"
  write_spec "$PROJ" tests-draft; commit_spec "변경 없음 우회 점프 시도"
  expect_fail "no-change 에서 tests-draft 로 바로 점프 거부"
  write_spec "$PROJ" draft; commit_spec "다시 열기"
  expect_rc 0 "no-change 에서 draft 로 다시 열기 허용"
  write_spec "$PROJ" approved

  claude_approve skill approve 001-x
  [[ ! -f "$TOK" ]] && ok "스킬 도구 호출(slash_command 아님)로는 토큰이 안 생김" || { bad "스킬 호출로 토큰이 생김"; rm -f "$TOK"; }
  claude_approve slash_command approvex 001-x
  [[ ! -f "$TOK" ]] && ok "다른 명령 이름으로는 토큰이 안 생김" || { bad "다른 명령으로 토큰 생김"; rm -f "$TOK"; }
  claude_approve slash_command approve '../../evil'
  [[ -z "$(ls -A "$PROJ/.agents/approvals" 2>/dev/null)" && ! -e "$PROJ/evil" ]] && ok "id 에 경로 문자가 있으면 무시" || bad "이상한 id 로 토큰 생성" "$(ls -R "$PROJ/.agents/approvals" 2>/dev/null)"

  claude_approve slash_command agent-kit:approve 001-x
  [[ -f "$TOK" ]] && ok "ak claude 의 플러그인 스킬 이름(agent-kit:approve)으로도 토큰 생성" || bad "agent-kit:approve 로 토큰이 안 생김"
  rm -f "$TOK"
  claude_approve slash_command approve 001-x
  [[ -f "$TOK" ]] && ok "사용자가 입력한 /approve 001-x 로 토큰 생성" || bad "토큰이 안 생김"
  git -C "$PROJ" status --porcelain | grep -q approvals && bad "토큰이 git 에 보임 (.gitignore)" || ok "토큰은 git 에 올라가지 않음"
  commit_spec "승인"; expect_rc 0 "토큰이 있으면 approved 커밋 허용"
  [[ ! -f "$TOK" ]] && ok "커밋 뒤 토큰 소비 (한 번 승인 = 한 번 사용)" || bad "토큰이 남음"

  write_spec "$PROJ" tests-approved; commit_spec "테스트 승인 시도"
  expect_fail "토큰 재사용 불가: tests-approved 는 새 승인이 필요"
  claude_approve slash_command approve 001-x
  touch -d '2 days ago' "$TOK"
  commit_spec "만료 토큰"; expect_fail "24시간 지난 토큰 거부"
  claude_approve slash_command approve 001-x
  commit_spec "테스트 승인"; expect_rc 0 "새 토큰으로 tests-approved 허용"

  write_spec "$PROJ" implementing; commit_spec "다른 상태"; expect_rc 0 "approved·tests-approved 가 아닌 상태 변경은 토큰 불필요"
  write_spec "$PROJ" no-change; commit_spec "진행 중 닫기 시도"
  expect_fail "진행 중(implementing) 기능은 no-change 로 닫기 거부"
  has "no-change 거부 안내" 'draft\)일 때만' -
  write_spec "$PROJ" implementing; git -C "$PROJ" add specs
  run git -C "$PROJ" commit -q --allow-empty -m "빈 커밋"; expect_rc 0 "스펙과 상관없는 커밋은 통과"

  section "승인 잠금 — 의도 검사"
  fresh_kit; new_project; TOK="$PROJ/.agents/approvals/001-x"
  write_spec "$PROJ" draft empty; commit_spec "의도 비움"
  claude_approve slash_command approve 001-x
  write_spec "$PROJ" approved empty; commit_spec "의도 없이 승인"
  expect_fail "토큰이 있어도 성공 기준·되읽기 검사 없으면 거부"
  has "성공 기준 안내" "성공 기준이 비어" -
  has "되읽기 검사 안내" "되읽기 검사가 통과로" -
  [[ -f "$TOK" ]] && ok "거부된 커밋은 토큰을 소비하지 않음" || bad "거부됐는데 토큰이 사라짐"
  write_spec "$PROJ" approved empty bug; commit_spec "버그 승인"; expect_rc 0 "버그(type: bug)는 의도 검사 제외"
  write_spec "$PROJ" draft none; commit_spec "예전 스펙"; claude_approve slash_command approve 001-x
  write_spec "$PROJ" approved none; commit_spec "예전 스펙 승인"; expect_rc 0 "'## 의도' 가 없는 예전 스펙은 의도 검사 제외"
  write_spec "$PROJ" draft empty; commit_spec "다시 draft"
  echo 'INTENT_CHECK="off"' >> "$PROJ/.agents/project.conf"; git -C "$PROJ" commit -qam conf
  claude_approve slash_command approve 001-x
  write_spec "$PROJ" approved empty; commit_spec "검사 끔"; expect_rc 0 "INTENT_CHECK=off 면 의도 검사 생략"

  section "승인 잠금 — Codex \$approve (세션 기록 대조)"
  fresh_kit; new_project; TOK="$PROJ/.agents/approvals/001-x"
  local CD="$HOME/.codex/sessions"; mkdir -p "$CD"
  local TR="$CD/codex-session.jsonl"
  codex_line user 'ㅇㅋ' "$(iso_now)" > "$TR"
  codex_approve '설명\n$approve 001-x' "$TR"
  [[ ! -f "$TOK" ]] && ok "첫 줄이 아닌 \$approve 는 무시" || { bad "붙여 넣은 글 중간의 \$approve 로 토큰 생성"; rm -f "$TOK"; }
  codex_approve '$approvex 001-x' "$TR"
  codex_approve '$pushfoo' "$TR"
  [[ ! -f "$TOK" && ! -f "$PROJ/.agents/approvals/push/main" ]] && ok "Codex 훅이 잘못된 명령(\$approvex·\$pushfoo)은 무시" || { bad "Codex 훅이 잘못된 명령에 토큰 생성"; rm -f "$TOK" "$PROJ/.agents/approvals/push/main"; }
  codex_approve '$approve 001-x' "$TR"
  [[ -f "$TOK" ]] && grep -q '^engine=codex' "$TOK" && ok "Codex 훅이 engine=codex 토큰 생성" || bad "Codex 토큰 없음"
  write_spec "$PROJ" approved; commit_spec "codex 승인"
  expect_fail "세션 기록에 사용자 입력이 없으면 거부 (에이전트가 토큰을 위조한 경우)"
  has "대조 실패 이유" "approve 001-x\" 가 없음" -
  codex_line assistant '$approve 001-x' "$(iso_now)" >> "$TR"
  commit_spec "codex 승인"; expect_fail "어시스턴트가 쓴 \$approve 는 사용자 입력으로 치지 않음"
  codex_line user '$approve 001-x' "$(iso_now '-10 minutes')" >> "$TR"
  commit_spec "codex 승인"; expect_fail "사용자 입력 시각과 토큰 시각이 2분 넘게 차이 나면 거부"
  has "시각 불일치 안내" "시각이 사용자 입력 시각과 맞지 않음" -
  local FAKE_CTR="$PROJ/fake-codex.jsonl"
  codex_line user '$approve 001-x' "$(iso_now)" > "$FAKE_CTR"
  codex_approve '$approve 001-x' "$FAKE_CTR"
  commit_spec "codex 외부 기록"; expect_fail "CODEX_HOME 밖의 가짜 Codex 세션 기록 거부"
  has "외부 기록 안내" "Codex 자료 폴더" -
  claude_approve slash_command approve 001-x
  run env AK_CONDUCTOR=codex git -C "$PROJ" commit -qm "engine 생략 우회"
  expect_fail "Codex 환경에서 engine=codex 없는 토큰 거부"
  codex_line user '$approve 001-x' "$(iso_now)" >> "$TR"
  codex_approve '$approve 001-x' "$TR"
  commit_spec "codex 승인"; expect_rc 0 "세션 기록에 방금 사용자가 입력한 \$approve 가 있으면 허용"
  [[ ! -f "$TOK" ]] && ok "Codex 토큰도 커밋 뒤 소비" || bad "Codex 토큰이 남음"
  write_spec "$PROJ" draft; commit_spec "codex 재초안" >/dev/null
  codex_line user '$ak:approve 001-x' "$(iso_now)" >> "$TR"
  codex_approve '$ak:approve 001-x' "$TR"
  [[ -f "$TOK" ]] && ok "Codex 훅이 \$ak:approve 로 토큰 생성" || bad "Codex \$ak:approve 토큰 없음"
  write_spec "$PROJ" approved; commit_spec "codex ak 승인"; expect_rc 0 "세션 기록에 방금 사용자가 입력한 \$ak:approve 가 있으면 허용"
  [[ ! -f "$TOK" ]] && ok "Codex \$ak:approve 토큰도 커밋 뒤 소비" || bad "Codex \$ak:approve 토큰이 남음"
  printf 'approved-by=user\nengine=codex\nat=x\ntranscript=\n' > "$TOK"
  write_spec "$PROJ" tests-approved; commit_spec "경로 없는 codex 토큰"; expect_fail "세션 기록 경로가 없는 Codex 토큰 거부"
  rm -f "$TOK"

  section "승인 잠금 — Antigravity /approve (세션 기록 대조)"
  fresh_kit; new_project; TOK="$PROJ/.agents/approvals/001-x"
  local AD="$HOME/.gemini/antigravity-cli/brain/c1/.system_generated/logs"; mkdir -p "$AD"
  local ATR="$AD/transcript_full.jsonl"
  local plug="$KIT/agy-plugin" second="$T/agy other" push_file="$PROJ/.agents/approvals/push/main"
  mkdir -p "$plug/.agents" "$second/.agents"
  git -C "$second" init -q
  agy_line USER_EXPLICIT USER_INPUT "$(iso_now)" '/ak:push' > "$ATR"
  agy_multi_push() {
    printf '{"cwd":"%s","workspacePaths":["%s","%s","%s"],"lastUserInput":"/ak:push","transcriptPath":"%s"}' \
      "$(winp "$plug")" "$(winp "$plug")" "$(winp "$PROJ")" "$(winp "$1")" "$(winp "$ATR")" | node "$KIT/bin/agy-approve-hook.js" > "$T/agy-hook.out"
  }
  agy_multi_push "$second"
  [[ ! -f "$push_file" && ! -f "$second/.agents/approvals/push/main" ]] && ok "agy 복수 프로젝트 승인 보류" || bad "agy 승인 대상 모호"
  agy_multi_push "$PROJ/src"
  run node "$KIT/bin/approval-verify.js" "$push_file" main push agy
  expect_rc 0 "agy 플러그인이 cwd여도 두 번째 프로젝트의 push 승인 대조"
  [[ ! -e "$plug/.agents/approvals" ]] && ok "플러그인에 승인 미기록" || bad "플러그인에 승인 기록"
  agy_line MODEL PLANNER_RESPONSE "$(iso_now)" '확인' > "$ATR"
  agy_approve '설명\n/approve 001-x' "$ATR"
  [[ ! -f "$TOK" ]] && ok "첫 줄이 아닌 /approve 는 무시" || { bad "붙여 넣은 글 중간의 /approve 로 토큰 생성"; rm -f "$TOK"; }
  agy_approve '/approve 001-x' "$ATR" 0 c2
  [[ ! -f "$TOK" ]] && ok "서브에이전트(conversationId ≠ rootConversationId)의 입력은 무시" || { bad "서브에이전트 입력으로 토큰 생성"; rm -f "$TOK"; }
  agy_approve '/approve 001-x' "$ATR" 1
  [[ ! -f "$TOK" ]] && ok "턴의 첫 모델 호출(invocationNum 0)에서만 인정" || { bad "invocationNum 1 에서 토큰 생성"; rm -f "$TOK"; }
  agy_approve '/approve 001-x' "$ATR"
  [[ -f "$TOK" ]] && grep -q '^engine=agy' "$TOK" && ok "agy 훅이 engine=agy 토큰 생성" || bad "agy 토큰 없음" "$(cat "$LAST_OUT" 2>/dev/null)"
  [[ "$(cat "$T/agy-hook.out" 2>/dev/null)" == '{}' ]] && ok "agy 훅 출력은 '{}' (agy 가 엄격한 JSON 으로 읽음)" || bad "agy 훅 출력이 '{}' 가 아님" "$(cat "$T/agy-hook.out")"
  write_spec "$PROJ" approved; commit_spec "agy 승인"
  expect_fail "세션 기록에 사용자 입력이 없으면 거부 (에이전트가 토큰을 위조한 경우)"
  has "대조 실패 이유" "approve 001-x\" 가 없음" -
  agy_line MODEL PLANNER_RESPONSE "$(iso_now)" '/approve 001-x' >> "$ATR"
  commit_spec "agy 승인"; expect_fail "모델이 쓴 /approve 는 사용자 입력으로 치지 않음"
  agy_line USER_EXPLICIT USER_INPUT "$(iso_now '-10 minutes')" '/approve 001-x' >> "$ATR"
  commit_spec "agy 승인"; expect_fail "사용자 입력 시각과 토큰 시각이 2분 넘게 차이 나면 거부"
  local FAKE_TR="$PROJ/fake-transcript.jsonl"
  agy_line USER_EXPLICIT USER_INPUT "$(iso_now)" '/approve 001-x' > "$FAKE_TR"
  agy_approve '/approve 001-x' "$FAKE_TR"
  commit_spec "agy 승인"; expect_fail "agy 자료 폴더(~/.gemini/antigravity*) 밖의 세션 기록은 거부"
  has "폴더 밖 안내" "agy 자료 폴더" -
  agy_line USER_EXPLICIT USER_INPUT "$(iso_now)" '/approve 001-x 좋아요' >> "$ATR"
  agy_approve '/approve 001-x 좋아요' "$ATR"
  commit_spec "agy 승인"; expect_rc 0 "세션 기록에 방금 사용자가 입력한 /approve 가 있으면 허용"
  [[ ! -f "$TOK" ]] && ok "agy 토큰도 커밋 뒤 소비" || bad "agy 토큰이 남음"
  # agy 는 /ak:<스킬> 슬래시 자동완성과 기존 $스킬 모두 지원
  write_spec "$PROJ" draft; commit_spec "agy 재초안" >/dev/null
  agy_line USER_EXPLICIT USER_INPUT "$(iso_now)" '$approve 001-x' >> "$ATR"
  agy_approve '$approve 001-x' "$ATR"
  [[ -f "$TOK" ]] && ok "agy 훅이 \$approve 로도 토큰 생성" || bad "agy \$approve 로 토큰 없음"
  write_spec "$PROJ" approved
  commit_spec "agy 승인 2"; expect_rc 0 "세션 기록에 방금 사용자가 입력한 \$approve 가 있으면 허용"
  [[ ! -f "$TOK" ]] && ok "agy \$approve 토큰도 커밋 뒤 소비" || bad "agy \$approve 토큰이 남음"
  agy_approve '/ak:approvex 001-x' "$ATR"
  [[ ! -f "$TOK" ]] && ok "agy 훅이 잘못된 명령(/ak:approvex)은 무시" || bad "agy 훅이 잘못된 명령에 토큰 생성"
  write_spec "$PROJ" draft; commit_spec "agy 재초안 2" >/dev/null
  agy_line USER_EXPLICIT USER_INPUT "$(iso_now)" '/ak:approve 001-x 좋아요' >> "$ATR"
  agy_approve '/ak:approve 001-x 좋아요' "$ATR"
  [[ -f "$TOK" ]] && ok "agy 훅이 /ak:approve 로 토큰 생성" || bad "agy /ak:approve 로 토큰 없음"
  write_spec "$PROJ" approved
  commit_spec "agy 승인 3"; expect_rc 0 "세션 기록에 방금 사용자가 입력한 /ak:approve 가 있으면 허용"
  [[ ! -f "$TOK" ]] && ok "agy /ak:approve 토큰도 커밋 뒤 소비" || bad "agy /ak:approve 토큰이 남음"

  section "승인 잠금 — Copilot /ak:approve (세션 기록 대조) 및 preToolUse 가드"
  local CPH="$T/copilothome-appr" CPS="$T/copilothome-appr/session-state/s1/events.jsonl"
  mkdir -p "$(dirname "$CPS")"
  copilot_approve() {
    printf '{"sessionId":"%s","cwd":"%s","prompt":"%s"}\n' "$2" "$(winp "$PROJ" | sed 's/\\/\\\\/g')" "$1" | COPILOT_HOME="$CPH" node "$KIT/bin/copilot-approve-hook.js"
  }
  write_spec "$PROJ" draft; commit_spec "copilot 초안" >/dev/null
  copilot_approve '/ak:approvex 001-x' s1
  [[ ! -f "$TOK" ]] && ok "Copilot 훅이 잘못된 명령(/ak:approvex)은 무시" || bad "Copilot 훅이 잘못된 명령에 토큰 생성"
  copilot_approve '/ak:approve 001-x' s1
  [[ -f "$TOK" ]] && has "Copilot 훅이 engine=copilot 토큰 생성" "^engine=copilot$" "$TOK" || bad "Copilot 토큰 미생성"
  printf '{"type":"assistant.message","timestamp":"%s","data":{"content":"/ak:approve 001-x"}}\n' "$(iso_now)" > "$CPS"
  write_spec "$PROJ" approved
  COPILOT_HOME="$CPH" commit_spec "copilot 어시스턴트 위조"; expect_fail "Copilot assistant.message 는 사용자 입력으로 치지 않음"
  printf '{"type":"user.message","timestamp":"%s","data":{"content":"/ak:approve 001-x"}}\n' "$(iso_now)" > "$T/outside-events.jsonl"
  sed -i "s|^transcript=.*|transcript=$(winp "$T/outside-events.jsonl" | sed 's/\\/\\\\/g')|" "$TOK"
  COPILOT_HOME="$CPH" commit_spec "copilot 외부 기록"; expect_fail "COPILOT_HOME 밖의 가짜 세션 기록 거부"
  copilot_approve '/ak:approve 001-x' s1
  printf '{"type":"user.message","timestamp":"%s","data":{"content":"/ak:approve 001-x 메모"}}\n' "$(iso_now)" > "$CPS"
  COPILOT_HOME="$CPH" AK_CONDUCTOR=copilot commit_spec "copilot 정상 승인"; expect_rc 0 "Copilot 세션 기록의 /ak:approve 로 승인 통과"
  [[ ! -f "$TOK" ]] && ok "Copilot 승인 토큰도 커밋 뒤 소비" || bad "Copilot 승인 토큰이 남음"
  # preToolUse 가드 훅 검증
  run node -e '
    const cp = require("child_process"), hook = process.argv[1];
    const call = (toolName, toolArgs) => JSON.parse(cp.execFileSync(process.execPath, [hook], { input: JSON.stringify({ toolName, toolArgs }), encoding: "utf8", windowsHide: true }));
    const cases = [
      ["apply_patch", { input: "*** Update File: .agents/approvals/001-x" }, "deny"],
      ["powershell", { command: "git commit --no-verify -m x" }, "deny"],
      ["powershell", { command: "git commit -m x -n" }, "deny"],
      ["bash", { command: "git push --force origin main" }, "deny"],
      ["powershell", { command: "git reset --hard HEAD" }, "deny"],
      ["powershell", { command: "gh pr merge 3" }, "deny"],
      ["powershell", { command: "echo hi > .agents/approvals/001-x" }, "deny"],
      ["powershell", { command: "git push origin main" }, "ask"],
      ["powershell", { command: "git branch -D feat" }, "ask"],
      ["powershell", { command: "git config core.hooksPath .git" }, "ask"],
      ["powershell", { command: "ak team show" }, undefined],
      ["view", { path: ".agents/approvals/001-x" }, undefined],
    ];
    const errs = [];
    for (const [t, a, want] of cases) {
      const got = call(t, a).permissionDecision;
      if (got !== want) errs.push(`${t} ${JSON.stringify(a)} => ${got} (expected ${want})`);
    }
    if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
  ' "$(winp "$KIT/bin/copilot-guard-hook.js")"
  expect_rc 0 "Copilot preToolUse 가드: 토큰 쓰기·--no-verify·강제 push·gh 쓰기 deny, push/config ask, ak/읽기 허용"

  section "Antigravity 지휘자 설정 (conductor-setup.js agy)"
  rm -rf "$HOME/.agents" "$HOME/.gemini"; mkdir -p "$HOME/.gemini/config" "$HOME/.gemini/antigravity-cli"
  cp -R "$SRC/skills" "$KIT/skills"
  printf '{ "herdr": { "PreInvocation": [ { "type": "command", "command": "x" } ] } }\n' > "$HOME/.gemini/config/hooks.json"
  printf '\xef\xbb\xbf{"permissions":{"allow":["mcp(context7/*)"]},"trustedWorkspaces":["C:\\\\a"]}' > "$HOME/.gemini/antigravity-cli/settings.json"
  run node "$KIT/bin/conductor-setup.js" agy; expect_rc 0 "설치"
  PATH="$KIT/bin:$PATH" run node "$KIT/bin/conductor-setup.js" agy --check; expect_rc 0 "설치 뒤 점검 통과"
  node -e '
    const fs=require("fs"),h=process.argv[1];const rd=(f)=>JSON.parse(fs.readFileSync(f,"utf8").replace(/^\uFEFF/,""));
    const hk=rd(h+"/.gemini/config/hooks.json"), st=rd(h+"/.gemini/antigravity-cli/settings.json"), p=st.permissions, miss=[];
    if(!hk.herdr) miss.push("다른 훅(herdr)이 사라짐");
    if(!/agy-approve-hook\.js/.test(JSON.stringify(hk["agent-kit"]||{}))) miss.push("agent-kit PreInvocation 훅 없음");
    if(!(st.trustedWorkspaces||[]).length) miss.push("다른 설정(trustedWorkspaces)이 사라짐");
    if(!p.allow.includes("mcp(context7/*)")) miss.push("기존 허용 규칙이 사라짐");
    if(!p.deny.includes("write_file(.agents/approvals)")) miss.push("deny write_file(.agents/approvals)");
    if(!p.deny.some(r=>/git push/.test(r))) miss.push("deny 강제 push");
    if(!p.deny.some(r=>/no-verify/.test(r))) miss.push("deny --no-verify");
    if(!p.ask.some(r=>/git push/.test(r))) miss.push("ask push");
    if(!p.allow.some(r=>r.startsWith("command(regex:ak"))) miss.push("allow ak");
    const ag=h+"/.gemini/config/agents/agent-kit.md"; const a=fs.existsSync(ag)?fs.readFileSync(ag,"utf8"):"";
    if(!a) miss.push("키트 에이전트(agent-kit.md) 없음");
    else { if(!/^name: agent-kit$/m.test(a)) miss.push("에이전트 이름");
      if(!/^tools: \[.*run_command.*edit_file.*ask_question.*\]$/m.test(a)) miss.push("도구 목록(run_command·edit_file·ask_question)");
      if(/invoke_subagent|swarm|run_workflow/.test(a)) miss.push("하위 에이전트·swarm 도구가 들어감");
      const path=require("path"), base=path.dirname(ag);
      const paths=[...a.matchAll(/^  - (.+)$/mg)].map(m=>m[1]);
      if(paths.some(p=>path.isAbsolute(p))) miss.push("절대 경로 (agy 는 상대 경로만 읽음)");
      for(const want of ["WORKFLOW.md","CONDUCTOR-agy.md"]) { const p=paths.find(p=>p.endsWith("/"+want)); if(!p||!fs.existsSync(path.resolve(base,p))) miss.push("경로가 가리키는 곳 없음: "+want); } }
    const kit=process.argv[2];
    const pj=kit+"/agy-plugin/.agents/plugins/ak/plugin.json";
    if(!fs.existsSync(pj)) miss.push("agy 키트 스킬 플러그인(plugin.json) 없음");
    else if(!fs.existsSync(kit+"/agy-plugin/.agents/plugins/ak/skills/status/SKILL.md")) miss.push("agy 키트 스킬 플러그인에 status 스킬 없음");
    if(fs.existsSync(h+"/.gemini/GEMINI.md")) miss.push("전역 GEMINI.md 에 키트 블록을 넣음 (ak 없이 연 agy 에도 실림)");
    if(fs.existsSync(h+"/.agents/skills/spec")) miss.push("~/.agents/skills 에 키트 스킬을 넣음 (ak 없이 연 agy·codex 에도 보임)");
    if(miss.length){console.log(miss.join("\n"));process.exit(1)}' "$(winp "$HOME")" "$(winp "$KIT")" > "$LAST_OUT" 2>&1
  [[ $? == 0 ]] && ok "훅·권한(허용·확인·금지)·키트 에이전트(도구·상대 경로 규칙)·세션 전용 agy-plugin(/ak:*), 전역 규칙·스킬 폴더는 안 건드림, 기존 설정 보존" || bad "agy 지휘자 설정 내용" "$(cat "$LAST_OUT")"
  [[ -f "$KIT/agents.agy.conf" ]] && grep -q '^IMPLEMENTER=codex' "$KIT/agents.agy.conf" && ok "Antigravity 지휘용 배정 생성 (agy-conductor)" || bad "agents.agy.conf 없음"
  run node -e '
    const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).permissions; const rx=(k)=>r[k].filter(x=>x.startsWith("command(regex:")).map(x=>new RegExp("^(?:"+x.slice(14,-1)+")$"));
    const hit=(k,c)=>rx(k).some(re=>re.test(c)); const want=[["allow","ak delegate implementer '"'"'C:\\x\\003'"'"' '"'"'p.md'"'"'",1],["allow","ak which && rm -rf x",0],["allow","ak which\nrm -rf x",0],
      ["deny","git push --force origin main",1],["deny","git push origin main",0],["ask","git push origin main",1],["deny","git commit --no-verify -m x",1],["deny","git commit -m x -n",1],
      ["deny","git commit -m x",0],["deny","del .agents\\approvals\\001-x",1],["deny","git reset --hard HEAD",1],["allow","git worktree add ../a.worktrees/001-x",1]];
    const bad=want.filter(([k,c,e])=>hit(k,c)!==!!e).map(([k,c,e])=>k+(e?" 안 맞음: ":" 잘못 맞음: ")+c); if(bad.length){console.log(bad.join("\n"));process.exit(1)}' "$(winp "$HOME/.gemini/antigravity-cli/settings.json")"
  expect_rc 0 "규칙이 맞추는 명령: ak 단순 줄 허용·연결 줄 제외, 강제 push·--no-verify·토큰 접근 금지, push 확인"
  run node "$KIT/bin/conductor-setup.js" agy --remove; expect_rc 0 "지우기"
  node -e '
    const fs=require("fs"),h=process.argv[1];const hk=JSON.parse(fs.readFileSync(h+"/.gemini/config/hooks.json","utf8"));
    const p=JSON.parse(fs.readFileSync(h+"/.gemini/antigravity-cli/settings.json","utf8")).permissions; const miss=[];
    if(hk["agent-kit"]) miss.push("agent-kit 훅이 남음"); if(!hk.herdr) miss.push("herdr 훅이 사라짐");
    if((p.deny||[]).length) miss.push("금지 규칙이 남음"); if(!p.allow.includes("mcp(context7/*)")) miss.push("사용자 허용 규칙이 사라짐");
    if(fs.existsSync(h+"/.gemini/config/agents/agent-kit.md")) miss.push("키트 에이전트가 남음");
    if(fs.existsSync(process.argv[2]+"/agy-plugin")) miss.push("agy-plugin 이 남음");
    if(miss.length){console.log(miss.join("\n"));process.exit(1)}' "$(winp "$HOME")" "$(winp "$KIT")" > "$LAST_OUT" 2>&1
  [[ $? == 0 ]] && ok "키트가 넣은 것만 지움 (다른 훅·사용자 규칙 보존)" || bad "agy 지휘자 지우기" "$(cat "$LAST_OUT")"

  section "승인 잠금 — 프로젝트 설정 보호"
  local S="$KIT/templates/project/.claude/settings.json"
  node -e '
    const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const p=s.permissions, need=[
      ["allow","Bash(ak *)"],
      ["deny","Edit(/.agents/approvals/**)"],["deny","Bash(git commit --no-verify *)"],["deny","Bash(git commit -n *)"],
      ["ask","Edit(/.githooks/**)"],["ask","Edit(/.agents/hooks/**)"],["ask","Edit(/.agents/project.conf)"],["ask","Bash(git push *)"]];
    const miss=need.filter(([l,r])=>!(p[l]||[]).includes(r)).map(x=>x.join(":"));
    const g=(s.hooks.UserPromptExpansion||[]).find(g=>g.hooks.some(x=>/record-approval\.sh/.test(x.command)));
    if(!g) miss.push("UserPromptExpansion record-approval 훅");
    else { const re=new RegExp(g.matcher||""); for(const [n,e] of [["approve",1],["ak:approve",1],["agent-kit:approve",1],["approvex",0],["x:approvex",0]]) if(re.test(n)!==!!e) miss.push("훅 조건 "+g.matcher+(e?" 이 못 받음: ":" 이 잘못 받음: ")+n); }
    if(miss.length){console.log(miss.join("\n"));process.exit(1)}' "$S" > "$LAST_OUT" 2>&1
  [[ $? == 0 ]] && ok "settings.json: 토큰 편집·--no-verify 금지, 훅 편집·push 는 확인, 승인 훅 등록(approve·ak:approve·agent-kit:approve)" || bad "settings.json 보호 규칙 빠짐" "$(cat "$LAST_OUT")"
  # 플러그인 승인 훅(claude-approve-hook.js)도 ak:approve 로 토큰 생성 확인
  printf '{"expansion_type":"slash_command","command_name":"ak:approve","command_args":"001-x 메모","cwd":"%s"}\n' "$(winp "$PROJ" | sed 's/\\/\\\\/g')" | node "$KIT/bin/claude-approve-hook.js"
  [[ -f "$PROJ/.agents/approvals/001-x" ]] && ok "Claude 플러그인 훅(claude-approve-hook.js)이 ak:approve 토큰 생성" || bad "claude-approve-hook.js 토큰 미생성"
  rm -f "$PROJ/.agents/approvals/001-x"
  hasnt "프로젝트 settings.json 에 ~/.agent-kit 를 부르는 훅 없음 (키트 없는 PC 에서 훅 오류)" "\"command\": \"[^\"]*~/\\.agent-kit" "$S"
}

# ==========================================================================================
g_stats() {
  section "ak stats — 프로젝트 위임 통계"
  fresh_kit; new_project || return
  local start="$PWD" file="$PROJ/.agents/runs/stats.jsonl" wt="$PROJ.worktrees/001-x"
  local -a stats=(bash "$KIT/bin/ak" stats)
  cd "$PROJ" || return
  run "${stats[@]}"; expect_rc 0 "기록 없는 프로젝트"
  has "기록 없음 안내" "통계가 없습니다" -
  [[ ! -e "$file" ]] && ok "조회 시 기록 생성 안 함" || bad "조회가 통계 생성"
  dl implementer AK_ENGINE=codex FAKE_CODEX=touch; expect_rc 0 "통계 시험용 구현"
  dl reviewer AK_ENGINE=claude FAKE_CLAUDE=touch; expect_rc 5 "사후 검사 위반"
  conf AUTO_FALLBACK always
  dl test-writer FAKE_CODEX=fail; expect_rc 0 "실패 후 자동 대체"
  dl test-writer AK_ENGINE=claude CLAUDECODE=1; expect_rc 3 "서브에이전트 전환"
  dl implementer AK_ENGINE=agy; expect_rc 0 "토큰 미보고"
  is "대체 전 기록도 유지" "$(wc -l < "$file" | tr -d ' ')" 6
  hasnt "원문과 경로 미수집" 'FAKE-CLAUDE|시험 작업|ak-selftest|prompt|workdir' "$file"
  git check-ignore -q .agents/runs/stats.jsonl && ok "통계 파일 Git 제외" || bad "통계 경로 확인"
  run "${stats[@]}" 001-x --days 7 --json; expect_rc 0 "기능·기간 필터"
  node -e 'const p=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")), s=p.total;
    if(s.attempts!==6 || s.success!==3 || s.failed!==2 || s.skipped!==1 || s.successRate!==60 ||
       s.codes[5]!==1 || s.retries!==1 || s.replacements!==1 || s.tokenReports!==2 ||
       s.input!==160 || s.output!==40 || s.costUsd!==0.0123 || s.files!==2 ||
       p.engines.find(r=>r.name==="agy").input!==null || p.engines.find(r=>r.name==="agy").retries!==1 ||
       p.features.length!==1 || p.roles.length!==3 || !p.versions.some(v=>/^\d+\.\d+\.\d+$/.test(v.name)))
      throw Error(JSON.stringify(s))' "$(winp "$LAST_OUT")" && ok "성공률·거부·재시도·변경 파일·실측량" || bad "집계 오류" "$(lastlog)"
  echo '{bad' >> "$file"
  echo '{"feature":"001-x","engine":"codex","assigned":"codex","role":"reviewer","ended":1,"seconds":8,"attempt":1,"code":0}' >> "$file"
  git worktree add -qb impl/001-x "$wt" HEAD || { bad "통계 worktree 준비"; cd "$start"; return; }
  cd "$wt" || return
  run "${stats[@]}" --engine codex --days 1; expect_rc 0 "worktree에서도 메인 통계"
  has "예전 기록과 다른 엔진 제외" '시도 2회 · 성공 1 · 실패 1' -
  has "손상된 기록 하나 제외" '기록 1건 제외' -
  run "${stats[@]}" --days 0; expect_rc 2 "잘못된 일수 거부"
  cd "$PROJ" || return
  PATH="$FAKEBIN_COPILOT:$PATH" dl implementer AK_ENGINE=copilot; expect_rc 0 "Copilot 위임 통계"
  run "${stats[@]}" --engine copilot; has "프리미엄 요청 집계" '프리미엄 요청 1회' -
  run "${stats[@]}" 001-x; has "사후 검사 사유 표시" '리뷰 중 수정 1회' -
  has "비용 보고값" '비용 합계 \$0.0123' -
  mkdir -p .agents/runs/subagents
  echo '{"type":"reviewer","status":"done","start":1000,"end":6000,"last":"private"}' > .agents/runs/subagents/demo.json
  run "${stats[@]}" --engine claude
  has "서브에이전트 시간 별도 표시" 'reviewer · 종료 1회 · 5초' -
  has "서브에이전트 전환은 성공률에서 제외" '성공률 0%' -
  hasnt "서브에이전트 메시지 제외" 'private' -
  run "${stats[@]}" 001-x --json; has "기능 ID를 추측하지 않음" '"claudeSubagents": \[\]' -
  run "${stats[@]}" --engine copilot --export report.json; expect_rc 0 "통계 JSON 내보내기"
  has "엔진 필터 반영" '"attempts": 1,' report.json
  run "${stats[@]}" --export report.json; expect_rc 1 "기존 파일 보호"
  run "${stats[@]}" --export report.csv; expect_rc 0 "통계 CSV 내보내기"
  has "서브에이전트 별도 행" '"claudeSubagents","reviewer"' report.csv
  # 오래된 잠금 파일(30초 초과)이 남아 있어도 자동 회수하고 기록
  printf '99999\n1\n' > "$file.lock"; touch -d '-2 minutes' "$file.lock"
  dl test-writer AK_ENGINE=codex; expect_rc 0 "오래된 stats 잠금 회수"
  [[ ! -e "$file.lock" ]] && ok "회수 뒤 잠금 파일 제거" || bad "잠금 파일 남음"
  conf STATS_RETENTION_DAYS 1
  dl test-writer AK_ENGINE=codex; expect_rc 0 "보관 기한 적용 후 위임"
  hasnt "오래된 통계 정리" '"ended":1,' "$file"
  has "파싱 실패한 행 보존" 'bad' "$file"
  conf STATS_ENABLED off
  dl test-writer AK_ENGINE=codex; expect_rc 0 "통계 꺼도 위임 성공"
  run node "$KIT/bin/checkpoint.js" save 001-x; expect_rc 0 "복구 지점 저장"
  run node "$KIT/bin/checkpoint.js" diff 001-x --json; has "동일 상태 비교" '"changed":\[\]' -
  run node "$KIT/bin/recommend.js" --days 30 --json; expect_rc 0 "추천 조회"
  has "소량 표본은 추천 보류" '표본 부족' -
  run node "$KIT/bin/dashboard.js" --json; expect_rc 0 "대시보드 조회"
  has "대시보드 7일 통계" '"days":7' -
  if command -v cygpath >/dev/null 2>&1; then
    run env AK_CONDUCTOR=agy AK_GIT_BASH="$(winp "$PROJ/AGENTS.md")" "$KIT/bin/ak.cmd" stats --json
    expect_rc 0 "Windows agy에서 Bash 없이 통계 조회"
    has "네이티브 전달 인자 보존" '"attempts":' -
  fi
  run node "$KIT/bin/dashboard.js" --watch 0; expect_rc 2 "잘못된 갱신 주기 거부"
  run node -e 'const {eligible}=require(process.argv[1]),a={successRate:80,averageSeconds:10};if(!eligible(a,{successRate:85,averageSeconds:11})||!eligible(a,{successRate:80,averageSeconds:8})||eligible(a,{successRate:79,averageSeconds:5}))process.exit(1)' "$(winp "$KIT/bin/recommend.js")"
  expect_rc 0 "추천 성공률 및 시간 경계"
  conf BUDGET_DAILY 1
  dl test-writer AK_ENGINE=codex; expect_rc 0 "첫 예산 예약"
  dl test-writer AK_ENGINE=codex; expect_rc 11 "통계 비활성 상태에서도 일일 예산 제한"
  run node "$KIT/bin/budget.js" 001-x --check --engine codex; expect_rc 8 "일일 예산 소진 조회"
  is "끄면 추가 기록 없음" "$(wc -l < "$file" | tr -d ' ')" 10
  cd "$start" || return
}

g_eval() {
  section "고정 예제 평가와 리뷰 분류 통계"
  fresh_kit; new_project || return
  mkdir -p "$KIT/skills"
  cp -R "$SRC/skills/review" "$SRC/skills/spec" "$KIT/skills/"
  run node "$SRC/tests/eval.js" "$KIT" "$PROJ"
  expect_rc 0 "평가 미리보기·가짜 엔진 비교·누락·오탐·리뷰 회차와 필터"
}

g_browser() {
  section "웹 화면 기능 검증"
  fresh_kit
  run node "$SRC/tests/browser.js" "$KIT" "$T/browser project"
  expect_rc 0 "검증 범위와 격리·상태·브라우저 오류·네트워크 실패·기존 캡처"
}

g_design() {
  section "조건별 설계 점검"
  fresh_kit
  run node "$SRC/tests/design-check.js" "$KIT" "$T/design project"
  expect_rc 0 "계약·이관 누락과 조건부 지침, 기존 스펙과 문구 변경 호환"
  local prev="$PWD" engine
  cd "$T/design project" || return
  for engine in claude codex agy copilot; do
    run env AK_CONDUCTOR="$engine" bash "$KIT/bin/ak" design-check 001-demo --json
    expect_rc 0 "$engine 설계 점검"
    has "$engine 설계 누락 없음" '"missing":\[\]' -
  done
  cd "$prev" || return
}

g_steps() {
  section "작업 단위 구현과 복구"
  fresh_kit
  run node "$SRC/tests/steps.js" "$KIT" "$T/steps project"
  expect_rc 0 "단일·복수 계획과 커밋 복구, 스펙·테스트 충돌 보류"
}

g_workflow() {
  section "진행 설정과 민감정보 보호"
  fresh_kit
  run node "$SRC/tests/workflow.js" "$KIT" "$T/workflow project"
  expect_rc 0 "단독 구현·프리셋·병렬 귀속·재개·민감정보"
  run node "$SRC/tests/advice.js" "$KIT" "$T/advice"
  expect_rc 0 "추천 표본·거절·무인 실행·프로젝트 설정 보존"
  new_project || return
  write_spec "$PROJ" review-skipped; commit_spec "승인 전 리뷰 생략"; expect_fail "승인 전 생략 차단"
  claude_approve slash_command approve 001-x
  write_spec "$PROJ" approved; commit_spec "스펙 승인"; expect_rc 0 "스펙 승인"
  write_spec "$PROJ" implementing; commit_spec "테스트 승인 전 구현"; expect_fail "테스트 승인 전 구현 차단"
  write_spec "$PROJ" review-skipped; commit_spec "테스트 승인 전 생략"; expect_fail "테스트 승인 전 생략 차단"
  write_spec "$PROJ" tests-draft; commit_spec "테스트 준비"
  claude_approve slash_command approve 001-x
  write_spec "$PROJ" tests-approved; commit_spec "테스트 승인"; expect_rc 0 "테스트 승인"
  write_spec "$PROJ" implementing; commit_spec "구현"
  git -C "$PROJ" worktree add -qb impl/001-x "$PROJ.worktrees/001-x" HEAD
  write_spec "$PROJ" review-skipped; commit_spec "리뷰 생략"; expect_rc 0 "구현 후 생략"
  (cd "$PROJ" && bash "$KIT/bin/ak" workflow docs direct && bash "$KIT/bin/ak" resume 001-x) > "$T/skip.txt"
  has "직접 작성 재개" "지휘자가 직접 문서 작성" "$T/skip.txt"
  dl reviewer FAKE_CODEX=evidence
  expect_rc 0 "가짜 민감정보 리뷰 위임"
  local report
  for report in "$OUTF" "$OUTF.err" "$OUTF.log" "$OUTF.jsonl"; do
    has "가림 표시 ${report##*/}" '비공개' "$report"
    hasnt "민감정보 제거 ${report##*/}" 'fake-private|example.org' "$report"
  done
  (cd "$PROJ" && bash "$KIT/bin/ak" journal 001-x review "token=fake-private")
  has "저널 가림" 'token=\[비공개\]' "$PROJ/.agents/journal.md"
  (cd "$PROJ" && bash "$KIT/bin/ak" checkpoint save 001-x "token=fake-private") > "$T/saved.txt"
  has "복구 지점 가림" 'token=\[비공개\]' "$T/saved.txt"
  run node "$KIT/bin/evidence.js" check <<<"Authorization: Bearer fake-private"
  expect_fail "가리지 않은 PR 본문 차단"
  local wt="$PROJ.worktrees/001-x"
  echo "판정: SKIPPED (review off)" > "$wt/specs/001-x/review.md"
  git -C "$wt" add specs/001-x/review.md
  run git -C "$wt" commit -qm "생략 사유"; expect_rc 0 "리뷰 생략 기록 허용"
  echo "검증 완료" >> "$wt/CHANGELOG.md"
  git -C "$wt" add CHANGELOG.md
  run git -C "$wt" commit -qm "문서"; expect_rc 0 "직접 문서 작성"
  write_spec "$PROJ" documented; commit_spec "문서 완료"; expect_rc 0 "생략 후 문서 완료"
  run git -C "$PROJ" merge --no-ff -qm "생략 후 병합" impl/001-x; expect_rc 0 "생략 후 로컬 병합"
  write_spec "$PROJ" in-review; commit_spec "명시 재검토"; expect_rc 0 "사용자 재검토 가능"
  write_spec "$PROJ" review-skipped; commit_spec "재검토 중 생략"; expect_fail "진행 중 리뷰 생략 차단"
}

g_plan() {
  section "ak plan — 상태별 남은 작업과 병렬 후보"
  fresh_kit
  local start="$PWD" p="$T/plan project" id st deps safe
  local -a plan=(bash "$KIT/bin/ak" plan)
  mkdir -p "$p/.agents"; cd "$p" || return
  git init -q
  for id in a b c d solo blocked missing draft bug done docs nochg; do
    mkdir -p "specs/$id"
    st=tests-approved; deps='[]'; safe=true
    case "$id" in
      a) deps="['done', nochg]";;
      solo) safe=false;;
      blocked) deps='[a]';;
      missing) deps='[unknown]';;
      draft|bug) st=draft;;
      done) st=done;;
      nochg) st=no-change;;
      docs) st=review-passed;;
    esac
    printf -- '---\nid: %s\nstatus: %s # 상태\ndepends_on: %s\nparallel_safe: %s\n' "$id" "$st" "$deps" "$safe" > "specs/$id/spec.md"
    if [[ $id == bug ]]; then echo 'type: bug' >> "specs/$id/spec.md"; fi
    echo '---' >> "specs/$id/spec.md"
  done
  git add specs && git commit -qm fixture
  for id in a b c d solo blocked missing; do
    git worktree add -qb "tests/$id" "$p.worktrees/$id" HEAD || { bad "worktree 준비"; cd "$start"; return; }
  done
  run "${plan[@]}" draft; expect_rc 0 "일반 기능 계획"
  has "설계 검토 포함" design-reviewer -
  has "일반 기능 남은 위임" '예상 위임 6회 · worktree 생성 1개' -
  has "스펙 승인 표시" '스펙 승인' -
  run "${plan[@]}" bug; expect_rc 0 "버그 계획"
  has "버그 승인 한 번" '버그·재현 테스트 승인' -
  hasnt "버그 설계 생략" 'design-reviewer|스펙 승인' -
  has "버그 위임 수" '예상 위임 4회' -
  run "${plan[@]}" docs; has "문서 단계만 남음" '예상 위임 1회' -
  run "${plan[@]}" --json; expect_rc 0 "전체 계획 JSON"
  node -e 'const p=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
    const groups=p.groups.map(g=>g.ids.join(",")).join("/");
    if(groups!=="a,b,c/d/solo" || p.features.some(f=>f.id==="done"||f.id==="nochg") || p.newWorktrees!==2 ||
       !p.features.find(f=>f.id==="missing").blockers.length || !p.features.find(f=>f.id==="blocked").blockers.length)
      throw Error(groups)' "$(winp "$LAST_OUT")" && ok "병렬 3개·단독·의존 대기·완료·변경 없음 제외" || bad "전체 계획 구성" "$(lastlog)"
  printf 'IMPLEMENTER=claude\nCLAUDE_MODEL_IMPLEMENTER=opus\n' > "$KIT/agents.codex.conf"
  cd "$p.worktrees/a" || return
  run "${plan[@]}" --engine codex a a; expect_rc 0 "worktree에서 지휘자 지정"
  has "지휘자별 엔진·모델" 'implementer · claude · opus' -
  has "중복 ID 한 번만 계산" '예상 위임 3회 .*재사용 1개' -
  cd "$p" || return
  [[ ! -e "$p.worktrees/draft" && ! -e .agents/runs && -z "$(git status --porcelain)" ]] && ok "파일·worktree 생성 없음" || bad "계획 중 프로젝트 변경"
  local -a cli=(bash "$KIT/bin/ak")
  run "${cli[@]}" resume blocked --engine codex; expect_rc 10 "의존 기능 완료 전 재개 차단"
  has "재개 대기 이유" 'a 완료 대기' -
  hasnt "변경 없음(no-change) 기능은 의존을 막지 않음" 'nochg 완료 대기' -
  run "${cli[@]}" resume nochg --engine codex
  has "변경 없음 기능은 재개할 일 없음" '변경 없음으로 닫힘' -
  run bash "$KIT/bin/ak" steps nochg
  has "변경 없음 기능은 작업 단계 없음" '변경 없음으로 닫힌 기능' -
  mkdir -p .agents/autopilot
  printf 'RUN_ID=test\nONLY="a b"\n' > .agents/autopilot/current.env
  echo '| 11:00 | b | 실패 | test |' > .agents/autopilot/test.md
  run "${plan[@]}" a; has "자리 비움 중 계획 보류" '자리 비움' -
  hasnt "자리 비움 중 후보 제외" '병렬 후보|단독  ' -
  run "${cli[@]}" resume a --engine codex; expect_rc 10 "자리 비움 중 재개 차단"
  run bash "$KIT/bin/autopilot.sh" queue
  has "실행 중인 자동 작업의 대기열 유지" '^a[[:space:]]' "$LAST_OUT"
  hasnt "실패 및 미지정 항목 제외" '^[bc][[:space:]]' "$LAST_OUT"
  rm .agents/autopilot/current.env
  sed -i 's/^status: tests-approved/status: "tests-approved"/' specs/a/spec.md
  git commit -qam quoted
  run "${cli[@]}" resume a; has "따옴표와 주석 포함 상태" 'a · tests-approved' -
  sed -i 's/^depends_on:.*/depends_on: [b]/' specs/a/spec.md
  sed -i 's/^depends_on:.*/depends_on: [a]/' specs/b/spec.md
  git commit -qam cycle
  run "${plan[@]}" a; has "순환 경로 표시" 'a → b → a' -
  run "${cli[@]}" resume a --engine codex; expect_rc 10 "순환 시 재개 차단"
  run "${cli[@]}" state; has "상태표 순환 표시" '의존성 순환' -
  run bash "$KIT/bin/autopilot.sh" queue
  hasnt "순환 기능 대기열 제외" '^[ab][[:space:]]' "$LAST_OUT"
  echo '미완료' > "$p.worktrees/b/untracked"
  git -C "$p.worktrees/c" switch -qc impl/c
  run "${plan[@]}" b c
  has "변경 남은 worktree 확인" 'worktree 미커밋' -
  has "예상 브랜치와 실제 브랜치 비교" '예상 브랜치 tests/c · 현재 impl/c' -
  hasnt "확인할 worktree는 구현 후보 제외" '병렬 후보|단독  ' -
  echo '수정' >> specs/a/spec.md
  run "${plan[@]}" a; has "미커밋 상태 경고" '스펙 미커밋' -
  hasnt "미커밋 기능은 구현 후보에서 제외" '단독  a' -
  run "${plan[@]}" absent; expect_rc 1 "없는 기능 거부"
  run "${plan[@]}" ../bad; expect_rc 2 "경로 거부"
  conf TEST_WRITER agy; conf IMPLEMENTER agy
  run "${plan[@]}" b; expect_rc 3 "금지된 역할 배정 감지"
  grep -q '^## 실행 계획 (`plan`)' "$SRC/skills/status/SKILL.md" && ok "/ak:status plan 절 존재 (실행 계획 스킬)" || bad "/ak:status 에 plan 절 없음"
  # 3열 AGENTS.md 표의 비고 열 백틱이 허용 목록에 들어가지 않는지 확인
  local pcdir="$T/proj-cmds"; mkdir -p "$pcdir"
  printf '| 목적 | 명령 | 비고 |\n|---|---|---|\n| 전체 테스트 | `npm test` | `rm -rf` 금지 |\n' > "$pcdir/AGENTS.md"
  run node -e 'const {projectCommands}=require(process.argv[1]);const c=projectCommands(process.argv[2]).cmds.map(x=>x.cmd);if(c.length!==1||c[0]!=="npm test")throw Error(JSON.stringify(c))' "$(winp "$KIT/bin/project-commands.js")" "$(winp "$pcdir")"
  expect_rc 0 "3열 AGENTS.md 표에서 비고 열 백틱 제외"
  cd "$start" || return
}

g_resume() {
  section "ak resume — 진단과 새 세션 연결"
  fresh_kit; new_project || return
  local start="$PWD" b=.agents/runs/001-x-implementer.out.md wt="$PROJ.worktrees/001-x"
  local -a resume=(bash "$KIT/bin/ak" resume)
  cd "$PROJ" || return
  mkdir -p .agents/runs .agents/approvals
  echo '오늘 | 001-x | spec | 마지막 기록' > .agents/journal.md
  echo '오늘 | 001-xx | spec | 다른 기록' >> .agents/journal.md
  echo expired > .agents/approvals/001-x
  touch -t 200001010000 .agents/approvals/001-x
  run "${resume[@]}"; expect_rc 0 "중단 지점 확인"
  has "저널 기능 일치" "마지막 기록" -
  hasnt "다른 기능 제외" "다른 기록" -
  has "승인 대기" "사용자 승인 대기" -
  has "만료 기록 확인" "승인 기록 만료" -
  has "승인 토큰 미소비" expired .agents/approvals/001-x
  echo engine=copilot > .agents/approvals/001-x
  run "${resume[@]}"; has "Copilot 세션 기록 없는 승인 불인정" '승인 기록 대조 실패' -
  run "${resume[@]}" ../bad; expect_rc 2 "경로 거부"
  run "${resume[@]}" 999-none; expect_rc 1 "없는 기능 거부"
  claude_approve slash_command approve 001-x
  write_spec "$PROJ" approved; commit_spec approved; expect_rc 0 "스펙 승인 준비"
  claude_approve slash_command approve 001-x
  write_spec "$PROJ" tests-approved; commit_spec tests-approved; expect_rc 0 "테스트 승인 준비"
  write_spec "$PROJ" implementing
  run "${resume[@]}" --engine claude; expect_rc 10 "미커밋 스펙은 시작 보류"
  commit_spec implementing; expect_rc 0 "구현 중 스펙 준비"
  git worktree add -qb impl/001-x "$wt" HEAD || { bad "worktree 준비"; cd "$start"; return; }
  run bash "$KIT/bin/wt-clean.sh" --list; has "wt-clean 이 활성 worktree 를 등록됨으로 인식" '001-x[[:space:]]+등록됨' -
  run bash "$KIT/bin/wt-clean.sh" --stale --yes; [[ -d "$wt" ]] && ok "wt-clean --stale --yes 가 활성 worktree 를 삭제하지 않음" || bad "wt-clean --stale --yes 가 활성 worktree 삭제"
  echo work > "$wt/incomplete.txt"
  echo '[01:00] 종료 (코드 0, 소요 1초)' > "$b.log"
  echo result > "$b"
  cd "$wt" || return
  run "${resume[@]}" 001-x; expect_rc 0 "worktree 에서 메인 기록 확인"
  has "결과 검증 먼저" "결과 검증부터" -
  has "미커밋 변경 보존" "미커밋 변경 보존" -
  cd "$PROJ" || return
  echo '[01:02] 종료 (코드 124, 소요 2초)' >> "$b.log"
  run "${resume[@]}"; has "실패했다면 이전 결과 무시" "실패.*124" -
  echo interrupted > "$b.log"; rm "$b"
  run "${resume[@]}"; has "중단된 위임" "중단 추정" -
  echo $$ > "$b.pid"
  run "${resume[@]}" --engine codex; expect_rc 10 "진행 중 중복 실행 차단"
  has "기다릴 작업 표시" "implementer 실행 중" -
  rm "$b.pid"
  mkdir -p specs/002-y; cp specs/001-x/spec.md specs/002-y/spec.md
  sed -i 's/001-x/002-y/g; s/^status:.*/status: draft/' specs/002-y/spec.md
  commit_spec second-draft; expect_rc 0 "두 번째 기능 draft 준비"
  claude_approve slash_command approve 002-y
  sed -i 's/^status:.*/status: approved/' specs/002-y/spec.md; commit_spec second-approved
  claude_approve slash_command approve 002-y
  sed -i 's/^status:.*/status: tests-approved/' specs/002-y/spec.md; commit_spec second-tapproved
  sed -i 's/^status:.*/status: implementing/' specs/002-y/spec.md
  commit_spec second; expect_rc 0 "두 번째 기능 준비"
  run "${resume[@]}" --engine claude; expect_rc 2 "여러 기능이면 선택 필요"
  cp -R "$SRC/skills" "$KIT/skills"
  node "$KIT/bin/conductor-setup.js" claude >/dev/null
  mkdir -p "$T/resume-bin"
  printf '%s\n' '#!/usr/bin/env bash' 'echo "$AK_CONDUCTOR ${@: -1}"' > "$T/resume-bin/claude"
  chmod +x "$T/resume-bin/claude"
  PATH="$T/resume-bin:$PATH" run "${resume[@]}" 001-x --engine claude; expect_rc 0 "지정한 기능 세션 실행"
  has "선택한 기능만 전달" 'claude .*resume 스킬로 기능 001-x' -
  hasnt "다른 기능 전달 안 함" '002-y' -
  local eng
  for eng in codex agy; do
    cp "$T/resume-bin/claude" "$T/resume-bin/$eng"
    conf "${eng^^}_BIN" "$T/resume-bin/$eng"
    run env CODEX_HOME="$T/resume-cx" AGY_CONFIG_HOME="$T/resume-ag" AGY_SETTINGS="$T/resume-ag/settings.json" node "$KIT/bin/conductor-setup.js" "$eng"
    expect_rc 0 "$eng 세션 준비"
    run env CODEX_HOME="$T/resume-cx" AGY_CONFIG_HOME="$T/resume-ag" PATH="$T/resume-bin:$PATH" "${resume[@]}" --engine "$eng" 001-x
    expect_rc 0 "$eng 세션 시작"
    has "$eng 기능 지정" "$eng .*resume 스킬로 기능 001-x" -
  done
  git rev-parse HEAD > .git/MERGE_HEAD
  run "${resume[@]}" 001-x --engine claude; expect_rc 10 "병합 중 새 세션 보류"
  rm .git/MERGE_HEAD
  sed -i 's/status: implementing/status: done/' specs/002-y/spec.md
  commit_spec done; expect_rc 0 "완료 기능 준비"
  run "${resume[@]}"; hasnt "정리 끝난 기능 제외" "002-y" -
  run "${resume[@]}" 002-y --engine claude; has "완료 기능 다시 시작 안 함" "남은 정리 없음" -
  has "기존 작업 보존" work "$wt/incomplete.txt"
  # 1.64.0 기능 밖 중단 작업: 남은 작업 브랜치·main 미커밋·끝나지 않은 단계·멈춘 위임을 찾아 안내
  local mbr=docs/maintenance-20260101-000000 sbr=docs/sync-20260101
  local -a state=(bash "$KIT/bin/state.sh")
  git branch "$mbr" && git branch "$sbr" || { bad "작업 브랜치 준비"; cd "$start"; return; }
  run "${resume[@]}"; hasnt "합친 뒤 남은 작업 브랜치는 알리지 않음" "개발자 매뉴얼|매뉴얼 전체 점검|main 미커밋" -
  mkdir -p docs/maintenance docs/manual; echo '# 쓰다 만 문서' > docs/maintenance/README.md; echo '# 새 쪽' > docs/manual/new.md
  echo '[01:00] 위임 시작' > .agents/runs/maintenance-doc-writer.out.md.log
  run "${resume[@]}"; expect_rc 0 "기능 밖 중단 작업 확인"
  has "개발자 매뉴얼 브랜치" "개발자 매뉴얼 · $mbr" -
  has "매뉴얼 미커밋·위임 상태" "미커밋 1개 · 위임 중단됨" -
  has "매뉴얼 이어 하기 안내" "/ak:docs dev \\(이어 하기" -
  has "전체 점검 브랜치" "매뉴얼 전체 점검 · $sbr" -
  has "전체 점검 이어 하기 안내" "/ak:docs all \\(이어 하기" -
  hasnt "브랜치가 설명한 문서·위임은 따로 안 알림" "main 미커밋|중단된 위임 · maintenance" -
  run "${state[@]}"; has "ak state 의 기능 밖 절" "개발자 매뉴얼 · $mbr — 미커밋 1개" -
  run "${resume[@]}" 001-x; hasnt "기능을 지정하면 기능 밖 안내 안 함" "개발자 매뉴얼|매뉴얼 전체 점검" -
  git branch -D -q "$mbr" "$sbr"
  run "${resume[@]}"; hasnt "브랜치가 없으면 작업 브랜치 안내 안 함" "개발자 매뉴얼 · |매뉴얼 전체 점검 · " -
  has "브랜치 없는 남은 문서는 main 미커밋으로" "^  2개 \\(docs/maintenance/README.md docs/manual/new.md\\)" -
  has "브랜치 없는 멈춘 위임" "중단된 위임 · maintenance-doc-writer.out.md" -
  rm -rf docs/maintenance .agents/runs/maintenance-doc-writer.out.md.log; rm -f docs/manual/new.md
  echo '2026-01-01 00:00 | - | design | 시작 init' >> .agents/journal.md
  mkdir -p docs/design; echo '# 쓰다 만 설계' > docs/design/x.md
  run "${resume[@]}"; has "main 미커밋과 마지막 기능 밖 기록" "^  1개 \\(docs/design/x.md\\) · 최근 기록 .*시작 init" -
  has "끝나지 않은 단계" "끝나지 않은 단계 · design" -
  has "단계를 다시 부르는 안내" "/ak:design \\(같은 명령" -
  echo '2026-01-01 00:10 | - | design | 완료 init' >> .agents/journal.md
  run "${resume[@]}"; hasnt "완료가 있으면 단계 안내 없음" "끝나지 않은 단계" -
  rm -f docs/design/x.md
  mkdir -p .agents/runs/github; echo '[01:00] 위임 시작' > .agents/runs/github/pr-draft.out.md.log
  run "${resume[@]}"; has "GitHub 위임 멈춤" "중단된 위임 · github/pr-draft.out.md" -
  has "같은 프롬프트로 다시 맡길지 확인" "github/pr-draft.prompt.md\\)로 다시 맡길지" -
  run "${state[@]}"; has "ak state 실행 목록에 github 위임" "github/pr-draft: ⚠ 중단됨" -
  rm -f .agents/runs/github/pr-draft.out.md.log
  git branch quick/fix-typo
  run "${resume[@]}"; has "남은 quick 브랜치" "quick · quick/fix-typo" -
  git branch -D -q quick/fix-typo
  run "${resume[@]}"; hasnt "정리된 상태면 기능 밖 안내 없음" "개발자 매뉴얼|매뉴얼 전체 점검|main 미커밋|끝나지 않은 단계|중단된 위임|quick · " -
  # 스펙이 없는 프로젝트에서도 기능 밖 작업을 진단하고 이어 하는 세션을 연다
  local mp="$T/side-only"
  mkdir -p "$mp/.agents" && cd "$mp" && git init -q -b main && git commit -q --allow-empty -m init && git checkout -q -b "$mbr" || { bad "스펙 없는 프로젝트 준비"; cd "$start"; return; }
  run "${resume[@]}"; expect_rc 0 "스펙 없어도 기능 밖 진단"
  has "스펙 없는 프로젝트의 매뉴얼 안내" "/ak:docs dev" -
  PATH="$T/resume-bin:$PATH" run "${resume[@]}" --engine claude; expect_rc 0 "기능 밖 이어 하기 세션 실행"
  has "기능 밖 이어 하기 프롬프트" "claude .*resume 스킬로 기능 밖 중단 작업\\(개발자 매뉴얼 $mbr\\)" -
  cd "$start" || return
}

g_repair() {
  section "ak doctor --fix — 미리보기·복구·충돌 보존"
  fresh_kit
  cp -R "$SRC/skills" "$KIT/skills"
  local cx="$T/repair-codex" cl="$T/repair-claude" ag="$T/repair-agy" eng
  local -a isolated=(env CODEX_HOME="$cx" CLAUDE_CONFIG_DIR="$cl" AGY_CONFIG_HOME="$ag" AGY_SETTINGS="$ag/settings.json")
  local -a fix=("${isolated[@]}" bash "$KIT/bin/ak" doctor --fix)
  run "${fix[@]}" --dry-run; expect_rc 0 "미리보기"
  has "복구 대상 출력" "Claude 기록 훅" -
  [[ ! -e "$KIT/claude-plugin" && ! -e "$cx" && ! -e "$ag" ]] && ok "미리보기 쓰기 없음" || bad "미리보기에서 파일 생성"
  run "${fix[@]}"; expect_rc 0 "Claude 플러그인 복구"
  [[ ! -e "$cx" && ! -e "$ag" ]] && ok "미설정 엔진 유지" || bad "엔진 임의 등록"
  for eng in codex agy; do
    run "${isolated[@]}" node "$KIT/bin/conductor-setup.js" "$eng"; expect_rc 0 "$eng 시험 준비"
  done
  mkdir -p "$cl"
  printf '내 지침\n@~/.agent-kit/WORKFLOW.md\n' > "$cl/CLAUDE.md"
  echo '{"hooks":{"UserPromptSubmit":[{"hooks":[{"command":"mine"}]}]}}' > "$cx/hooks.json"
  echo '{"mine":true}' > "$ag/hooks.json"
  rm "$KIT/claude-plugin/skills/doctor/SKILL.md" "$KIT/agy-plugin/.agents/plugins/ak/skills/status/SKILL.md" "$cx/skills/spec/SKILL.md"
  run "${fix[@]}" --dry-run; expect_rc 0 "기존 설정 미리보기"
  [[ ! -e "$cx/hooks.json.bak" && ! -e "$cx/skills/spec/SKILL.md" ]] && ok "미리보기 백업·복원 없음" || bad "미리보기 부작용"
  run "${fix[@]}"; expect_rc 0 "누락된 훅·스킬 복구"
  has "Codex 사용자 훅 보존" mine "$cx/hooks.json"
  has "Codex 훅 복구" codex-approve-hook "$cx/hooks.json"
  has "agy 훅 복구" agy-approve-hook "$ag/hooks.json"
  has "agy 원본 백업" mine "$ag/hooks.json.bak"
  has "이전 참조 백업" WORKFLOW "$cl/CLAUDE.md.bak"
  hasnt "이전 참조 제거" WORKFLOW "$cl/CLAUDE.md"
  has "사용자 지침 유지" "내 지침" "$cl/CLAUDE.md"
  has "Codex 스킬 복구" 'name: "ak:spec"' "$cx/skills/spec/SKILL.md"
  has "Claude 스킬 복구" "name: doctor" "$KIT/claude-plugin/skills/doctor/SKILL.md"
  has "agy 스킬 복구" "name: status" "$KIT/agy-plugin/.agents/plugins/ak/skills/status/SKILL.md"
  run "${fix[@]}"; expect_rc 0 "다시 실행"
  has "두 번째 변경 없음" "완료 0건" -
  echo 'model = "user-model"' > "$cx/config.toml"
  run "${fix[@]}"; expect_rc 0 "누락된 Codex 스킬 설정 복구"
  has "세션 전용 설정 복원" 'agent-kit:skills:start' "$cx/config.toml"
  has "사용자 모델 유지" 'user-model' "$cx/config.toml"
  rm "$ag/agents/agent-kit.md"
  run "${fix[@]}"; expect_rc 0 "기존 승인 훅으로 agy 에이전트 복원"
  has "agy 에이전트 내용" "name: agent-kit" "$ag/agents/agent-kit.md"
  run "${isolated[@]}" node "$KIT/bin/conductor-setup.js" copilot; expect_rc 0 "Copilot 복구 시험 준비"
  local query="$KIT/agy-plugin/tools/agy-query.js"
  new_project || return
  run node "$query" "$(winp "$PROJ")" state; has "Auto 지정 저장소 상태" "001-x" -
  run node "$query" "$(winp "$PROJ")" stats --json; expect_rc 0 "Auto 명시적 프로젝트 통계"
  run node "$query" "$(winp "$PROJ")" checkpoint list; expect_rc 0 "Auto 명시적 프로젝트 복구 목록"
  mkdir -p "$PROJ/specs/002-design"
  printf '## 설계 반영\n- 설계 점검: api\n' > "$PROJ/specs/002-design/spec.md"
  run node "$query" "$(winp "$PROJ")" design-check 002-design --guide
  expect_rc 0 "Auto 설계 지침 조회"
  has "Auto 플러그인에 API 지침 포함" '### API 계약' -
  hasnt "선택하지 않은 이관 지침 제외" '### 데이터 이관' -
  run node "$query" "$(winp "$PROJ")" checkpoint save 001-x; expect_rc 2 "Auto 조회 도구 저장 거부"
  rm "$KIT/copilot-plugin/skills/status/SKILL.md" "$KIT/copilot-plugin/hooks.json"
  run "${fix[@]}"; expect_rc 0 "누락된 Copilot 플러그인 스킬·훅 복구"
  has "Copilot 스킬 복구" "name: status" "$KIT/copilot-plugin/skills/status/SKILL.md"
  has "Copilot 훅 복구" "copilot-guard-hook" "$KIT/copilot-plugin/hooks.json"
  local skill_dir skill_name expected_name
  for skill_dir in "$KIT/claude-plugin/skills" "$cx/skills" "$KIT/agy-plugin/.agents/plugins/ak/skills" "$KIT/copilot-plugin/skills"; do
    for skill_name in status quota workflow resume; do   # 1.60.0: dashboard·plan → status, budget·stats → quota, recommend·pack → workflow, checkpoint → resume
      expected_name="$skill_name"
      [[ "$skill_dir" == "$cx/skills" ]] && expected_name="\"ak:$skill_name\""
      has "운영 스킬 등록 $skill_dir/$skill_name" "^name: $expected_name$" "$skill_dir/$skill_name/SKILL.md"
    done
    for skill_name in budget recommend dashboard checkpoint; do
      [[ ! -e "$skill_dir/$skill_name" ]] && ok "합쳐진 스킬 미설치 $skill_dir/$skill_name" || bad "합쳐진 스킬이 남음 $skill_dir/$skill_name"
    done
  done
  rm -rf "$KIT/copilot-plugin"
  echo '# custom' > "$cx/rules/agent-kit.rules"
  run "${fix[@]}"; expect_rc 10 "변경된 권한 규칙은 직접 확인"
  has "권한 규칙 유지" "custom" "$cx/rules/agent-kit.rules"
  run "${isolated[@]}" node "$KIT/bin/conductor-setup.js" codex; expect_rc 0 "Codex 시험 설정 초기화"
  rm "$cx/skills/spec/.agent-kit-skill"
  echo mine > "$cx/skills/spec/SKILL.md"
  run "${fix[@]}"; expect_rc 10 "같은 이름의 사용자 스킬 충돌 안내"
  has "사용자 스킬 유지" mine "$cx/skills/spec/SKILL.md"
  echo "agent-kit $(cat "$KIT/VERSION")" > "$cx/skills/spec/.agent-kit-skill"
  echo '{"agent-kit":{"enabled":false}}' > "$ag/hooks.json"
  run "${fix[@]}"; expect_rc 10 "꺼진 훅은 경고만"
  has "꺼진 훅 안내" 'agy 승인 훅 설정' -
  has "꺼진 훅 보존" false "$ag/hooks.json"
  echo '{broken' > "$cx/hooks.json"
  rm "$KIT/claude-plugin/hooks/hooks.json"
  run "${fix[@]}"; expect_rc 1 "손상 JSON 실패 보고"
  has "손상 파일 유지" broken "$cx/hooks.json"
  [[ ! -e "$KIT/claude-plugin/hooks/hooks.json" ]] && ok "사전 검사 실패 시 쓰기 중단" || bad "실패 후 다른 파일 변경"
  run "${fix[@]}" --herdr; expect_rc 2 "복구와 외부 실행 조합 거부"
  run "${isolated[@]}" bash "$KIT/bin/ak" doctor --dry-run; expect_rc 2 "복구 없는 미리보기 옵션 거부"
}

g_install() {
  run node "$SRC/tests/skill-sync.js" "$(winp "$T/skill-sync")"
  expect_rc 0 "스킬 재설치 중 읽기·변경 감지·실패 시 원본 보존·정리"
  section "설치·재설치·업그레이드"
  run node "$SRC/tests/install-home.js" "$T"
  expect_rc 0 "새 설치·이전 경로 연결·기존 폴더 이전·충돌 거부"
  local mode root cfg bin engine script
  local -a installer isolated
  for mode in bash powershell.exe pwsh; do
    root="$T/install $mode"
    if [[ $mode != bash ]]; then
      command -v cygpath >/dev/null || continue
      "$mode" -NoProfile -Command 'exit 0' >/dev/null 2>&1 || { echo "$mode 실행 불가로 건너뜀"; continue; }
      installer=("$mode" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$(winp "$SRC/install.ps1")" -NoUserPath -NoMcp -NoCodexConductor -NoAgyConductor -NoCopilotConductor)
    else
      installer=(bash "$SRC/install.sh" --no-mcp --no-codex-conductor --no-agy-conductor --no-copilot-conductor)
    fi
    mkdir -p "$root"
    isolated=(env -u AGENT_KIT_HOME -u CODEX_HOME HOME="$root" USERPROFILE="$(winp "$root")")
    run "${isolated[@]}" "${installer[@]}"; expect_rc 0 "$mode 새 설치"
    bin="$root/.aigongbang/bin"
    [[ "$root/.agent-kit/VERSION" -ef "$root/.aigongbang/VERSION" ]] && ok "$mode 이전 경로 호환" || bad "$mode 이전 경로 링크 누락"
    [[ -f "$bin/ak" && -f "$root/.aigongbang/claude-plugin/.claude-plugin/plugin.json" ]] || { bad "$mode 설치 결과 누락"; continue; }
    if [[ $mode == bash ]]; then
      run "${isolated[@]}" bash "$bin/ak" doctor --fix --dry-run
    else
      run "${isolated[@]}" "$bin/ak.cmd" doctor --fix --dry-run
    fi
    expect_rc 0 "$mode 설치본 복구 미리보기"
    has "$mode 새 설치 직후 복구할 항목 없음" '복구 예정 0건' -
    printf '# custom' > "$root/.aigongbang/agents.conf"
    echo lesson > "$root/.aigongbang/LOCAL.md"
    echo 1.23.0 > "$root/.aigongbang/VERSION"
    mkdir -p "$root/.codex"
    cfg="$root/.codex/config.toml"
    cat > "$cfg" <<'EOF'
[tui]
status_line_provider = { server = "agent-kit-statusline", tool = "statusline" }
[mcp_servers.agent-kit-statusline]
command = "node"
args = ["/test/bin/codex-statusline.js"]
startup_timeout_sec = 10
# custom
enabled = false
EOF
    cp "$cfg" "$root/original"
    run "${isolated[@]}" "${installer[@]}"; expect_rc 0 "$mode 업그레이드"
    cmp -s "$cfg" "$root/original" && ok "$mode 사용자 설정 전체 보존" || bad "$mode 사용자 설정 변경"
    cmp -s "$SRC/kit/VERSION" "$root/.aigongbang/VERSION" && ok "$mode 버전 갱신" || bad "$mode 버전 미갱신"
    sed '/^# custom/,$d' "$root/original" > "$cfg"
    cp "$cfg" "$root/old"
    run "${isolated[@]}" "${installer[@]}"; expect_rc 0 "$mode 재설치"
    hasnt "$mode 전역 상태줄 제거" 'agent-kit-statusline' "$cfg"
    run "${isolated[@]}" node "$bin/conductor-setup.js" codex --choices; expect_rc 0 "$mode 추가 설정"
    cmp -s "$cfg.bak" "$root/old" && ok "$mode 설치 전 원본 보존" || bad "$mode 원본 백업 변경"
    is "$mode 사용자 설정 크기 유지" "$(wc -c < "$root/.aigongbang/agents.conf" | tr -d ' ')" 8
    has "$mode 교훈 유지" lesson "$root/.aigongbang/LOCAL.md"
    for engine in claude agy codex; do
      run "${isolated[@]}" node "$bin/check-statusline.js" "$engine"; expect_rc 0 "$mode $engine 상태줄 출력"
      script="$bin/statusline.js"
      if [[ $engine == codex ]]; then script="$bin/codex-statusline.js"; fi
      cp "$script" "$script.orig"
      echo 'console.log("invalid")' > "$script"
      run "${isolated[@]}" node "$bin/check-statusline.js" "$engine"; expect_rc 1 "$mode $engine 잘못된 출력 감지"
      mv "$script.orig" "$script"
    done
    mkdir -p "$root/.aigongbang/state/claude-statusline.off"
    echo 1.48.0 > "$root/.aigongbang/VERSION"
    run "${isolated[@]}" "${installer[@]}"
    [[ $RC != 0 ]] && ok "$mode 설정 실패 시 중단" || bad "$mode 설정 오류 무시"
    hasnt "$mode 실패 시 완료 메시지 없음" 'Done .*agent-kit' -
    is "$mode 실패 시 이전 키트 복구" "$(tr -d '\r\n' < "$root/.aigongbang/VERSION")" "1.48.0"
  done
}

g_playbook() {
  section "플레이북 — 형식·최소 규칙 (1.73.0)"
  fresh_kit
  run node "$KIT/bin/playbook.js" check dev; expect_rc 0 "내장 dev 플레이북이 형식·최소 규칙 통과"
  run node "$KIT/bin/playbook.js" list; has "목록에 dev" "^dev	" -
  run node "$KIT/bin/playbook.js" check 없는것; expect_rc 1 "없는 플레이북은 실패"
  run node "$KIT/bin/playbook.js"; expect_rc 2 "인자 없으면 사용법 (2)"
  is "dev 의 단계 번호가 예전 상태표와 같음" \
    "$(node -e 'console.log(JSON.stringify([...require(process.argv[1]).steps("dev")]))' "$KIT/bin/playbook.js")" \
    '[["draft",0],["approved",3],["tests-draft",4],["tests-approved",5],["implementing",5],["in-review",6],["review-passed",7],["review-skipped",7],["documented",8],["ready",8],["pushed",8],["done",9],["no-change",9]]'

  # pb <폴더 이름> <stages JSON> [independent JSON] → $T/pb/<이름>/playbook.json
  pb() { mkdir -p "$T/pb/$1"; printf '{"name":"%s","version":"1.0.0","applies":"시험","minKitVersion":"1.73.0","roles":["implementer","reviewer","test-writer"],"independent":%s,"stages":%s}\n' \
    "$1" "${3:-[[\"implementer\",\"reviewer\"]]}" "$2" > "$T/pb/$1/playbook.json"; run node "$KIT/bin/playbook.js" check "$T/pb/$1"; }
  local D='{"status":"draft","do":"conductor"}' A='{"status":"approved","gate":"human"}' W='{"status":"working","do":"implementer"}'
  local R='{"status":"in-review","do":"reviewer","gate":"rubric"}' F='{"status":"result-approved","gate":"human"}' E='{"status":"done"}'
  pb good "[$D,$A,$W,$R,$F,$E]"; expect_rc 0 "규칙을 지킨 플레이북 통과"
  pb noapprove "[$D,$W,$R,$F,$E]"; expect_rc 1 "작업 전 사람 승인 없음 → 거부"; has "작업 전 승인 안내" "맡기기 전에 사람 승인" -
  pb nofinal "[$D,$A,$W,$R,$E]"; expect_rc 1 "done 직전 사람 확인 없음 → 거부"; has "끝 확인 안내" "done 은 사용자 전용 명령" -
  pb badname "[$D,{\"status\":\"ok\",\"gate\":\"human\"},$W,$R,$F,$E]"; expect_rc 1 "사람 승인 관문의 이름이 -approved 가 아니면 거부"
  has "이름 규칙 안내" "approved 이거나 -approved" -
  pb fakegate "[$D,$A,{\"status\":\"x-approved\",\"do\":\"implementer\"},$R,$F,$E]"; expect_rc 1 "-approved 이름인데 사람 관문이 아니면 거부"
  pb rwrite "[$D,$A,$W,{\"status\":\"in-review\",\"do\":\"test-writer\",\"gate\":\"rubric\"},$F,$E]" '[["implementer","test-writer"]]'
  expect_rc 1 "채점 역할이 읽기 전용이 아니면 거부"
  pb notindep "[$D,$A,$W,$R,$F,$E]" '[]'; expect_rc 1 "채점 역할과 만든 역할이 independent 가 아니면 거부"
  pb lockbad "[$D,{\"status\":\"approved\",\"gate\":\"human\"},{\"status\":\"working\",\"do\":\"implementer\",\"locks\":[\"a\"]},$R,$F,$E]"; expect_rc 1 "사람 관문이 아닌 단계의 잠금 거부"
  pb tokenrole "[$D,$A,$W,$R,$F,$E]"; sed -i 's/"test-writer"\]/"test-writer","api-token"]/' "$T/pb/tokenrole/playbook.json"
  run node "$KIT/bin/playbook.js" check "$T/pb/tokenrole"; expect_rc 1 "역할 이름에 token 거부 (Codex 가 설정을 지움)"
  mkdir -p "$T/pb/other"; sed 's/"name":"good"/"name":"elsewhere"/' "$T/pb/good/playbook.json" > "$T/pb/other/playbook.json"
  run node "$KIT/bin/playbook.js" check "$T/pb/other"; expect_rc 1 "name 이 폴더 이름과 다르면 거부"

  section "플레이북 — 기계 검사·채점 관문 (1.74.0)"
  local G="$T/pb/gated" C='{"status":"checked","gate":"check","run":["checks/ok.js","checks/bad.js"]}'
  local RB='{"status":"in-review","do":"reviewer","gate":"rubric","rubric":"rubrics/style.md"}'
  mkdir -p "$G/checks" "$G/rubrics" "$T/work"
  printf 'console.log("cwd=" + process.cwd().replace(/\\\\/g, "/") + " status=" + process.env.AK_STATUS)\n' > "$G/checks/ok.js"
  printf 'console.log("자리표시자 {name} 빠짐 token=sk-ant-abcdefghijklmnopqrstuvwxyz0123"); process.exit(4)\n' > "$G/checks/bad.js"
  printf '# 문체\n- 존댓말을 지킨다 (RUBRIC-MARK)\n' > "$G/rubrics/style.md"
  pb gated "[$D,$A,$W,$C,$RB,$F,$E]"; expect_rc 0 "검사·기준표가 플레이북 안에 있으면 통과"
  run node "$KIT/bin/playbook.js" run "$G" checked "$T/work"; expect_rc 1 "검사 하나라도 미달이면 1"
  has "통과한 검사 표시" "✔ checks/ok.js" -
  has "검사는 작업 폴더에서·상태 전달" "cwd=.*/work status=checked" -
  has "미달 검사와 종료코드" "✖ checks/bad.js — 종료코드 4" -
  has "미달 이유를 보여 줌" "자리표시자 \\{name\\} 빠짐" -
  hasnt "검사 출력의 인증값은 가림" "sk-ant-abcdefghijklmnop" -
  printf 'process.exit(0)\n' > "$G/checks/bad.js"
  run node "$KIT/bin/playbook.js" run "$G" checked "$T/work"; expect_rc 0 "모두 통과하면 0"
  printf 'setInterval(()=>{},1000)\n' > "$G/checks/bad.js"
  run env AK_CHECK_TIMEOUT=1 node "$KIT/bin/playbook.js" run "$G" checked "$T/work"; expect_rc 1 "멈춘 검사는 시간 초과로 미달"
  has "시간 초과 안내" "시간 초과 \\(1초\\)" -
  run node "$KIT/bin/playbook.js" run "$G" in-review "$T/work"; expect_rc 1 "check 관문이 아닌 단계는 실행 거부"
  pb escape "[$D,$A,$W,{\"status\":\"checked\",\"gate\":\"check\",\"run\":[\"../gated/checks/ok.js\"]},$RB,$F,$E]"
  expect_rc 1 "플레이북 폴더 밖의 검사 스크립트 거부"; has "폴더 밖 안내" "플레이북 폴더 밖" -
  run node "$KIT/bin/playbook.js" rubric "$G" in-review; expect_rc 0 "채점 관문 기준표 출력"
  has "기준표 내용" "RUBRIC-MARK" -
  has "판정 형식 안내" "판정: CHANGES_REQUIRED" -
  run node "$KIT/bin/playbook.js" rubric dev in-review; has "기준표 파일이 없으면 역할 지침으로 채점" "roles/reviewer.md" -
  verdict_is() { printf '%b' "$2" > "$T/v.md"; run node "$KIT/bin/playbook.js" verdict "$T/v.md"; expect_rc "$3" "$1"; }
  verdict_is "판정 PASS → 0" '본문\n판정: PASS\n' 0
  verdict_is "굵은 글씨 판정 PASS_WITH_NOTES → 0" '**판정**: PASS_WITH_NOTES\n' 0
  has "판정 이름 출력" "^PASS_WITH_NOTES$" -
  verdict_is "CHANGES_REQUIRED → 1" '- 판정: CHANGES_REQUIRED\n' 1
  verdict_is "판정이 없으면 3" '좋아 보입니다\n' 3
  verdict_is "서로 다른 판정이 섞이면 3" '판정: PASS\n판정: CHANGES_REQUIRED\n' 3

  section "플레이북 — 스펙 머리말과 승인 훅"
  new_project
  pbspec() {   # pbspec <status> [playbook]
    printf -- '---\nid: 001-x\ntitle: 시험\n%sstatus: %s\n---\n\n## 의도\n- 성공 기준: 된다\n- 되읽기 검사: 통과\n' "${2:+playbook: $2
}" "$1" > "$PROJ/specs/001-x/spec.md"; }
  pbspec draft dev; commit_spec "dev 명시"; expect_rc 0 "playbook: dev 명시한 초안 커밋"
  run bash -c 'cd "$1" && node -e "console.log(require(process.argv[1]).spec(\"001-x\").playbook)" "$2/bin/feature-state.js"' _ "$PROJ" "$KIT"
  has "판정기가 playbook: dev 를 읽음" "^dev$" -
  pbspec approved dev; commit_spec "dev 승인 시도"; expect_fail "playbook: dev 도 토큰 없이 승인 거부"
  pbspec glossary-approved; commit_spec "다른 -approved 시도"; expect_fail "-approved 로 끝나는 상태는 이름만으로 토큰 요구"
  has "토큰 요구 안내" "사용자 승인이 필요합니다" -
  pbspec writing memo; commit_spec "모르는 플레이북"; expect_fail "훅이 모르는 플레이북은 상태 변경 거부 (모르는 흐름 막기)"
  has "갱신 안내" "upgrade-project" -
  git -C "$PROJ" reset -q --hard
  run bash -c 'cd "$1" && printf -- "---\nid: 001-x\nplaybook: memo\nstatus: draft\n---\n" > specs/001-x/spec.md && node -e "require(process.argv[1]).spec(\"001-x\")" "$2/bin/feature-state.js"' _ "$PROJ" "$KIT"
  expect_fail "판정기도 아직 다루지 않는 플레이북은 멈춤"; has "판정기 안내" "진행할 수 없습니다" -
  git -C "$PROJ" checkout -q -- specs
  # 승인 이후 플레이북 바꾸기: 훅을 거치지 않고 tests-draft 까지 기록해 둔 뒤 시도
  pbspec tests-draft; git -C "$PROJ" add specs && git -C "$PROJ" commit -qm "준비" --no-verify
  pbspec tests-draft report; commit_spec "플레이북 바꾸기"; expect_fail "진행이 시작된 작업의 플레이북 변경 거부"
  has "플레이북 변경 안내" "플레이북을 바꿀 수 없습니다" -

  section "번역 플레이북 — 형식·훅 순서표 (1.75.0)"
  fresh_kit
  run node "$KIT/bin/playbook.js" check translation; expect_rc 0 "내장 translation 플레이북이 형식·최소 규칙 통과"
  run node "$KIT/bin/playbook.js" next translation glossary-draft; has "다음 할 일: 용어집 승인은 사람" "^glossary-approved	human" -
  run node "$KIT/bin/playbook.js" next translation approved; has "다음 할 일: 용어 정리 역할" "^glossary-draft	role	terminologist" -
  run node "$KIT/bin/playbook.js" next translation result-approved; has "결과 승인 다음은 끝" "^done	conductor" -
  run node "$KIT/bin/playbook.js" roles; has "플레이북 역할 목록" "^translator	translation" -
  # 훅은 플레이북 파일을 읽지 않는다 → 훅에 박아 둔 순서·잠금이 playbook.json 과 같아야 한다
  local HK="$KIT/templates/project/.githooks/pre-commit" n
  for n in $(node "$KIT/bin/playbook.js" list | cut -f1); do
    [[ $n == dev ]] && continue
    is "훅 단계 순서표 = $n playbook.json" "$(bash -c 'eval "$(sed -n "/^pb_order() {/,/^}/p" "$1")"; pb_order "$2"' _ "$HK" "$n")" \
      "$(node -e 'console.log(require(process.argv[1]).order(process.argv[2]).join(" "))' "$KIT/bin/playbook.js" "$n")"
    is "훅 잠금표 = $n playbook.json" "$(bash -c 'eval "$(sed -n "/^pb_locks() {/,/^}/p" "$1")"; pb_locks "$2"' _ "$HK" "$n")" \
      "$(node -e 'for (const l of require(process.argv[1]).locks(process.argv[2])) for (const p of l.paths) console.log(l.gate + " " + p)' "$KIT/bin/playbook.js" "$n")"
  done
  mkdir -p "$KIT/roles" && printf -- '---\nlabel: 겹침\n---\n' > "$KIT/roles/translator.md"
  run node "$KIT/bin/playbook.js" check translation; expect_rc 1 "플레이북 역할 이름이 키트 역할과 겹치면 거부"
  has "이름 겹침 안내" "키트 역할과 이름이 같음" -
  rm -f "$KIT/roles/translator.md"

  section "번역 플레이북 — 승인 훅 (한 단계씩·승인 토큰·잠금)"
  new_project
  local SP="$PROJ/specs/001-x"
  trspec() { printf -- '---\nid: 001-x\ntitle: 일본어\nplaybook: translation\nstatus: %s          # 주석\n---\n\n# 일본어\n' "$1" > "$SP/spec.md"; }
  trapprove() { claude_approve slash_command approve 001-x; }
  printf '{"files":[{"source":"locales/en.json","target":"locales/ja.json"}],"maxLengthRatio":2}\n' > "$SP/translation.json"
  trspec draft; commit_spec "번역 초안"; expect_rc 0 "draft 에서 translation 플레이북으로 바꾸기 허용"
  trspec approved; commit_spec "승인 시도"; expect_fail "토큰 없이 approved 거부"
  trapprove; commit_spec "승인"; expect_rc 0 "토큰이 있으면 approved 허용"
  trspec glossary-approved; trapprove; commit_spec "건너뛰기"; expect_fail "approved → glossary-approved 건너뛰기 거부 (토큰이 있어도)"
  has "건너뛰기 안내" "한 단계씩" -
  rm -rf "$PROJ/.agents/approvals"
  trspec approved
  printf '{"files":[]}\n' > "$SP/translation.json"; commit_spec "설정 바꾸기"; expect_fail "approved 뒤 translation.json 변경 거부 (잠금)"
  has "잠금 안내" "승인된 뒤라 specs/001-x/translation.json" -
  git -C "$PROJ" reset -q --hard
  trspec glossary-draft; printf '원문,번역,메모\nSword,剣,\nHero,勇者,\n' > "$SP/glossary.csv"
  commit_spec "용어집 초안"; expect_rc 0 "glossary-draft 와 용어집 초안 커밋"
  trspec glossary-approved; trapprove; commit_spec "용어집 승인"; expect_rc 0 "토큰으로 glossary-approved"
  printf '원문,번역,메모\nSword,刀,\n' > "$SP/glossary.csv"; commit_spec "용어집 몰래 바꾸기"; expect_fail "승인 뒤 용어집 변경 거부"
  trspec glossary-draft; commit_spec "되돌리며 바꾸기"; expect_rc 0 "상태를 승인 앞으로 되돌리는 커밋에서는 용어집 변경 허용"
  trspec glossary-approved; trapprove; commit_spec "다시 승인"; expect_rc 0 "다시 승인"
  trspec translating; commit_spec "번역 시작"; expect_rc 0 "translating 은 토큰 없이"
  trspec in-review; commit_spec "검사 건너뛰기"; expect_fail "checked 를 건너뛰고 in-review 거부"
  trspec bogus; commit_spec "없는 상태"; expect_fail "플레이북에 없는 상태 거부"
  git -C "$PROJ" reset -q --hard

  section "번역 플레이북 — 기계 검사"
  mkdir -p "$PROJ/locales"
  printf '{"menu":{"start":"Start","sword":"Take the Sword, {name}!"},"msg":"Line one\\nLine two","count":"%%d items"}\n' > "$PROJ/locales/en.json"
  printf '{"menu":{"start":"スタート","sword":"剣を取れ！"},"msg":"一行目","extra":"x"}\n' > "$PROJ/locales/ja.json"
  run node "$KIT/bin/playbook.js" run translation checked "$PROJ" 001-x; expect_rc 1 "문제가 있는 번역은 기계 검사 미달"
  has "빠진 키" "빠진 키 count" -
  has "남는 키" "원문에 없는 키 extra" -
  has "자리표시자 빠짐" "menu.sword 자리표시자 불일치 — 빠짐 \\{name\\}" -
  has "줄바꿈 수" "msg 줄바꿈 수가 다름" -
  printf '{"menu":{"start":"スタート","sword":"{name}、剣を取れ！"},"msg":"一行目\\n二行目","count":"%%d 個"}\n' > "$PROJ/locales/ja.json"
  run node "$KIT/bin/playbook.js" run translation checked "$PROJ" 001-x; expect_rc 1 "용어집 번역어가 없으면 미달"
  has "용어집 안내" "'Sword' 는 '刀' 로" -
  printf '{"menu":{"start":"スタート","sword":"{name}、剣を取れ！"},"msg":"一行目\\n二行目","count":"%%d 個のアイテムがここにありますとても長い"}\n' > "$PROJ/locales/ja.json"
  printf '원문,번역,메모\nSword,剣,\n' > "$SP/glossary.csv"   # (작업 폴더의 파일만 — 커밋하지 않음)
  run node "$KIT/bin/playbook.js" run translation checked "$PROJ" 001-x; expect_rc 1 "원문 대비 너무 긴 번역은 미달 (maxLengthRatio)"
  has "글자 수 안내" "count .*원문 .* × 2" -
  printf '{"menu":{"start":"スタート","sword":"{name}、剣を取れ！"},"msg":"一行目\\n二行目","count":"%%d 個"}\n' > "$PROJ/locales/ja.json"
  run node "$KIT/bin/playbook.js" run translation checked "$PROJ" 001-x; expect_rc 0 "고친 번역은 기계 검사 통과"
  run node "$KIT/bin/playbook.js" run translation checked "$PROJ"; expect_rc 1 "작업 id 를 안 주면 미달 (설정을 못 찾음)"
  git -C "$PROJ" reset -q --hard

  section "번역 플레이북 — 상태표·계획·이어 하기·역할 배정"
  run bash -c 'cd "$1" && bash "$2/bin/feature-state.sh" state' _ "$PROJ" "$KIT"
  has "상태표에 종류 = 플레이북" "001-x \\| translation \\| translating" -
  run bash -c 'cd "$1" && bash "$2/bin/resume.sh" 001-x' _ "$PROJ" "$KIT"; expect_rc 0 "ak resume 이 번역 작업을 읽음"
  has "이어 하기: 번역 뒤 다음은 기계 검사" "다음 단계  기계 검사 — ak playbook run translation checked \\. 001-x" -
  has "이어 하기: 절차 파일" "playbooks/translation/PLAYBOOK.md" -
  run bash -c 'cd "$1" && bash "$2/bin/plan.sh" --json' _ "$PROJ" "$KIT"
  has "계획: 기계 검사 단계" '"label": "checked .기계 검사."' -
  has "계획: 채점 역할" '"role": "loc-reviewer"' -
  hasnt "계획: 번역 작업에 worktree 없음" '"worktree": "생성"' -
  conf IMPLEMENTER codex; conf REVIEWER agy
  run bash "$KIT/bin/team.sh" get translator; has "번역 배정을 비우면 구현자 엔진" "^codex" -
  run bash "$KIT/bin/team.sh" get loc-reviewer; has "현지화 검토를 비우면 리뷰어 엔진" "^agy" -
  run bash "$KIT/bin/team.sh" set loc-reviewer codex; expect_rc 4 "번역·검토 같은 엔진은 확인 필요 (4)"
  has "짝 경고" "같은 엔진이 자기 결과를 검토" -
  run bash "$KIT/bin/team.sh" set loc-reviewer codex --yes; expect_rc 0 "--yes 면 저장"
  has "플레이북 역할 키는 대문자" '^LOC_REVIEWER="codex"' "$KIT/agents.conf"
  run bash "$KIT/bin/team.sh" show; has "직접 배정하면 배정표에 플레이북 역할" "^translator .*translation 플레이북" -
  run bash "$KIT/bin/team.sh" set nosuch codex; expect_rc 2 "모르는 역할은 거부"
  run env LC_ALL=C bash "$KIT/bin/team.sh" show --json; has "C 로캘에서도 배정표의 한글 이름이 깨지지 않음 (끝 바이트 0xA0)" '"label":"현지화 검토"' -
  run env LC_ALL=C KIT_DIR="$KIT" bash -c 'source "$KIT_DIR/bin/role-meta.sh"; role_meta_label loc-reviewer'; has "C 로캘에서도 role-meta.sh 의 한글 이름이 그대로" '^현지화 검토$' -
  dl translator CLAUDECODE=1 AK_ENGINE=claude; expect_rc 3 "번역 역할도 Claude 지휘면 서브에이전트로 (3)"
  has "플레이북 역할 지침 경로 안내" "ROLE_FILE: .*playbooks/translation/roles/translator.md" -
  dl loc-reviewer AK_ENGINE=codex; has "현지화 검토는 읽기 전용 샌드박스" "--sandbox read-only" "$FAKE_LOG"
  has "플레이북 역할 지침 본문이 프롬프트에" "^# ROLE: loc-reviewer" "$FAKE_DIR/codex.prompt"

  section "기획·보고서 플레이북 — 형식·공용 역할 (1.76.0)"
  fresh_kit
  run node "$KIT/bin/playbook.js" check planning; expect_rc 0 "내장 planning 플레이북 통과"
  run node "$KIT/bin/playbook.js" check report; expect_rc 0 "내장 report 플레이북 통과 (기획의 researcher 를 함께 씀)"
  run node "$KIT/bin/playbook.js" list; hasnt "공용 검사 폴더(_lib)는 플레이북 목록에 없음" "^_lib" -
  run node "$KIT/bin/playbook.js" next report researching; has "보고서: 자료 정리 다음은 사용자 승인" "^sources-approved	human" -
  run node "$KIT/bin/playbook.js" next planning outline-draft; has "기획: 목차 다음은 사용자 승인" "^outline-approved	human" -

  section "기획·보고서 플레이북 — 문서 검사"
  new_project
  local DP="$PROJ/specs/001-x" DO="$PROJ/out/r.md"
  mkdir -p "$PROJ/out" "$PROJ/자료"; echo "회의록" > "$PROJ/자료/회의.md"
  printf '{"output":"out/r.md","sections":["요약","결론","출처"],"maxChars":400,"sources":["자료/회의.md","자료/없음.md","https://example.com/a"]}\n' > "$DP/document.json"
  printf '# 보고서\n\n## 요약\n매출이 12%% 늘었다.\nTODO 숫자 확인\n\n자세한 것은 [부록](부록.md) 참고 [3].\n\n## 출처\n[1] 회의록 — 자료/회의.md\n[2] 쓰지 않음 — x\n' > "$DO"
  run node "$KIT/bin/playbook.js" run report checked "$PROJ" 001-x; expect_rc 1 "문제가 있는 보고서는 기계 검사 미달"
  has "필수 제목 없음" "필수 제목 없음: '결론'" -
  has "남은 자리표시" "r.md:5 남은 자리표시" -
  has "없는 링크" "링크 대상 없음 — 부록.md" -
  has "없는 자료" "자료 없음 — 자료/없음.md" -
  hasnt "웹 주소 자료는 검사하지 않음" "example.com" -
  has "수치에 인용 없음" "수치가 있는데 인용\\(\\[n\\]\\)이 없음" -
  has "목록에 없는 인용" "인용 \\[3\\] 이 출처 목록에 없음" -
  has "쓰이지 않은 출처" "출처 \\[2\\] 이 본문에서 쓰이지 않음" -
  printf '{"output":"out/r.md","sections":["요약","결론","출처"],"maxChars":400,"sources":["자료/회의.md"]}\n' > "$DP/document.json"
  printf '# 보고서\n\n## 1. 요약\n매출이 12%% 늘었다 [1].\n\n## 결론\n늘었다.\n\n\x60\x60\x60\nTODO 코드 블록 안은 보지 않음\n\x60\x60\x60\n\n## 출처\n[1] 회의록 — 자료/회의.md\n' > "$DO"
  run node "$KIT/bin/playbook.js" run report checked "$PROJ" 001-x; expect_rc 0 "고친 보고서는 통과 (번호 붙은 제목·코드 블록 무시)"
  run node "$KIT/bin/playbook.js" run planning checked "$PROJ" 001-x; expect_rc 0 "기획 검사(구조·링크)도 같은 공용 검사"
  printf '{"output":"out/r.md","maxChars":10}\n' > "$DP/document.json"
  run node "$KIT/bin/playbook.js" run planning checked "$PROJ" 001-x; expect_rc 1 "최대 글자 수 넘으면 미달"; has "길이 안내" "너무 김" -
  printf '{"output":"../밖.md"}\n' > "$DP/document.json"
  run node "$KIT/bin/playbook.js" run planning checked "$PROJ" 001-x; expect_rc 1 "작업 폴더 밖 output 거부"; has "경로 안내" "작업 폴더 안의 .md" -
  rm -rf "$PROJ/out" "$PROJ/자료"; git -C "$PROJ" reset -q --hard

  section "기획·보고서 플레이북 — 승인 훅·역할 배정"
  rpspec() { printf -- '---\nid: 001-x\ntitle: 보고\nplaybook: report\nstatus: %s\n---\n' "$1" > "$DP/spec.md"; }
  printf '{"output":"out/r.md"}\n' > "$DP/document.json"
  rpspec draft; commit_spec "보고서 초안"; expect_rc 0 "보고서 draft"
  rpspec approved; claude_approve slash_command approve 001-x; commit_spec "승인"; expect_rc 0 "토큰으로 approved"
  rpspec researching; printf '# 조사\n' > "$DP/research.md"; commit_spec "조사"; expect_rc 0 "researching"
  rpspec writing; claude_approve slash_command approve 001-x; commit_spec "자료 승인 건너뛰기"; expect_fail "sources-approved 건너뛰기 거부"
  rm -rf "$PROJ/.agents/approvals"; git -C "$PROJ" reset -q --hard
  rpspec sources-approved; claude_approve slash_command approve 001-x; commit_spec "자료 승인"; expect_rc 0 "토큰으로 sources-approved"
  printf '# 조사 (몰래 고침)\n' > "$DP/research.md"; commit_spec "자료 바꾸기"; expect_fail "자료 승인 뒤 research.md 변경 거부"
  git -C "$PROJ" reset -q --hard
  conf IMPLEMENTER codex; conf REVIEWER agy; conf TEST_WRITER claude
  run bash "$KIT/bin/team.sh" get report-writer; has "보고서 배정을 비우면 구현자 엔진" "^codex" -
  run bash "$KIT/bin/team.sh" get researcher; has "조사 배정을 비우면 테스트 작성자 엔진" "^claude" -
  run bash "$KIT/bin/team.sh" set fact-checker claude; expect_rc 4 "사실 확인 = 조사 엔진이면 확인 필요 (4)"
  run bash "$KIT/bin/team.sh" set fact-checker agy; expect_rc 0 "다른 엔진이면 바로 저장"

  section "작업 폴더 (PROJECT_KIND=work)"
  new_project
  sed -i 's/^PROJECT_KIND="dev"/PROJECT_KIND="work"/' "$PROJ/.agents/project.conf"
  rm -rf "$PROJ/docs" "$PROJ/CHANGELOG.md" "$PROJ/CONSTRAINTS.md" "$PROJ/specs/PRODUCT.md"
  cp -f "$KIT/templates/workspace/AGENTS.md" "$PROJ/AGENTS.md"
  git -C "$PROJ" add -A && git -C "$PROJ" commit -qm "작업 폴더" --no-verify
  run bash -c 'cd "$1" && bash "$2/bin/state.sh"' _ "$PROJ" "$KIT"
  has "작업 폴더 점검표" "작업 폴더 정보 기록" -
  hasnt "작업 폴더엔 스택·스캐폴딩 항목 없음" "스택 결정 기록|스캐폴딩" -
  has "작업별 상태 제목" "## 작업별 상태" -
  run node "$KIT/bin/upgrade-project.js" --project "$PROJ" --init; expect_rc 0 "작업 폴더 업그레이드 기준점"
  run node "$KIT/bin/upgrade-project.js" --project "$PROJ" --apply
  [[ ! -e "$PROJ/docs" && ! -e "$PROJ/CHANGELOG.md" && ! -e "$PROJ/specs/PRODUCT.md" ]] && ok "업그레이드가 작업 폴더에 개발용 문서를 다시 만들지 않음" || bad "개발용 문서가 다시 생김" "$(ls "$PROJ")"
  run node "$KIT/bin/upgrade-project.js" --project "$PROJ"; hasnt "작업 폴더 AGENTS.md 에 개발용 절 추가 안내 없음" "AGENTS.md .*새로 생긴 절" -

  section "즉석 편성 — 편성 검사 (1.77.0)"
  fresh_kit; new_project
  run node "$KIT/bin/playbook.js" check custom; expect_rc 0 "내장 custom 플레이북 통과"
  local CT="$PROJ/specs/001-x"
  ctspec() { printf -- '---\nid: 001-x\ntitle: 문구\nplaybook: custom\nstatus: %s\n---\n' "$1" > "$CT/spec.md"; }
  ctteam() { printf '%s\n' "$1" > "$CT/team.json"; }
  ctspec draft; mkdir -p "$CT/roles"
  printf -- '---\nrole: copywriter\nlabel: 문구 작성\ndefault_engine: role:implementer\n---\n\n# ROLE: copywriter\n' > "$CT/roles/copywriter.md"
  ctteam '{"goal":"광고 문구","steps":[{"role":"researcher","task":"자료","out":["specs/001-x/research.md"]},{"role":"copywriter","task":"문구 10개","out":["touched-by-codex.txt","결과/"],"after":[1]},{"role":"task-reviewer","task":"검토","after":[2]}],"checks":[],"rubric":["문구마다 30자 이하"]}'
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" team 001-x' _ "$PROJ" "$KIT"; expect_rc 0 "올바른 편성 통과"
  has "요약 표에 이 작업의 역할" "copywriter \\| 이 작업 \\(roles/copywriter.md\\)" -
  has "요약 표에 내장 역할 출처" "researcher \\| 키트 \\(planning\\)" -
  has "읽기 전용 표시" "task-reviewer · 읽기 전용" -
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" scope 001-x copywriter' _ "$PROJ" "$KIT"; has "쓰기 범위 = 편성의 out (폴더는 아래 전부)" "^\\^\\(touched-by-codex\\\\.txt\\$\\|결과/\\)$" -
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" scope 001-x planner' _ "$PROJ" "$KIT"; expect_rc 1 "편성에 없는 역할은 범위 없음 (거부)"
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" rubric custom in-review 001-x' _ "$PROJ" "$KIT"; has "채점에 이 작업의 기준이 붙음" "^- 문구마다 30자 이하" -
  ctteam '{"goal":"x","steps":[{"role":"implementer","task":"a","out":[".GitHooks/pre-commit"]},{"role":"ghost","task":"b","out":["specs/"]},{"role":"copywriter","task":"c","out":["specs/001-x/team.json"]},{"role":"copywriter","task":"d","out":["../밖.md","./"],"after":[9]},{"role":"task-reviewer","task":"e","out":["r.md"]}],"checks":["evil.js"],"rubric":[],"run":"x"}'
  cp "$CT/roles/copywriter.md" "$CT/roles/translator.md"
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" team 001-x' _ "$PROJ" "$KIT"; expect_rc 1 "잘못된 편성 거부"
  has "모르는 항목" "모르는 항목 'run'" -
  has "개발 역할 거부" "'implementer' 는 개발 역할" -
  has "키트·git 폴더 (대소문자 무관)" "키트·git 설정 폴더" -
  has "지침 없는 역할" "역할 'ghost' 의 지침이 없음" -
  has "요청서를 품은 폴더" "'specs/' 는 쓸 수 없는 곳 — 요청서·편성 파일을 품은 폴더" -
  has "편성 파일 쓰기 거부" "team.json' 는 쓸 수 없는 곳 — 요청서·편성 파일" -
  has "작업 폴더 밖" "'../밖.md' 는 작업 폴더 안의 상대 경로" -
  has "작업 폴더 전체" "'./' 는 쓸 수 없는 곳 — 작업 폴더 전체" -
  has "앞 단계 번호" "after 는 앞 단계 번호" -
  has "읽기 전용은 out 없음" "읽기 전용 역할 'task-reviewer' 는 파일을 만들지 않음" -
  has "직접 쓴 검사 스크립트 거부" "직접 쓴 스크립트는 실행하지 않음" -
  has "채점 기준 필요" "rubric 은 이 작업의 채점 기준" -
  has "키트 역할과 같은 이름의 지침 거부" "roles/translator.md: 키트·내장 플레이북 역할과 이름이 같음" -
  rm -f "$CT/roles/translator.md"
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" scope 001-x copywriter' _ "$PROJ" "$KIT"; expect_rc 1 "문제 있는 편성으론 범위도 안 줌"

  section "즉석 편성 — 기계 검사·위임·승인 훅"
  ctteam '{"goal":"광고 문구","steps":[{"role":"researcher","task":"자료","out":["specs/001-x/research.md"]},{"role":"copywriter","task":"문구 10개","out":["touched-by-codex.txt","결과/"],"after":[1]},{"role":"task-reviewer","task":"검토","after":[2]}],"checks":[],"rubric":["문구마다 30자 이하"]}'
  run node "$KIT/bin/playbook.js" run custom checked "$PROJ" 001-x; expect_rc 0 "고른 검사가 없으면 통과"; has "검사 없음 안내" "기계 검사 없음" -
  ctteam '{"goal":"보고","steps":[{"role":"report-writer","task":"쓰기","out":["out/r.md"]}],"checks":["structure"],"rubric":["한 쪽 이내"]}'
  run node "$KIT/bin/playbook.js" run custom checked "$PROJ" 001-x; expect_rc 1 "checks 를 쓰는데 document.json 이 없으면 미달"
  mkdir -p "$PROJ/out"; printf '{"output":"out/r.md","sections":["요약"]}\n' > "$CT/document.json"; printf '# r\n\n## 요약\n끝.\n' > "$PROJ/out/r.md"
  run node "$KIT/bin/playbook.js" run custom checked "$PROJ" 001-x; expect_rc 0 "내장 검사(structure)를 이름으로 실행"; has "구조 검사 결과" "구조: 통과" -
  rm -rf "$PROJ/out" "$CT/document.json"
  ctteam '{"goal":"광고 문구","steps":[{"role":"researcher","task":"자료","out":["specs/001-x/research.md"]},{"role":"copywriter","task":"문구 10개","out":["touched-by-codex.txt","결과/"],"after":[1]},{"role":"task-reviewer","task":"검토","after":[2]}],"checks":[],"rubric":["문구마다 30자 이하"]}'
  ctspec draft; commit_spec "편성안"; expect_rc 0 "편성안 draft 커밋"
  dl copywriter AK_ENGINE=codex AK_TASK_ID=001-x; expect_rc 2 "승인 전 편성의 역할은 맡기지 않음"; has "승인 전 안내" "아직 승인되지 않았습니다" -
  ctspec approved; claude_approve slash_command approve 001-x; commit_spec "편성 승인"; expect_rc 0 "토큰으로 approved"
  printf -- '---\nrole: copywriter\nlabel: 문구\n---\n# 몰래 고친 지침\n' > "$CT/roles/copywriter.md"; commit_spec "지침 바꾸기"; expect_fail "승인 뒤 이 작업의 역할 지침 변경 거부"
  git -C "$PROJ" reset -q --hard
  printf -- '---\nrole: helper2\n---\n' > "$CT/roles/helper2.md"; commit_spec "역할 더하기"; expect_fail "승인 뒤 roles/ 에 새 지침 추가 거부"
  git -C "$PROJ" reset -q --hard; rm -f "$CT/roles/helper2.md"
  sed -i 's/30자/50자/' "$CT/team.json"; commit_spec "기준 바꾸기"; expect_fail "승인 뒤 team.json 변경 거부"
  git -C "$PROJ" reset -q --hard
  ctspec working; commit_spec "진행"; expect_rc 0 "working"
  dl copywriter AK_ENGINE=codex AK_TASK_ID=001-x FAKE_CODEX=touch; expect_rc 0 "편성의 out 안을 쓰면 통과"
  has "이 작업의 역할 지침이 프롬프트에" "^# ROLE: copywriter" "$FAKE_DIR/codex.prompt"
  rm -f "$PROJ/touched-by-codex.txt"
  dl researcher AK_ENGINE=codex AK_TASK_ID=001-x FAKE_CODEX=touch; expect_rc 6 "편성의 out 밖을 쓰면 6 (내장 역할도 편성 범위로)"
  rm -f "$PROJ/touched-by-codex.txt"
  dl planner AK_ENGINE=codex AK_TASK_ID=001-x; expect_rc 2 "편성에 없는 역할은 맡기지 않음"
  run env AK_ENGINE=codex bash "$KIT/bin/delegate.sh" --task 001-x copywriter "$PROJ" "$PROMPT" "$PROJ/.agents/runs/c.out.md"; expect_rc 0 "--task 옵션으로도 같음"
  run node "$KIT/bin/playbook.js" next custom working; has "다음은 기계 검사" "^checked	check" -

  section "즉석 편성 — 편성 저장"
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" save-team 001-x launch-copy' _ "$PROJ" "$KIT"; expect_rc 0 "편성 저장"
  has "저장된 편성의 경로는 <id> 로" "specs/<id>/research.md" "$PROJ/.agents/teams/launch-copy/team.json"
  [[ -f "$PROJ/.agents/teams/launch-copy/roles/copywriter.md" ]] && ok "역할 지침도 저장" || bad "역할 지침 저장 안 됨" "$(ls -R "$PROJ/.agents/teams")"
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" teams' _ "$PROJ" "$KIT"; has "저장된 편성 목록" "^launch-copy	광고 문구" -
  run bash -c 'cd "$1" && node "$2/bin/playbook.js" save-team 001-x launch-copy' _ "$PROJ" "$KIT"; expect_rc 1 "같은 이름은 덮어쓰지 않음"
}

g_session() {
  section "키트 세션 — ak claude (플러그인·작업 규칙을 그 세션에만)"
  fresh_kit; rm -rf "$HOME/.claude" "$HOME/.codex" "$HOME/.agents" "$HOME/.gemini"
  run node "$KIT/bin/conductor-launch.js" claude; expect_rc 3 "준비 전(플러그인 없음)이면 종료코드 3"
  has "준비 안내" "conductor-setup.js claude" -
  cp -R "$SRC/skills" "$KIT/skills"
  printf -- '- (L-T1) 시험 교훈 줄\n' >> "$KIT/LOCAL.md"
  run node "$KIT/bin/conductor-setup.js" claude; expect_rc 0 "conductor-setup.js claude"
  local nsk; nsk="$(ls "$SRC/skills" | wc -l | tr -d ' ')"
  is "플러그인 스킬 수 = 키트 스킬 수" "$(ls "$KIT/claude-plugin/skills" | wc -l | tr -d ' ')" "$nsk"
  has "plugin.json 이름 ak·키트 버전" "\"name\": \"ak\"[[:space:]\\S]*$(tr -d '\r\n' < "$KIT/VERSION")|\"version\": \"$(tr -d '\r\n' < "$KIT/VERSION")\"" "$KIT/claude-plugin/.claude-plugin/plugin.json"
  node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).hooks||{};const ok=(e,re)=>(j[e]||[]).some(g=>g.hooks.some(h=>re.test(h.command)));process.exit(ok("SubagentStart",/subagent-hook\.js"$/)&&ok("SubagentStop",/subagent-hook\.js"$/)&&ok("UserPromptExpansion",/claude-approve-hook\.js"$/)?0:1)' "$(winp "$KIT/claude-plugin/hooks/hooks.json")" \
    && ok "플러그인 hooks.json 에 서브에이전트·승인 훅 (SubagentStart·SubagentStop·UserPromptExpansion)" || bad "플러그인 훅 없음" "$(cat "$KIT/claude-plugin/hooks/hooks.json" 2>&1)"
  PATH="$KIT/bin:$PATH" run node "$KIT/bin/conductor-setup.js" claude --check; expect_rc 0 "--check 통과"
  [[ ! -e "$HOME/.claude/skills" && ! -e "$HOME/.claude/CLAUDE.md" ]] && ok "~/.claude 의 스킬 폴더·CLAUDE.md 는 안 건드림" || bad "~/.claude 에 키트 것을 넣음"
  run node "$KIT/bin/conductor-launch.js" claude; expect_rc 0 "conductor-launch.js claude"
  mapfile -t LA < "$LAST_OUT"
  is "인자 순서: --plugin-dir <플러그인> --append-system-prompt-file <파일>" "${LA[0]} ${LA[2]}" "--plugin-dir --append-system-prompt-file"
  is "Claude 세션 설정" "${LA[4]}" "--settings"
  local SF; SF="$(cygpath -u "${LA[5]}" 2>/dev/null || echo "${LA[5]}")"
  has "Claude 세션 설정 파일 경로" 'claude-settings\.json$' -
  has "키트 상태줄 명령 (node 직접 실행)" 'statusline\.js\\" --engine claude' "$SF"
  hasnt "ak serve 밖이면 작업 상태 훅 없음" 'serve-state' "$SF"
  # ak serve 아래 지휘자(AK_SERVE_SPAWN): 작업 상태 훅을 건 따로 된 설정 파일
  run env AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa node "$KIT/bin/conductor-launch.js" claude; expect_rc 0 "conductor-launch.js claude (ak serve 아래)"
  mapfile -t LA2 < "$LAST_OUT"
  local SF2; SF2="$(cygpath -u "${LA2[5]}" 2>/dev/null || echo "${LA2[5]}")"
  is "ak serve 아래: 설정 파일을 따로" "$(basename "$SF2")" "claude-settings-serve.json"
  has "작업 상태 훅: 상태줄은 그대로" 'statusline\.js' "$SF2"
  node -e '
    const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), h = j.hooks || {};
    const cmd = (ev) => ((h[ev] || [])[0] || { hooks: [{}] }).hooks[0];
    const want = { SessionStart: "idle", UserPromptSubmit: "working", PermissionRequest: "blocked", Notification: "blocked", PreToolUse: "blocked", PostToolUse: "working", Stop: "done", SessionEnd: "clear" };
    const bad = Object.entries(want).filter(([ev, st]) => { const c = cmd(ev); return !(c.async === true && new RegExp("serve-state\\.js\" " + st + " --from " + (process.argv[2] || "kit") + " --app claude$").test(c.command || "")); });
    if (bad.length) { console.log(JSON.stringify(bad)); process.exit(1); }
    if (!/permission_prompt/.test(h.Notification[0].matcher) || h.PreToolUse[0].matcher !== "AskUserQuestion") process.exit(1);
    if (h.SessionStart[0].matcher !== "startup|resume|clear|fork") process.exit(1);   // 일하는 중 compact 로 "쉼" 이 되지 않게
  ' "$(winp "$SF2")" && ok "작업 상태 훅: 시작하면 쉼·사람 필요(권한·질문·알림)·작업 중·끝냄·끝내면 지움, 모두 뒤에서(async)" || bad "작업 상태 훅이 이상함" "$(cat "$SF2")"
  # 1.90: 같은 훅을 키트 없는 claude(agb claude)도 쓴다 — 대문 기능 (serve-hooks.js)
  run node "$KIT/bin/serve-hooks.js" claude-settings plain; expect_rc 0 "serve-hooks.js: 키트 없는 claude 용 설정 파일"
  local SF3; SF3="$(cygpath -u "$(tr -d '\r' < "$LAST_OUT")" 2>/dev/null || tr -d '\r' < "$LAST_OUT")"
  is "serve-hooks.js: 파일 이름" "$(basename "$SF3")" "claude-settings-serve-plain.json"
  node -e '
    const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    if (Object.keys(j).join() !== "hooks") process.exit(1);   // 훅만 (상태줄·키트 플러그인·규칙 없음)
    const c = j.hooks.Stop[0].hooks[0].command;
    if (!/serve-state\.js" done --from plain --app claude$/.test(c)) process.exit(1);
  ' "$(winp "$SF3")" && ok "serve-hooks.js: 훅만 든 설정, 키트 없는 것으로 알림(--from plain)" || bad "serve-hooks.js 설정이 이상함" "$(cat "$SF3")"
  run node "$KIT/bin/serve-hooks.js" nope; expect_rc 2 "serve-hooks.js: 모르는 명령"
  # agb __exec claude: AI공방 칸 안이면 --settings 로 훅만 넘김, 사용자가 --settings 를 주면 그대로, 칸 밖이면 그대로
  local AXB="$T/agb-exec-bin"; mkdir -p "$AXB"
  printf '#!/usr/bin/env bash\necho "ARGS:$*"\n' > "$AXB/claude"; chmod +x "$AXB/claude"
  PATH="$AXB:$PATH" run env AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa bash "$KIT/bin/agb" __exec claude --model x
  has "agb claude(칸 안): 작업 상태 훅 설정을 넘김" '^ARGS:--settings .*claude-settings-serve-plain\.json --model x$' -
  PATH="$AXB:$PATH" run env AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa bash "$KIT/bin/agb" __exec claude --settings my.json
  has "agb claude(칸 안): 사용자가 --settings 를 주면 건드리지 않음" '^ARGS:--settings my\.json$' -
  PATH="$AXB:$PATH" run env -u AK_SERVE_SPAWN bash "$KIT/bin/agb" __exec claude -p hi
  has "agb claude(칸 밖): 훅 없이 그대로" '^ARGS:-p hi$' -
  PATH="$AXB:$PATH" run env AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa AK_SERVE_WORKER=1 bash "$KIT/bin/agb" __exec claude
  hasnt "agb claude(작업자 안): 훅 없음" 'settings' -
  # Codex 는 상태를 스스로 알린다(OSC 7501). 1.96 부터 시작 훅은 채팅의 자기 대화 번호만 알린다.
  has "ak codex: AI공방 칸이면 띄우면서 키트 지휘자로 알림" 'serve-state\.js" idle --from kit --app codex' "$KIT/bin/ak"
  run node "$KIT/bin/serve-hooks.js" codex-config plain; expect_rc 0 "키트 없는 Codex 채팅 시작 훅 설정"
  has "Codex 시작 훅은 자기 대화 번호만 알림" '^hooks\.SessionStart=.*conversation --from plain --app codex' -
  # 1.92: agy·Copilot 도 스스로 알린다(OSC 7501, agy 는 칸 환경 AGY_CLI_OSC7501=on) — ak 는 띄우면서 "키트 지휘자" 표시만 남긴다
  has "ak agy·copilot: AI공방 칸이면 띄우면서 키트 지휘자로 알림" 'serve-state\.js" idle --from kit --app copilot' "$KIT/bin/ak"
  has "ak agy: 키트 지휘자로 알림" 'serve-state\.js" idle --from kit --app agy' "$KIT/bin/ak"
  run env AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap AK_SERVE_WORKER=1 node "$KIT/bin/conductor-launch.js" claude; expect_rc 0 "conductor-launch.js claude (작업자 안)"
  hasnt "작업자 안에서는 작업 상태 훅 없음" 'claude-settings-serve' -
  run env -u AK_SERVE_SPAWN node "$KIT/bin/serve-state.js" blocked; expect_rc 0 "serve-state.js: 열쇠 없으면 조용히 0"
  is "serve-state.js: 아무것도 출력하지 않음" "$(cat "$LAST_OUT")" ""
  run env AK_SERVE_SPAWN=x AK_SERVE_SESSION=aaaaaaaaaaaa AGENT_KIT_HOME="$KIT" node "$KIT/bin/serve-state.js" blocked </dev/null; expect_rc 0 "serve-state.js: 서버가 꺼져 있어도 0"
  mkdir -p "$HOME/.claude"
  printf '{"statusLine":{"type":"command","command":"bash \\"%s/bin/statusline.sh\\""}}\n' "$(winp "$KIT" | sed 's/\\/\//g')" > "$HOME/.claude/settings.json"
  local SPF; SPF="$(cygpath -u "${LA[3]}" 2>/dev/null || echo "${LA[3]}")"
  has "지침 파일: 지휘자 세션 머리말" "^# AI공방 지휘자 세션" "$SPF"
  has "지침 파일: WORKFLOW.md 내용" "^## 1\. 파이프라인" "$SPF"
  has "지침 파일: LOCAL.md 교훈" "L-T1" "$SPF"
  rm -rf "$KIT/state"

  section "키트 세션 — ak codex (지침은 -c, 스킬은 꺼 두고 그 세션만 켬)"
  local CH="$T/codexhome"; rm -rf "$CH"; mkdir -p "$CH/skills/spec" "$CH/skills/.system/x"
  printf -- '---\nname: spec\ndescription: 내 스킬\n---\n내 것\n' > "$CH/skills/spec/SKILL.md"
  printf 'model = "gpt-x"\n\n[features]\nfoo = true\n' > "$CH/config.toml"
  export CODEX_HOME="$CH"
  run node "$KIT/bin/conductor-setup.js" codex; expect_rc 0 "conductor-setup.js codex"
  has "같은 이름의 사용자 스킬은 건너뜀" "건너뜀: spec" -
  has "사용자 스킬 보존" "내 것" "$CH/skills/spec/SKILL.md"
  [[ -f "$CH/skills/review/.agent-kit-skill" && -f "$CH/skills/approve/SKILL.md" ]] && ok "키트 스킬을 ~/.codex/skills 에 (표시 파일 포함)" || bad "Codex 용 키트 스킬 없음" "$(ls "$CH/skills")"
  [[ ! -e "$HOME/.agents/skills" ]] && ok "~/.agents/skills(agy 도 읽는 곳)에는 넣지 않음" || bad "~/.agents/skills 에 넣음"
  has "config.toml 사용자 설정 보존" '^model = "gpt-x"' "$CH/config.toml"
  has "config.toml 키트 스킬 끄기 블록" "^# agent-kit:skills:start" "$CH/config.toml"
  node -e '
    const t=require("fs").readFileSync(process.argv[1],"utf8"); const b=t.slice(t.indexOf("# agent-kit:skills:start"));
    const names=[...b.matchAll(/name = "([^"]+)"\nenabled = false/g)].map(m=>m[1]); const miss=[];
    if(!names.includes("ak:review")||!names.includes("ak:approve")) miss.push("ak:review·ak:approve 가 꺼져 있지 않음");
    if(names.includes("spec")||names.includes("ak:spec")) miss.push("사용자 스킬(spec)까지 끔");
    if(!/^\[features\]\nfoo = true$/m.test(t)) miss.push("[features] 표가 깨짐");
    if(miss.length){console.log(miss.join("\n"));process.exit(1)}' "$(winp "$CH/config.toml")" > "$LAST_OUT" 2>&1
  [[ $? == 0 ]] && ok "키트 스킬만 enabled = false (사용자 스킬·다른 표는 그대로)" || bad "config.toml 키트 스킬 블록" "$(cat "$LAST_OUT")"
  run node "$KIT/bin/conductor-setup.js" codex; local n1; n1="$(grep -c 'agent-kit:skills:start' "$CH/config.toml")"
  is "다시 설치해도 블록은 하나" "$n1" 1
  run node "$KIT/bin/conductor-setup.js" codex --check; has "--check: 키트 스킬은 ak codex 에서만" "ak codex 로 연 세션에서만 켜짐|ak codex 에서만 켜짐" -
  run env AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa node "$KIT/bin/conductor-launch.js" codex; expect_rc 0 "conductor-launch.js codex (AI공방 칸)"
  has "Codex 지휘자: 채팅 대화 번호를 알리는 세션 시작 훅" '^hooks\.SessionStart=.*conversation --from kit --app codex' -
  hasnt "Codex 지휘자에는 작업 상태 훅을 넣지 않음" '^hooks\.(UserPromptSubmit|PermissionRequest|Stop)' -
  run node "$KIT/bin/conductor-launch.js" codex; expect_rc 0 "conductor-launch.js codex"
  hasnt "AI공방 밖에는 채팅 시작 훅 없음" '^hooks\.SessionStart=' -
  mapfile -t LA < "$LAST_OUT"
  is "Codex 세션 인자" "${#LA[@]} ${LA[0]} ${LA[2]}" "12 -c -c"
  is "Codex 프로젝트 지침 64 KiB" "${LA[4]} ${LA[5]}" "-c project_doc_max_bytes=65536"
  has "Codex 질문 순서와 응답 대기" 'request_user_input` → `request_user_input_async`.*둘 다 없을 때만 번호 목록.*실제 답이 올 때까지' -
  has "Codex 세션 상태줄" '^tui.status_line_provider=.*agent-kit-statusline' -
  has "세션 MCP" '^mcp_servers.agent-kit-statusline=.*codex-statusline.js' -
  cat >> "$CH/config.toml" <<'EOF'

[tui]
status_line_provider = { server = "agent-kit-statusline", tool = "statusline" }
[mcp_servers.agent-kit-statusline]
command = "node"
args = ["/test/bin/codex-statusline.js"]
startup_timeout_sec = 10
[other]
keep = true
EOF
  run node "$KIT/bin/conductor-setup.js" legacy
  hasnt "Codex 전역 상태줄 정리" 'agent-kit-statusline' "$CH/config.toml"
  has "다음 표 보존" '^keep = true' "$CH/config.toml"
  hasnt "Claude 전역 상태줄 정리" 'statusLine' "$HOME/.claude/settings.json"
  echo '{"statusLine":{"type":"command","command":"custom"}}' > "$HOME/.claude/settings.json"
  run node "$KIT/bin/conductor-setup.js" legacy
  has "사용자 상태줄 보존" 'custom' "$HOME/.claude/settings.json"
  node -e '
    const a=process.argv.slice(1), miss=[];
    if(!a[0].startsWith("developer_instructions=")) miss.push("developer_instructions 아님");
    else { let v; try { v=JSON.parse(a[0].slice(23)); } catch(e){ miss.push("지침 값이 TOML/JSON 문자열이 아님"); }
      if(v){ for(const w of ["# AI공방 지휘자 세션","## 1. 파이프라인","L-T1","Codex 가 지휘자일 때"]) if(!v.includes(w)) miss.push("지침에 없음: "+w); } }
    if(/[\n\r]/.test(a[0])) miss.push("지침 인자에 줄바꿈이 그대로 있음");
    if(!/^skills\.config=\[\{name="ak:[a-z-]+",enabled=true\}(,\{name="ak:[a-z-]+",enabled=true\})*\]$/.test(a[1])) miss.push("skills.config 형식: "+a[1].slice(0,80));
    if(!a[1].includes("{name=\"ak:review\",enabled=true}")) miss.push("ak:review 를 켜지 않음");
    if(a[1].includes("{name=\"spec\",")||a[1].includes("{name=\"ak:spec\",")) miss.push("사용자 스킬(spec)을 건드림");
    if(miss.length){console.log(miss.join("\n"));process.exit(1)}' "${LA[1]}" "${LA[3]}" > "$T/chk.out" 2>&1
  [[ $? == 0 ]] && ok "지침(WORKFLOW·LOCAL·CONDUCTOR-codex)은 한 줄 문자열, 키트 스킬만 enabled=true" || bad "Codex 키트 인자" "$(cat "$T/chk.out")"
  run node "$KIT/bin/conductor-setup.js" codex --remove; expect_rc 0 "codex --remove"
  hasnt "지우면 스킬 끄기 블록도 사라짐" "agent-kit:skills" "$CH/config.toml"
  has "지운 뒤에도 사용자 설정 보존" '^foo = true' "$CH/config.toml"
  [[ ! -e "$CH/skills/review" && -f "$CH/skills/spec/SKILL.md" && -d "$CH/skills/.system" ]] && ok "키트 스킬만 지움 (사용자·.system 스킬 보존)" || bad "Codex 스킬 지우기" "$(ls -A "$CH/skills")"
  unset CODEX_HOME

  section "키트 세션 — ak agy (키트 에이전트 · /ak: 플러그인 · 세션 전용 상태줄)"
  run node "$KIT/bin/conductor-launch.js" agy; expect_rc 3 "키트 에이전트가 없으면 종료코드 3"
  mkdir -p "$HOME/.gemini/config/agents"; echo x > "$HOME/.gemini/config/agents/agent-kit.md"
  run node "$KIT/bin/conductor-launch.js" agy; expect_rc 3 "agy-plugin 이 없으면 종료코드 3"
  mkdir -p "$KIT/agy-plugin/.agents/plugins/ak"; echo '{"name":"ak","version":"1.0.0"}' > "$KIT/agy-plugin/.agents/plugins/ak/plugin.json"
  run node "$KIT/bin/conductor-launch.js" agy; expect_rc 0 "에이전트·플러그인이 있으면 0"
  has "agy --agent 포함" "^--agent$" -
  run bash "$KIT/bin/ak" agy --print; has "agy 기존 기본값" "'--mode' 'accept-edits'" -
  conf AGY_CONDUCTOR_MODE auto
  run bash "$KIT/bin/ak" agy --print; has "agy 설정으로 Auto 시작" "'--mode' 'auto'" -
  run bash "$KIT/bin/ak" agy --mode=plan --print; has "agy 명령줄 우선" "'--mode' 'plan'" -
  run bash "$KIT/bin/ak" agy --print --mode auto -i 'hello world'
  has "Auto 프롬프트 유지" "'-i' 'hello world'" -
  is "모드 중복 없음" "$(grep -o -- '--mode' "$LAST_OUT" | wc -l | tr -d ' ')" 1
  run bash "$KIT/bin/ak" agy --mode auto --mode plan; expect_rc 2 "중복 모드 거부"
  run bash "$KIT/bin/ak" agy --mode invalid; expect_rc 2 "잘못된 모드 거부"
  conf AGY_CONDUCTOR_MODE accept-edits
  run node "$KIT/bin/conductor-launch.js" agy
  has "agy --add-dir 플러그인 포함" "agy-plugin$" -
  is "agy 첫 작업 공간은 실행 폴더" "$(sed -n '/^--add-dir$/{n;p;q;}' "$LAST_OUT" | tr -d '\r')" "$(node -p 'process.cwd()' | tr -d '\r')"
  has "agy --settings 상태줄 파일 포함" "agy-settings\.json$" -
  has "agy-settings.json 에 statusLine(stack_with_default=false)" '"stack_with_default": false' "$KIT/state/agy-settings.json"
  if command -v cygpath >/dev/null 2>&1; then
    node -e 'const c=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).statusLine.command; if(c.includes("\"")) process.exit(1)' "$(winp "$KIT/state/agy-settings.json")" \
      && ok "Windows agy statusLine.command 에 큰따옴표 없음 (Go cmd /c 이스케이프 회피)" || bad "Windows agy statusLine.command 에 큰따옴표 포함"
  fi
  run bash "$KIT/bin/ak" statusline off agy; expect_rc 0 "ak statusline off agy"
  has "agy 상태줄 꺼짐 표시" "ak agy 상태줄: 꺼짐" -
  run node "$KIT/bin/conductor-launch.js" agy; expect_rc 0 "상태줄 꺼둔 agy launch"
  hasnt "상태줄 꺼두면 --settings 생략" "^--settings$" -
  run bash "$KIT/bin/ak" statusline on agy; expect_rc 0 "ak statusline on agy"
  # statusline.js --engine agy 실시간 quota 캐시 저장 및 자기 엔진 우선 순서 확인
  mkdir -p "$KIT/cache"
  printf '{"five_hour":{"used_percentage":40,"resets_at":%s},"saved_ms":%s}\n' "$(($(date +%s) + 3600))" "$(($(date +%s) * 1000))" > "$KIT/cache/claude-usage.json"
  run bash -c 'printf "%s\n" '\''{"model":{"display_name":"Gemini 4 Neon","effort":"high"},"context_window":{"used_percentage":18},"quota":{"gemini-5h":{"remaining_fraction":0.8,"reset_in_seconds":3600},"gemini-weekly":{"remaining_fraction":0.9,"reset_in_seconds":86400}}}'\'' | node "'"$KIT"'/bin/statusline.js" --engine agy'
  expect_rc 0 "statusline.js --engine agy 실행"
  has "agy 상태줄 자기 엔진(Agy) 우선 + Claude 표시" "Gemini 4 Neon high · ctx 18%.*Agy .*5h 20%.*7d 10%.*Claude .*5h 40%" -
  [[ -f "$KIT/cache/agy-usage.json" ]] && has "agy 상태줄 실시간 quota 캐시 저장" '"source":"agy-statusline"' "$KIT/cache/agy-usage.json" || bad "agy-usage.json 미생성"
  # usage.js 가 agy 를 부를 때 자체 업데이트 점검을 끄는지 (점검기가 Windows 에 터미널 창을 띄움)
  local ua="$T/agy-usage-env"; mkdir -p "$ua"
  if command -v cygpath >/dev/null; then
    printf '@echo off\r\necho auto-update-off=%%AGY_CLI_DISABLE_AUTO_UPDATE%%\r\n' > "$ua/agy.cmd"; ua="$(cygpath -w "$ua/agy.cmd")"
  else
    printf '#!/bin/sh\necho "auto-update-off=$AGY_CLI_DISABLE_AUTO_UPDATE"\n' > "$ua/agy"; chmod +x "$ua/agy"; ua="$ua/agy"
  fi
  run env AK_AGY="$ua" node "$KIT/bin/usage.js" --engine agy --json; expect_rc 0 "usage.js --engine agy (가짜 agy)"
  has "usage.js 의 agy usage 는 자체 업데이트 점검을 끔" 'auto-update-off=true' -
  # 세 지휘자 상태줄 공통: 진행 중인 외부 위임(⚙) 표시 및 종료 후 숨김
  local dp="$T/del-status-proj"; mkdir -p "$dp/.agents/runs"
  printf '# role=implementer engine=codex start_epoch=%s workdir=%s\n[00:00:01] ▶ 명령 실행\n' "$(date +%s)" "$dp" > "$dp/.agents/runs/001-x-implementer.out.md.log"
  node -e '
    const fs=require("fs"), path=require("path"), { execFileSync } = require("child_process");
    const dp=process.argv[1], kit=process.argv[2];
    fs.writeFileSync(path.join(dp,".agents","runs","001-x-implementer.out.md.pid"), String(process.pid));
    const agyOut = execFileSync(process.execPath, [path.join(kit,"bin","statusline.js"), "--engine", "agy"], {
      windowsHide: true, encoding: "utf8", input: JSON.stringify({ cwd: dp, model: { display_name: "G" } }),
      env: { ...process.env, AGENT_KIT_HOME: kit, AK_STATUSLINE_CHECK: "1" }
    });
    const cx = require(path.join(kit,"bin","codex-statusline.js"));
    process.env.AGENT_KIT_HOME = kit; process.env.AK_STATUSLINE_CHECK = "1";
    const cxTxt = JSON.stringify(cx.render({ thread: { workspace: { cwd: dp } } }));
    if (!agyOut.includes("⚙ 구현(codex)")) { console.error("agy 상태줄에 위임 없음:", agyOut); process.exit(1); }
    if (!cxTxt.includes("⚙ 구현(codex)")) { console.error("codex 상태줄에 위임 없음:", cxTxt); process.exit(1); }
    fs.appendFileSync(path.join(dp,".agents","runs","001-x-implementer.out.md.log"), "[00:00:10] 종료 (코드 0)\n");
    const after = execFileSync(process.execPath, [path.join(kit,"bin","statusline.js"), "--engine", "agy"], {
      windowsHide: true, encoding: "utf8", input: JSON.stringify({ cwd: dp, model: { display_name: "G" } }),
      env: { ...process.env, AGENT_KIT_HOME: kit, AK_STATUSLINE_CHECK: "1" }
    });
    if (after.includes("⚙ 구현")) { console.error("종료된 위임이 상태줄에 남음:", after); process.exit(1); }
  ' "$(winp "$dp")" "$(winp "$KIT")" > "$LAST_OUT" 2>&1
  [[ $? == 0 ]] && ok "상태줄 외부 위임 진행 표시(⚙ 구현(codex)) · 종료 후 숨김 (agy·codex 공통)" || bad "상태줄 외부 위임 표시" "$(cat "$LAST_OUT")"
  rm -rf "$dp" "$HOME/.gemini" "$KIT/agy-plugin" "$KIT/state" "$KIT/cache"

  section "키트 세션 — ak 시작 명령과 --run"
  fresh_kit; cp -R "$SRC/skills" "$KIT/skills"; node "$KIT/bin/conductor-setup.js" claude >/dev/null; new_project
  run bash -c "cd '$PROJ' && bash '$KIT/bin/ak' claude --print"; expect_rc 0 "ak claude --print (프로젝트 안)"
  has "키트 인자 포함" "'--plugin-dir' '[^']*claude-plugin' '--append-system-prompt-file'" -
  has "worktree 폴더 추가" "'--add-dir' '[^']*\.worktrees'" -
  has "AK_CONDUCTOR=claude 설정" 'env:AK_CONDUCTOR="claude"' -
  local empty; empty="$(mktemp -d "$T/empty.XXXX")"
  run bash -c "cd '$empty' && bash '$KIT/bin/ak' claude --print"; expect_rc 0 "git 저장소 밖(빈 폴더)에서도 시작"
  hasnt "저장소 밖이면 worktree 폴더 없음" "--add-dir" -
  [[ ! -e "$(dirname "$empty")/$(basename "$empty").worktrees" ]] && ok "저장소 밖이면 .worktrees 폴더를 만들지 않음" || bad ".worktrees 폴더를 만듦"
  run bash -c "cd '$PROJ' && bash '$KIT/bin/ak' codex --print"; expect_rc 3 "Codex 준비 전이면 ak codex 가 종료코드 3"
  node "$KIT/bin/conductor-setup.js" codex >/dev/null
  run bash -c "cd '$PROJ' && bash '$KIT/bin/ak' codex --print"; expect_rc 0 "ak codex --print (프로젝트 안)"
  has "ak codex 기본 --sandbox workspace-write 포함" "'--sandbox' 'workspace-write'" -
  has "지원하는 Codex는 독립 모드 명시" "'--no-daemon'" -
  run bash -c "cd '$PROJ' && bash '$KIT/bin/ak' codex --print --no-daemon"
  is "독립 모드 중복 방지" "$(grep -o "'--no-daemon'" "$LAST_OUT" | wc -l)" "1"
  run bash -c "cd '$PROJ' && FAKE_CODEX_HELP=legacy bash '$KIT/bin/ak' codex --print"
  hasnt "구버전 Codex는 독립 모드 인자 생략" "'--no-daemon'" -
  has "ak codex worktree --add-dir 포함" "'--add-dir' '[^']*\.worktrees'" -
  run bash -c "cd '$PROJ' && bash '$KIT/bin/ak' codex --print --sandbox read-only"; expect_rc 0 "ak codex --sandbox read-only 존중"
  hasnt "read-only 지정 시 --add-dir 생략" "'--add-dir'" -
  node "$KIT/bin/conductor-setup.js" codex --remove >/dev/null
  # Windows AGENT_KIT_HOME 으로 ak agy 실행 시 POSIX PATH 오염 없이 즉시 실행되는지 확인
  node "$KIT/bin/conductor-setup.js" agy >/dev/null
  run bash -c "cd '$PROJ' && AGENT_KIT_HOME='$(winp "$KIT")' bash '$KIT/bin/ak' agy --version"; expect_rc 0 "Windows AGENT_KIT_HOME 으로 ak agy 실행 (PATH 오염 없음)"
  node "$KIT/bin/conductor-setup.js" agy --remove >/dev/null
  run bash -c "cd '$PROJ' && bash '$KIT/bin/ak' < /dev/null"; expect_rc 0 "ak 만: 사람이 없으면(터미널 아님) 메뉴 대신 도움말"
  has "도움말 출력" "ak claude \\[--print\\]" -
  : > "$FAKE_LOG"
  run bash -c "cd '$PROJ' && printf 'q\\n' | AK_MENU=1 bash '$KIT/bin/ak'"; expect_rc 0 "메뉴: q 는 그만"
  has "메뉴: 준비된 엔진(claude)에 번호" "1\\) Claude Code +ak claude" -
  has "메뉴: 준비 안 된 엔진은 이유와 함께 (번호 없음)" "Codex +\\(준비 안 됨 — node ~/.aigongbang/bin/conductor-setup.js codex\\)" -
  run bash -c "cd '$PROJ' && printf '2\\n' | AK_MENU=1 bash '$KIT/bin/ak'"; expect_rc 2 "메뉴: 고를 수 없는 번호는 거부"
  run bash -c "cd '$PROJ' && printf '\\n' | AK_MENU=1 bash '$KIT/bin/ak'"; expect_rc 0 "메뉴: Enter 로 기본 엔진 시작"
  has "고른 엔진을 키트 인자로 실행 (ak claude)" "claude-fake" -
  is "고른 엔진을 기억 (다음 기본값)" "$(tr -d '\r\n' < "$KIT/state/ak-last")" claude
  local M=(node "$KIT/bin/ak-menu.js" "제목" codex "claude|Claude Code|" "codex|Codex|" "agy|Antigravity|준비 안 됨 — x")
  run env AK_MENU_KEYS=enter "${M[@]}"; is "선택지 창: 기본값(지난번 선택)에서 시작" "$(cat "$LAST_OUT")" codex
  run env AK_MENU_KEYS=down,enter "${M[@]}"; is "선택지 창: ↓ 는 고를 수 있는 항목만 돌며 이동 (준비 안 된 agy 건너뜀)" "$(cat "$LAST_OUT")" claude
  run env AK_MENU_KEYS=up,up,enter "${M[@]}"; is "선택지 창: ↑ 이동" "$(cat "$LAST_OUT")" codex
  run env AK_MENU_KEYS=1 "${M[@]}"; is "선택지 창: 숫자는 바로 고름" "$(cat "$LAST_OUT")" claude
  run env AK_MENU_KEYS=3 "${M[@]}"; expect_rc 1 "선택지 창: 없는 번호는 무시 (끝까지 안 고르면 그만=1)"
  run env AK_MENU_KEYS=q "${M[@]}"; expect_rc 1 "선택지 창: q 는 그만 (종료코드 1, 출력 없음)"
  has "선택지 창: 준비 안 된 엔진은 이유와 함께 보임" "Antigravity +준비 안 됨 — x" "$LAST_ERR"
  run bash -c "cd '$PROJ' && AK_MENU=1 AK_MENU_KEYS=enter bash '$KIT/bin/ak' < /dev/null"; expect_rc 0 "ak: 선택지 창에서 Enter → 고른 엔진 시작"
  has "선택지 창으로 고른 엔진 실행 (ak claude)" "claude-fake" -
  # --run: 실제 실행 파일(node)로 받은 인자를 그대로 기록해 보는 가짜 엔진 — 따옴표·공백이 든 인자도 그대로 가야 한다
  printf 'require("fs").writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3))); process.exit(7)' > "$T/argv.js"
  run node "$KIT/bin/conductor-launch.js" claude --run "$(command -v node)" "$(winp "$T/argv.js")" "$(winp "$T/argv.json")" -p '시험 "따옴표" 프롬프트' @KIT@ --verbose
  expect_rc 7 "--run: 엔진의 종료코드를 그대로 돌려줌"
  node -e '
    const a=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")), miss=[];
    if(a[0]!=="-p"||a[1]!=="시험 \"따옴표\" 프롬프트") miss.push("앞 인자가 바뀜: "+JSON.stringify(a.slice(0,2)));
    if(a[2]!=="--plugin-dir"||!/claude-plugin$/.test(a[3])||a[4]!=="--append-system-prompt-file") miss.push("@KIT@ 자리에 키트 인자가 없음: "+JSON.stringify(a.slice(2,5)));
    if(a[a.length-1]!=="--verbose"||a.includes("@KIT@")) miss.push("뒤 인자·@KIT@ 처리: "+JSON.stringify(a.slice(-2)));
    if(miss.length){console.log(miss.join("\n"));process.exit(1)}' "$(winp "$T/argv.json")" > "$T/chk.out" 2>&1
  [[ $? == 0 ]] && ok "--run: @KIT@ 자리에 키트 인자, 따옴표·공백 든 인자와 순서 그대로" || bad "--run 인자" "$(cat "$T/chk.out")"
  if [[ -n "${WINDIR:-}" ]]; then
    # 엔진이 PowerShell 로 부르는 tar 는 Windows tar 여야 한다 (Git 의 GNU tar 는 C:\ 를 원격 주소로 읽음 — Codex 업데이트 실패)
    printf 'require("fs").writeFileSync(process.argv[2], process.env.PATH || process.env.Path || "")' > "$T/path.js"
    run node "$KIT/bin/conductor-launch.js" claude --run "$(command -v node)" "$(winp "$T/path.js")" "$(winp "$T/path.txt")" @KIT@
    is "--run: 엔진 PATH 맨 앞에 tar 대체 폴더" "$(cut -d';' -f1 "$T/path.txt" | tr '\\' / | sed 's#.*/bin/#bin/#')" "bin/winshim"
    is "--run: tar 대체 폴더는 한 번만" "$(tr ';' '\n' < "$T/path.txt" | grep -ci 'winshim$')" 1
    run powershell.exe -NoProfile -Command "\$env:Path = '$(winp "$KIT/bin/winshim")' + ';' + \$env:Path; (Get-Command tar).Source"
    has "PowerShell 은 tar.cmd 를 먼저 잡음" "winshim" -
    is "tar.cmd 는 CRLF" "$(grep -c $'\r$' "$KIT/bin/winshim/tar.cmd")" "$(wc -l < "$KIT/bin/winshim/tar.cmd" | tr -d ' ')"
  fi
  rm -rf "$KIT/state"
  has "자리 비움 실행기는 --run 으로 (PowerShell 5.1 따옴표 문제)" "conductor-launch.js" "$SRC/kit/bin/autopilot-run.ps1"
  is "자리 비움 실행기: 네 엔진 모두 @KIT@ 자리" "$(grep -o "'@KIT@'" "$SRC/kit/bin/autopilot-run.ps1" | wc -l | tr -d ' ')" 4
  has "자리 비움 Codex 실행기: GITHUB_FLOW 도 네트워크 허용" 'GITHUB_FLOW=' "$SRC/kit/bin/autopilot-run.ps1"
  run bash -c "cd '$PROJ' && AK_CONDUCTOR=codex bash '$KIT/bin/autopilot.sh' preflight"; expect_rc 10 "autopilot preflight: AK_CONDUCTOR=codex 자동 판별"
  has "Codex preflight 항목 실행" "Codex" -
  run bash -c "cd '$PROJ' && AK_CONDUCTOR=agy bash '$KIT/bin/autopilot.sh' preflight"; expect_rc 10 "autopilot preflight: AK_CONDUCTOR=agy 자동 판별"
  has "Antigravity preflight 항목 실행" "Antigravity" -
  run bash -c "cd '$PROJ' && AK_CONDUCTOR=copilot bash '$KIT/bin/autopilot.sh' preflight"; expect_rc 10 "autopilot preflight: AK_CONDUCTOR=copilot 자동 판별"
  has "Copilot preflight 항목 실행" "Copilot" -

  section "키트 세션 — ak copilot (세션 전용 플러그인 · 상태줄 격리)"
  local CPH_S="$T/copilothome-sess"; rm -rf "$CPH_S" "$KIT/copilot-plugin"; mkdir -p "$CPH_S"
  printf '{"hooks":{"SessionStart":[{"type":"command","command":"echo keep"}]}}\n' > "$CPH_S/settings.json"
  run node "$KIT/bin/conductor-launch.js" copilot; expect_rc 3 "Copilot 플러그인 없으면 종료코드 3"
  run env COPILOT_HOME="$CPH_S" node "$KIT/bin/conductor-setup.js" copilot; expect_rc 0 "conductor-setup.js copilot"
  [[ ! -e "$CPH_S/skills" && ! -e "$CPH_S/agents" ]] && ok "전역 COPILOT_HOME 에 skills·agents 를 넣지 않음" || bad "전역 COPILOT_HOME 에 skills/agents 를 씀"
  has "Copilot settings.json 기존 훅 보존" "echo keep" "$CPH_S/settings.json"
  has "Copilot settings.json 에 키트 statusLine 등록" "statusline\.js.*--engine copilot" "$CPH_S/settings.json"
  run env -u AK_CONDUCTOR -u AK_STATUSLINE_CHECK node "$KIT/bin/statusline.js" --engine copilot <<<'{"model":"gpt-5"}'
  is "일반 copilot(AK_CONDUCTOR 없음)에서는 상태줄 무출력" "$(cat "$LAST_OUT")" ""
  run env -u AK_STATUSLINE_CHECK AK_CONDUCTOR=copilot node "$KIT/bin/statusline.js" --engine copilot <<<'{"model":{"name":"mai-code-2-flash"},"context_window":{"current_tokens":50000,"token_limit":200000},"ai_used":{"total_nano_aiu":630000000}}'
  has "ak copilot 세션에서는 상태줄 출력" "mai-code-2-flash · ctx 25%" -
  has "ak copilot nano_aiu → AIC 표시" "0\.63 AIC" -
  run env -u AK_STATUSLINE_CHECK AK_CONDUCTOR=copilot node "$KIT/bin/statusline.js" --engine copilot <<<'{"model":"gpt-5","cost":{"total_premium_requests":2}}'
  has "ak copilot PRU 대체 표시" "2 PRU" -
  mkdir -p "$CPH_S/session-state/s-usage-1"
  printf '{"type":"session.usage_record","timestamp":"%s","data":{"usage":{"copilotUsage":{"totalNanoAiu":1260000000},"cost":1}}}\n' "$(iso_now)" > "$CPH_S/session-state/s-usage-1/events.jsonl"
  run env COPILOT_HOME="$CPH_S" COPILOT_MONTHLY_AIC=200 AGENT_KIT_HOME="$KIT" node "$KIT/bin/usage.js" --engine copilot --json; expect_rc 0 "usage.js --engine copilot 로컬 합산"
  has "usage.js copilot monthAic 합산" '"monthAic": 1\.26' -
  has "usage.js copilot COPILOT_MONTHLY_AIC 월간 창 계산" '"label": "월간"' -
  has "개별 요청량 우선" '"monthPru": 1,' -
  mkdir -p "$CPH_S/session-state/boundary"
  local boundary="$CPH_S/session-state/boundary/events.jsonl"
  echo '{"type":"session.usage_checkpoint","timestamp":"2000-01-01T00:00:00Z","data":{"totalNanoAiu":4000000000,"totalPremiumRequests":7}}' > "$boundary"
  printf '{"type":"session.shutdown","timestamp":"%s","data":{"totalNanoAiu":5000000000,"totalPremiumRequests":9}}\n' "$(iso_now)" >> "$boundary"
  run env COPILOT_HOME="$CPH_S" AGENT_KIT_HOME="$KIT" node "$KIT/bin/usage.js" --engine copilot --json
  has "이전 달 누적 AIC 제외" '"monthAic": 2\.26' -
  has "이전 달 누적 요청 제외" '"monthPru": 3,' -
  rm -f "$boundary"
  run env COPILOT_HOME="$CPH_S" COPILOT_MONTHLY_AIC=200 AGENT_KIT_HOME="$KIT" node "$KIT/bin/usage.js" --engine copilot --json
  run env -u AK_STATUSLINE_CHECK COPILOT_HOME="$CPH_S" COPILOT_MONTHLY_AIC=200 AGENT_KIT_HOME="$KIT" node "$KIT/bin/statusline.js" --engine claude <<<'{"model":{"display_name":"Claude"},"context_window":{"used_percentage":10}}'
  has "ak claude 상태줄에 Copilot 월간 % 표시" "Copilot.*월 1% \(1\.26/200\)" -
  run env -u AK_STATUSLINE_CHECK -u COPILOT_MONTHLY_AIC COPILOT_HOME="$CPH_S" AGENT_KIT_HOME="$KIT" node "$KIT/bin/statusline.js" --engine agy <<<'{"model":{"display_name":"Agy"},"context_window":{"used_percentage":10}}'
  has "ak agy 상태줄에도 Copilot 캐시 표시" "Copilot.*월 1%" -
  rm -f "$KIT/cache/copilot-usage.json"
  run node "$KIT/bin/check-statusline.js" copilot; expect_rc 0 "check-statusline.js copilot 통과"
  run bash "$KIT/bin/ak" statusline off copilot; expect_rc 0 "ak statusline off copilot"
  run env -u AK_STATUSLINE_CHECK AK_CONDUCTOR=copilot node "$KIT/bin/statusline.js" --engine copilot <<<'{"model":"gpt-5"}'
  is "ak statusline off copilot 뒤에는 무출력" "$(cat "$LAST_OUT")" ""
  run bash "$KIT/bin/ak" statusline on copilot; expect_rc 0 "ak statusline on copilot"
  has "Copilot plugin.json 이름 ak" '"name": "ak"' "$KIT/copilot-plugin/plugin.json"
  has "Copilot hooks.json 에 승인·가드 훅" "copilot-approve-hook\.js" "$KIT/copilot-plugin/hooks.json"
  has "Copilot hooks.json 에 preToolUse 가드" "copilot-guard-hook\.js" "$KIT/copilot-plugin/hooks.json"
  [[ -f "$KIT/agents.copilot.conf" ]] && ok "Copilot 지휘용 역할 배정 생성 (copilot-conductor)" || bad "agents.copilot.conf 없음"
  PATH="$KIT/bin:$PATH" run env COPILOT_HOME="$CPH_S" node "$KIT/bin/conductor-setup.js" copilot --check; expect_rc 0 "conductor-setup.js copilot --check"
  printf -- '- (L-CP1) Copilot 교훈\n' >> "$KIT/LOCAL.md"
  run node "$KIT/bin/conductor-launch.js" copilot; expect_rc 0 "conductor-launch.js copilot"
  has "Copilot --plugin-dir 포함" "copilot-plugin$" -
  has "Copilot --agent ak:agent-kit 포함" "^ak:agent-kit$" -
  has "Copilot --disable-builtin-mcps 포함" "^--disable-builtin-mcps$" -
  has "Copilot --deny-tool=write(.agents/approvals/**)" '^--deny-tool=write\(\.agents/approvals/\*\*\)$' -
  has "Copilot 에이전트에 LOCAL.md 반영" "L-CP1" "$KIT/copilot-plugin/agents/agent-kit.agent.md"
  mkdir -p "$T/fakepath"
  printf '#!/usr/bin/env bash\necho copilot-fake "$@"\n' > "$T/fakepath/copilot"; chmod +x "$T/fakepath/copilot"
  run bash -c "cd '$PROJ' && PATH='$T/fakepath:$PATH' bash '$KIT/bin/ak' copilot --print"; expect_rc 0 "ak copilot --print"
  has "AK_CONDUCTOR=copilot 설정" 'AK_CONDUCTOR="copilot"' -
  has "Copilot worktree --add-dir 포함" "--add-dir" -
  run env COPILOT_HOME="$CPH_S" node "$KIT/bin/conductor-setup.js" copilot --remove; expect_rc 0 "conductor-setup.js copilot --remove"
  [[ ! -e "$KIT/copilot-plugin" ]] && ok "copilot --remove 로 플러그인 제거" || bad "copilot-plugin 이 남음"
  hasnt "copilot --remove 로 키트 statusLine 제거" "statusline\.js" "$CPH_S/settings.json"
  has "copilot --remove 뒤에도 기존 훅 보존" "echo keep" "$CPH_S/settings.json"

  section "P0/P2 보완 — 비-키트 저장소 worktree 미생성 · mcp.sh 실패 경로 · POSIX 예약 autopilot"
  local nonkit="$T/nonkit-repo"; mkdir -p "$nonkit"; git -C "$nonkit" init -q
  run bash -c "cd '$nonkit' && PATH='$T/fakepath:$PATH' bash '$KIT/bin/ak' claude --print"
  expect_rc 0 "비-키트 git 저장소에서 ak claude --print"
  [[ ! -d "$nonkit.worktrees" ]] && ok "비-키트 저장소에서 빈 .worktrees 폴더를 만들지 않음" || bad "비-키트 저장소에 .worktrees 폴더 생성됨"
  hasnt "비-키트 저장소에서 --add-dir 생략" "--add-dir" -
  local mcpbin="$T/fakemcp"; mkdir -p "$mcpbin"
  printf '#!/usr/bin/env bash\nexit 1\n' > "$mcpbin/claude"; chmod +x "$mcpbin/claude"
  run env PATH="$mcpbin:$PATH" CONTEXT7_API_KEY="my-super-secret-999" bash "$KIT/bin/mcp.sh" setup context7 --engines claude --key
  expect_rc 1 "mcp.sh setup 실패 시 종료코드 1"
  hasnt "mcp.sh 실패 경로에 top-level local 오류 없음" "can only be used in a function" -
  hasnt "mcp.sh 실패 출력에서 API 키 마스킹" "my-super-secret-999" -
  has "mcp.sh 실패 출력에 마스킹 표시" '\*\*\*' -
  bash -n "$KIT/bin/autopilot-run.sh" && bash -n "$KIT/bin/autopilot-task.sh" && ok "autopilot-run.sh·autopilot-task.sh 문법 정상" || bad "POSIX autopilot 스크립트 문법 오류"
  run env -u AK_CRONTAB_FILE bash -c 'crontab(){ return 2; }; source "$1" --backend cron --project "$2" --at 02:15' _ "$KIT/bin/autopilot-task.sh" "$PROJ"
  expect_rc 1 "cron 조회 실패 시 중단"
  local ladir="$T/launchagents" cfile="$T/crontab.txt"
  printf '0 9 * * * echo keep-user-job\n' > "$cfile"
  run env AGENT_KIT_HOME="$KIT" AK_LAUNCHAGENTS_DIR="$ladir" bash "$KIT/bin/autopilot-task.sh" --backend launchd --project "$PROJ" --at 01:30 --duration 4h --weekdays --conductor codex
  expect_rc 0 "autopilot-task.sh launchd 등록"
  run env AGENT_KIT_HOME="$KIT" AK_LAUNCHAGENTS_DIR="$T/no-create" bash "$KIT/bin/autopilot-task.sh" --backend launchd --project "$PROJ" --at 01:30 --dry-run
  [[ ! -d "$T/no-create" ]] && ok "예약 미리보기 부작용 없음" || bad "예약 미리보기 폴더 생성"
  local plist; plist="$(ls "$ladir"/com.agent-kit.autopilot-*.plist 2>/dev/null | head -1)"
  [[ -f "$plist" ]] && ok "launchd plist 생성" || bad "launchd plist 없음"
  has "launchd plist 에 평일 요일(Weekday 5)" "<key>Weekday</key><integer>5</integer>" "$plist"
  has "launchd plist 에 지휘자 codex" "--conductor 'codex'" "$plist"
  run env AGENT_KIT_HOME="$KIT" AK_LAUNCHAGENTS_DIR="$ladir" bash "$KIT/bin/autopilot-task.sh" --backend launchd --list
  has "launchd --list 출력" "com\.agent-kit\.autopilot-" -
  run env AGENT_KIT_HOME="$KIT" AK_LAUNCHAGENTS_DIR="$ladir" bash "$KIT/bin/autopilot-task.sh" --backend launchd --project "$PROJ" --remove
  expect_rc 0 "autopilot-task.sh launchd 해제"
  [[ ! -f "$plist" ]] && ok "launchd plist 삭제됨" || bad "launchd plist 가 남음"
  run env AGENT_KIT_HOME="$KIT" AK_CRONTAB_FILE="$cfile" bash "$KIT/bin/autopilot-task.sh" --backend cron --project "$PROJ" --at 02:15 --duration 3h --daily --conductor agy
  expect_rc 0 "autopilot-task.sh cron 등록"
  has "cron 기존 사용자 줄 보존" "keep-user-job" "$cfile"
  has "cron 예약 줄 등록" "^15 2 \* \* \* .*--conductor 'agy'.*# agent-kit:autopilot-" "$cfile"
  run env AGENT_KIT_HOME="$KIT" AK_CRONTAB_FILE="$cfile" bash "$KIT/bin/autopilot-task.sh" --backend cron --list
  has "cron --list 출력" "# agent-kit:autopilot-" -
  run env AGENT_KIT_HOME="$KIT" AK_CRONTAB_FILE="$cfile" bash "$KIT/bin/autopilot-task.sh" --backend cron --project "$PROJ" --remove
  expect_rc 0 "autopilot-task.sh cron 해제"
  has "cron 해제 뒤에도 사용자 줄 보존" "keep-user-job" "$cfile"
  hasnt "cron 해제 뒤 키트 줄 제거" "# agent-kit:autopilot-" "$cfile"
  local project
  for project in "$T/one/app-api" "$T/one/app" "$T/two/app"; do
    mkdir -p "$project"
    run env AK_CRONTAB_FILE="$cfile" bash "$KIT/bin/autopilot-task.sh" --backend cron --project "$project" --at 02:15
  done
  is "이름과 접두어가 겹치는 예약 분리" "$(grep -cF '# agent-kit:' "$cfile")" 3
  run env AK_CRONTAB_FILE="$cfile" bash "$KIT/bin/autopilot-task.sh" --backend cron --project "$T/one/app" --remove
  is "대상 예약만 해제" "$(grep -cF '# agent-kit:' "$cfile")" 2

  section "예전 전역 설치 정리 (conductor-setup.js legacy)"
  rm -rf "$HOME/.claude" "$HOME/.agents" "$HOME/.codex" "$HOME/.gemini"
  mkdir -p "$HOME/.claude/skills/spec" "$HOME/.claude/skills/mine" "$HOME/.agents/skills/spec" "$HOME/.agents/skills/theirs" "$HOME/.codex" "$HOME/.gemini"
  printf '# 내 규칙\n- 한국어로\n\n# Agent Kit workflow\n@~/.agent-kit/WORKFLOW.md\n@~/.agent-kit/LOCAL.md\n' > "$HOME/.claude/CLAUDE.md"
  printf -- '---\nname: spec\n---\n전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다.\n' > "$HOME/.claude/skills/spec/SKILL.md"
  printf -- '---\nname: mine\n---\n내 스킬\n' > "$HOME/.claude/skills/mine/SKILL.md"
  mkdir -p "$HOME/.claude/skills/approve"; { sed -n '1,4p' "$KIT/skills/approve/SKILL.md"; echo "예전 버전 본문 (키트 경로 없음)"; } > "$HOME/.claude/skills/approve/SKILL.md"
  echo x > "$HOME/.agents/skills/spec/SKILL.md"; echo "agent-kit 1.23.0" > "$HOME/.agents/skills/spec/.agent-kit-skill"; echo x > "$HOME/.agents/skills/theirs/SKILL.md"
  printf '내 Codex 규칙\n\n<!-- agent-kit:start -->\n# Agent Kit\n<!-- agent-kit:end -->\n' > "$HOME/.codex/AGENTS.md"
  printf '<!-- agent-kit:start -->\n# Agent Kit\n<!-- agent-kit:end -->\n' > "$HOME/.gemini/GEMINI.md"
  run node "$KIT/bin/conductor-setup.js" legacy --check; expect_rc 0 "--check 는 알리기만 (종료코드 0)"
  has "남은 것 알림" "예전 방식으로 전역에 남은" -
  [[ -f "$HOME/.gemini/GEMINI.md" ]] && ok "--check 는 아무것도 안 지움" || bad "--check 가 지움"
  mkdir -p "$KIT/state"; : > "$KIT/state/claude-statusline.off"
  run node "$KIT/bin/conductor-setup.js" legacy; expect_rc 0 "legacy 정리"
  [[ -f "$KIT/state/claude-statusline.off" ]] && ok "legacy 단독 실행 시 꺼둔 Claude 상태줄 유지" || bad "legacy 가 꺼둔 상태줄을 다시 켬"
  rm -f "$KIT/state/claude-statusline.off"
  hasnt "CLAUDE.md 의 키트 줄 지움" "agent-kit|Agent Kit" "$HOME/.claude/CLAUDE.md"
  has "CLAUDE.md 의 사용자 내용 보존" "한국어로" "$HOME/.claude/CLAUDE.md"
  [[ ! -e "$HOME/.claude/skills/spec" && ! -e "$HOME/.claude/skills/approve" && -f "$HOME/.claude/skills/mine/SKILL.md" ]] && ok "~/.claude/skills: 키트 스킬만 지움 (경로 없는 approve 도 설명 줄로 알아봄)" || bad "~/.claude/skills 정리" "$(ls "$HOME/.claude/skills")"
  [[ ! -e "$HOME/.agents/skills/spec" && -f "$HOME/.agents/skills/theirs/SKILL.md" ]] && ok "~/.agents/skills: 표시 있는 키트 스킬만 지움" || bad "~/.agents/skills 정리" "$(ls "$HOME/.agents/skills")"
  has "Codex AGENTS.md 사용자 내용 보존" "내 Codex 규칙" "$HOME/.codex/AGENTS.md"
  hasnt "Codex AGENTS.md 키트 블록 지움" "agent-kit:start" "$HOME/.codex/AGENTS.md"
  [[ ! -e "$HOME/.gemini/GEMINI.md" && -f "$HOME/.gemini/GEMINI.md.bak" ]] && ok "키트 블록만 있던 GEMINI.md 는 지우고 .bak 남김" || bad "GEMINI.md 정리" "$(ls -A "$HOME/.gemini")"
  run node "$KIT/bin/conductor-setup.js" legacy --check; has "정리 뒤 --check" "키트 규칙·스킬 없음" -

  section "꼭 지킬 규칙 — 전역에 키트 규칙·스킬을 넣지 않음"
  hasnt "install.ps1 이 ~/.claude/skills 에 복사하지 않음" "Join-Path \\\$Claude 'skills'" "$SRC/install.ps1"
  hasnt "install.ps1 이 CLAUDE.md·AGENTS.md 에 쓰지 않음" "@~/.agent-kit/WORKFLOW.md'|agent-kit:start" "$SRC/install.ps1"
  hasnt "install.sh 가 ~/.claude/skills·CLAUDE.md·AGENTS.md 에 쓰지 않음" 'CLAUDE_DIR/skills|CLAUDE_DIR/CLAUDE.md|CODEX_DIR/AGENTS.md' "$SRC/install.sh"
  has "install.ps1 이 claude·legacy 설정 실행" "Invoke-KitSetup legacy" "$SRC/install.ps1"
}

# ==========================================================================================
g_hooks() {
  section "커밋 훅 — 보호 브랜치"
  fresh_kit; new_project
  git -C "$PROJ" switch -qc impl/001-x
  echo "// 바꿈" >> "$PROJ/tests/a.test.js"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "테스트 수정"; expect_fail "impl/ 에서 테스트 파일 수정 거부"
  has "거부 안내" "테스트 파일을 바꿀 수 없습니다" -
  git -C "$PROJ" reset -q --hard
  echo "새 테스트" > "$PROJ/src/b.spec.ts"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "새 테스트 파일"; expect_fail "impl/ 에서 새 테스트 파일(*.spec.*) 추가도 거부"
  git -C "$PROJ" reset -q --hard; rm -f "$PROJ/src/b.spec.ts"
  echo "변경" >> "$PROJ/specs/001-x/spec.md"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "스펙 수정"; expect_fail "impl/ 에서 스펙 수정 거부"
  has "설계 변경 절차 안내" "DESIGN_CHANGE_NEEDED" -
  git -C "$PROJ" reset -q --hard
  mkdir -p "$PROJ/docs/design"; echo "변경" >> "$PROJ/docs/design/architecture.md"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "설계 수정"; expect_fail "impl/ 에서 설계 문서 수정 거부"
  git -C "$PROJ" reset -q --hard
  echo "# 리뷰" > "$PROJ/specs/001-x/review.md"; echo "# 변경" > "$PROJ/specs/001-x/changes.md"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "리뷰 기록"; expect_rc 0 "review.md·changes.md 는 허용"
  echo "y" >> "$PROJ/src/a.js"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "구현"; expect_rc 0 "구현 코드 커밋 허용"
  claude_approve slash_command approve 001-x
  echo "// 승인된 테스트 변경" >> "$PROJ/tests/a.test.js"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "B등급 테스트 갱신"; expect_rc 0 "impl/<id> 에서 그 id 의 승인 토큰이 있으면 테스트 변경 허용"
  [[ -f "$PROJ/.agents/approvals/001-x" ]] && ok "이때 토큰은 남김 (main 의 상태 변경 커밋에서 소비)" || bad "테스트 변경 커밋이 토큰을 소비함"
  rm -f "$PROJ/.agents/approvals/001-x"
  claude_approve slash_command approve 999-other
  echo "// 다른 기능 토큰" >> "$PROJ/tests/a.test.js"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "다른 토큰"; expect_fail "다른 기능의 토큰으로는 테스트 변경 불가"
  git -C "$PROJ" reset -q --hard; rm -f "$PROJ/.agents/approvals/999-other"

  git -C "$PROJ" switch -q main
  local HWT="$PROJ.worktrees/001-x"
  git -C "$PROJ" worktree add -qb impl/001-wt "$HWT" HEAD >/dev/null 2>&1
  printf 'TEST_GLOBS=""\nDESIGN_GLOBS=""\n' > "$HWT/.agents/project.conf"
  echo "// 우회 시도" >> "$HWT/tests/a.test.js"; git -C "$HWT" add -A
  run git -C "$HWT" commit -qm "worktree conf 변조 우회"; expect_fail "worktree 의 project.conf 를 비워도 메인 설정으로 차단"
  git -C "$PROJ" worktree remove --force "$HWT" >/dev/null 2>&1; git -C "$PROJ" branch -qD impl/001-wt >/dev/null 2>&1
  run git -C "$PROJ" merge -q --no-ff -m "merge" impl/001-x; expect_rc 0 "main 에서는 보호 없음 (머지)"
  git -C "$PROJ" switch -qc quick/typo
  echo "// q" >> "$PROJ/tests/a.test.js"; git -C "$PROJ" add -A
  run git -C "$PROJ" commit -qm "quick 테스트 수정"; expect_fail "quick/ 에서도 테스트 수정 거부"
  git -C "$PROJ" reset -q --hard; git -C "$PROJ" switch -q main
  has "저널 기능 id" "\| 001-x \| 훅 거부" "$PROJ/.agents/journal.md"

  section "품질 바닥 감시 (floor-guard.sh) — 최신 시크릿 패턴 · pipefail 안전성"
  git -C "$PROJ" switch -qc floor-test
  printf 'const g = "ghp_1234567890abcdef1234567890abcdef1234";\n' > "$PROJ/src/leak.js"
  printf 'const a = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz123456";\n' >> "$PROJ/src/leak.js"
  printf 'const s = "xoxb-1234567890-abcdefghijkl";\n' >> "$PROJ/src/leak.js"
  printf 'const ok = "ghp_example_test_1234567890abcdef1234567890";\n' >> "$PROJ/src/leak.js"
  git -C "$PROJ" add -A && git -C "$PROJ" commit -qm "leak test" >/dev/null 2>&1
  run bash -c "cd '$PROJ' && bash '$KIT/bin/floor-guard.sh' --base main --head HEAD"
  expect_rc 1 "floor-guard.sh 신규 시크릿 패턴 탐지 (exit 1)"
  has "GitHub PAT 탐지" "ghp_1234567890" -
  has "Anthropic 키 탐지" "sk-ant-api03" -
  has "Slack 토큰 탐지" "xoxb-1234567890" -
  hasnt "example/test 더미 토큰 오탐 제외" "ghp_example_test" -
  rm -f "$PROJ/src/leak.js"
  printf '{"compilerOptions":{"strict":true}}\n' > "$PROJ/tsconfig.json"
  git -C "$PROJ" switch -q main && git -C "$PROJ" branch -qD floor-test >/dev/null 2>&1
  git -C "$PROJ" add tsconfig.json && git -C "$PROJ" commit -qm "add tsconfig" >/dev/null 2>&1
  git -C "$PROJ" switch -qc floor-bar
  printf '{"compilerOptions":{"strict":false}}\n' > "$PROJ/tsconfig.json"
  git -C "$PROJ" add tsconfig.json && git -C "$PROJ" commit -qm "relax strict" >/dev/null 2>&1
  run bash -c "cd '$PROJ' && bash '$KIT/bin/floor-guard.sh' --base main --head HEAD"
  expect_rc 10 "floor-guard.sh 기준 파일 완화 감지 (pipefail 안전, exit 10)"
  has "기준 파일 변경 표시" "tsconfig\.json" -
  git -C "$PROJ" switch -q main && git -C "$PROJ" branch -qD floor-bar >/dev/null 2>&1
}

# ==========================================================================================
g_upgrade() {
  local UP
  section "업그레이드 — 기준점과 키트 파일 갱신"
  fresh_kit; new_project; UP=(node "$KIT/bin/upgrade-project.js" --project "$PROJ")
  run "${UP[@]}"; expect_rc 10 "기준점 없는 프로젝트는 계획에 할 일이 있음 (10)"
  run "${UP[@]}" --init; expect_rc 0 "--init 기준점 기록"
  is "kit-version = 설치 버전" "$(tr -d '\r\n' < "$PROJ/.agents/kit-version")" "$(tr -d '\r\n' < "$KIT/VERSION")"
  run "${UP[@]}"; expect_rc 0 "기준점 직후 계획은 할 일 없음 (0)"
  git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "기준점" >/dev/null

  # 키트가 새 버전을 냄: 훅에 줄 추가, project.conf 새 키, settings.json 새 규칙, 새 템플릿 파일
  echo "9.9.9" > "$KIT/VERSION"
  { sed -n '1,4p' "$SRC/kit/KIT_CHANGES.md"; printf '## 9.9.9 (2026-12-31)\n- [프로젝트] 시험용 변경\n\n'; sed -n '5,$p' "$SRC/kit/KIT_CHANGES.md"; } > "$KIT/KIT_CHANGES.md"
  echo "# selftest: 새 훅 줄" >> "$KIT/templates/project/.githooks/post-commit"
  printf '\n# 시험용 새 설정\nNEW_SELFTEST_KEY="기본값"\n' >> "$KIT/templates/project/.agents/project.conf"
  node -e 'const f=process.argv[1],fs=require("fs");const s=JSON.parse(fs.readFileSync(f,"utf8"));s.permissions.deny.push("Bash(selftest-danger *)");fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n")' "$KIT/templates/project/.claude/settings.json"
  echo "# 새 템플릿" > "$KIT/templates/project/specs/_template/new.md"
  # 사용자 쪽: project.conf 값 바꿈, settings.json 에 자기 규칙 추가하고 템플릿 규칙 하나를 ask 로 옮김
  sed -i 's/^MAIN_BRANCH="main"/MAIN_BRANCH="main"  # 사용자 주석/' "$PROJ/.agents/project.conf"
  sed -i 's/^SERVICES_WAIT=90/SERVICES_WAIT=30/' "$PROJ/.agents/project.conf"
  node -e 'const f=process.argv[1],fs=require("fs");const s=JSON.parse(fs.readFileSync(f,"utf8"));s.permissions.allow.push("Bash(npm test *)");
    s.permissions.allow=s.permissions.allow.filter(r=>r!=="Bash(git merge *)");s.permissions.ask.push("Bash(git merge *)");fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n")' "$PROJ/.claude/settings.json"
  git -C "$PROJ" commit -qam "사용자 설정" >/dev/null

  run "${UP[@]}"; expect_rc 10 "새 키트 버전이면 계획에 할 일 (10)"
  has "변경 이력 구간 표시" "9.9.9" -
  has "사용자 안 고친 훅은 갱신" "\[갱신\] .githooks/post-commit" -
  has "새 템플릿 파일 추가" "\[추가\] specs/_template/new.md" -
  has "project.conf 는 없는 키만 추가" "\[병합\] .agents/project.conf — 없는 설정 추가: NEW_SELFTEST_KEY" -
  has "settings.json 은 규칙 추가" "\[병합\] .claude/settings.json" -
  has "사용자가 옮긴 규칙은 그대로 두고 알림" "git merge \*\)' 은 템플릿에선 allow, 프로젝트에선 ask" -
  run "${UP[@]}" --json; node -e 'JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))' "$LAST_OUT" && ok "--json 출력이 올바른 JSON" || bad "--json 이 JSON 아님"
  local before_conf; before_conf="$(cat "$PROJ/.agents/project.conf")"
  run "${UP[@]}"; [[ "$(cat "$PROJ/.agents/project.conf")" == "$before_conf" ]] && ok "계획만 볼 때는 아무것도 안 바꿈" || bad "계획 단계에서 파일이 바뀜"

  run "${UP[@]}" --apply; expect_rc 0 "--apply"
  has "훅 갱신 반영" "selftest: 새 훅 줄" "$PROJ/.githooks/post-commit"
  has "새 설정 키 추가" '^NEW_SELFTEST_KEY="기본값"' "$PROJ/.agents/project.conf"
  has "사용자 값 보존 (SERVICES_WAIT=30)" '^SERVICES_WAIT=30' "$PROJ/.agents/project.conf"
  has "사용자 주석 보존" "사용자 주석" "$PROJ/.agents/project.conf"
  has "새 deny 규칙 추가" "selftest-danger" "$PROJ/.claude/settings.json"
  has "사용자 규칙 보존" "npm test" "$PROJ/.claude/settings.json"
  node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(s.permissions.allow.includes("Bash(git merge *)")?1:0)' "$PROJ/.claude/settings.json" \
    && ok "사용자가 ask 로 옮긴 규칙을 allow 에 다시 넣지 않음" || bad "옮긴 규칙이 allow 에 다시 들어감"
  is "kit-version 갱신" "$(tr -d '\r\n' < "$PROJ/.agents/kit-version")" 9.9.9
  [[ -f "$PROJ/specs/_template/new.md" ]] && ok "새 템플릿 파일 생김" || bad "새 템플릿 파일 없음"
  run git -C "$PROJ" add -A; run git -C "$PROJ" commit -qm "업그레이드"; expect_rc 0 "업그레이드 결과 커밋 (훅이 막지 않음)"
  run "${UP[@]}"; expect_rc 0 "적용 뒤 계획은 할 일 없음"

  section "업그레이드 — 사용자가 고친 키트 파일"
  # 사용자: pre-commit 의 위쪽을 고침 / 키트: 아래쪽을 고침 → 자동 병합
  sed -i '0,/^set -u$/s//set -u\n# 사용자: 우리 팀 규칙/' "$PROJ/.githooks/pre-commit"
  git -C "$PROJ" commit -qam "사용자 훅 수정" >/dev/null
  echo "9.9.10" > "$KIT/VERSION"
  sed -i 's/^exit 0$/# 키트: 끝부분 변경\nexit 0/' "$KIT/templates/project/.githooks/pre-commit"
  run "${UP[@]}"; has "겹치지 않는 수정은 자동 병합 계획" "\[병합\] .githooks/pre-commit — 사용자 수정과 키트 수정을 자동으로 합침" -
  run "${UP[@]}" --apply; expect_rc 0 "자동 병합 적용"
  has "사용자 수정 유지" "사용자: 우리 팀 규칙" "$PROJ/.githooks/pre-commit"
  has "키트 수정 반영" "키트: 끝부분 변경" "$PROJ/.githooks/pre-commit"
  bash -n "$PROJ/.githooks/pre-commit" && ok "병합된 훅 문법 정상" || bad "병합된 훅 문법 오류"
  git -C "$PROJ" commit -qam "병합" >/dev/null

  # 같은 줄을 둘 다 고침 → 충돌
  sed -i 's/^# 키트: 끝부분 변경$/# 사용자: 끝부분을 내 식으로/' "$PROJ/.githooks/pre-commit"
  git -C "$PROJ" commit -qam "사용자 같은 줄 수정" >/dev/null
  echo "9.9.11" > "$KIT/VERSION"
  sed -i 's/^# 키트: 끝부분 변경$/# 키트: 끝부분 두 번째 변경/' "$KIT/templates/project/.githooks/pre-commit"
  run "${UP[@]}"; has "같은 곳을 고치면 충돌" "\[충돌\] .githooks/pre-commit" -
  run "${UP[@]}" --apply; expect_rc 10 "충돌이 남으면 10"
  [[ -f "$PROJ/.agents/upgrade/.githooks/pre-commit.new" ]] && ok "새 버전을 .agents/upgrade/ 에 둠" || bad ".new 파일 없음"
  [[ -f "$PROJ/.agents/upgrade/.githooks/pre-commit.merged" ]] && ok "충돌 표시가 든 병합본(.merged)도 둠" || bad ".merged 파일 없음"
  has "사용자 파일은 그대로" "사용자: 끝부분을 내 식으로" "$PROJ/.githooks/pre-commit"
  is "충돌이 남으면 kit-version 그대로" "$(tr -d '\r\n' < "$PROJ/.agents/kit-version")" 9.9.10
  git -C "$PROJ" status --porcelain | grep -q 'agents/upgrade' && bad "충돌 대기 파일이 git 에 보임" || ok "충돌 대기 파일은 git 에 안 보임"
  run "${UP[@]}" --resolved .githooks/pre-commit; expect_rc 0 "--resolved 로 합침 완료 표시"
  is "남은 충돌이 없으면 kit-version 기록" "$(tr -d '\r\n' < "$PROJ/.agents/kit-version")" 9.9.11
  [[ ! -d "$PROJ/.agents/upgrade" ]] && ok "대기 폴더 정리" || bad ".agents/upgrade 가 남음"
  run "${UP[@]}" --resolved no/such/file; expect_rc 2 "템플릿에 없는 경로는 거부"

  section "업그레이드 — 안전 확인"
  echo "9.9.12" > "$KIT/VERSION"; echo "# 또 바뀜" >> "$KIT/templates/project/.githooks/post-commit"
  echo "# 커밋 안 함" >> "$PROJ/.githooks/post-commit"
  run "${UP[@]}" --apply; expect_rc 2 "관리 대상 파일에 커밋 안 된 변경이 있으면 거부"
  git -C "$PROJ" checkout -q -- .githooks/post-commit
  git -C "$PROJ" switch -qc impl/001-x
  run "${UP[@]}" --apply; expect_rc 2 "메인 브랜치가 아니면 거부"
  git -C "$PROJ" switch -q main
  run node "$KIT/bin/upgrade-project.js" --project "$T"; expect_rc 2 "git 저장소가 아니면 거부"
  local plain; plain="$(mktemp -d "$T/plain.XXXX")"; git -C "$plain" init -q
  run node "$KIT/bin/upgrade-project.js" --project "$plain"; expect_rc 2 "키트 프로젝트(.agents)가 아니면 거부"
  run bash "$KIT/bin/upgrade-project.sh" --project "$PROJ"; expect_rc 10 "upgrade-project.sh 래퍼가 같은 결과"

  section "업그레이드 — 기준점 없는 예전 프로젝트"
  fresh_kit; new_project; UP=(node "$KIT/bin/upgrade-project.js" --project "$PROJ")
  echo "# 예전에 손댄 줄" >> "$PROJ/.githooks/post-commit"; git -C "$PROJ" commit -qam "예전 수정" >/dev/null
  echo "# 키트 위쪽 변경" > "$T/head.txt"; { head -1 "$KIT/templates/project/.githooks/post-commit"; cat "$T/head.txt"; tail -n +2 "$KIT/templates/project/.githooks/post-commit"; } > "$T/pc" && cp "$T/pc" "$KIT/templates/project/.githooks/post-commit"
  run "${UP[@]}"; has "기준점 없이 서로 다르면 충돌로 (덮어쓰지 않음)" "\[충돌\] .githooks/post-commit — 기준점 없음" -

  section "업그레이드 — 1.110.0: 기존 안내와 서버 보호 규칙"
  fresh_kit; new_project; UP=(node "$KIT/bin/upgrade-project.js" --project "$PROJ")
  sed -i '4s/AI공방으로 관리/agent-kit 로 관리/;4s/\.aigongbang/.agent-kit/' "$PROJ/AGENTS.md"
  echo "사용자 메모" >> "$PROJ/AGENTS.md"
  sed -i '/\.aigongbang/d' "$PROJ/.claude/settings.json"
  git -C "$PROJ" commit -qam "이전 설치 경로" >/dev/null
  run "${UP[@]}" --apply; expect_rc 0 "브랜드·설치 경로 갱신"
  has "AI공방 안내 갱신" "AI공방으로 관리.*aigongbang/WORKFLOW" "$PROJ/AGENTS.md"
  has "사용자 메모 유지" "사용자 메모" "$PROJ/AGENTS.md"
  has "새 경로 서버 보호" "aigongbang/state/serve" "$PROJ/.claude/settings.json"
  has "이전 경로 서버 보호 유지" "agent-kit/state/serve" "$PROJ/.claude/settings.json"

  section "업그레이드 — 1.24: 승인 훅 조건, AGENTS.md 의 키트 줄"
  fresh_kit; new_project; UP=(node "$KIT/bin/upgrade-project.js" --project "$PROJ")
  run "${UP[@]}" --init; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "기준점" >/dev/null
  # 1.23 프로젝트 흉내: 승인 훅 조건이 "approve", AGENTS.md 에 예전 줄 + 사용자가 더한 줄
  node -e 'const f=process.argv[1],fs=require("fs");const s=JSON.parse(fs.readFileSync(f,"utf8"));s.hooks.UserPromptExpansion[0].matcher="approve";fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n")' "$(winp "$PROJ/.claude/settings.json")"
  sed -i "4s/.*/전역 작업 규칙(스펙 → 테스트 → 구현 → 리뷰 파이프라인)은 \`~\/.agent-kit\/WORKFLOW.md\` 를 따른다./" "$PROJ/AGENTS.md"
  echo "- 사용자: 우리 팀 메모" >> "$PROJ/AGENTS.md"
  git -C "$PROJ" commit -qam "예전 프로젝트" >/dev/null
  run "${UP[@]}"; has "계획: 승인 훅 조건 갱신" "hook UserPromptExpansion 조건: approve → [^ ]*agent-kit:[^ ]*approve" -
  has "계획: AGENTS.md 키트 줄 갱신" "\[병합\] AGENTS.md — 키트가 쓴 줄 갱신" -
  run "${UP[@]}" --apply; expect_rc 0 "--apply"
  node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const g=s.hooks.UserPromptExpansion;process.exit(g.length===1&&g[0].matcher==="^(ak:|agent-kit:)?(approve|push|merge)$"&&g[0].hooks.length===1?0:1)' "$(winp "$PROJ/.claude/settings.json")" \
    && ok "기존 훅의 조건만 바뀜 (훅이 겹치지 않음)" || bad "승인 훅 조건 갱신" "$(cat "$PROJ/.claude/settings.json" | head -60 | tail -15)"
  hasnt "AGENTS.md 예전 줄 사라짐" "^전역 작업 규칙\(스펙" "$PROJ/AGENTS.md"
  has "AGENTS.md 새 줄" "ak claude.*ak codex.*ak agy" "$PROJ/AGENTS.md"
  has "AGENTS.md 사용자 내용 보존" "우리 팀 메모" "$PROJ/AGENTS.md"
  claude_approve slash_command agent-kit:approve 001-x
  [[ -f "$PROJ/.agents/approvals/001-x" ]] && ok "올린 프로젝트에서 agent-kit:approve 토큰 생성" || bad "올린 뒤 토큰이 안 생김"
  run "${UP[@]}"; expect_rc 0 "다시 계획하면 할 일 없음"

  section "업그레이드 — 1.69.7: AGENTS.md 키트 줄에 ak copilot"
  fresh_kit; new_project; UP=(node "$KIT/bin/upgrade-project.js" --project "$PROJ")
  run "${UP[@]}" --init; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "기준점" >/dev/null
  # 1.69.6 프로젝트 흉내: copilot 이 빠진 키트 줄 + 사용자가 더한 줄
  sed -i '4s/AI공방으로 관리/agent-kit 로 관리/;4s/\.aigongbang/.agent-kit/' "$PROJ/AGENTS.md"
  sed -i "4s/\`ak agy\`·\`ak copilot\` 으로 연/\`ak agy\` 로 연/; 4s/\`ak agy\`·\`ak copilot\`)로/\`ak agy\`)로/" "$PROJ/AGENTS.md"
  echo "- 사용자: 우리 팀 메모" >> "$PROJ/AGENTS.md"
  hasnt "흉내: 예전 줄에 copilot 없음" "ak copilot" "$PROJ/AGENTS.md"
  git -C "$PROJ" commit -qam "예전 프로젝트" >/dev/null
  run "${UP[@]}"; has "계획: AGENTS.md 키트 줄 갱신 (copilot)" "\[병합\] AGENTS.md — 키트가 쓴 줄 갱신" -
  run "${UP[@]}" --apply; expect_rc 0 "--apply"
  has "AGENTS.md 키트 줄에 ak copilot" "ak agy.·.ak copilot. 으로 연 세션에만" "$PROJ/AGENTS.md"
  has "AGENTS.md 사용자 내용 보존 (copilot 갱신)" "우리 팀 메모" "$PROJ/AGENTS.md"

  section "업그레이드 — 1.25.1: 서브에이전트 훅을 프로젝트에서 뺌"
  fresh_kit; new_project; UP=(node "$KIT/bin/upgrade-project.js" --project "$PROJ")
  run "${UP[@]}" --init; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "기준점" >/dev/null
  # 1.25.0 프로젝트 흉내: 키트 서브에이전트 훅 + 같은 묶음에 사용자 훅, 사용자가 바꾼 명령의 훅
  node -e 'const f=process.argv[1],fs=require("fs");const s=JSON.parse(fs.readFileSync(f,"utf8"));const k={type:"command",command:"node ~/.agent-kit/bin/subagent-hook.js",timeout:10};
    s.hooks.SubagentStart=[{hooks:[k,{type:"command",command:"echo my-start"}]}];s.hooks.SubagentStop=[{hooks:[k]}];
    s.hooks.Stop=[{hooks:[{type:"command",command:"node ~/.agent-kit/bin/subagent-hook.js --mine"}]}];fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n")' "$(winp "$PROJ/.claude/settings.json")"
  git -C "$PROJ" commit -qam "예전 프로젝트" >/dev/null
  run "${UP[@]}"; has "계획: 서브에이전트 훅 지움" "hook SubagentStart 지움: node ~/.agent-kit/bin/subagent-hook.js" -
  run "${UP[@]}" --apply; expect_rc 0 "--apply"
  node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).hooks;const m=[];
    if(JSON.stringify(s).includes("\"node ~/.agent-kit/bin/subagent-hook.js\"")) m.push("키트 훅이 남음");
    if(s.SubagentStop) m.push("빈 SubagentStop 이 남음");
    if(!(s.SubagentStart&&s.SubagentStart[0].hooks.length===1&&s.SubagentStart[0].hooks[0].command==="echo my-start")) m.push("같은 묶음의 사용자 훅이 사라짐");
    if(!(s.Stop&&s.Stop[0].hooks[0].command.endsWith("--mine"))) m.push("사용자가 바꾼 훅이 사라짐");
    if(!s.UserPromptExpansion) m.push("승인 훅이 사라짐");
    if(m.length){console.log(m.join("\n"));process.exit(1)}' "$(winp "$PROJ/.claude/settings.json")" > "$LAST_OUT" 2>&1 \
    && ok "키트 서브에이전트 훅만 지움 (사용자 훅·바꾼 훅·승인 훅은 그대로)" || bad "서브에이전트 훅 지우기" "$(cat "$LAST_OUT")"
  run "${UP[@]}"; expect_rc 0 "다시 계획하면 할 일 없음"

  section "서브에이전트 훅 — 두 번 불려도 한 번만"
  mkdir -p "$PROJ/sub"
  local hin; hin="{\"hook_event_name\":\"SubagentStart\",\"agent_id\":\"dup1\",\"agent_type\":\"implementer\",\"cwd\":\"$(winp "$PROJ/sub")\"}"
  local SD="$PROJ/.agents/runs/subagents"
  node "$KIT/bin/subagent-hook.js" <<<"$hin"; rc1=$?
  node -e 'const f=process.argv[1],fs=require("fs");const m=JSON.parse(fs.readFileSync(f,"utf8"));m.start=1;fs.writeFileSync(f,JSON.stringify(m))' "$(winp "$SD/dup1.json")"
  node "$KIT/bin/subagent-hook.js" <<<"$hin"; rc2=$?
  is "두 번 다 종료코드 0" "$rc1 $rc2" "0 0"
  has "두 번째 SubagentStart 는 기록을 다시 쓰지 않음" '"start":1[,}]' "$SD/dup1.json"
  node "$KIT/bin/subagent-hook.js" <<<"${hin/SubagentStart/SubagentStop}"
  has "SubagentStop 은 그대로 끝 표시" '"status": ?"done"' "$SD/dup1.json"
}

# ==========================================================================================
g_herdr() {
  section "Herdr 칸 실행"
  fresh_kit; new_project
  conf USE_HERDR auto
  mkdir -p "$FAKE_HERDR_DIR"; echo "w1:p1" > "$FAKE_HERDR_DIR/panes"
  dl implementer HERDR_ENV=1 HERDR_PANE_ID=w1:p1; expect_rc 0 "Herdr 칸에서 agy 실행 → 결과 수신"
  is "결과" "$(head -1 "$OUTF" 2>/dev/null)" FAKE-AGY-RESULT
  has "지휘자 칸 옆으로 나눔" "herdr pane split w1:p1 --direction right" "$FAKE_LOG"
  has "새 칸에서 실행" "herdr pane run w1:p2" "$FAKE_LOG"
  has "어디서 보는지 안내" "실행 중 — 지휘자 옆 칸" -
  has "칸 화면 기록(.screen)" "FAKE-AGY-RESULT" "$OUTF.screen"
  has "칸 실행 명령도 agy 자체 업데이트 점검을 끔" "AGY_CLI_DISABLE_AUTO_UPDATE=true " "$OUTF.run.sh"
  [[ ! -f "$OUTF.pane" ]] && ok "끝난 칸 표시 파일 정리" || bad ".pane 파일이 남음"
  dl test-writer HERDR_ENV=1 HERDR_PANE_ID=w1:p1; expect_rc 0 "Herdr 칸에서 codex 실행"
  is "codex 결과" "$(head -1 "$OUTF" 2>/dev/null)" FAKE-CODEX-RESULT
  dl implementer HERDR_ENV=1 HERDR_PANE_ID=w1:p1 FAKE_AGY=fail; expect_rc 1 "칸 안의 실패 종료코드가 전달됨"

  section "Herdr — 바뀐 패널 id (herdr_fix_pane)"
  echo "w1:p1" > "$FAKE_HERDR_DIR/panes"
  dl implementer HERDR_ENV=1 HERDR_PANE_ID=w9:p1; expect_rc 0 "사라진 패널 id 로도 실행"
  has "같은 칸 번호의 패널로 맞춤" "w9:p1 → w1:p1" -
  has "맞춘 패널 옆으로 나눔" "herdr pane split w1:p1" "$FAKE_LOG"
  printf 'w1:p1\nw2:p1\n' > "$FAKE_HERDR_DIR/panes"
  dl implementer HERDR_ENV=1 HERDR_PANE_ID=w9:p1; expect_rc 0 "맞출 패널을 못 정하면 백그라운드로 실행"
  has "백그라운드 안내" "백그라운드로 실행" -
  hasnt "칸을 열지 않음" "pane split" "$FAKE_LOG"
  dl implementer HERDR_ENV=1 HERDR_PANE_ID=w1:p1 AK_NO_HERDR=1; expect_rc 0 "AK_NO_HERDR=1 이면 칸 없이"
  hasnt "AK_NO_HERDR 일 때 herdr 호출 없음" "pane run" "$FAKE_LOG"

  section "ak serve 작업자 세션 (Herdr 대신)"
  # 가짜 serve-worker.js: 서버처럼 runner 를 새 프로세스로 띄우고(AK_SERVE_WORKER=1) 세션 id 를 낸다
  cat > "$KIT/bin/serve-worker.js" <<'JS'
const fs = require('fs'), cp = require('child_process');
const a = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_LOG, 'serve-worker ' + a.join(' ') + ' spawn=' + (process.env.AK_SERVE_SPAWN || '') + '\n');
if (a[0] === 'status') { process.stdout.write(process.env.FAKE_SERVE === 'vanish' ? '{"status":"exited","exitCode":1}\n' : '{"status":"running"}\n'); process.exit(0); }
if (process.env.FAKE_SERVE === 'fail') { console.error('작업자를 띄우지 못했습니다: 테스트'); process.exit(99); }
if (process.env.FAKE_SERVE !== 'vanish') {
  const runner = a[a.indexOf('--runner') + 1];
  const env = { ...process.env, AK_SERVE_WORKER: '1' }; for (const v of ['AK_SERVE_SPAWN', 'HERDR_ENV', 'HERDR_PANE_ID']) delete env[v];
  cp.spawn(require('./gitbash')(), [runner], { detached: true, stdio: 'ignore', windowsHide: true, env }).unref();
}
console.log('0123456789ab');
JS
  dl implementer AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa HERDR_ENV=1 HERDR_PANE_ID=w1:p1; expect_rc 0 "serve 지휘자 세션이면 작업자 세션으로 실행 → 결과 수신"
  is "결과" "$(head -1 "$OUTF" 2>/dev/null)" FAKE-AGY-RESULT
  has "serve-worker 로 띄움 (runner·작업 폴더·엔진·제목)" "serve-worker start --runner .*001-x-implementer.out.md.run.sh --cwd .* --engine agy --title 001-x · .* · agy" "$FAKE_LOG"
  hasnt "Herdr 안이어도 serve 가 먼저 (Herdr 는 안 부름)" "herdr pane" "$FAKE_LOG"
  has "어디서 보는지 안내 (목록·agb attach)" "AI공방 작업자 세션 0123456789ab.*agb attach 0123456789ab" -
  has "칸 화면 기록(.screen)" "FAKE-AGY-RESULT" "$OUTF.screen"
  has "runner: serve 작업자면 닫기 전 기다리지 않음" 'AK_SERVE_WORKER:-' "$OUTF.run.sh"
  [[ ! -f "$OUTF.pane" ]] && ok "끝난 작업자 표시 파일 정리" || bad ".pane 파일이 남음"
  dl implementer AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa FAKE_AGY=fail; expect_rc 1 "작업자 세션의 실패 종료코드가 전달됨"
  dl implementer AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa FAKE_SERVE=fail; expect_rc 0 "작업자 세션을 못 열면 백그라운드로 실행"
  is "백그라운드 결과" "$(head -1 "$OUTF" 2>/dev/null)" FAKE-AGY-RESULT
  has "백그라운드로 바꾼 이유를 기록" "작업자 세션을 열지 못해 백그라운드로 실행" "$OUTF.log"
  dl implementer AK_SERVE_SPAWN=cap-cap-cap-cap-cap-cap-cap AK_SERVE_SESSION=aaaaaaaaaaaa USE_SERVE=off; expect_rc 0 "USE_SERVE=off 면 작업자 세션 없이"
  hasnt "USE_SERVE=off 일 때 serve-worker 호출 없음" "serve-worker" "$FAKE_LOG"
  dl implementer AK_SERVE_SESSION=aaaaaaaaaaaa; expect_rc 0 "열쇠가 없으면 (작업자 안 등) 작업자 세션 없이"
  hasnt "열쇠 없을 때 serve-worker 호출 없음" "serve-worker" "$FAKE_LOG"
}

# ==========================================================================================
g_github() {
  section "GitHub 연동 — 모드"
  fresh_kit; new_project
  cd "$PROJ" || return
  local GH=(bash "$KIT/bin/github.sh") O="$T/origin-$RANDOM.git" M="$T/mate-$RANDOM" EXT="$PROJ/.agents/runs/external-changes.md"
  mate() { git -C "$M" "$@" >/dev/null 2>&1; }
  mate_commit() {   # $1 메시지, 나머지: 경로=내용
    local msg="$1"; shift; local kv
    for kv in "$@"; do mkdir -p "$(dirname "$M/${kv%%=*}")"; echo "${kv#*=}" > "$M/${kv%%=*}"; done
    mate add -A; mate commit -qm "$msg"
  }
  run "${GH[@]}" sync; expect_rc 0 "꺼져 있으면(off) sync 종료코드 0"
  has "off 이면 아무것도 안 함" "^AK_SYNC=off" -
  run "${GH[@]}" mode solo; expect_rc 3 "원격이 없으면 solo 로 못 바꿈"
  git init -q --bare "$O"; git -C "$PROJ" remote add origin "$O"; git -C "$PROJ" push -q origin main 2>/dev/null
  run "${GH[@]}" mode bogus; expect_rc 2 "모르는 모드는 거부"
  run "${GH[@]}" mode solo; expect_rc 0 "solo 로 바꿈"
  has "project.conf 에 저장" '^GITHUB_FLOW="solo"' "$PROJ/.agents/project.conf"
  has "GitHub 가 아닌 원격 경고" "GitHub 가 아닙니다" -
  git -C "$PROJ" commit -qam "chore: GitHub 연동 모드 solo" >/dev/null 2>&1; git -C "$PROJ" push -q origin main 2>/dev/null
  run "${GH[@]}" mode; is "모드 보기" "$(tr -d '\r\n' < "$LAST_OUT")" "solo"

  section "GitHub 연동 — 작업 전 동기화"
  run "${GH[@]}" sync; expect_rc 0 "첫 동기화"
  has "최신" "^AK_SYNC=uptodate" -; has "첫 동기화는 설계 확인 기준점만 기록" "^AK_DESIGN=baseline" -
  git clone -q "$O" "$M" 2>/dev/null; mate config user.email mate@example.invalid; mate config user.name mate
  mate_commit "동료: 결제 모듈 추가" "src/pay.js=pay"
  mate_commit "feat: 스펙과 함께 (키트)" "specs/002-y/spec.md=s" "src/y.js=y"
  mate_commit "merge(003-z): 검색 (키트)" "src/z.js=z"
  printf 'w\n' > "$M/src/w.js"; mate add -A; mate commit -qm "chore: 문구 (키트)" -m "Agent-Kit: quick"
  mate_commit "docs: 매뉴얼만" "docs/manual/a.md=m" "README.md=r"
  mate push -q origin main
  run "${GH[@]}" sync; expect_rc 0 "원격 새 커밋 동기화"
  has "fast-forward 로 반영" "^AK_SYNC=ff" -
  is "로컬 main = 원격 main" "$(git -C "$PROJ" rev-parse main)" "$(git -C "$PROJ" rev-parse origin/main)"
  has "키트 밖 코드 변경 → 설계 확인 필요" "^AK_DESIGN=check" -
  has "목록에 동료 커밋" "동료: 결제 모듈 추가" "$EXT"
  hasnt "키트 커밋(스펙 동반·merge(id)·Agent-Kit 꼬리말)·문서만 바뀐 커밋은 빠짐" "\\(키트\\)|매뉴얼만" "$EXT"
  run "${GH[@]}" sync; has "확인 전에는 다시 나옴" "^AK_DESIGN=check" -
  run "${GH[@]}" design-check --ack; expect_rc 0 "설계 확인 --ack"
  run "${GH[@]}" sync; has "--ack 뒤에는 없음" "^AK_DESIGN=none" -

  echo l > "$PROJ/src/local.js"; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "내 로컬 작업" >/dev/null 2>&1
  run "${GH[@]}" sync; has "로컬에만 커밋 → ahead" "^AK_SYNC=ahead" -
  mate pull -q; mate_commit "동료: 두 번째" "src/two.js=2"; mate push -q origin main
  local before; before="$(git -C "$PROJ" rev-parse main)"
  run "${GH[@]}" sync; expect_rc 0 "갈라져도 종료코드 0 (작업을 막지 않음)"
  has "갈라짐 알림" "^AK_SYNC=diverged" -
  is "갈라지면 로컬 main 을 건드리지 않음" "$(git -C "$PROJ" rev-parse main)" "$before"
  has "갈라져도 원격의 키트 밖 변경은 확인" "동료: 두 번째" "$EXT"
  hasnt "내 로컬 커밋은 키트 밖 변경으로 안 셈" "내 로컬 작업" "$EXT"
  run "${GH[@]}" design-check --ack
  git -C "$PROJ" reset -q --hard origin/main; echo p > "$PROJ/src/mine.js"; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "내가 올린 것" >/dev/null 2>&1
  git -C "$PROJ" push -q origin main 2>/dev/null; mate pull -q
  run "${GH[@]}" sync; has "내가 push 한 커밋(같은 이메일)은 설계 확인에서 빠짐" "^AK_DESIGN=none" -

  git -C "$PROJ" reset -q --hard origin/main; git -C "$PROJ" switch -q -c side
  mate_commit "동료: 세 번째" "src/three.js=3"; mate push -q origin main
  run "${GH[@]}" sync; has "main 이 체크아웃돼 있지 않으면 브랜치만 앞으로" "^AK_SYNC=ff" -
  is "main = 원격 main" "$(git -C "$PROJ" rev-parse main)" "$(git -C "$PROJ" rev-parse origin/main)"
  git -C "$PROJ" switch -q main
  git -C "$PROJ" remote set-url origin "$T/없는-원격.git"
  run "${GH[@]}" sync; expect_rc 0 "원격에 못 닿아도 종료코드 0"
  has "못 닿으면 offline" "^AK_SYNC=offline" -
  has "저널에 기록" "github \| 동기화 실패" "$PROJ/.agents/journal.md"

  section "GitHub 연동 — ak codex 네트워크"
  cp -R "$SRC/skills" "$KIT/skills" 2>/dev/null; export CODEX_HOME="$T/codexhome-gh"; mkdir -p "$CODEX_HOME"
  node "$KIT/bin/conductor-setup.js" codex >/dev/null 2>&1
  run bash "$KIT/bin/ak" codex --print
  has "GitHub 연동이 켜진 프로젝트는 Codex 지휘 세션에 네트워크" "network_access=true" -

  section "GitHub 연동 — /push·/merge 토큰"
  # 가짜 gh: PR 상태는 $FAKE_DIR/gh-pr-*, 머지는 원격(bare)에서 실제로 git 으로 한다. CI 결과: FAKE_GH_CHECKS=pass|fail|pending|none
  local GHB="$T/fakegh"; mkdir -p "$GHB"
  cat > "$GHB/gh" <<'EOF'
#!/usr/bin/env bash
echo "gh $*" >> "$FAKE_LOG"
st="$FAKE_DIR/gh-pr"
case "$1 $2" in
  "auth status") [[ "${FAKE_GH:-ok}" == nologin ]] && exit 1; exit 0;;
  "pr create") br=""; while (( $# )); do [[ "$1" == --head ]] && br="$2"; shift; done
    num=$(( $(cat "$st-seq" 2>/dev/null || echo 6) + 1 )); echo "$num" > "$st-seq"
    echo OPEN > "$st-$num-state"; echo "$br" > "$st-$num-branch"; echo OPEN > "$st-state"; echo "$br" > "$st-branch"
    echo "https://github.com/me/proj/pull/$num";;
  "pr view") pnum="$3"; case "$*" in *headRefOid*) git rev-parse HEAD;; *mergeable*) echo "${FAKE_GH_MERGEABLE:-MERGEABLE}";; *state*) cat "$st-$pnum-state" 2>/dev/null || cat "$st-state" 2>/dev/null || echo OPEN;; *) echo "{\"number\":${pnum:-7}}";; esac;;
  "pr checks") case "${FAKE_GH_CHECKS:-pass}" in pass) echo "test	pass	1m"; exit 0;; pending) echo "test	pending"; exit 8;;
                 none) echo "no checks reported on the 'x' branch" >&2; exit 1;; *) echo "test	fail	1m"; exit 1;; esac;;
  "pr merge") [[ "$*" == *--match-head-commit* ]] || exit 1; pnum="$3"; br="$(cat "$st-$pnum-branch" 2>/dev/null || cat "$st-branch")"; w="$FAKE_DIR/gh-merge-$RANDOM"
    git clone -q "$FAKE_GH_ORIGIN" "$w" && git -C "$w" fetch -q origin "$br" \
      && case "$*" in *--squash*) git -C "$w" merge -q --squash FETCH_HEAD >/dev/null && git -C "$w" commit -qm "squash PR #$pnum";;
                      *) git -C "$w" merge -q --no-ff -m "Merge pull request #$pnum" FETCH_HEAD;; esac \
      && git -C "$w" push -q origin main || exit 1
    echo MERGED > "$st-$pnum-state"; echo MERGED > "$st-state";;
  "api repos/"*) if [[ "${FAKE_GH_LINEAR:-0}" == 1 ]]; then
      case "$*" in *--jq*) echo "true";; *) echo '{"required_linear_history":{"enabled":true}}';; esac
    else
      case "$*" in *--jq*) echo "false";; *) echo '{"required_linear_history":{"enabled":false}}';; esac
    fi;;
  "run list"|"run view") ;;
  *) echo '{}';;
esac
EOF
  chmod +x "$GHB/gh"
  local OLDPATH="$PATH"; export PATH="$GHB:$PATH" FAKE_GH_ORIGIN="$O"
  cd "$PROJ" || return
  git -C "$PROJ" remote set-url origin "https://github.com/me/proj.git"
  git -C "$PROJ" config "url.$O.insteadOf" "https://github.com/me/proj.git"
  git -C "$PROJ" fetch -q origin; git -C "$PROJ" reset -q --hard origin/main
  local PT="$PROJ/.agents/approvals/push/main" MT="$PROJ/.agents/approvals/merge/main"
  claude_approve slash_command push ""
  [[ -f "$PT" ]] && ok "/push 입력으로 push 토큰 생성 (대상 main)" || bad "/push 토큰이 안 생김"
  has "토큰에 cmd=push" "^cmd=push" "$PT"
  claude_approve slash_command agent-kit:merge "squash"
  [[ -f "$MT" ]] && ok "/merge squash 도 merge/main 토큰 (낱말은 옵션)" || bad "/merge squash 토큰이 merge/main 이 아님"
  [[ ! -e "$PROJ/.agents/approvals/merge/squash" ]] && ok "옵션 낱말로 다른 토큰 파일을 만들지 않음" || bad "merge/squash 파일이 생김"
  rm -f "$PT" "$MT"
  local CXT="$CODEX_HOME/sessions/codex-push.jsonl"; mkdir -p "$(dirname "$CXT")"
  codex_line user '$push' "$(iso_now)" > "$CXT"; codex_approve '$push' "$CXT"
  has "Codex \$push 토큰 (engine=codex, cmd=push)" "^cmd=push" "$PT"
  run bash "$KIT/bin/github.sh" token push; expect_rc 0 "세션 기록에 사용자가 입력한 \$push 가 있으면 토큰 인정"
  codex_line user '$approve main' "$(iso_now)" > "$CXT"
  run bash "$KIT/bin/github.sh" token push; expect_rc 1 "세션 기록에 \$push 가 없으면 (다른 명령만 있으면) 토큰 거부"
  codex_line assistant '$push' "$(iso_now)" > "$CXT"
  run bash "$KIT/bin/github.sh" token push; expect_rc 1 "에이전트가 쓴 \$push 는 인정 안 함"
  rm -f "$PT"
  # state.sh 가 빈 push/ 디렉터리를 미사용 토큰으로 오출력하지 않는지 확인
  run bash "$KIT/bin/state.sh"; hasnt "state.sh 가 빈 approvals/push 폴더를 토큰으로 표시 안 함" '승인 토큰: push' -
  run bash "$KIT/bin/github.sh" token merge; expect_rc 1 "토큰이 없으면 1"
  claude_approve slash_command merge ""; touch -d '-40 minutes' "$MT"
  run bash "$KIT/bin/github.sh" token merge; expect_rc 1 "30분 지난 토큰은 무효"
  rm -f "$MT"
  local CPH="$T/copilothome-gh"; mkdir -p "$CPH/session-state/s-gh"
  printf '{"type":"user.message","timestamp":"%s","data":{"content":"/ak:push"}}\n' "$(iso_now)" > "$CPH/session-state/s-gh/events.jsonl"
  printf '{"sessionId":"s-gh","cwd":"%s","prompt":"/ak:push"}\n' "$(winp "$PROJ" | sed 's/\\/\\\\/g')" | COPILOT_HOME="$CPH" node "$KIT/bin/copilot-approve-hook.js"
  has "Copilot /ak:push 토큰 (engine=copilot, cmd=push)" "^engine=copilot$" "$PT"
  run env COPILOT_HOME="$CPH" AK_CONDUCTOR=copilot bash "$KIT/bin/github.sh" token push; expect_rc 0 "Copilot 세션 기록에 /ak:push 가 있으면 토큰 인정"
  rm -f "$PT"

  section "GitHub 연동 — pre-push 훅"
  echo a > "$PROJ/src/pp.js"; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "feat: pp" >/dev/null 2>&1
  run git -C "$PROJ" push origin main:refs/heads/push/hand; expect_rc 0 "사람의 터미널 push 는 훅이 막지 않음"
  git -C "$PROJ" push -q origin :refs/heads/push/hand 2>/dev/null
  run env CLAUDECODE=1 git -C "$PROJ" push origin main:refs/heads/push/t1; expect_fail "에이전트 셸에서 토큰 없이 push 거부"
  has "거부 안내에 /ak:push" "/ak:push" -
  claude_approve slash_command push ""
  run env CLAUDECODE=1 git -C "$PROJ" push origin main; expect_fail "토큰이 있어도 main 직접 push 거부"
  has "push/ 브랜치만 안내" "push/' 브랜치에만" -
  run env AK_CONDUCTOR=codex git -C "$PROJ" push origin main:refs/heads/push/t1; expect_fail "Codex 셸에서 engine=codex 없는 push 토큰 거부"
  run env CLAUDECODE=1 git -C "$PROJ" push origin main:refs/heads/push/t1; expect_rc 0 "토큰이 있으면 push/ 브랜치로 push"
  [[ ! -f "$PT" ]] && ok "push 토큰은 한 번 쓰면 지워짐" || bad "push 토큰이 남음"
  claude_approve slash_command push ""
  run env CLAUDECODE=1 git -C "$PROJ" push origin :refs/heads/push/t1; expect_fail "원격 브랜치 삭제 거부"
  git -C "$PROJ" branch -q other origin/main~0 2>/dev/null; git -C "$PROJ" switch -q other 2>/dev/null
  git -C "$PROJ" reset -q --hard HEAD~1; echo b > "$PROJ/src/other.js"; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm other >/dev/null 2>&1
  run env CLAUDECODE=1 git -C "$PROJ" push --force origin other:refs/heads/push/t1; expect_fail "강제 push(원격 기록 덮어쓰기) 거부"
  has "강제 push 안내" "강제 push" -
  git -C "$PROJ" switch -q main; git -C "$PROJ" branch -q -D other
  git -C "$PROJ" push -q origin :refs/heads/push/t1 2>/dev/null; rm -f "$PT"

  section "GitHub 연동 — /push 흐름 (solo)"
  local BODY="$PROJ/.agents/runs/github/pr-body.md"; mkdir -p "$(dirname "$BODY")"; printf '## 무엇이 바뀌나\n- 시험\n' > "$BODY"
  run bash "$KIT/bin/github.sh" plan; expect_rc 0 "plan"
  has "올릴 것이 있음" "^AK_PLAN=ready" -
  has "plan.md 에 커밋 목록" "feat: pp" "$PROJ/.agents/runs/github/plan.md"
  run bash "$KIT/bin/github.sh" push --title "시험" --body "$BODY"; expect_rc 9 "토큰 없이 ak github push 거부 (9)"
  claude_approve slash_command push ""
  echo dirty >> "$PROJ/src/a.js"
  run bash "$KIT/bin/github.sh" push --title "시험" --body "$BODY"; expect_rc 5 "커밋 안 된 변경이 있으면 멈춤 (5)"
  git -C "$PROJ" checkout -q -- src/a.js
  # 동료가 원격 main 에 커밋 → push 전에 merge 로 합침
  mate pull -q; mate_commit "동료: 네 번째" "src/four.js=4"; mate push -q origin main
  : > "$FAKE_LOG"
  run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push --title "시험" --body "$BODY"; expect_rc 0 "push: 합치고 올려 PR 만들기"
  has "원격 새 커밋을 합침" "합쳤습니다" -
  has "PR 번호" "^AK_PR=7" -
  has "push/ 브랜치로 PR" "gh pr create --base main --head push/" "$FAKE_LOG"
  [[ ! -f "$PT" ]] && ok "push 뒤 토큰 지워짐" || bad "push 뒤 토큰이 남음"
  git -C "$PROJ" merge-base --is-ancestor origin/main main && ok "합친 로컬 main 에 원격 커밋 포함" || bad "로컬 main 에 원격 커밋이 없음"
  run bash "$KIT/bin/github.sh" status; has "status 에 열린 키트 PR" "열린 키트 PR: #7" -
  echo c > "$PROJ/src/more.js"; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "feat: more" >/dev/null 2>&1
  claude_approve slash_command push ""; : > "$FAKE_LOG"
  run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push; expect_rc 0 "열린 PR 이 있으면 같은 브랜치에 더함"
  hasnt "새 PR 을 만들지 않음" "pr create" "$FAKE_LOG"
  has "이어서 올림 안내" "이어서 올렸습니다" -
  mate pull -q; mate_commit "동료: 충돌" "src/a.js=mate"; mate push -q origin main
  echo mine > "$PROJ/src/a.js"; git -C "$PROJ" commit -qam "내 수정" >/dev/null 2>&1
  claude_approve slash_command push ""; local head; head="$(git -C "$PROJ" rev-parse main)"
  run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push; expect_rc 6 "원격과 충돌하면 멈춤 (6)"
  is "충돌이면 합치기를 취소하고 main 그대로" "$(git -C "$PROJ" rev-parse main)" "$head"
  [[ -z "$(git -C "$PROJ" status --porcelain --untracked-files=no)" ]] && ok "충돌 뒤 작업 트리 깨끗" || bad "충돌 뒤 작업 트리가 더러움"
  git -C "$PROJ" reset -q --hard HEAD~1; rm -f "$PT"
  # 원격을 받아 둔 상태로 맞춤 (다음 시험용)
  git -C "$PROJ" merge -q --no-edit origin/main >/dev/null 2>&1

  section "GitHub 연동 — /merge 흐름 (solo)"
  claude_approve slash_command push ""; run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push; expect_rc 0 "머지 전 마지막 push"
  run bash "$KIT/bin/github.sh" merge; expect_rc 9 "토큰 없이 merge 거부 (9)"
  claude_approve slash_command merge ""
  run env FAKE_GH_CHECKS=fail bash "$KIT/bin/github.sh" merge; expect_rc 10 "CI 실패면 머지 안 함 (10)"
  [[ -f "$MT" ]] && ok "머지를 안 했으면 토큰은 남음" || bad "머지 안 했는데 토큰이 지워짐"
  run env FAKE_GH_CHECKS=pending bash "$KIT/bin/github.sh" merge; expect_rc 10 "CI 진행 중이면 머지 안 함"
  run env FAKE_GH_MERGEABLE=CONFLICTING bash "$KIT/bin/github.sh" merge; expect_rc 10 "충돌하는 PR 은 머지 안 함"
  run env FAKE_GH_CHECKS=fail bash "$KIT/bin/github.sh" ci; has "CI 실패 분석 자료" "^AK_CI=fail" -
  has "ci.md 에 검사 목록" "test	fail" "$PROJ/.agents/runs/github/ci.md"
  run bash "$KIT/bin/github.sh" merge; expect_rc 0 "CI 통과 + 토큰이면 머지"
  has "머지 완료" "^AK_MERGE=done" -
  [[ ! -f "$MT" ]] && ok "merge 토큰은 한 번 쓰면 지워짐" || bad "merge 토큰이 남음"
  is "머지 뒤 로컬 main = 원격 main (fast-forward)" "$(git -C "$PROJ" rev-parse main)" "$(git -C "$PROJ" rev-parse origin/main)"
  run bash "$KIT/bin/github.sh" status; hasnt "머지 뒤 열린 PR 기록 없음" "열린 키트 PR" -
  # squash 머지: 커밋은 달라도 내용이 같으면 로컬 main 을 원격에 맞춤
  echo s > "$PROJ/src/sq.js"; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "feat: sq" >/dev/null 2>&1
  claude_approve slash_command push ""; run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push --title "sq" --body "$BODY"; expect_rc 0 "squash 시험용 push"
  claude_approve slash_command merge "squash"
  run bash "$KIT/bin/github.sh" merge --method squash; expect_rc 0 "squash 머지"
  is "squash 뒤에도 로컬 main = 원격 main" "$(git -C "$PROJ" rev-parse main)" "$(git -C "$PROJ" rev-parse origin/main)"
  run bash "$KIT/bin/github.sh" plan; has "squash 뒤 올릴 것 없음" "^AK_PLAN=nothing" -

  section "GitHub 연동 — gh 없이 /push (solo): 브랜치만 올리고 PR·머지는 웹에서"
  echo w > "$PROJ/src/web.js"; git -C "$PROJ" add -A; git -C "$PROJ" commit -qm "feat: web" >/dev/null 2>&1
  claude_approve slash_command push ""; : > "$FAKE_LOG"
  run env CLAUDECODE=1 AK_GH_BIN=none bash "$KIT/bin/github.sh" push --title "웹 PR 시험" --body "$BODY"; expect_rc 0 "gh 없이 push"
  has "gh 없이 브랜치만 올린다는 안내" "PR 은 GitHub 웹에서" -
  has "gh 없으면 AK_PR=web" "^AK_PR=web" -
  has "웹에서 PR 만들 주소(제목 포함)" '^AK_PR_URL=https://github.com/me/proj/compare/main\.\.\.push/[^?]+\?expand=1&title=%EC%9B%B9%20PR' -
  hasnt "gh 를 전혀 부르지 않음" "^gh " "$FAKE_LOG"
  local WB; WB="$(sed -n 's#^AK_PR_URL=.*/compare/main\.\.\.\([^?]*\)?.*#\1#p' "$LAST_OUT")"
  git -C "$O" rev-parse -q --verify "refs/heads/$WB" >/dev/null && ok "원격에 브랜치가 올라감 ($WB)" || bad "원격에 $WB 없음"
  [[ ! -f "$PT" ]] && ok "gh 없어도 push 토큰은 한 번 쓰고 지움" || bad "gh 없는 push 뒤 토큰이 남음"
  run env AK_GH_BIN=none bash "$KIT/bin/github.sh" status
  has "status 에 웹 PR 브랜치" "올린 브랜치: $WB \(PR 은 웹에서\)" -
  has "status 의 gh 없음 안내" "^gh: 없음 — /ak:push 는 브랜치만" -
  echo w2 >> "$PROJ/src/web.js"; git -C "$PROJ" commit -qam "feat: web 2" >/dev/null 2>&1
  run env AK_GH_BIN=none bash "$KIT/bin/github.sh" plan; has "plan: 웹 PR 브랜치에 이어서" "웹에서 만든 PR 의 브랜치 $WB 에 이어서" -
  claude_approve slash_command push ""
  run env CLAUDECODE=1 AK_GH_BIN=none bash "$KIT/bin/github.sh" push; expect_rc 0 "gh 없이 열린 웹 PR 브랜치에 이어 올림"
  has "웹 PR 에 이어서 올림 안내" "브랜치 $WB 에 이어서 올렸습니다" -
  run env AK_GH_BIN=none bash "$KIT/bin/github.sh" ci; has "gh 없으면 CI 는 웹에서" "^AK_CI=web" -
  claude_approve slash_command merge ""
  run env AK_GH_BIN=none bash "$KIT/bin/github.sh" merge; expect_rc 4 "gh 없으면 머지는 웹에서 (4)"
  has "웹 머지 안내" "웹의 PR 화면에서" -
  [[ -f "$MT" ]] && ok "gh 없는 merge 는 토큰을 쓰지 않음" || bad "gh 없는 merge 가 토큰을 지움"
  rm -f "$MT"
  # 사람이 웹에서 머지 → sync 가 기록을 정리하고 로컬 main 을 맞춤
  mate pull -q; mate fetch -q origin "$WB"; mate merge -q --no-ff -m "Merge web PR" FETCH_HEAD; mate push -q origin main
  run bash "$KIT/bin/github.sh" sync; has "웹 머지 뒤 sync 가 기록 정리" "웹에서 만든 PR 이 끝나 기록을 정리했습니다: $WB" -
  run bash "$KIT/bin/github.sh" status; hasnt "정리 뒤 웹 PR 줄 없음" "올린 브랜치:" -
  is "웹 머지 뒤 로컬 main = 원격 main" "$(git -C "$PROJ" rev-parse main)" "$(git -C "$PROJ" rev-parse origin/main)"

  section "GitHub 연동 — /push·/merge 흐름 (team)"
  sed -i 's/^GITHUB_FLOW=.*/GITHUB_FLOW="team"/' "$PROJ/.agents/project.conf"
  printf '\n| 전체 테스트 | `true && test -z "$AK_TEST_FAIL"` |\n' >> "$PROJ/AGENTS.md"
  git -C "$PROJ" add AGENTS.md
  git -C "$PROJ" commit -qam "chore: team 모드 전환" >/dev/null 2>&1
  git -C "$PROJ" push -q origin main 2>/dev/null
  # team 상태 전이 검사: draft → ready 차단은 유지, documented → ready → pushed 허용
  write_spec "$PROJ" ready
  commit_spec "jump to ready"; expect_fail "pre-commit: draft 에서 바로 ready 점프 차단"
  git -C "$PROJ" checkout -q HEAD -- specs/001-x/spec.md
  # 기능 001-x 브랜치 및 worktree 준비
  local TWT="$PROJ.worktrees/001-x"
  git -C "$PROJ" worktree add -qb impl/001-x "$TWT" main >/dev/null 2>&1
  echo "team-feat-1" > "$TWT/src/team1.js"
  git -C "$TWT" add -A && git -C "$TWT" commit -qm "feat(001-x): team feature" >/dev/null 2>&1
  run bash "$KIT/bin/github.sh" plan; expect_rc 2 "team plan 은 기능 id 필수 (2)"
  run bash "$KIT/bin/github.sh" plan 001-x; expect_rc 0 "team plan 001-x"
  has "team plan 준비됨" "^AK_PLAN=ready" -
  has "team push 브랜치" "^AK_PUSH_BRANCH=push/001-x" -
  has "team plan 파일 생성" "team feature" "$PROJ/.agents/runs/github/plan-001-x.md"
  # 동료가 원격 main 에 커밋 → 첫 push 는 PUSH_SYNC=auto 로 rebase!
  mate pull -q; mate_commit "동료: 팀원 커밋 1" "src/mate-t1.js=m1"; mate push -q origin main
  run bash "$KIT/bin/github.sh" plan 001-x; has "원격 새 커밋 + 첫 push → auto=rebase" "^AK_PUSH_SYNC=rebase" -
  claude_approve slash_command push "001-y"
  run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push 001-x
  expect_rc 9 "다른 기능 push 승인 거부"
  claude_approve slash_command push "001-x"; : > "$FAKE_LOG"
  touch "$TWT/src/new.js"
  run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push 001-x
  expect_rc 5 "미추적 파일이 남으면 push 중단"
  rm "$TWT/src/new.js"
  run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push 001-x --title "001-x 팀 기능" --body "$BODY"
  expect_rc 0 "team 첫 push: auto rebase 후 push/001-x PR 생성"
  has "team 첫 push rebase 안내" "다시 쌓았습니다 \(rebase\)" -
  has "team PR 생성 로그" "gh pr create --base main --head push/001-x" "$FAKE_LOG"
  has "AK_FEATURE 출력" "^AK_FEATURE=001-x" -
  local TPR; TPR="$(sed -n 's/^AK_PR=//p' "$LAST_OUT" | tail -1)"
  run bash "$KIT/bin/github.sh" status; has "status 에 팀 열린 PR 표시" "열린 키트 PR \(001-x\): #$TPR" -
  # 이미 PR 이 열린 뒤 원격 main 에 새 커밋 → PUSH_SYNC=auto 는 force push 없이 merge!
  mate pull -q; mate_commit "동료: 팀원 커밋 2" "src/mate-t2.js=m2"; mate push -q origin main
  echo "team-feat-2" >> "$TWT/src/team1.js"; git -C "$TWT" commit -qam "fix(001-x): review feedback" >/dev/null 2>&1
  claude_approve slash_command push "001-x"
  run env CLAUDECODE=1 FAKE_GH_LINEAR=1 bash "$KIT/bin/github.sh" push 001-x
  expect_rc 6 "선형 기록 강제 + 이미 열린 PR 은 force push 대신 차단 (6)"
  has "차단 안내" "force push 없이 rebase 할 수 없습니다" -
  run env CLAUDECODE=1 AK_TEST_FAIL=1 bash "$KIT/bin/github.sh" push 001-x
  expect_rc 7 "동기화 뒤 테스트 실패 시 push 중단"
  has "열린 PR merge 안내" "합쳤습니다 \(merge\)" -
  run env CLAUDECODE=1 AK_TEST_FAIL=1 bash "$KIT/bin/github.sh" push 001-x
  expect_rc 7 "동기화 없는 재시도도 테스트 실패 시 중단"
  run env CLAUDECODE=1 bash "$KIT/bin/github.sh" push 001-x
  expect_rc 0 "테스트 통과 후 열린 PR 재push"
  has "이어서 올림" "이어서 올렸습니다" -
  run bash "$KIT/bin/github.sh" ci 001-x; has "team ci 001-x 통과" "^AK_CI=pass" -
  run bash "$KIT/bin/github.sh" gather pr 001-x; expect_rc 0 "team gather pr <id> 자동 번호 해석"
  has "PR 자료 파일 생성" "pr-$TPR\.md" -
  claude_approve slash_command merge "001-y"
  run env CLAUDECODE=1 bash "$KIT/bin/github.sh" merge 001-x
  expect_rc 9 "다른 기능 merge 승인 거부"
  claude_approve slash_command merge "001-x"
  run bash "$KIT/bin/github.sh" merge 001-x; expect_rc 0 "team merge 001-x"
  has "team merge 안내" "팀 모드: 보통 리뷰어가" -
  has "team merge 완료" "^AK_MERGE=done" -
  has "team merge 기능 id" "^AK_FEATURE=001-x" -
  is "team merge 뒤 로컬 main = 원격 main" "$(git -C "$PROJ" rev-parse main)" "$(git -C "$PROJ" rev-parse origin/main)"
  run bash "$KIT/bin/github.sh" status; hasnt "team merge 뒤 열린 PR 정리됨" "열린 키트 PR \(001-x\)" -
  git -C "$PROJ" worktree remove --force "$TWT" >/dev/null 2>&1; git -C "$PROJ" branch -qD impl/001-x >/dev/null 2>&1
  # gh 없이 team push: 기능 브랜치를 push/<id> 로 올리고 웹 PR 주소
  local ZWT="$PROJ.worktrees/001-x"
  run git -C "$PROJ" worktree add -qb impl/001-x "$ZWT" main; expect_rc 0 "gh 없는 team 시험용 worktree"
  echo webteam > "$ZWT/src/webteam.js"; git -C "$ZWT" add -A; run git -C "$ZWT" commit -qm "feat(001-x): z"; expect_rc 0 "gh 없는 team 시험용 커밋"
  claude_approve slash_command push "001-x"
  run env CLAUDECODE=1 AK_GH_BIN=none bash "$KIT/bin/github.sh" push 001-x --title "z" --body "$BODY"; expect_rc 0 "gh 없이 team push"
  has "team 도 AK_PR=web" "^AK_PR=web" -
  has "team 웹 PR 주소" "^AK_PR_URL=https://github.com/me/proj/compare/main\.\.\.push/001-x\?expand=1" -
  run env AK_GH_BIN=none bash "$KIT/bin/github.sh" status; has "status 에 team 웹 PR 브랜치" "올린 브랜치 \(001-x\): push/001-x" -
  git -C "$PROJ" worktree remove --force "$ZWT" >/dev/null 2>&1; git -C "$PROJ" branch -qD impl/001-x push/001-x >/dev/null 2>&1
  rm -f "$PROJ/.git/agent-kit/pr-001-x"
  sed -i 's/^GITHUB_FLOW=.*/GITHUB_FLOW="solo"/' "$PROJ/.agents/project.conf"
  git -C "$PROJ" commit -qam "chore: solo 복원" >/dev/null 2>&1; git -C "$PROJ" push -q origin main 2>/dev/null

  section "GitHub 연동 — CI 없을 때 묻기·생략"
  run bash "$KIT/bin/github.sh" ci-setup; has "CI 파일 없고 안 정함 → ask" "^AK_CI_SETUP=ask" -
  run bash "$KIT/bin/github.sh" status; has "status 에 CI 없음 줄" "^CI: 없음" -
  run bash "$KIT/bin/github.sh" ci-setup maybe; expect_rc 2 "ci-setup 잘못된 값 거부 (2)"
  run bash "$KIT/bin/github.sh" ci-setup off; has "CI 없이 쓰기 → off" "^AK_CI_SETUP=off" -
  has "project.conf 에 GITHUB_CI=off" '^GITHUB_CI="off"' "$PROJ/.agents/project.conf"
  run env FAKE_GH_CHECKS=pending bash "$KIT/bin/github.sh" ci --wait 20; has "off 면 CI 확인을 바로 건너뜀" "^AK_CI=skipped" -
  run bash "$KIT/bin/github.sh" ci-setup on; has "on 이어도 파일이 없으면 ask" "^AK_CI_SETUP=ask" -
  is "GITHUB_CI 줄은 하나만" "$(grep -c '^GITHUB_CI=' "$PROJ/.agents/project.conf")" "1"
  mkdir -p "$PROJ/.github/workflows"; echo "on: push" > "$PROJ/.github/workflows/ci.yml"
  run bash "$KIT/bin/github.sh" ci-setup off; has "CI 파일이 있으면 설정과 상관없이 present" "^AK_CI_SETUP=present" -
  rm -rf "$PROJ/.github"; git -C "$PROJ" checkout -q -- .agents/project.conf 2>/dev/null || true

  section "GitHub 연동 — github 역할·gh 쓰기 금지"
  run bash "$KIT/bin/github.sh" gather issue 3; expect_rc 0 "gather issue"
  [[ -f "$PROJ/.agents/runs/github/issue-3.md" ]] && ok "자료 파일 생성" || bad "issue-3.md 없음"
  run bash "$KIT/bin/team.sh" get github; is "github 역할 기본: Copilot 이 없으면 claude" "$(cut -f1 "$LAST_OUT" | tr -d '\r\n')" "claude"
  printf '#!/usr/bin/env bash\necho copilot-fake\n' > "$GHB/copilot"; chmod +x "$GHB/copilot"
  run bash "$KIT/bin/team.sh" get github; is "Copilot 이 있으면 copilot" "$(cut -f1 "$LAST_OUT" | tr -d '\r\n')" "copilot"
  rm -f "$GHB/copilot"
  run node "$KIT/bin/copilot-args.js" github "$PROJ"; hasnt "Copilot github 역할은 쓰기 권한 없음 (읽기 전용)" "^--allow-tool=write$|^write$" -
  [[ -f "$SRC/engines/claude/agents/github.md" && -f "$KIT/roles/github.md" ]] && ok "github 서브에이전트·역할 지침 있음" || bad "github 역할 파일 없음"
  local S="$PROJ/.claude/settings.json"
  for c in "gh pr merge" "gh pr create" "gh api" "gh issue comment" "gh repo"; do has "Claude 금지: $c" "\"Bash\\($c \\*\\)\"" "$S"; done
  has "승인 훅이 push·merge 에도" 'approve\|push\|merge' "$S"
  has "Codex 규칙: gh pr 쓰기 금지" '"gh", "pr", \["create", "merge"' "$CODEX_HOME/rules/agent-kit.rules"
  has "agy 권한: gh 쓰기 금지" 'gh pr \(create\|merge' "$KIT/bin/conductor-setup-agy.js"
  export PATH="$OLDPATH"; unset FAKE_GH_ORIGIN
  unset CODEX_HOME; cd "$SRC" || return
}

# ==========================================================================================
g_serve() {
  section "ak serve — 원격 조종 (docs/remote.md)"
  fresh_kit
  local deps="" line n=0
  [[ -d "$REAL_SERVE_DEPS/node_modules/ws" ]] && deps="$(cygpath -m "$REAL_SERVE_DEPS" 2>/dev/null || echo "$REAL_SERVE_DEPS")"
  run node "$SRC/tests/serve-check.js" "$(cygpath -m "$KIT" 2>/dev/null || echo "$KIT")" $deps
  while IFS= read -r line; do
    line="${line%$'\r'}"
    case "$line" in
      "ok "*) ok "${line#ok }"; n=$((n+1));;
      "fail "*) bad "${line#fail }"; n=$((n+1));;
      "skip "*) echo "  · 건너뜀: ${line#skip }";;
    esac
  done < "$LAST_OUT"
  (( n > 40 )) || bad "serve-check.js 가 끝까지 돌지 않음 (항목 $n개, 종료코드 $RC)" "$(lastlog)"
  # 칸 나누기 화면 (mux.js·keys.js): 키 나누기·배치는 늘, 그리기는 준비물에 @xterm/headless 가 있을 때
  run node "$SRC/tests/mux-check.js" "$(cygpath -m "$KIT" 2>/dev/null || echo "$KIT")" $deps
  n=0
  while IFS= read -r line; do
    line="${line%$'\r'}"
    case "$line" in
      "ok "*) ok "칸 나누기: ${line#ok }"; n=$((n+1));;
      "fail "*) bad "칸 나누기: ${line#fail }"; n=$((n+1));;
      "skip "*) echo "  · 건너뜀: ${line#skip }";;
    esac
  done < "$LAST_OUT"
  (( n > 15 )) || bad "mux-check.js 가 끝까지 돌지 않음 (항목 $n개, 종료코드 $RC)" "$(lastlog)"
  has "ak claude: 준비물이 있으면 칸 나누기 화면, SERVE_MUX=off 면 한 칸" "conf.'SERVE_MUX'." "$KIT/bin/serve-attach.js"
  # 위임 작업자 도우미: 지휘자 열쇠·서버가 없으면 99 (delegate.sh 가 백그라운드로)
  run env -u AK_SERVE_SPAWN node "$KIT/bin/serve-worker.js" start --runner r.sh --cwd . --engine agy; expect_rc 99 "serve-worker: 지휘자 열쇠 없으면 99"
  run env AK_SERVE_SPAWN=x AGENT_KIT_HOME="$KIT" node "$KIT/bin/serve-worker.js" start --runner r.sh --cwd . --engine agy; expect_rc 99 "serve-worker: 서버가 꺼져 있으면 99"
  run env AK_SERVE_SPAWN=x node "$KIT/bin/serve-worker.js" status zz; expect_rc 2 "serve-worker: 이상한 id 는 사용법 오류"
  has "작업자 세션 환경: 열쇠·작업자 표시는 데몬에 물려주지 않음" "'AK_SERVE_SPAWN', 'AK_SERVE_WORKER'" "$KIT/bin/serve-app/daemon.js"
  has "준비물: 서버 쪽 화면 상태 (headless·serialize)" '"@xterm/headless": "6.0.0"' "$KIT/bin/serve-app/package.json"
  has "준비물이 예전 것이어도 서버는 뜸 (꼭 필요한 것만 확인)" 'if .!coreReady... stop' "$KIT/bin/serve.js"
  has "--setup 은 이미 있으면 바뀐 것만 (열린 세션의 node-pty 를 건드리지 않음)" "fresh . 'ci' : 'install'" "$KIT/bin/serve.js"
  has "ak serve status: 준비물이 예전 것이면 알림" "준비물이 예전 것입니다" "$KIT/bin/serve.js"

  section "ak serve — 열 수 없는 곳"
  run node "$SRC/tests/app-probe.js"
  expect_rc 0 "앱 연결 확인은 서버 응답과 오류만 표시하고 짝짓기 상태를 추정하지 않음"
  run env AK_CONDUCTOR=claude bash "$KIT/bin/ak" serve; expect_rc 3 "지휘자 세션 안에서 거부"
  has "거부 이유 안내" "에이전트 세션 안에서 쓸 수 없습니다" -
  run env CLAUDECODE=1 bash "$KIT/bin/ak" serve --https; expect_rc 3 "Claude Code 안에서 거부 (--https 도)"
  run env AK_SERVE_SESSION=abc bash "$KIT/bin/ak" serve; expect_rc 3 "ak serve 세션 안에서 다시 열기 거부"
  run bash "$KIT/bin/ak" serve </dev/null; expect_rc 3 "사람이 보는 터미널이 아니면 거부"
  has "터미널 안내" "직접 보는 터미널" -
  [[ ! -d "$KIT/cache/serve" ]] && ok "거부할 때는 준비물을 설치하지 않음" || bad "거부했는데 cache/serve 가 생김"
  run bash "$KIT/bin/ak" serve devices; expect_rc 0 "기기 목록"; has "기기 없음 안내" "연결된 기기가 없습니다" -
  run bash "$KIT/bin/ak" serve revoke '없는 기기'; expect_rc 2 "없는 기기 해제는 종료코드 2"
  run bash "$KIT/bin/ak" serve --bogus; expect_rc 2 "모르는 인자 거부"
  run bash "$KIT/bin/ak" serve --help; expect_rc 0 "도움말"; has "도움말에 --https" "--https" -
  run bash "$KIT/bin/ak" serve status; expect_rc 1 "꺼져 있으면 status 종료코드 1"; has "꺼짐 안내" "꺼져 있습니다" -
  run bash "$KIT/bin/ak" serve stop; expect_rc 1 "꺼져 있으면 stop 종료코드 1"
  run bash "$KIT/bin/ak" serve stop --all; expect_rc 1 "꺼져 있으면 stop --all 도 종료코드 1"
  run bash "$KIT/bin/ak" serve --all; expect_rc 2 "--all 은 stop 에만"
  has "도움말: stop 은 서버만" "stop \[--all\]" "$KIT/bin/serve.js"
  run bash "$KIT/bin/ak" serve autostart bogus; expect_rc 2 "autostart 잘못된 값 거부"
  run env AK_CONDUCTOR=codex bash "$KIT/bin/ak" serve autostart on; expect_rc 3 "에이전트는 자동 시작 등록 불가"
  run node "$SRC/tests/autostart-check.js" "$KIT" "$T"
  expect_rc 0 "macOS·Linux 자동 시작 등록·조회·해제, 경로 처리와 실패 복구"
  mkdir -p "$KIT.fnm/fnm/aliases/default"; : > "$KIT.fnm/fnm/aliases/default/node.exe"
  run node -e "const f=require(process.argv[1]).stableNode;process.stdout.write(f('C:/x/fnm_multishells/1_2/node.exe',{APPDATA:process.argv[2]})+'|'+f('C:/nodejs/node.exe',{}))" "$KIT/bin/serve-app/daemon.js" "$KIT.fnm"
  has "자동 시작: fnm 창마다 생기는 임시 경로 대신 기본 버전 경로" 'aliases.default.node\.exe[|]C:/nodejs/node\.exe' -
  rm -rf "$KIT.fnm"
  run bash "$KIT/bin/ak" attach </dev/null; expect_rc 3 "ak attach: 사람이 보는 터미널이 아니면 거부"
  run env AK_CONDUCTOR=claude bash "$KIT/bin/ak" attach; expect_rc 3 "ak attach: 에이전트 안에서 거부"
  [[ ! -e "$KIT/state/serve/daemon.json" ]] && ok "거부할 때 서버를 띄우지 않음" || bad "거부했는데 daemon.json 이 생김"
  run bash "$KIT/bin/ak" claude </dev/null; has "키 입력 창이 아니면 ak claude 는 예전처럼 바로 실행 (ak serve 거치지 않음)" "키트 스킬 플러그인이 없음" -
  hasnt "ak serve 를 띄우지 않음" "serve 를 뒤에서" -
  has "ak 에 ak serve 우회 조건(AK_SERVE_SESSION·AK_NO_ATTACH·키 입력 창)" 'AK_SERVE_SESSION:-}" && -z "\$\{AK_NO_ATTACH:-}" && \$_print == 0 && -t 0 && -t 1' "$KIT/bin/ak"

  section "AI공방(agb) — 대문 명령"
  run bash "$KIT/bin/agb" --help; expect_rc 0 "agb 도움말"; has "agb 도움말: serve·attach·update" "agb serve.*" -; has "agb 도움말에 attach" "agb attach" -
  run bash "$KIT/bin/agb" version; expect_rc 0 "agb version"; has "agb version: AI공방 + 키트 버전" "AI공방 $(cat "$KIT/VERSION")" -
  run bash "$KIT/bin/agb" serve devices; expect_rc 0 "agb serve devices (serve.js 로 넘김)"; has "agb serve: 기기 없음 안내" "연결된 기기가 없습니다" -
  run env AK_CONDUCTOR=claude bash "$KIT/bin/agb" serve; expect_rc 3 "agb serve: 에이전트 안에서 거부"
  run env AK_CONDUCTOR=claude bash "$KIT/bin/agb" attach; expect_rc 3 "agb attach: 에이전트 안에서 거부"
  run bash "$KIT/bin/agb" attach </dev/null; expect_rc 3 "agb attach: 사람이 보는 터미널이 아니면 거부"
  # 1.88 agb <엔진> = 키트 없는 엔진 칸, agb ak <엔진> = 키트 지휘자 칸. 키 입력 창이 아니면(시험) 이 터미널에서 바로 실행
  run bash "$KIT/bin/agb" claude --model x </dev/null; expect_rc 0 "agb claude: 키 입력 창이 아니면 엔진을 바로 실행"
  has "agb claude: 키트 없이 그 엔진 그대로" "claude-fake 0.0.0" -; hasnt "agb claude: 키트 지휘자 아님" "키트 지휘자|키트 스킬 플러그인" -
  run bash "$KIT/bin/agb" ak claude </dev/null; has "agb ak claude: 키트 지휘자로 (ak claude)" "키트 스킬 플러그인이 없음" -
  run bash "$KIT/bin/agb" ak version; expect_rc 0 "agb ak <키트 명령>: ak 로 넘김"; has "agb ak version" "^$(cat "$KIT/VERSION")" -
  run bash "$KIT/bin/agb" </dev/null; expect_rc 3 "agb: 키 입력 창이 아니면 화면을 열지 않음"
  run env AK_SERVE_SESSION=abcdefabcdef bash "$KIT/bin/agb" claude; expect_rc 2 "agb: AI공방 칸 안에서는 새 칸을 열지 않음"; has "칸 안 안내" "이미 AI공방 칸 안" -
  run env CLAUDECODE=1 bash "$KIT/bin/agb" codex; expect_rc 3 "agb: 에이전트 안에서 거부"
  run env AK_CONDUCTOR=claude bash "$KIT/bin/agb" ak claude; expect_rc 3 "agb ak claude: 에이전트 안에서 거부"
  run bash "$KIT/bin/agb" __exec bash -c id; expect_rc 2 "agb __exec: 엔진 넷만"
  has "ak: agb 가 바로 실행으로 넘길 때 다시 붙지 않음 (AK_NO_ATTACH)" 'AK_NO_ATTACH:-}" && \$_print == 0' "$KIT/bin/ak"
  has "serve-attach: 예전 서버(통신 버전 < 5)면 작업 공간 화면을 열지 않음 (agb 는 거부, ak 는 바로 실행)" 'if \(!\(d.status.protocol >= 5\)\)' "$KIT/bin/serve-attach.js"
  has "serve-attach: 작업 공간이 다른 터미널 창에 떠 있으면 새 칸은 그 창에 (이 터미널은 알리고 끝)" "그 창에 칸을 열었습니다" "$KIT/bin/serve-attach.js"
  has "serve-attach: 작업 공간 화면은 Ctrl+] d 로만 떼고, 끝난 터미널 칸은 뗄 때 지움" "p.exited && p.info.from === 'terminal'" "$KIT/bin/serve-attach.js"
  hasnt "serve-attach: 첫 칸이 끝나도 창을 닫지 않음 (mainExit 없음)" "mainExit" "$KIT/bin/serve-attach.js"
  has "SERVE_SHELL 설명" "SERVE_SHELL" "$KIT/reference/agents-conf.md"
  has "serve-attach: 같은 명령이 이미 돌면 열지 않고 알리고 끝냄 (1.88.1)" "새로 열지 않았습니다" "$KIT/bin/serve-attach.js"
  hasnt "serve-attach: 같은 명령이면 그 칸으로 옮겨 가지 않음" "그 칸으로 왔습니다" "$KIT/bin/serve-attach.js"
  has "server: /local/ws(이 PC 터미널 창)만 local 로 셈" "attach\\(ws, lid, \\{ name: '이 PC 터미널', local: true \\}" "$KIT/bin/serve-app/server.js"
  has "agb attach: 다른 터미널 창에 떠 있는 세션은 거부" "이미 다른 터미널 창에 떠 있습니다" "$KIT/bin/serve-attach.js"
  run bash "$KIT/bin/agb" bogus; expect_rc 2 "agb: 모르는 명령 거부"
  run bash "$KIT/bin/ak" serve devices; expect_rc 0 "예전 ak serve 도 동작"; has "예전 ak serve: 새 이름 안내" "이제 agb serve 입니다" -
  has "agb.cmd: update 는 ak.cmd 로 (준비물 확인)" 'call "%~dp0ak.cmd" %\*' "$KIT/bin/agb.cmd"
  has "agb: PATH 보충 줄" 'case ":\$PATH:" in \*:/usr/bin:\*' "$KIT/bin/agb"
  has "웹앱 제목 AI공방" '<title>AI공방</title>' "$KIT/bin/serve-app/web/index.html"
  has "칸 화면 상태 줄 AI공방 · 작업 공간 이름" ' AI공방 · \$\{this.wsName\} · Ctrl\+\] \? 도움말' "$KIT/bin/serve-app/mux.js"

  section "ak serve — 엔진별 금지 규칙"
  has "Claude 금지: agb (대문 통째로)" '"Bash\(agb \*\)"' "$KIT/templates/project/.claude/settings.json"
  has "Claude 금지: agb.cmd·키트의 agb" '"Bash\(\*agb.cmd\*\)"' "$KIT/templates/project/.claude/settings.json"
  has "Codex 규칙: agb 금지 (하위 명령 가리지 않음)" 'pattern = \[\["agb", "agb.cmd"\]\], decision = "forbidden"' "$KIT/bin/conductor-setup-codex.js"
  has "agy 권한: agb 금지" 'bagb\(' "$KIT/bin/conductor-setup-agy.js"
  local hook_in
  for cmd in 'agb' 'agb serve --https' 'agb.cmd attach x' 'cd x && agb claude'; do
    hook_in="{\"toolName\":\"powershell\",\"toolArgs\":\"{\\\"command\\\":\\\"$cmd\\\"}\"}"
    run node "$KIT/bin/copilot-guard-hook.js" <<<"$hook_in"
    has "Copilot 훅: agb 거부 ($cmd)" 'deny' -
  done
  for cmd in 'ls agbox' 'npm run magb'; do
    hook_in="{\"toolName\":\"powershell\",\"toolArgs\":\"{\\\"command\\\":\\\"$cmd\\\"}\"}"
    run node "$KIT/bin/copilot-guard-hook.js" <<<"$hook_in"
    hasnt "Copilot 훅: 이름만 비슷한 명령은 막지 않음 ($cmd)" 'deny' -
  done
  has "Claude 금지: ak serve" '"Bash\(\*ak serve\*\)"' "$KIT/templates/project/.claude/settings.json"
  has "Claude 금지: 키트의 serve 프로그램" '"Bash\(\*.agent-kit/bin/serve\*\)"' "$KIT/templates/project/.claude/settings.json"
  has "Claude 금지: 새 경로 키트의 serve 프로그램" '"Bash\(\*.aigongbang/bin/serve\*\)"' "$KIT/templates/project/.claude/settings.json"
  hasnt "Claude 금지가 프로젝트의 serve.js·state/server 까지 막지 않음" '"Bash\(\*serve.js\*\)"|"Bash\(\*state/serve\*\)"' "$KIT/templates/project/.claude/settings.json"
  has "ak: Herdr 칸 안에서는 바로 실행" 'HERDR_ENV \|\| process.env.HERDR_PANE_ID\)\) fallback' "$KIT/bin/serve-attach.js"
  has "ak: 엔진의 종료코드 90 은 91 로 (바로 실행 신호와 겹치지 않게)" 'code === FALLBACK\) code = FALLBACK \+ 1' "$KIT/bin/serve-attach.js"
  has "Codex 규칙: ak serve 금지" 'pattern = \[\["ak", "ak.cmd"\], "serve"\], decision = "forbidden"' "$KIT/bin/conductor-setup-codex.js"
  has "agy 권한: ak serve·attach 금지" '\(serve|attach\)' "$KIT/bin/conductor-setup-agy.js"
  has "Claude 금지: ak attach·열쇠 읽기" '"Read\(~/.agent-kit/state/serve/\*\*\)"' "$KIT/templates/project/.claude/settings.json"
  has "Claude 금지: 새 경로 ak attach·열쇠 읽기" '"Read\(~/.aigongbang/state/serve/\*\*\)"' "$KIT/templates/project/.claude/settings.json"
  has "Codex 규칙: ak attach 금지" '"attach"\], decision = "forbidden"' "$KIT/bin/conductor-setup-codex.js"
  local hook_in='{"toolName":"powershell","toolArgs":"{\"command\":\"ak serve --https\"}"}'
  run node "$KIT/bin/copilot-guard-hook.js" <<<"$hook_in"
  has "Copilot 훅: ak serve 거부" 'deny' -
  hook_in='{"toolName":"powershell","toolArgs":"{\"command\":\"ak services up\"}"}'
  run node "$KIT/bin/copilot-guard-hook.js" <<<"$hook_in"
  hasnt "Copilot 훅: ak services 는 막지 않음" 'deny' -
  hook_in='{"toolName":"powershell","toolArgs":"{\"command\":\"type ~/.agent-kit/state/serve/local.token\"}"}'
  run node "$KIT/bin/copilot-guard-hook.js" <<<"$hook_in"
  has "Copilot 훅: ak serve 열쇠 읽기 거부" 'deny' -
  run node "$KIT/bin/copilot-guard-hook.js" <<<"${hook_in/.agent-kit/.aigongbang}"
  has "Copilot 훅: 새 경로 서버 열쇠 읽기 거부" 'deny' -
  for cmd in 'node scripts/serve.js' 'cat src/state/server.ts' 'git add src/state/serverSlice.ts'; do
    hook_in="{\"toolName\":\"powershell\",\"toolArgs\":\"{\\\"command\\\":\\\"$cmd\\\"}\"}"
    run node "$KIT/bin/copilot-guard-hook.js" <<<"$hook_in"
    hasnt "Copilot 훅: 프로젝트 명령은 막지 않음 ($cmd)" 'deny' -
  done
  hook_in='{"toolName":"powershell","toolArgs":"{\"command\":\"type C:\\\\Users\\\\u\\\\.agent-kit\\\\state\\\\serve\\\\local.token\"}"}'
  run node "$KIT/bin/copilot-guard-hook.js" <<<"$hook_in"
  has "Copilot 훅: 역슬래시 경로로 열쇠 읽기도 거부" 'deny' -
  rm -rf "$KIT"
}

# ==========================================================================================
for g in "${GROUPS_WANTED[@]}"; do GROUP="$g"; "g_$g"; done

printf '\n'
if (( FAIL )); then
  printf '\033[31m실패 %d개\033[0m / 통과 %d개\n' "$FAIL" "$PASS"; printf '  - %s\n' "${FAILED[@]}"
  (( KEEP )) || echo "(조사하려면 --keep 으로 다시 실행하면 임시 폴더가 남습니다)"
  [[ -d "$SRC/kit/state" || -d "$SRC/kit/cache" ]] && echo "⚠ 키트 폴더(kit/) 안에 state/·cache/ 가 생겼습니다 — 지우세요"
  exit 1
fi
[[ -d "$SRC/kit/state" || -d "$SRC/kit/cache" ]] && { echo "✖ 키트 폴더(kit/) 안에 state/·cache/ 가 생겼습니다 (시험이 원본을 건드림)"; exit 1; }
for f in touched-by-agy.txt CHANGELOG.md docs/manual docs/maintenance; do
  [[ -e "$SRC/$f" ]] && { echo "✖ 저장소에 가짜 엔진이 만든 $f 가 생겼습니다 (시험이 원본을 건드림)"; exit 1; }
done
printf '\033[32m모두 통과: %d개\033[0m\n' "$PASS"
