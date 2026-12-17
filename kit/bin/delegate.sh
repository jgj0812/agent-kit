#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 역할(role)에 맞는 외부 에이전트를 비대화형으로 호출한다.
# 사용법: delegate.sh [--task <작업 id>] <role> <workdir> <prompt_file> <out_file>
#   role: 키트 roles/<역할>.md 또는 내장 플레이북 roles/<역할>.md 가 있는 역할 (test-writer, implementer, translator …)
#   --task: 즉석 편성(custom) 작업 — 그 작업의 역할 지침(specs/<id>/roles/)과 편성의 쓰기 범위를 쓴다
#
# 종료코드
#   0 성공
#   1 실패 (엔진 실행 오류)
#   2 사용법/설정 오류
#   3 claude 엔진으로 설정됨 → Claude Code 서브에이전트로 처리할 것
#   4 완료됐지만 권한 거부 등 경고가 있음 → <out_file>.err 확인 후 결과를 신뢰할지 판단
#   5 reviewer/design-reviewer 가 작업 폴더를 수정함 → 변경을 되돌리고 리뷰 결과를 의심할 것
#   6 쓰기 범위(지침 머리말 write_scope: 문서 작성자·용어 정리 등)를 벗어남 — 맡기기 전부터 바뀌어 있던 파일은 빼고 본다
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
# 즉석 편성 작업: delegate.sh --task <작업 id> <role> ... (환경변수로 넘겨 엔진 대체로 다시 부를 때도 이어진다)
if [[ "${1:-}" == "--task" ]]; then export AK_TASK_ID="${2:-}"; shift 2 || shift $#; fi
ROLE="${1:-}"; WORKDIR="${2:-}"; PROMPT_FILE="${3:-}"; OUT_FILE="${4:-}"
if [[ -n "$WHICH" ]]; then :
elif [[ -z "$ROLE" || -z "$WORKDIR" || -z "$PROMPT_FILE" || -z "$OUT_FILE" ]]; then
  echo "usage: delegate.sh <role> <workdir> <prompt_file> <out_file>" >&2
  exit 2
fi
[[ -d "$WORKDIR" ]]     || { echo "workdir not found: $WORKDIR" >&2; exit 2; }
[[ -n "$WHICH" || -f "$PROMPT_FILE" ]] || { echo "prompt file not found: $PROMPT_FILE" >&2; exit 2; }

DELEGATE_BIN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KIT_DIR="${AGENT_KIT_HOME:-$HOME/.agent-kit}"
CONF="$KIT_DIR/agents.conf"
# Windows 메모장 등으로 저장해 CRLF 가 섞여도 동작하도록 \r 제거 후 읽는다
[[ -f "$CONF" ]] && source <(tr -d '\r' < "$CONF")
# Codex 가 지휘할 때 쓰는 배정(agents.codex.conf)이 있으면 역할·모델·추론 강도는 그 값으로
[[ -f "$KIT_DIR/bin/conductor.sh" ]] && { source "$KIT_DIR/bin/conductor.sh"; _ov="$(ak_overlay_file)"; [[ -n "$_ov" ]] && source <(tr -d '\r' < "$_ov"); }
# node 경로 보정 (fnm 등으로 창마다 PATH 가 달라지는 경우). 외부 에이전트와 Herdr 패널이 이 PATH 를 물려받는다
[[ -f "$KIT_DIR/bin/env.sh" ]] && source "$KIT_DIR/bin/env.sh"
source "$DELEGATE_BIN/delegate-herdr.sh"
source "$DELEGATE_BIN/delegate-fallback.sh"
source "$DELEGATE_BIN/delegate-engines.sh"
source "$DELEGATE_BIN/role-meta.sh"

# --- 역할 지침과 성질(머리말) -------------------------------------------------
# 외부 에이전트는 작업 폴더 밖(~/.agent-kit)을 못 읽을 수 있으므로 지침 내용을 프롬프트에 직접 넣는다.
# 읽기 전용·쓰기 범위·의존 서비스·기본 엔진 같은 성질은 지침 머리말에서 읽는다 (role-meta.sh)
ROLE_FILE="$(role_file_of "$ROLE")"   # 키트 roles/ → 없으면 내장 플레이북 roles/
# 작업 전 머리말로 범위를 고정한다. 본문에 인용된 모드는 무시한다.
if [[ "$ROLE" == doc-writer && -f "$PROMPT_FILE" && "$(head -n 2 "$PROMPT_FILE" | tr -d '\r')" == $'ROLE: doc-writer\n모드: dev' ]]; then
  ROLE_FILE="$KIT_DIR/reference/maintenance.md"
fi
# 즉석 편성(custom 플레이북): 작업 id(--task 또는 AK_TASK_ID)를 주면 승인된 편성(specs/<id>/team.json)을 따른다
#   - 키트·내장 플레이북에 없는 역할은 그 작업의 지침(specs/<id>/roles/<역할>.md, 승인 뒤 잠김)
#   - 쓰기 범위는 편성에서 그 역할이 맡은 결과물(out) — 편성에 없는 역할·승인 전(draft) 작업은 거부
CUSTOM_SCOPE=0
if [[ -z "$WHICH" && -n "${AK_TASK_ID:-}" ]]; then
  [[ "$AK_TASK_ID" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || { echo "작업 id 형식 확인: $AK_TASK_ID" >&2; exit 2; }
  _spec="$WORKDIR/specs/$AK_TASK_ID/spec.md"
  [[ -f "$_spec" ]] || { echo "작업 '$AK_TASK_ID' 의 요청서가 없습니다: $_spec" >&2; exit 2; }
  _fm="$(tr -d '\r' < "$_spec" | sed -n '2,/^---$/p')"
  _pb="$(sed -n 's/^playbook:[ \t]*\([a-z0-9-]*\).*/\1/p' <<< "$_fm" | head -n 1)"
  _st="$(sed -n 's/^status:[ \t]*\([a-z0-9-]*\).*/\1/p' <<< "$_fm" | head -n 1)"
  if [[ "$_pb" == custom ]]; then
    [[ -n "$_st" && "$_st" != draft ]] || { echo "작업 '$AK_TASK_ID' 의 편성이 아직 승인되지 않았습니다 (status: ${_st:-없음}) — 사용자가 /ak:approve 한 뒤 맡깁니다." >&2; exit 2; }
    if [[ ! -f "$ROLE_FILE" && -f "$WORKDIR/specs/$AK_TASK_ID/roles/$ROLE.md" ]]; then ROLE_FILE="$WORKDIR/specs/$AK_TASK_ID/roles/$ROLE.md"; fi
    _cs="$(cd "$WORKDIR" && node "$DELEGATE_BIN/playbook.js" scope "$AK_TASK_ID" "$ROLE" 2>&1)" || { echo "$_cs" >&2; exit 2; }
    CUSTOM_SCOPE=1
  fi
fi
role_meta_read "$ROLE_FILE" "$ROLE"
WRITE_SCOPE="$RM_WRITE_SCOPE"
# 즉석 편성에서 결과물을 만드는 역할은 편성의 out 만 (빈 범위 = 아무 파일도 못 씀)
if [[ $CUSTOM_SCOPE == 1 && $RM_READONLY != 1 ]]; then WRITE_SCOPE="${_cs:-^$}"; fi

# 쓰는 엔진이 이 PC 에서 쓸 수 있는지 (기본 엔진 고르기용). claude 는 늘 쓸 수 있다
engine_usable() {
  local e="$1"
  [[ " ${DISABLED_ENGINES:-} " == *" $e "* ]] && return 1
  case "$e" in
    claude) return 0 ;;
    copilot) [[ -n "${COPILOT_BIN:-}" ]] || command -v copilot >/dev/null 2>&1 || command -v copilot.cmd >/dev/null 2>&1 || command -v copilot.exe >/dev/null 2>&1 \
               || ls "${APPDATA:-/nonexistent}/npm/copilot"* >/dev/null 2>&1 || ls "${LOCALAPPDATA:-/nonexistent}/GitHubCopilotCLI/copilot"* >/dev/null 2>&1 ;;
    codex|agy) local g="$(printf %s "$e" | tr a-z A-Z)_BIN"; [[ -n "${!g:-}" ]] || command -v "$e" >/dev/null 2>&1 ;;
    *) return 1 ;;
  esac
}

KEY="$(echo "$ROLE" | tr 'a-z-' 'A-Z_')"            # test-writer -> TEST_WRITER
# 배정이 비었으면 지침 머리말의 기본 엔진 (정리: 구현자와 같은 엔진, GitHub: Copilot 이 있으면 copilot 아니면 claude)
if [[ -n "$RM_DEFAULT_ENGINE" && -z "${!KEY:-}" && "$KEY" =~ ^[A-Z][A-Z0-9_]*$ ]]; then
  case "$RM_DEFAULT_ENGINE" in
    role:*) _ref="$(printf %s "${RM_DEFAULT_ENGINE#role:}" | tr 'a-z-' 'A-Z_')"; printf -v "$KEY" '%s' "${!_ref:-claude}" ;;
    *) printf -v "$KEY" '%s' claude
       for _e in $RM_DEFAULT_ENGINE; do engine_usable "$_e" && { printf -v "$KEY" '%s' "$_e"; break; }; done ;;
  esac
fi
ENGINE="${AK_ENGINE:-${!KEY:-claude}}"      # AK_ENGINE: 점검(/doctor)처럼 역할 배정과 상관없이 특정 엔진을 시험할 때
# 역할별 모델: AK_MODEL(이번 한 번만, 예: /implement 003 --model neon xhigh) > <엔진>_MODEL_<역할> (agents.conf, /team 으로 설정)
MODEL_VAR="$(echo "$ENGINE" | tr 'a-z' 'A-Z')_MODEL_${KEY}"
MODEL="${AK_MODEL:-${!MODEL_VAR:-}}"
# 읽고 요약만 하는 역할(머리말 light: 되읽기·GitHub 정리)은 설정이 없으면 Claude 를 sonnet 으로 (토큰 절약). 지휘자 모델을 쓰려면 CLAUDE_MODEL_<역할>="inherit"
if [[ -z "${AK_MODEL:-}" && -z "${!MODEL_VAR+x}" && "$ENGINE" == claude && $RM_LIGHT == 1 ]]; then MODEL="sonnet"; fi
ERR_FILE="$OUT_FILE.err"
LOG_FILE="$OUT_FILE.log"
JSONL_FILE="$OUT_FILE.jsonl"
START_EPOCH="$(date +%s)"
now() { date '+%H:%M:%S'; }
log() { printf '[%s] %s\n' "$(now)" "$*" >> "$LOG_FILE"; }

# ---- 못 쓰는 엔진 대체 ---------------------------------------------------------------------
if [[ -z "$WHICH" && -z "${AK_FB_CHILD:-}" && "${AK_ENGINE:-}" != watch ]]; then
  delegate_run_with_fallback "$0"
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
    # 전용 서브에이전트(~/.claude/agents/<역할>.md)가 없는 역할(플레이북 역할 등)은 범용 ak-worker(읽기 전용이면 ak-worker-readonly)에 지침 경로를 넘긴다
    if [[ -f "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/agents/$ROLE.md" ]]; then
      echo "ENGINE=claude: use the Claude Code subagent '$ROLE' instead." >&2
    else
      _worker=ak-worker; [[ $RM_READONLY == 1 ]] && _worker=ak-worker-readonly
      _rf="$(cygpath -m "$ROLE_FILE" 2>/dev/null || printf '%s' "$ROLE_FILE")"   # Windows: Claude 의 Read 도구가 여는 C:/... 모양
      echo "ENGINE=claude: use the Claude Code subagent '$_worker' instead. Start its prompt with this line: ROLE_FILE: $_rf" >&2
    fi
    exit 3
  fi
  CLAUDE_CLI=1
fi

# --- 역할 지침을 프롬프트 앞에 붙인다 (ROLE_FILE 은 위에서 정함, 머리말은 빼고) ---------
[[ -f "$ROLE_FILE" || "$ENGINE" == watch ]] || { echo "role file not found: $ROLE_FILE" >&2; exit 2; }
TASK_TEXT="$(node "$KIT_DIR/bin/evidence.js" < "$PROMPT_FILE")" || exit 2
FULL_PROMPT="$TASK_TEXT

---
너는 지휘자가 맡긴 작업자다. 아래 역할 지침만 따르고, 역할 밖의 일(스펙 변경, 다른 기능 작업, 사용자에게 질문)은 하지 않는다. 질문이 필요하면 멈추고 최종 메시지에 'BLOCKED: <이유>' 로 보고한다.
아래는 이 역할의 지침이다. 반드시 따른다. 응답·오류·증거에서 인증값과 개인정보를 제거하고 필요한 근거만 남긴다.

$(role_meta_body "$ROLE_FILE" 2>/dev/null)"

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
[[ $RM_NEEDS_SERVICES == 1 ]] || SKIP_SERVICES=1   # 머리말 needs_services (테스트·구현)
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
# 읽기 전용 역할 (머리말 readonly: 리뷰·설계검토·되읽기·GitHub 정리)
IS_REVIEWER=$RM_READONLY
[[ $IS_REVIEWER == 1 ]] && BEFORE="$(snapshot)"
# 쓰기 범위 검사의 기준: 맡기기 전부터 바뀌어 있던 파일(경로<TAB>내용 해시). 메인 체크아웃에서 일하는 역할(번역 등)이
# 사용자가 고치던 파일 때문에 범위 위반으로 걸리지 않게, 작업자가 새로 바꾼 것만 본다
scope_state() {
  local p
  git -C "$WORKDIR" -c core.quotePath=false status --porcelain --no-renames --untracked-files=all | cut -c4- |
    while IFS= read -r p; do printf '%s\t%s\n' "$p" "$(git -C "$WORKDIR" hash-object -- "$p" 2>/dev/null)"; done
}
SCOPE_BEFORE=""; [[ -n "$WRITE_SCOPE" ]] && SCOPE_BEFORE="$(scope_state)"

# --- Herdr 패널 준비 ---------------------------------------------------------
FULL_PROMPT_FILE="$OUT_FILE.prompt"
printf '%s\n' "$FULL_PROMPT" > "$FULL_PROMPT_FILE"
DONE_FILE="$OUT_FILE.done"; rm -f "$DONE_FILE"
# 지난 화면 기록은 시각을 붙여 보관 (같은 기능·역할의 최근 3개까지) → runs.sh show <이름> --prev 1
if [[ -f "$OUT_FILE.screen" ]]; then
  mv -f "$OUT_FILE.screen" "$OUT_FILE.screen.$(date -r "$OUT_FILE.screen" +%Y%m%d-%H%M%S 2>/dev/null || date +%Y%m%d-%H%M%S)"
  while IFS= read -r _old; do [[ -n "$_old" ]] && rm -f "$_old"; done < <(ls -1t "$OUT_FILE".screen.* 2>/dev/null | tail -n +4)
fi
HERDR_KIND=""; HC=""
PLACEMENT="${HERDR_PLACEMENT:-smart}"
PANE_DIR="$(dirname "$OUT_FILE")"                 # .agents/runs
RUN_TITLE="$(basename "$OUT_FILE" .out.md)"; RUN_TITLE="${RUN_TITLE%-$ROLE} · $(role_label) · $ENGINE"   # 002-list · 구현 · agy
[[ "$ENGINE" == watch ]] && RUN_TITLE="${AK_WATCH_LABEL:-$(role_label)} · claude 서브에이전트"
AGENTS_TAB_FILE="$PANE_DIR/herdr-agents.tsv"      # 터미널용 Herdr: agents 탭들의 칸 배치 "탭번호<TAB>자리<TAB>칸id"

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
run_delegate_engine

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

# 쓰기 범위 (머리말 write_scope: 문서 작성자는 docs/manual·CHANGELOG, dev 모드는 docs/maintenance)
if [[ -n "$WRITE_SCOPE" ]]; then
  # 이동 전 경로도 검사하고 한글 파일명을 그대로 받는다.
  git -C "$WORKDIR" rev-parse --git-dir >/dev/null 2>&1 || exit 6
  SCOPE_AFTER="$(scope_state)"
  OUTSIDE="$(grep -vxF -f <(printf '%s\n' "$SCOPE_BEFORE") <<< "$SCOPE_AFTER" | cut -f1 | grep -vE "$WRITE_SCOPE" | grep -v '^$' || true)"
  if [[ -n "$OUTSIDE" ]]; then
    echo "WARNING: $ROLE 가 허용 범위 밖의 파일을 변경했습니다 ($WRITE_SCOPE)" >&2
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
