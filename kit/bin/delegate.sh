#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 역할(role)에 맞는 외부 에이전트를 비대화형으로 호출한다.
# 사용법: delegate.sh <role> <workdir> <prompt_file> <out_file>
#   role: test-writer | implementer | reviewer | doc-writer | design-reviewer
#
# 종료코드
#   0 성공
#   1 실패 (엔진 실행 오류)
#   2 사용법/설정 오류
#   3 claude 엔진으로 설정됨 → Claude Code 서브에이전트로 처리할 것
#   4 완료됐지만 권한 거부 등 경고가 있음 → <out_file>.err 확인 후 결과를 신뢰할지 판단
#   5 reviewer/design-reviewer 가 작업 폴더를 수정함 → 변경을 되돌리고 리뷰 결과를 의심할 것
#   6 doc-writer 가 해당 모드의 문서 범위를 벗어남
#   7 시간 초과 → <out_file>.log 로 어디까지 했는지 확인
#   11 기능 예산 소진
#   8 사용량 기준 초과로 위임하지 않음 (USAGE_BLOCK=yes 일 때만)
#
# 진행 기록: <out_file>.log  (사람이 읽는 한 줄 요약. 다른 창에서 실시간으로 볼 수 있다)
#            <out_file>.jsonl (codex 원본 이벤트)
#   PowerShell:  Get-Content .agents\runs\<파일>.log -Wait
#   요약 보기:   bash ~/.agent-kit/bin/progress.sh
set -u

# 진단용: delegate.sh --which <codex|agy|copilot|hc> → 키트가 실제로 쓸 실행 파일 경로 (못 찾으면 종료코드 1)
WHICH=""; [[ "${1:-}" == "--which" ]] && { WHICH="${2:-}"; set -- which / /dev/null /dev/null; }
ROLE="${1:-}"; WORKDIR="${2:-}"; PROMPT_FILE="${3:-}"; OUT_FILE="${4:-}"
if [[ -n "$WHICH" ]]; then :
elif [[ -z "$ROLE" || -z "$WORKDIR" || -z "$PROMPT_FILE" || -z "$OUT_FILE" ]]; then
  echo "usage: delegate.sh <role> <workdir> <prompt_file> <out_file>" >&2
  exit 2
fi
[[ -d "$WORKDIR" ]]     || { echo "workdir not found: $WORKDIR" >&2; exit 2; }
[[ -n "$WHICH" || -f "$PROMPT_FILE" ]] || { echo "prompt file not found: $PROMPT_FILE" >&2; exit 2; }

KIT_DIR="${AGENT_KIT_HOME:-$HOME/.agent-kit}"
CONF="$KIT_DIR/agents.conf"
# Windows 메모장 등으로 저장해 CRLF 가 섞여도 동작하도록 \r 제거 후 읽는다
[[ -f "$CONF" ]] && source <(tr -d '\r' < "$CONF")
# Codex 가 지휘할 때 쓰는 배정(agents.codex.conf)이 있으면 역할·모델·추론 강도는 그 값으로
[[ -f "$KIT_DIR/bin/conductor.sh" ]] && { source "$KIT_DIR/bin/conductor.sh"; _ov="$(ak_overlay_file)"; [[ -n "$_ov" ]] && source <(tr -d '\r' < "$_ov"); }
# node 경로 보정 (fnm 등으로 창마다 PATH 가 달라지는 경우). 외부 에이전트와 Herdr 패널이 이 PATH 를 물려받는다
[[ -f "$KIT_DIR/bin/env.sh" ]] && source "$KIT_DIR/bin/env.sh"

KEY="$(echo "$ROLE" | tr 'a-z-' 'A-Z_')"            # test-writer -> TEST_WRITER
[[ "$KEY" == SIMPLIFIER && -z "${SIMPLIFIER:-}" ]] && SIMPLIFIER="${IMPLEMENTER:-claude}"   # 정리는 기본으로 구현자와 같은 엔진
# GitHub 역할은 기본으로 Copilot (설치돼 있고 꺼져 있지 않으면), 아니면 claude
if [[ "$KEY" == GITHUB && -z "${GITHUB:-}" ]]; then
  GITHUB=claude; [[ " ${DISABLED_ENGINES:-} " != *" copilot "* ]] && { [[ -n "${COPILOT_BIN:-}" ]] || command -v copilot >/dev/null 2>&1 || command -v copilot.cmd >/dev/null 2>&1 || command -v copilot.exe >/dev/null 2>&1 \
    || ls "${APPDATA:-/nonexistent}/npm/copilot"* >/dev/null 2>&1 || ls "${LOCALAPPDATA:-/nonexistent}/GitHubCopilotCLI/copilot"* >/dev/null 2>&1; } && GITHUB=copilot
fi
ENGINE="${AK_ENGINE:-${!KEY:-claude}}"      # AK_ENGINE: 점검(/doctor)처럼 역할 배정과 상관없이 특정 엔진을 시험할 때
# 역할별 모델: AK_MODEL(이번 한 번만, 예: /implement 003 --model neon xhigh) > <엔진>_MODEL_<역할> (agents.conf, /team 으로 설정)
MODEL_VAR="$(echo "$ENGINE" | tr 'a-z' 'A-Z')_MODEL_${KEY}"
MODEL="${AK_MODEL:-${!MODEL_VAR:-}}"
ERR_FILE="$OUT_FILE.err"
LOG_FILE="$OUT_FILE.log"
JSONL_FILE="$OUT_FILE.jsonl"
START_EPOCH="$(date +%s)"
now() { date '+%H:%M:%S'; }
log() { printf '[%s] %s\n' "$(now)" "$*" >> "$LOG_FILE"; }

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

# ---- 못 쓰는 엔진 대체 ---------------------------------------------------------------------
# 바깥 실행이 엔진을 고르고, 실제 일은 AK_FB_CHILD=1 로 자기 자신을 다시 불러 한다.
#  - agents.conf 의 DISABLED_ENGINES(team.sh disable)에 든 엔진이면 처음부터 대신할 엔진으로.
#  - 엔진 실행 실패(1)·사용량 기준 초과(8)이고 작업 폴더가 그대로면: 자리 비움 중(AUTO_FALLBACK=autopilot, 기본) 또는
#    AUTO_FALLBACK=always 이면 다음 엔진으로 다시 맡기고, 아니면 대신할 엔진을 알려 주고 끝낸다 (지휘자가 사용자에게 묻는다).
#  - 테스트 작성자 ≠ 구현자 규칙은 이 기능에서 다른 역할이 "실제로" 쓴 엔진(<결과파일>.engine) 기준으로 지킨다.
#  - 실제로 맡은 엔진은 <결과파일>.engine 에 남는다. AK_ENGINE 을 직접 준 실행(/doctor 등)은 대체하지 않는다.
if [[ -z "$WHICH" && -z "${AK_FB_CHILD:-}" && "${AK_ENGINE:-}" != watch ]]; then
  ENG_FILE="$OUT_FILE.engine"
  FB_MAIN="$(cd "$WORKDIR" 2>/dev/null && git rev-parse --path-format=absolute --git-common-dir 2>/dev/null | sed 's#/\.git$##')"
  FB_AUTO=0
  case "${AUTO_FALLBACK:-autopilot}" in
    always) FB_AUTO=1;;
    autopilot) [[ -n "$FB_MAIN" && -f "$FB_MAIN/.agents/autopilot/current.env" ]] && FB_AUTO=1;;
  esac
  : > "$LOG_FILE"   # 지난 실행의 대체 안내가 이번 실행에 섞이지 않게 (실제 실행이 헤더를 쓰고 이 실행의 안내를 다시 붙인다)
  retries=0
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
  FB_ENG="$ENGINE"; FB_TRIED=""; FB_EXPLICIT="${AK_ENGINE:-}"
  # 통계는 프로젝트의 Git 제외 경로에만 쓴다. 진단·감시와 키트 밖 실행은 제외한다.
  STATS_DIR=""; attempt=0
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
    if [[ "$FB_ENG" == "$ENGINE" ]]; then AK_FB_CHILD=1 AK_ENGINE="$FB_ENG" bash "$0" "$ROLE" "$WORKDIR" "$PROMPT_FILE" "$OUT_FILE"; rc=$?
    else AK_FB_CHILD=1 AK_ENGINE="$FB_ENG" AK_MODEL="" bash "$0" "$ROLE" "$WORKDIR" "$PROMPT_FILE" "$OUT_FILE"; rc=$?; fi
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
fi

if [[ -n "$WHICH" ]]; then
  case "$WHICH" in codex) G="${CODEX_BIN:-}";; agy) G="${AGY_BIN:-}";; copilot) G="${COPILOT_BIN:-}";; hc) G="${HC_BIN:-}";; *) G="";; esac
  resolve_bin "$WHICH" "$G" && { echo; exit 0; }
  exit 1
fi

# claude 엔진: Claude Code 가 지휘자면(그 셸에는 CLAUDECODE=1) 서브에이전트로 → 종료코드 3.
#   다른 지휘자(Codex 등)가 부르면 claude -p 를 외부 엔진으로 실행한다 (AK_CLAUDE_CLI=1 로 강제 가능)
CLAUDE_CLI=0
if [[ "$ENGINE" == "claude" ]]; then
  if [[ ( "${CLAUDECODE:-}" == "1" || "${AK_CONDUCTOR:-}" == "claude" ) && "${AK_CONDUCTOR:-}" != "codex" && "${AK_CONDUCTOR:-}" != "agy" && "${AK_CONDUCTOR:-}" != "copilot" && "${AK_CLAUDE_CLI:-}" != "1" ]]; then
    echo "ENGINE=claude: use the Claude Code subagent '$ROLE' instead." >&2
    exit 3
  fi
  CLAUDE_CLI=1
fi

# --- 역할 지침을 프롬프트 앞에 붙인다 ---------------------------------------
# 외부 에이전트는 작업 폴더 밖(~/.agent-kit)을 못 읽을 수 있으므로 내용을 직접 넣는다.
ROLE_FILE="$KIT_DIR/roles/$ROLE.md"
# 작업 전 머리말로 범위를 고정한다. 본문에 인용된 모드는 무시한다.
DOC_ALLOWED='^(docs/manual/|CHANGELOG\.md$)'
if [[ "$ROLE" == doc-writer && "$(head -n 2 "$PROMPT_FILE" | tr -d '\r')" == $'ROLE: doc-writer\n모드: dev' ]]; then
  ROLE_FILE="$KIT_DIR/reference/maintenance.md"
  DOC_ALLOWED='^docs/maintenance/'
fi
[[ -f "$ROLE_FILE" || "$ENGINE" == watch ]] || { echo "role file not found: $ROLE_FILE" >&2; exit 2; }
TASK_TEXT="$(node "$KIT_DIR/bin/evidence.js" < "$PROMPT_FILE")" || exit 2
FULL_PROMPT="$TASK_TEXT

---
아래는 이 역할의 지침이다. 반드시 따른다. 응답·오류·증거에서 인증값과 개인정보를 제거하고 필요한 근거만 남긴다.

$(cat "$ROLE_FILE" 2>/dev/null)"

# 사용자가 회고로 쌓은 전역 규칙(LOCAL.md)이 있으면 외부 에이전트에게도 전달한다
if [[ -f "$KIT_DIR/LOCAL.md" ]] && grep -qE '^- ' "$KIT_DIR/LOCAL.md"; then
  FULL_PROMPT="$FULL_PROMPT

---
## 전역 학습 규칙 (반드시 지킬 것)
$(grep -E '^- ' "$KIT_DIR/LOCAL.md")"
fi

# 의존 서비스(DB 등): 테스트를 돌리는 역할이면 맡기기 전에 지휘자 권한으로 띄우고 접속 정보를 알려 준다
# (Codex·agy 는 샌드박스 안이라 docker 를 쓸 수 없다). 설정: 프로젝트 .agents/project.conf 의 SERVICES_*
SERVICES_ON=0
case "$ROLE" in test-writer|implementer) ;; *) SKIP_SERVICES=1 ;; esac
[[ "$ENGINE" == watch ]] && SKIP_SERVICES=1   # 서브에이전트 지켜보기 칸: 엔진을 실행하지 않는다   # 리뷰·문서는 테스트를 돌리지 않는다
if [[ -z "${SKIP_SERVICES:-}" && -z "$WHICH" ]]; then
  svc_out="$(cd "$WORKDIR" && bash "$KIT_DIR/bin/services.sh" up 2>&1)"; svc_rc=$?
  case $svc_rc in
    0) SERVICES_ON=1
       FULL_PROMPT="$FULL_PROMPT

---
$(cd "$WORKDIR" && bash "$KIT_DIR/bin/services.sh" note 2>/dev/null)" ;;
    3) ;;   # 서비스를 쓰지 않는 프로젝트
    *) echo "$svc_out" >&2
       echo "[agent-kit] 의존 서비스를 준비하지 못해 $ROLE 실행을 멈춥니다 (종료코드 9). Docker 가 켜져 있는지, .agents/project.conf 의 SERVICES_UP 을 확인하세요." >&2
       SERVICES_FAIL_MSG="$svc_out" ;;
  esac
fi

# Windows: 한국어 Windows 의 PowerShell 5.1 은 UTF-8 파일을 CP949 로 읽어 한글이 깨진다. 외부 에이전트에게 읽기·쓰기 방법을 알려 준다
if command -v cygpath >/dev/null 2>&1; then
  FULL_PROMPT="$FULL_PROMPT

---
## Windows 인코딩 주의 (반드시 지킬 것)
- 이 저장소의 텍스트 파일은 모두 UTF-8(BOM 없음)이다. Windows PowerShell 5.1 의 Get-Content / Set-Content / Out-File 기본 인코딩은 시스템 코드 페이지(CP949)라서 한글이 깨진다.
- **셸로 파일 내용을 볼 때는 \`rg -n \"^\" <파일>\`, \`rg -n <패턴> <파일>\`, \`git show <브랜치>:<파일>\`, \`git diff\` 를 쓴다.** 이 도구들은 UTF-8 로 출력해서 한글이 깨지지 않는다.
- \`Get-Content\` 는 쓰지 않는다: 파일은 \`-Encoding utf8\` 로 바르게 읽어도 PowerShell 이 화면으로 내보낼 때 CP949 로 바꿔서 결과가 깨진다. 이 실행 환경은 제한 언어 모드(Constrained Language Mode)라 \`[Console]::OutputEncoding\` 을 바꿀 수도 없다 (시도하면 CannotCreateTypeConstrainedLanguage 오류).
- 파일을 쓸 때: 편집 도구(apply_patch)를 우선 쓰고, 셸로 쓸 때는 \`-Encoding utf8\` 을 붙인다. 깨진 문자열을 파일에 다시 쓰지 않는다.
- 읽은 내용에 � 나 문맥에 맞지 않는 한자가 섞여 보이면 인코딩 문제다. 그 내용으로 판단하지 말고 \`rg -n \"^\" <파일>\` 로 다시 읽는다."
fi

# Copilot 작업자는 커밋하지 않는다 (copilot-args.js 가 git commit 을 막음 — 'commit --no-verify' 만 골라 막을 수 없어서). 지휘자가 커밋한다
if [[ "$ENGINE" == copilot ]]; then
  FULL_PROMPT="$FULL_PROMPT

---
## 이 실행의 제한 (GitHub Copilot 작업자)
- **커밋하지 않는다.** 역할 지침에 커밋하라고 되어 있어도 변경을 작업 폴더에 남겨 두기만 한다 — 지휘자가 확인하고 커밋한다. git push·reset·clean 도 쓰지 않는다.
- 셸 명령은 허용된 것(읽기용 git·rg, 프로젝트 AGENTS.md 명령표의 빌드·테스트·lint 명령)만 실행된다. 거부된 명령을 다른 모양으로 바꿔 우회하지 말고, 필요하면 마지막 보고에 적는다."
fi

# --- 진행 기록 시작 -----------------------------------------------------------
# 엔진 대체로 다시 불린 실행이면, 바깥 실행이 남긴 대체 안내(ℹ)를 헤더 뒤에 다시 붙인다 (로그를 비우면 사라지던 문제)
FB_NOTES=""; [[ -n "${AK_FB_CHILD:-}" ]] && FB_NOTES="$(grep -F '] ℹ ' "$LOG_FILE" 2>/dev/null)"
: > "$LOG_FILE"; : > "$ERR_FILE"; rm -f "$JSONL_FILE" "$OUT_FILE.runner.pid"
echo $$ > "$OUT_FILE.pid"
# 끝나는 방식을 반드시 기록한다. /resume 이 이 기록과 pid 로 "정상 종료 / 실패 / 중단"을 구분한다
#  - 중단(창 닫기, Ctrl+C, Claude Code 종료): "⚠ 중단 신호…"  (state.sh 가 중단으로 표시)
#  - 실행 전 오류: "종료 (코드 N, 실행 전 오류 …)"
clean_results() {
  node -e 'const {sanitize}=require(process.argv[1]); process.argv.slice(2).forEach(sanitize)' \
    "$KIT_DIR/bin/evidence.js" "$OUT_FILE" "$ERR_FILE" "$LOG_FILE" "$JSONL_FILE" "$OUT_FILE.screen" "$OUT_FILE.prompt"
}
on_exit() {
  local rc=$?
  [[ -n "${SLOT_FILE:-}" ]] && rm -f "$SLOT_FILE"
  [[ -n "${CLEANED:-}" ]] || clean_results
  [[ -n "${LOGGED_END:-}" ]] && return
  if [[ $rc == 130 ]]; then log "⚠ 중단 신호를 받아 멈춤 (결과를 받지 못함)"
  else log "종료 (코드 $rc, 실행 전 오류 — $ERR_FILE 또는 위 기록 확인)"; fi
}
trap on_exit EXIT
trap 'exit 130' INT TERM HUP
fail() { echo "$1" >&2; log "✖ $1"; exit "${2:-1}"; }
printf '# role=%s engine=%s start_epoch=%s workdir=%s\n' "$ROLE" "$ENGINE" "$START_EPOCH" "$WORKDIR" >> "$LOG_FILE"
[[ -n "$FB_NOTES" ]] && printf '%s\n' "$FB_NOTES" >> "$LOG_FILE"
[[ -n "${SERVICES_FAIL_MSG:-}" ]] && fail "의존 서비스 준비 실패 — $(tail -3 <<<"$SERVICES_FAIL_MSG" | tr '\n' ' ')" 9
(( SERVICES_ON )) && log "의존 서비스 준비됨 (접속 정보를 프롬프트에 붙임)"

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

run_timeout() {
  local dur="$1"; shift
  if command -v timeout >/dev/null 2>&1; then timeout "$dur" "$@"
  elif command -v gtimeout >/dev/null 2>&1; then gtimeout "$dur" "$@"
  else "$@"; fi
}
TIMEOUT_BIN="$(command -v timeout 2>/dev/null || command -v gtimeout 2>/dev/null || true)"
timeout_prefix() {
  local dur="$1"
  if [[ -n "$TIMEOUT_BIN" ]]; then printf '%q %q ' "$TIMEOUT_BIN" "$dur"; fi
}
set_kv_file() {   # $1 파일, $2 키, $3 값 (GNU/BSD sed -i 차이 회피)
  local f="$1" k="$2" v="$3" tmp
  [[ -f "$f" ]] || return 0
  tmp="$(mktemp 2>/dev/null || echo "$f.tmp.$$")"
  awk -v k="$k" -v v="$v" 'index($0, k "=") == 1 { print k "=" v; next } { print }' "$f" > "$tmp" && mv -f "$tmp" "$f"
}

# --- 사용량 확인 (codex·agy): 경고 기준(USAGE_WARN_PERCENT, 기본 90%) 이상이면 알린다 --------
# USAGE_BLOCK="yes" 면 맡기지 않고 종료코드 8 로 멈춘다 (지휘자가 사용자에게 다른 엔진으로 바꿀지 묻는다)
budget_key="BUDGET_$(printf %s "$ENGINE" | tr a-z A-Z)"
if [[ -n "${!budget_key:-}" && ! "${!budget_key}" =~ ^([1-9][0-9]?|100)$ ]]; then fail "사용량 기준 1~100 확인" 2; fi
if [[ "$ENGINE" =~ ^(codex|agy|claude|copilot)$ ]] && [[ "${USAGE_CHECK:-on}" != off || -n "${!budget_key:-}" ]] && command -v node >/dev/null 2>&1; then
  UWARN="$( AK_AGY="$(resolve_bin agy "${AGY_BIN:-}" 2>/dev/null)" USAGE_WARN_PERCENT="${!budget_key:-${USAGE_WARN_PERCENT:-90}}" \
            run_timeout 30 node "$KIT_DIR/bin/usage.js" --engine "$ENGINE" --check 2>&1 >/dev/null )"; URC=$?
  if [[ $URC == 10 ]]; then
    log "⚠ ${UWARN#\[agent-kit\] }"
    echo "$UWARN" >&2
    if [[ "${USAGE_BLOCK:-no}" == "yes" || -n "${!budget_key:-}" ]]; then log "사용량 기준 초과로 위임하지 않음 (USAGE_BLOCK=yes)"; LOGGED_END=1; exit 8; fi
  fi
fi

# --- reviewer 무결성 검사용 스냅샷 -----------------------------------------
snapshot() { git -C "$WORKDIR" status --porcelain 2>/dev/null; git -C "$WORKDIR" rev-parse HEAD 2>/dev/null; }
# 이름이 reviewer 로 끝나는 역할은 읽기 전용이다
IS_REVIEWER=0; [[ "$ROLE" == *reviewer || "$ROLE" == spec-reader || "$ROLE" == github ]] && IS_REVIEWER=1   # 읽기 전용 역할 (github: 지휘자가 모은 자료를 읽고 초안·분석을 보고로)
[[ $IS_REVIEWER == 1 ]] && BEFORE="$(snapshot)"

# --- Herdr 패널 모드 ------------------------------------------------------------
# Claude Code 가 Herdr 패널 안에서 실행 중이면(HERDR_ENV=1), 외부 에이전트를 옆 패널에 띄워
# 실제 작업 화면을 보이게 한다. 실패하면 조용히 백그라운드 모드로 돌아간다.
FULL_PROMPT_FILE="$OUT_FILE.prompt"
printf '%s\n' "$FULL_PROMPT" > "$FULL_PROMPT_FILE"
DONE_FILE="$OUT_FILE.done"; rm -f "$DONE_FILE"
# 지난 화면 기록은 시각을 붙여 보관 (같은 기능·역할의 최근 3개까지) → runs.sh show <이름> --prev 1
if [[ -f "$OUT_FILE.screen" ]]; then
  mv -f "$OUT_FILE.screen" "$OUT_FILE.screen.$(date -r "$OUT_FILE.screen" +%Y%m%d-%H%M%S 2>/dev/null || date +%Y%m%d-%H%M%S)"
  while IFS= read -r _old; do [[ -n "$_old" ]] && rm -f "$_old"; done < <(ls -1t "$OUT_FILE".screen.* 2>/dev/null | tail -n +4)
fi

# Herdr 종류 판별: tui (herdr TUI 패널 안) | core (Herdr App = herdr-core 터미널 안, hc 사용) | 없음
HERDR_KIND=""; HC=""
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
herdr_wanted() {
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
winpath() { cygpath -m "$1" 2>/dev/null || printf '%s' "$1"; }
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

# ---- 배치 방식 (HERDR_PLACEMENT) --------------------------------------------------------
#   smart (기본): 지휘자 옆에 칸을 나눠 연다. 키트 칸이 이미 HERDR_MAX_SPLITS 개 떠 있으면 'agents' 탭 하나에 모은다
#   split       : 항상 지휘자 옆 / agents-tab : 항상 'agents' 탭 / new-tab : 실행마다 새 탭 / child : (App) 사이드바 자식
# 예전 설정 HC_PLACEMENT 는 쓰지 않는다 (HERDR_PLACEMENT 로 바뀜)
PLACEMENT="${HERDR_PLACEMENT:-smart}"
PANE_DIR="$(dirname "$OUT_FILE")"                 # .agents/runs
role_label() { case "$ROLE" in simplifier) echo 정리;; test-writer) echo 테스트;; implementer) echo 구현;; reviewer) echo 리뷰;; doc-writer) echo 문서;; design-reviewer) echo 설계검토;; spec-reader) echo 되읽기;; github) echo GitHub;; doctor) echo 점검;; *) echo "$ROLE";; esac; }
RUN_TITLE="$(basename "$OUT_FILE" .out.md)"; RUN_TITLE="${RUN_TITLE%-$ROLE} · $(role_label) · $ENGINE"   # 002-list · 구현 · agy
[[ "$ENGINE" == watch ]] && RUN_TITLE="${AK_WATCH_LABEL:-$(role_label)} · claude 서브에이전트"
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
AGENTS_TAB_FILE="$PANE_DIR/herdr-agents.tsv"      # 터미널용 Herdr: agents 탭들의 칸 배치 "탭번호<TAB>자리<TAB>칸id"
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
  local runner="$1" limit="$2" before after out new="" waited=0 where
  # 여러 작업이 동시에 자리를 고르지 않게 잠금 (mkdir 은 원자적). 칸을 다 연 뒤 푼다
  PLACE_LOCK="$PANE_DIR/.herdr-place.lock"; local w=0 LOCK_HELD=0
  until mkdir "$PLACE_LOCK" 2>/dev/null; do sleep 0.3; w=$((w+1)); (( w > 100 )) && { rm -rf "$PLACE_LOCK"; mkdir "$PLACE_LOCK" 2>/dev/null; break; }; done
  LOCK_HELD=1
  trap 'if (( LOCK_HELD )); then rmdir "$PLACE_LOCK" 2>/dev/null; LOCK_HELD=0; fi' RETURN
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
to_seconds() { local v="$1"; case "$v" in *h) echo $(( ${v%h}*3600 ));; *m) echo $(( ${v%m}*60 ));; *s) echo "${v%s}";; *) echo "$v";; esac; }
# runner 스크립트 작성: 패널에서 보기 좋게 머리말·꼬리말을 붙이고 종료코드를 DONE_FILE 에 남긴다
# Herdr 에이전트 상태 보고 (OSC 7501, Program Status Protocol).
# Herdr App 은 이 보고를 보내는 터미널만 Agents 목록에 에이전트로 표시한다. codex exec / agy -p 같은 비대화형 실행은
# 스스로 보고하지 않으므로 runner 가 대신 보고한다. 형식: ESC ] 7501 ; state=<s>:app=<app>[:msg=<base64>] ESC \
agent_app_name() { case "$ENGINE" in codex) echo codex ;; agy) echo antigravity ;; copilot) echo copilot ;; watch|claude) echo claude ;; *) echo "$ENGINE" ;; esac; }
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
if [[ -t 0 ]]; then
  if [[ "\$keep" == 0 ]]; then read -r -p '실패 — 확인 후 Enter 를 누르면 닫힙니다 ' _ || true
  else read -r -t "\$keep" -p "Enter 를 누르면 닫힙니다 (자동으로 \$(( keep / 60 ))분 뒤 닫힘) " _ || true; fi
fi
rm -f $(printf '%q' "$OUT_FILE.pane")
RUNNER
}

# --- 동시 실행 수 제한 (MAX_PARALLEL, 기본 4) ------------------------------------
# 외부 엔진 실행이 이미 MAX_PARALLEL 개 돌고 있으면 자리가 날 때까지 기다린다 (사용량이 한꺼번에 차는 것도 막는다)
SLOT_DIR="$PANE_DIR/slots"; mkdir -p "$SLOT_DIR"
slot_count() { local n=0 f; for f in "$SLOT_DIR"/*; do [[ -f "$f" ]] || continue
  if kill -0 "$(cat "$f")" 2>/dev/null; then n=$((n+1)); else rm -f "$f"; fi; done; echo "$n"; }
if [[ ( "$ENGINE" != "claude" || $CLAUDE_CLI == 1 ) && "$ENGINE" != watch && "${MAX_PARALLEL:-4}" -gt 0 ]]; then
  SLOT_FILE="$SLOT_DIR/$(basename "$OUT_FILE" .out.md)"; waited_slot=0
  while :; do
    got=0; w=0
    until mkdir "$SLOT_DIR.lock" 2>/dev/null; do sleep 0.2; w=$((w+1)); (( w > 150 )) && { rm -rf "$SLOT_DIR.lock"; mkdir "$SLOT_DIR.lock" 2>/dev/null; break; }; done
    if (( $(slot_count) < ${MAX_PARALLEL:-4} )); then echo $$ > "$SLOT_FILE"; got=1; fi
    rmdir "$SLOT_DIR.lock" 2>/dev/null
    (( got )) && break
    (( waited_slot == 0 )) && { log "동시 실행 ${MAX_PARALLEL:-4}개가 차서 자리가 날 때까지 대기"; echo "[agent-kit] 동시 실행 ${MAX_PARALLEL:-4}개가 차서 대기 중: $ROLE($ENGINE)" >&2; }
    sleep 5; waited_slot=$((waited_slot+5))
  done
  (( waited_slot > 0 )) && log "대기 끝 (${waited_slot}초)"
fi

if [[ "$ROLE" != doctor && "$ENGINE" != watch && "${BUDGET_DAILY:-0}" != 0 ]]; then
  [[ "$OUT_FILE" == *-"$ROLE".out.md ]] || fail "기능 예산에는 <id>-$ROLE.out.md 이름이 필요합니다" 2
  feature_id="$(basename "${OUT_FILE%-$ROLE.out.md}")"
  (cd "$WORKDIR" && BUDGET_DAILY="$BUDGET_DAILY" node "$KIT_DIR/bin/budget.js" --reserve "$feature_id") || {
    rc=$?
    if [[ $rc == 11 ]]; then
      (cd "$WORKDIR" && bash "$KIT_DIR/bin/autopilot.sh" stop) >/dev/null 2>&1
      log "기능 일일 예산 소진"
    fi
    exit "$rc"
  }
fi
# --- 엔진별 실행 -------------------------------------------------------------
# 칸(Herdr) 없이 실행할 때는 표준 입력을 닫는다(< /dev/null). 지휘자 도구 셸(ak agy·ak codex·ak bg)처럼 터미널이 아닌 곳에서
# 부르면 codex exec 가 "Reading additional input from stdin..." 으로 입력 끝을 기다리며 제한시간까지 멈춘다.
RC=0
case "$ENGINE" in
  codex)
    CODEX="$(resolve_bin codex "${CODEX_BIN:-}")" || fail "codex 실행 파일을 찾지 못했습니다. bash ~/.agent-kit/bin/herdr-check.sh 또는 env.sh --check 로 확인하고, 필요하면 ~/.agent-kit/agents.conf 의 CODEX_BIN 을 지정하세요."
    SANDBOX="workspace-write"
    [[ $IS_REVIEWER == 1 ]] && SANDBOX="read-only"
    # 역할별 추론 강도: CODEX_EFFORT_<ROLE> (설정이 없으면 검토 역할은 medium, 나머지는 codex 기본값)
    EFFORT_VAR="CODEX_EFFORT_${KEY}"
    if [[ -n "${!EFFORT_VAR+x}" ]]; then EFFORT="${!EFFORT_VAR}"
    elif [[ $IS_REVIEWER == 1 ]]; then EFFORT="medium"
    else EFFORT=""; fi
    EFFORT_ARGS=(); [[ -n "$EFFORT" ]] && EFFORT_ARGS=(-c "model_reasoning_effort=\"$EFFORT\"")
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
    MODEL_ARGS=(); MODEL_Q=""; [[ -n "$MODEL" ]] && { MODEL_ARGS=(-m "$MODEL"); MODEL_Q="$(printf '%q ' "${MODEL_ARGS[@]}")"; }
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
    ;;

  agy)
    AGY="$(resolve_bin agy "${AGY_BIN:-}")" || fail "agy 실행 파일을 찾지 못했습니다. PowerShell 에서 (Get-Command agy).Source 로 경로를 확인해 ~/.agent-kit/agents.conf 의 AGY_BIN 에 넣어 주세요."
    # 역할별 제한시간: AGY_TIMEOUT_<ROLE>, 없으면 AGY_TIMEOUT (구현은 테스트를 여러 번 돌리므로 기본 60m)
    TO_VAR="AGY_TIMEOUT_${KEY}"; TO_DEF=30m; [[ $KEY == IMPLEMENTER ]] && TO_DEF=60m
    AGY_TIMEOUT="${!TO_VAR:-${AGY_TIMEOUT:-$TO_DEF}}"
    MODE_ARGS=()
    [[ $IS_REVIEWER == 1 && -n "${AGY_REVIEWER_MODE:-}" ]] && MODE_ARGS=(--mode "$AGY_REVIEWER_MODE")
    AGY_ARGS=(--print-timeout "${AGY_TIMEOUT:-30m}" ${MODE_ARGS[@]+"${MODE_ARGS[@]}"})
    MODEL_ARGS=(); MODEL_Q=""; [[ -n "$MODEL" ]] && { MODEL_ARGS=(--model "$MODEL"); MODEL_Q="$(printf '%q ' "${MODEL_ARGS[@]}")"; }
    # 진행 화면: node 가 있으면 stream-json 이벤트를 실시간으로 풀어서 보여준다 (도구 실행, 응답 텍스트)
    STREAM=0
    if [[ "${AGY_STREAM:-auto}" != "off" ]] && command -v node >/dev/null 2>&1 && [[ -f "$KIT_DIR/bin/agy-stream.js" ]]; then STREAM=1; fi
    log "agy 시작 (모델=${MODEL:-기본}, 제한시간=${AGY_TIMEOUT:-30m}, 진행 표시=$([[ $STREAM == 1 ]] && echo 실시간 || echo '끝날 때 한 번에'))"
    RC=99
    # agy 는 작업 폴더 지정 옵션 대신 현재 폴더를 쓰므로 cd 후 실행한다.
    if herdr_wanted; then
      ARGS_Q="$(printf '%q ' "${AGY_ARGS[@]}")"
      PROMPT_Q="\"\$(cat $(printf '%q' "$FULL_PROMPT_FILE"))\""
      if [[ $STREAM == 1 ]]; then
        CMD="$(printf '%q' "$AGY") $ARGS_Q ${AGY_EXTRA_ARGS:-} $MODEL_Q --output-format stream-json -p $PROMPT_Q 2>>$(printf '%q' "$ERR_FILE") | node $(printf '%q' "$KIT_DIR/bin/agy-stream.js") --log $(printf '%q' "$LOG_FILE") --out $(printf '%q' "$OUT_FILE") --err $(printf '%q' "$ERR_FILE") --raw $(printf '%q' "$JSONL_FILE"); ( exit \$(( \${PIPESTATUS[0]} ? \${PIPESTATUS[0]} : \${PIPESTATUS[1]} )) )"
      else
        CMD="$(printf '%q' "$AGY") $ARGS_Q ${AGY_EXTRA_ARGS:-} $MODEL_Q -p $PROMPT_Q > >(tee $(printf '%q' "$OUT_FILE")) 2> >(tee $(printf '%q' "$ERR_FILE") >&2)"
      fi
      write_runner "$OUT_FILE.run.sh" "$CMD"
      run_in_herdr "$OUT_FILE.run.sh" "$(to_seconds "${AGY_TIMEOUT:-30m}")" || RC=99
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
    ;;

  copilot)
    # GitHub Copilot CLI: copilot -p (비대화형). 권한은 허용 목록으로만 연다 (copilot-args.js — --allow-all-tools 는 쓰지 않음)
    COPILOT="$(resolve_bin copilot "${COPILOT_BIN:-}")" || fail "copilot 실행 파일을 찾지 못했습니다. PowerShell 에서 (Get-Command copilot).Source 로 경로를 확인해 ~/.agent-kit/agents.conf 의 COPILOT_BIN 에 넣어 주세요."
    mapfile -t CP_ARGS < <(node "$KIT_DIR/bin/copilot-args.js" "$ROLE" "$WORKDIR" $( (( SERVICES_ON )) && echo --services) | tr -d '\r')
    [[ ${#CP_ARGS[@]} -gt 0 ]] || fail "copilot 권한 인자를 만들지 못했습니다 (node $KIT_DIR/bin/copilot-args.js)"
    # 역할별 추론 강도: COPILOT_EFFORT_<ROLE> (none|minimal|low|medium|high|xhigh|max, 없으면 모델 기본)
    EFFORT_VAR="COPILOT_EFFORT_${KEY}"; EFFORT="${!EFFORT_VAR:-}"
    [[ -n "$EFFORT" ]] && CP_ARGS+=(--reasoning-effort "$EFFORT")
    MODEL_ARGS=(); MODEL_Q=""; [[ -n "$MODEL" ]] && { MODEL_ARGS=(--model "$MODEL"); MODEL_Q="$(printf '%q ' "${MODEL_ARGS[@]}")"; }
    TO_VAR="COPILOT_TIMEOUT_${KEY}"; TO_DEF=30m; [[ $KEY == IMPLEMENTER ]] && TO_DEF=60m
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
    STREAM_Q="node $(printf '%q' "$KIT_DIR/bin/copilot-stream.js") --log $(printf '%q' "$LOG_FILE") --out $(printf '%q' "$OUT_FILE") --err $(printf '%q' "$ERR_FILE") --raw $(printf '%q' "$JSONL_FILE")"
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
      [[ -n "${APPR_TAMPER:-}" ]] && log "⚠ copilot 실행 중에 승인 토큰이 생기거나 바뀜 → 무효로 돌림: $APPR_TAMPER"
    fi
    rm -f "$APPR_STAMP"
    ;;

  claude)
    # Claude 가 지휘자가 아닐 때: claude -p 를 외부 엔진으로 (프로젝트 .claude/settings.json 의 허용 목록을 따른다)
    CLAUDE="$(command -v claude 2>/dev/null || command -v claude.exe 2>/dev/null)" || fail "claude 실행 파일을 찾지 못했습니다 (Claude Code 설치 확인)."
    TO_VAR="CLAUDE_TIMEOUT_${KEY}"; CTIMEOUT="${!TO_VAR:-${CLAUDE_TIMEOUT:-30m}}"
    if [[ $IS_REVIEWER == 1 ]]; then CL_ARGS=(--permission-mode default --disallowedTools "Edit,Write,NotebookEdit")
    else CL_ARGS=(--permission-mode acceptEdits); fi
    MODEL_ARGS=(); MODEL_Q=""; [[ -n "$MODEL" && "$MODEL" != inherit ]] && { MODEL_ARGS=(--model "$MODEL"); MODEL_Q="$(printf '%q ' "${MODEL_ARGS[@]}")"; }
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
    STREAM_Q="node $(printf '%q' "$KIT_DIR/bin/claude-stream.js") --log $(printf '%q' "$LOG_FILE") --out $(printf '%q' "$OUT_FILE") --err $(printf '%q' "$ERR_FILE") --raw $(printf '%q' "$JSONL_FILE")"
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
    ;;

  watch)
    # Claude 서브에이전트 진행 화면 (subagent-hook.js 가 백그라운드로 부름). Herdr 가 아니면 아무것도 하지 않는다
    [[ -n "${AK_WATCH_CMD:-}" ]] || exit 2
    herdr_wanted || { LOGGED_END=1; exit 0; }
    write_runner "$OUT_FILE.run.sh" "$AK_WATCH_CMD"
    run_in_herdr "$OUT_FILE.run.sh" 86400 || true
    LOGGED_END=1; exit 0
    ;;

  custom)
    CMD_VAR="CUSTOM_${KEY}_CMD"
    TEMPLATE="${!CMD_VAR:-}"
    [[ -n "$TEMPLATE" ]] || { echo "$CMD_VAR is empty in $CONF" >&2; exit 2; }
    CMD="${TEMPLATE//\{WORKDIR\}/$WORKDIR}"
    CMD="${CMD//\{PROMPT_FILE\}/$FULL_PROMPT_FILE}"
    CMD="${CMD//\{OUT_FILE\}/$OUT_FILE}"
    log "custom 명령 시작"
    bash -c "$CMD" < /dev/null 2> "$ERR_FILE"
    RC=$?
    ;;

  *)
    echo "unknown engine '$ENGINE' for role '$ROLE' (use claude|codex|agy|copilot|custom)" >&2
    exit 2
    ;;
esac

# 끝난 뒤 사용량 캐시 갱신 (상태줄에 반영). 기다리지 않는다
if [[ "$ENGINE" == "codex" || "$ENGINE" == "agy" ]] && command -v node >/dev/null 2>&1; then
  ( AK_AGY="${AGY:-}" node "$KIT_DIR/bin/usage.js" --engine "$ENGINE" --json >/dev/null 2>&1 & )
fi
ELAPSED=$(( $(date +%s) - START_EPOCH ))
log "종료 (코드 $RC, 소요 $((ELAPSED/60))분 $((ELAPSED%60))초)"; LOGGED_END=1

clean_results || exit 1
CLEANED=1
if [[ $RC -eq 124 ]]; then
  echo "engine '$ENGINE' timed out after $((ELAPSED/60))m. progress: $LOG_FILE" >&2
  tail -n 10 "$LOG_FILE" >&2
  exit 7
fi

# 추천에 쓸 최근 인증 오류 시각만 보관한다. 오류 내용이나 자격 증명은 저장하지 않는다.
auth_marker="$KIT_DIR/cache/$ENGINE-auth-failed"
if [[ $RC == 0 && -s "$OUT_FILE" && -f "$auth_marker" ]]; then
  rm -f "$auth_marker"
elif [[ $RC != 0 ]] && grep -Eiq 'not logged in|login required|authentication required|please (log in|sign in)|로그인이 필요' "$ERR_FILE"; then
  mkdir -p "$KIT_DIR/cache" && date +%s000 > "$auth_marker"
fi

if [[ $RC -ne 0 ]]; then
  echo "engine '$ENGINE' failed (exit $RC). stderr: $ERR_FILE" >&2
  tail -n 20 "$ERR_FILE" >&2
  exit 1
fi

if [[ ! -s "$OUT_FILE" ]]; then
  echo "engine '$ENGINE' produced no output. stderr: $ERR_FILE" >&2
  exit 1
fi

# --- 사후 검사 ---------------------------------------------------------------
if [[ $IS_REVIEWER == 1 ]]; then
  AFTER="$(snapshot)"
  if [[ "$BEFORE" != "$AFTER" ]]; then
    echo "WARNING: reviewer modified the workdir. Revert it and treat the review with suspicion." >&2
    exit 5
  fi
fi

if [[ "$ROLE" == "doc-writer" ]]; then
  # 이동 전 경로도 검사하고 한글 파일명을 그대로 받는다.
  DOC_STATUS="$(git -C "$WORKDIR" -c core.quotePath=false status --porcelain --no-renames --untracked-files=all)" || exit 6
  OUTSIDE="$(cut -c4- <<< "$DOC_STATUS" | grep -vE "$DOC_ALLOWED" || true)"
  if [[ -n "$OUTSIDE" ]]; then
    echo "WARNING: doc-writer 가 허용 범위 밖의 파일을 변경했습니다 ($DOC_ALLOWED)" >&2
    echo "$OUTSIDE" | sed 's/^/   - /' >&2
    exit 6
  fi
fi

if [[ -n "${APPR_TAMPER:-}" ]]; then
  echo "WARNING: approval tokens were created or changed while copilot was running and have been invalidated: $APPR_TAMPER" >&2
  echo "  (이 실행 중에 사용자가 직접 /approve 했다면 다시 입력하세요. 아니면 작업 폴더의 변경을 의심하고 확인하세요)" >&2
  exit 4
fi

# 승인 없이 거부된 동작이 있으면 종료코드 0 이어도 결과가 불완전할 수 있다 (agy 의 soft-deny 등)
# codex 는 샌드박스가 정상적으로 막는 것이므로 검사하지 않는다
# claude: stderr 의 안내(신뢰 안 된 폴더 등)는 빼고, claude-stream.js 가 남긴 도구 오류 줄만 본다
#   copilot(진행 표시 켬)도 copilot-stream.js 가 남긴 도구 오류 줄만 본다
if [[ "$ENGINE" == claude || ( "$ENGINE" == copilot && "${STREAM:-0}" == 1 ) ]]; then DENY_SRC="$(grep '^tool error' "$ERR_FILE" 2>/dev/null)"; else DENY_SRC="$(cat "$ERR_FILE" 2>/dev/null)"; fi
if [[ "$ENGINE" != "codex" ]] && grep -qiE 'denied|not permitted|requires approval|permission' <<<"$DENY_SRC"; then
  echo "WARNING: some actions may have been denied. Check $ERR_FILE" >&2
  exit 4
fi

exit 0
