#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 역할 배정(엔진·모델) 보기와 바꾸기. /team 스킬이 쓴다. 설정은 ~/.aigongbang/agents.conf 에 저장된다.
#
#   team.sh show [--json|--all]           배정표 (역할 · 엔진 · 모델 · 추론 강도). --all 은 플레이북 역할(번역 등)도
#   team.sh auto [claude|codex|agy|copilot] [--yes]  실행 환경별 추천 (기본 미리보기)
#   team.sh get <role>                    "엔진<TAB>모델" 한 줄 (모델이 없으면 비어 있음) — 스킬·스크립트용
#   team.sh resolve <role> <줄임말>       'neon high' → 그 역할 엔진의 실제 모델 id (이번 한 번만 쓸 때)
#   team.sh set <role> <engine> [model] [--yes]   역할의 엔진(과 모델)을 바꾼다
#   team.sh model <role> <model|default> [--yes]  지금 엔진은 그대로 두고 모델만 바꾼다 (default = 엔진 기본값)
#   team.sh models [engine]               고를 수 있는 모델 목록
#   team.sh check                         규칙 검사만
#   team.sh preset list | show <name> | apply <name> [--yes] | save <name>
#   team.sh disable <engine>              엔진을 못 쓸 때: 그 엔진의 역할을 규칙에 맞게 다른 엔진으로 옮긴다 (전 배정은 보관)
#   team.sh enable <engine>               다시 쓸 수 있을 때: 보관해 둔 배정으로 되돌린다
#   team.sh conductor [codex|agy|copilot <프리셋|off>]  Codex·Antigravity·Copilot 이 지휘할 때 쓸 배정 (agents.<지휘자>.conf, 없으면 agents.conf 그대로)
#   team.sh fallback <role> [--exclude e,e] [--tw e] [--im e] [--rv e] [--strict]   대신 맡을 엔진 하나 (delegate.sh 용, 없으면 종료코드 1)
#
# 종료코드: 0 성공, 2 사용법 오류, 3 규칙 위반으로 거부(테스트 작성자 = 구현자),
#           4 확인 필요(리뷰어 = 구현자, 모르는 모델, 설치 안 된 엔진) — --yes 를 붙이면 그대로 저장
set -uo pipefail

KIT_DIR="${AGENT_KIT_HOME:-$HOME/.aigongbang}"
CONF="$KIT_DIR/agents.conf"
PRESETS="$KIT_DIR/presets"
ROLES=(test-writer implementer reviewer doc-writer design-reviewer spec-reader simplifier github)
# 플레이북 역할(번역 등): 내장 플레이북 폴더의 roles/<역할>.md. agents.conf 키는 TRANSLATOR 처럼 대문자.
# 비워 두면 지침 머리말 default_engine (예: role:implementer = 구현자와 같은 엔진). 프리셋·자동 배정은 개발 역할만 다룬다.
# (머리말의 label·default_engine 만 내장 read 로 읽는다 — role-meta.sh 는 하위 셸을 띄워 상태줄 경로가 느려짐)
PB_ROLES=(); declare -A PB_LABEL=() PB_DEFAULT=() PB_OF=()
for _f in "$KIT_DIR"/reference/playbooks/*/roles/*.md; do
  [[ -f "$_f" ]] || continue
  _r="${_f##*/}"; _r="${_r%.md}"; [[ "$_r" =~ ^[a-z0-9][a-z0-9-]*$ && -z "${PB_OF[$_r]+x}" ]] || continue
  PB_ROLES+=("$_r"); PB_LABEL[$_r]="$_r"; PB_DEFAULT[$_r]=""; _n=0
  while IFS= read -r _l || [[ -n "$_l" ]]; do
    _l="${_l%$'\r'}"
    if (( _n == 0 )); then [[ "${_l#$'\xef\xbb\xbf'}" == --- ]] || break; _n=1; continue; fi
    [[ "$_l" == --- ]] && break
    # [[:space:]] 는 C 로캘에서 0xA0(한글 끝 바이트일 수 있음)도 공백으로 본다 → 공백·탭만 직접 다룬다
    [[ "$_l" =~ ^(label|default_engine):[\ $'\t']*(.*)$ ]] || continue
    _v="${BASH_REMATCH[2]}"; while [[ "$_v" == *' ' || "$_v" == *$'\t' ]]; do _v="${_v%?}"; done
    [[ -n "$_v" ]] || continue
    if [[ ${BASH_REMATCH[1]} == label ]]; then PB_LABEL[$_r]="$_v"; else PB_DEFAULT[$_r]="$_v"; fi
  done < "$_f"
  _p="${_f%/roles/*}"; PB_OF[$_r]="${_p##*/}"
done
unset _f _r _p _l _n _v
ALL_ROLES=("${ROLES[@]}" "${PB_ROLES[@]}")
ENGINES=(claude codex agy copilot custom)
CLAUDE_MODELS=(inherit opus sonnet haiku)

[[ -f "$KIT_DIR/bin/env.sh" ]] && source "$KIT_DIR/bin/env.sh" 2>/dev/null
# 지휘자별 배정: Codex·Antigravity 가 지휘할 때 agents.codex.conf·agents.agy.conf 가 있으면 역할·모델·추론 강도는 그 파일 값을 쓴다 (나머지 설정은 agents.conf)
source "$KIT_DIR/bin/conductor.sh"
OVERLAY="$(ak_overlay_file)"
is_role_key() {
  [[ "$1" =~ ^(AK_NEW_SOLO|TEST_WRITER|IMPLEMENTER|REVIEWER|DOC_WRITER|DESIGN_REVIEWER|SPEC_READER|SIMPLIFIER|GITHUB|[A-Z]+_MODEL_[A-Z_]+|(CODEX|COPILOT)_EFFORT_[A-Z_]+)$ ]] && return 0
  local _r _k; for _r in "${PB_ROLES[@]}"; do up_var _k "$_r"; [[ "$1" == "$_k" ]] && return 0; done
  return 1
}
# 설정 파일을 읽어 변수로 (CR 제거). tr·process substitution 대신 내장 read 로 — Windows Git Bash 는 프로세스 하나에 ~50ms
source_conf() {
  local _t=""
  IFS= read -r -d '' _t < "$1" || true
  eval "${_t//$'\r'/}"
}
load() {
  unset TEST_WRITER IMPLEMENTER REVIEWER DOC_WRITER DESIGN_REVIEWER SPEC_READER SIMPLIFIER GITHUB DISABLED_ENGINES
  local _v _p _n
  for _p in "${PB_ROLES[@]}"; do _n="${_p//-/_}"; _n="${_n^^}"; unset "$_n"; done
  for _v in ${!_DM_*}; do unset "$_v"; done   # default_model_var 기억 지우기
  for _p in CLAUDE CODEX AGY COPILOT CUSTOM; do   # <엔진>_MODEL_<역할> · <엔진>_EFFORT_<역할> (ENGINES 의 대문자)
    eval "_n=\"\${!${_p}_MODEL_*} \${!${_p}_EFFORT_*}\""
    for _v in $_n; do unset "$_v"; done
  done
  [[ -f "$CONF" ]] && source_conf "$CONF"
  [[ -n "$OVERLAY" ]] && source_conf "$OVERLAY"
  if [[ -z "${SIMPLIFIER:-}" ]]; then SIMPLIFIER="${IMPLEMENTER:-claude}"; fi
}
load

mark_team() {
  local c r e
  c="$(ak_conductor)"
  for r in test-writer implementer reviewer doc-writer design-reviewer spec-reader simplifier github; do
    engine_var e "$r"
    if [[ "$e" != "$c" ]]; then set_conf AK_NEW_SOLO off; return; fi
  done
  set_conf AK_NEW_SOLO "$c"
}
# 아래 *_var 함수는 결과를 첫 인자로 준 변수에 넣는다 (printf -v). $(…) 와 tr 을 피해 프로세스를 띄우지 않는다.
# 지역 변수는 _ 로 시작한다 — 호출한 쪽 변수 이름과 겹치면 값이 엉뚱한 곳에 들어가기 때문
_LC=abcdefghijklmnopqrstuvwxyz _UC=ABCDEFGHIJKLMNOPQRSTUVWXYZ
up_var() {   # $1 변수 $2 문자열 → 대문자, '-' → '_'   (test-writer → TEST_WRITER)
  local _s="$2" _o="" _c _p _i
  for ((_i=0; _i<${#_s}; _i++)); do
    _c="${_s:_i:1}"
    case "$_c" in
      -) _o+=_;;
      [abcdefghijklmnopqrstuvwxyz]) _p="${_LC%%"$_c"*}"; _o+="${_UC:${#_p}:1}";;
      *) _o+="$_c";;
    esac
  done
  printf -v "$1" '%s' "$_o"
}
key_of()   { local _k; up_var _k "$1"; echo "$_k"; }               # test-writer -> TEST_WRITER
engine_var() {   # $1 변수 $2 역할
  local _k; up_var _k "$2"
  # github 역할을 비워 두면: Copilot 이 설치돼 있고 꺼져 있지 않으면 copilot, 아니면 claude
  if [[ $_k == GITHUB && -z "${GITHUB:-}" ]]; then
    if installed copilot && ! is_disabled copilot; then printf -v "$1" '%s' copilot; else printf -v "$1" '%s' claude; fi
    return 0
  fi
  # 플레이북 역할을 비워 두면 지침 머리말의 기본 엔진 (delegate.sh 와 같은 규칙)
  if [[ -z "${!_k:-}" && -n "${PB_DEFAULT[$2]:-}" ]]; then
    local _d="${PB_DEFAULT[$2]}" _e
    case "$_d" in
      role:*) engine_var "$1" "${_d#role:}"; return 0;;
      *) for _e in $_d; do if [[ $_e == claude ]] || { installed "$_e" && ! is_disabled "$_e"; }; then printf -v "$1" '%s' "$_e"; return 0; fi; done
         printf -v "$1" '%s' claude; return 0;;
    esac
  fi
  printf -v "$1" '%s' "${!_k:-claude}"
}
engine_of(){ local _e; engine_var _e "$1"; echo "$_e"; }
model_var_name() {   # $1 변수 $2 엔진 $3 역할 → AGY_MODEL_IMPLEMENTER
  local _a _b; up_var _a "$2"; up_var _b "$3"; printf -v "$1" '%s_MODEL_%s' "$_a" "$_b"
}
model_var(){ local _v; model_var_name _v "$1" "$2"; echo "$_v"; }   # agy implementer -> AGY_MODEL_IMPLEMENTER
model_val() {   # $1 변수 $2 엔진 $3 역할 → 그 역할에 지정한 모델 (없으면 빈 값)
  local _n; model_var_name _n "$2" "$3"; printf -v "$1" '%s' "${!_n:-}"
}
model_of() { local _m; model_val _m "$1" "$2"; echo "$_m"; }
engines_now() {   # $1 $2 $3 변수 ← 지금 테스트 작성자·구현자·리뷰어 엔진
  engine_var "$1" test-writer; engine_var "$2" implementer; engine_var "$3" reviewer
}
rules_now() { local _tw _im _rv; engines_now _tw _im _rv; check_rules "$_tw" "$_im" "$_rv"; }
label_var() {
  local _l
  case "$2" in test-writer) _l=테스트;; implementer) _l=구현;; reviewer) _l=리뷰;; doc-writer) _l=문서;; design-reviewer) _l=설계검토;; spec-reader) _l=되읽기;; simplifier) _l=정리;; github) _l=GitHub;; *) _l="${PB_LABEL[$2]:-}";; esac
  printf -v "$1" '%s' "$_l"
}
label_of() { local _l; label_var _l "$1"; echo "$_l"; }
in_list()  { local x="$1"; shift; for y in "$@"; do [[ "$x" == "$y" ]] && return 0; done; return 1; }
default_model() {   # 역할별 모델이 없을 때 실제로 쓰이는 값 (표시용)
  case "$1" in
    codex) local m; m="$(grep -oE -- '-m +[^ ]+|--model[= ]+[^ ]+' <<<"${CODEX_EXTRA_ARGS:-}" | awk '{print $NF}' | sed 's/^--model=//')"
           [[ -z "$m" && -f "$HOME/.codex/config.toml" ]] && m="$(tr -d '\r' < "$HOME/.codex/config.toml" | grep -m1 -E '^model *=' | sed -E 's/^model *= *"?([^"]*)"?.*/\1/')"
           echo "${m:-codex 기본}";;
    agy)   local m; m="$(grep -oE -- '--model[= ]+[^ ]+' <<<"${AGY_EXTRA_ARGS:-}" | sed -E 's/--model[= ]+//')"; echo "${m:-agy 기본}";;
    copilot) local m; m="$(grep -oE -- '--model[= ]+[^ ]+' <<<"${COPILOT_EXTRA_ARGS:-}" | sed -E 's/--model[= ]+//')"
             [[ -z "$m" ]] && m="${COPILOT_MODEL:-}"
             [[ -z "$m" && -f "${COPILOT_HOME:-$HOME/.copilot}/settings.json" ]] && m="$(tr -d '\r' < "${COPILOT_HOME:-$HOME/.copilot}/settings.json" | grep -m1 -oE '"model" *: *"[^"]+"' | sed -E 's/.*"([^"]+)"$/\1/')"
             echo "${m:-copilot 기본}";;
    claude) [[ "$(ak_conductor)" == claude ]] && echo "지휘자와 같음" || echo "Claude Code 기본";;   # Codex·Antigravity 지휘 땐 claude -p 의 기본 모델
    *) echo "-";;
  esac
}

default_model_var() {   # $1 변수 $2 엔진 — 한 번 실행 안에서 엔진마다 한 번만 계산 (load 가 지움)
  local _n="_DM_${2//-/_}"
  [[ -n "${!_n+x}" ]] || printf -v "$_n" '%s' "$(default_model "$2")"
  printf -v "$1" '%s' "${!_n}"
}

# 설정 한 줄 쓰기: 있으면 바꾸고 없으면 맨 끝에 추가 (빈 값이면 그 줄을 지운다)
set_conf() {
  local k="$1" v="$2" line out="" found=0
  local CONF="$CONF"; [[ -n "$OVERLAY" ]] && is_role_key "$k" && CONF="$OVERLAY"   # Codex·Antigravity 지휘 중: 배정은 그 지휘자용 파일에
  # 내장 read 로 줄마다 처리 (CR 제거): 같은 키 줄은 바꾸거나(빈 값이면) 지우고, 없으면 맨 끝에 더한다
  if [[ -f "$CONF" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
      line="${line//$'\r'/}"
      if [[ "$line" == "$k="* ]]; then
        found=1; if [[ -n "$v" ]]; then out+="$k=\"$v\""$'\n'; fi
      else
        out+="$line"$'\n'
      fi
    done < "$CONF"
  fi
  while [[ "$out" == *$'\n\n' ]]; do out="${out%$'\n'}"; done   # 끝의 빈 줄은 하나로 (예전 $(…) 동작과 같게)
  [[ "$out" == $'\n' ]] && out=""
  if [[ $found == 0 && -n "$v" ]]; then out+="$k=\"$v\""$'\n'; fi
  printf '%s' "$out" > "$CONF"
}

INSTALLED_YES=" " INSTALLED_NO=" "   # 한 번 실행 안에서 찾은 결과 기억 (긴 PATH 를 엔진마다 여러 번 훑지 않게)
installed() {   # 엔진 실행 파일이 보이는가 (delegate.sh 만큼 꼼꼼하진 않음: 못 찾아도 경고만)
  local e="$1"
  [[ "$e" == custom ]] && return 0
  [[ "$INSTALLED_YES" == *" $e "* ]] && return 0
  [[ "$INSTALLED_NO" == *" $e "* ]] && return 1
  if installed_find "$e"; then INSTALLED_YES+="$e "; return 0; fi
  INSTALLED_NO+="$e "; return 1
}
installed_find() {
  local e="$1" given gv d f c
  if [[ "$e" == claude ]]; then command -v claude >/dev/null 2>&1 || command -v claude.exe >/dev/null 2>&1; return; fi
  up_var gv "$e"; gv="${gv}_BIN"; given="${!gv:-}"   # CODEX_BIN · AGY_BIN · COPILOT_BIN
  if [[ -n "$given" ]]; then
    [[ -f "$given" ]] && return 0
    [[ -f "$(cygpath -u "$given" 2>/dev/null || echo "$given")" ]] && return 0
  fi
  for c in "$e" "$e.cmd" "$e.exe"; do command -v "$c" >/dev/null 2>&1 && return 0; done
  for d in "${APPDATA:-}/npm" "${APPDATA:-}/fnm/aliases/default" "${LOCALAPPDATA:-}/agy/bin" "${LOCALAPPDATA:-}/Programs/agy" "${LOCALAPPDATA:-}/GitHubCopilotCLI"; do
    for f in "$d/$e"*; do [[ -e "$f" ]] && return 0; done
  done
  return 1
}
agy_bin() {
  if [[ -n "${AGY_BIN:-}" ]]; then cygpath -u "$AGY_BIN" 2>/dev/null || echo "$AGY_BIN"; return; fi
  command -v agy 2>/dev/null || command -v agy.exe 2>/dev/null || { [[ -f "${LOCALAPPDATA:-}/agy/bin/agy.exe" ]] && echo "$LOCALAPPDATA/agy/bin/agy.exe"; }
}

run_timeout() {
  local dur="$1"; shift
  if command -v timeout >/dev/null 2>&1; then timeout "$dur" "$@"
  elif command -v gtimeout >/dev/null 2>&1; then gtimeout "$dur" "$@"
  else "$@"; fi
}
# agy models 출력: "<id>   <표시 이름>" (예: gemini-4-neon-high   Gemini 4 Neon (High)) → "id<TAB>표시 이름"
agy_models_full() {
  local b esc=$'\033'; b="$(agy_bin)"; [[ -n "$b" ]] || return 1
  # AGY_CLI_DISABLE_AUTO_UPDATE: agy 업데이트 점검기가 Windows 에서 띄우는 터미널 창 막기 (usage.js 참고)
  AGY_CLI_DISABLE_AUTO_UPDATE=true run_timeout 20 "$b" models 2>/dev/null | tr -d '\r' | sed -E "s/${esc}\\[[0-9;]*m//g" \
    | awk '$1 ~ /^[a-z0-9][a-z0-9._-]*-[a-z0-9._-]+$/ { id=$1; $1=""; sub(/^[ \t]+/, ""); if (!s[id]++) print id "\t" $0 }'
}
# agy 는 모델 그룹마다 사용 한도가 따로다 (agy usage). id 로 그룹 이름을 붙인다
agy_group() { case "$1" in claude-*|gpt-*|openai-*) echo "Claude·GPT 그룹";; *) echo "Gemini 그룹";; esac; }

list_models() {   # $1 = engine. 한 줄에 하나
  case "$1" in
    claude) printf '%s\n' "${CLAUDE_MODELS[@]}";;
    agy) agy_models_full | cut -f1;;
    codex)
      # Codex CLI 에는 모델 목록 명령이 없어서, 캐시·설정에 남은 이름을 모은다
      { for f in "$HOME/.codex/models_cache.json" "$HOME/.codex/models.json"; do [[ -f "$f" ]] && grep -oE '"(slug|id|model)" *: *"[^"]+"' "$f" | sed -E 's/.*"([^"]+)"$/\1/'; done
        [[ -f "$HOME/.codex/config.toml" ]] && tr -d '\r' < "$HOME/.codex/config.toml" | grep -E '^ *model *=' | sed -E 's/.*= *"?([^"]*)"?.*/\1/'
      } | awk 'NF && !s[$0]++';;
    *) return 1;;
  esac
}
model_known() {   # 0 = 확인됨, 1 = 목록에 없음, 2 = 목록을 못 얻음
  local e="$1" m="$2" list
  [[ -z "$m" ]] && return 0
  if [[ $e == claude ]]; then in_list "$m" "${CLAUDE_MODELS[@]}" || [[ "$m" == claude-* ]]; return; fi
  list="$(list_models "$e" 2>/dev/null)" || return 2
  [[ -z "$list" ]] && return 2
  grep -qxF "$m" <<<"$list"
}

# 규칙 검사. 인자로 가상의 배정(ROLE=ENGINE ...)을 받아 그 결과를 검사한다
check_rules() {
  local tw="$1" im="$2" rv="$3" bad=0
  # 직접 지정한 단독 배정에서만 agy·copilot 의 별도 실행을 허용한다.
  if [[ "$tw" == "$im" && "$im" == "$rv" && ( "$im" == agy || "$im" == copilot ) &&
        "${TEST_WRITER:-}" == "$im" && "${IMPLEMENTER:-}" == "$im" && "${REVIEWER:-}" == "$im" ]]; then
    echo "⚠ $im 단독 구성은 테스트·구현·리뷰를 별도 실행으로 분리합니다." >&2; bad=4
  elif [[ "$tw" == "$im" && ( "$tw" == claude || "$tw" == codex ) ]]; then
    # Claude 서브에이전트·codex exec 는 실행마다 맥락이 따로라 테스트 작성과 구현을 나눌 수는 있다 (한 엔진만 쓸 때)
    echo "⚠ 테스트 작성자와 구현자가 둘 다 $tw 입니다. 서로 다른 실행이라 TDD 는 유지되지만, 같은 모델 계열이라 테스트의 빈틈을 함께 놓칠 수 있습니다." >&2; bad=4
  elif [[ "$tw" == "$im" && "$tw" != custom ]]; then
    echo "✖ 테스트 작성자와 구현자가 둘 다 '$im' 입니다. TDD 가 의미 없어져서 이 배정은 허용하지 않습니다." >&2; bad=3
  fi
  if [[ "$rv" == "$im" && "$rv" != custom && $bad != 3 ]]; then
    if [[ "$rv" == claude ]]; then
      local mr="${CLAUDE_MODEL_REVIEWER:-}" mi="${CLAUDE_MODEL_IMPLEMENTER:-}"
      if [[ "${mr:-inherit}" == "${mi:-inherit}" ]]; then
        echo "⚠ 리뷰어와 구현자가 둘 다 Claude 이고 모델도 같습니다. 리뷰 모델을 다르게 하세요: team.sh model reviewer opus (또는 구현을 sonnet)" >&2
      else echo "⚠ 리뷰어와 구현자가 둘 다 Claude 입니다 (모델은 다름: 구현 ${mi:-기본}, 리뷰 ${mr:-기본}). 다른 회사 모델의 교차 검증은 없습니다." >&2; fi
    elif [[ "$rv" == codex ]]; then
      local er="${CODEX_EFFORT_REVIEWER-medium}" ei="${CODEX_EFFORT_IMPLEMENTER:-}" mr="${CODEX_MODEL_REVIEWER:-}" mi="${CODEX_MODEL_IMPLEMENTER:-}"
      if [[ "$er" == "$ei" && "$mr" == "$mi" ]]; then echo "⚠ 리뷰어와 구현자가 둘 다 Codex 이고 모델·추론 강도도 같습니다. 리뷰를 다르게 하세요: team.sh model reviewer <모델> 또는 CODEX_EFFORT_REVIEWER=\"high\"" >&2
      else echo "⚠ 리뷰어와 구현자가 둘 다 Codex 입니다 (모델·추론 강도는 다름). 다른 회사 모델의 교차 검증은 없습니다." >&2; fi
    else
      echo "⚠ 리뷰어와 구현자가 둘 다 '$im' 입니다. 같은 엔진이 자기 코드를 검토하면 놓치는 게 생깁니다." >&2
    fi
    bad=4
  fi
  return $bad
}

cmd_show() {
  if [[ "${1:-}" == --json ]]; then
    printf '['; local first=1
    for r in "${ALL_ROLES[@]}"; do
      local e m l dv; engine_var e "$r"; model_val m "$e" "$r"; label_var l "$r"; default_model_var dv "$e"
      [[ $first == 1 ]] || printf ','; first=0
      printf '{"role":"%s","label":"%s","engine":"%s","model":"%s","default_model":"%s"}' "$r" "$l" "$e" "$m" "$dv"
    done; printf ']\n'; return
  fi
  printf '%-16s %-8s %-8s %-28s %s\n' 역할 이름 엔진 모델 추론강도
  for r in "${ROLES[@]}"; do
    local e m ef="" l k dv; engine_var e "$r"; model_val m "$e" "$r"; label_var l "$r"; up_var k "$r"
    if [[ $e == codex ]]; then local v="CODEX_EFFORT_$k"; ef="${!v:-}"; [[ -z "$ef" && $r == *reviewer ]] && ef=medium; fi
    if [[ $e == copilot ]]; then local v="COPILOT_EFFORT_$k"; ef="${!v:-}"; fi
    if [[ -z "$m" ]]; then default_model_var dv "$e"; m="($dv)"; fi
    printf '%-16s %-8s %-8s %-28s %s\n' "$r" "$l" "$e" "$m" "${ef:--}"
  done
  local pbr
  if pb_in_use; then
    for pbr in "${PB_ROLES[@]}"; do
      local e m l dv; engine_var e "$pbr"; model_val m "$e" "$pbr"; label_var l "$pbr"
      if [[ -z "$m" ]]; then default_model_var dv "$e"; m="($dv)"; fi
      printf '%-16s %-8s %-8s %-28s %s\n' "$pbr" "$l" "$e" "$m" "${PB_OF[$pbr]} 플레이북"
    done
  elif (( ${#PB_ROLES[@]} )); then echo "  (플레이북 역할 ${#PB_ROLES[*]}개는 기본 배정 — 보기: team.sh show --all)"; fi
  local rules_msg line; rules_msg="$( { rules_now; if pb_in_use; then pb_pairs_check; fi; } 2>&1 >/dev/null)" || true
  if [[ -n "$rules_msg" ]]; then while IFS= read -r line; do echo "  $line"; done <<<"$rules_msg"; fi
  echo "  (괄호 안 모델 = 역할별 지정 없음, 엔진 기본값)"
  local cd cl; cd="$(ak_conductor)"; cl="$(ak_conductor_label "$cd")"
  if [[ -n "$OVERLAY" ]]; then echo "  지휘자: $cl — $cl 지휘용 배정을 쓰는 중 ($OVERLAY). 바꾸기: team.sh conductor $cd <프리셋|off>"
  elif [[ $cd == codex || $cd == agy || $cd == copilot ]]; then echo "  지휘자: $cl — Claude Code 와 같은 배정을 씀 ($cl 지휘용 따로: team.sh conductor $cd $cd-conductor)"; fi
  if [[ -n "${DISABLED_ENGINES:-}" ]]; then echo "  꺼진 엔진: ${DISABLED_ENGINES} (다시 쓰려면 team.sh enable <엔진>)"; fi
}

need_role()   { in_list "${1:-}" "${ALL_ROLES[@]}"   || { echo "역할은 ${ALL_ROLES[*]} 중 하나입니다: '${1:-}'" >&2; exit 2; }; }
# 플레이북의 independent 짝(만든 역할 ↔ 검토 역할)이 같은 엔진이면 경고 (종료코드 4). 개발 역할 짝은 check_rules 가 본다
#   인자: 가상 배정 "역할=엔진" (apply_change 가 바꾸기 전에 검사)
pb_in_use() {   # 플레이북 역할을 직접 배정했거나 --all 로 볼 때만 짝 경고를 낸다 (개발만 하는 사용자에게 소음이 되지 않게)
  local _r _k; [[ "${AK_TEAM_ALL:-}" == 1 ]] && return 0
  for _r in "${PB_ROLES[@]}"; do up_var _k "$_r"; [[ -n "${!_k:-}" ]] && return 0; done
  return 1
}
pb_pairs_check() {
  (( ${#PB_ROLES[@]} )) || return 0
  local a b ea eb rc=0 over="$*" la lb
  while read -r a b; do
    [[ -n "$a" && -n "$b" ]] || continue
    in_list "$a" "${PB_ROLES[@]}" || in_list "$b" "${PB_ROLES[@]}" || continue
    engine_var ea "$a"; engine_var eb "$b"
    [[ " $over " =~ \ $a=([a-z]+)\  ]] && ea="${BASH_REMATCH[1]}"
    [[ " $over " =~ \ $b=([a-z]+)\  ]] && eb="${BASH_REMATCH[1]}"
    if [[ "$ea" == "$eb" && "$ea" != custom ]]; then
      label_var la "$a"; label_var lb "$b"
      echo "⚠ ${la:-$a}($a)·${lb:-$b}($b) 둘 다 '$ea' 입니다. 같은 엔진이 자기 결과를 검토하면 놓치는 게 생깁니다." >&2; rc=4
    fi
  done < <(node "$KIT_DIR/bin/playbook.js" pairs 2>/dev/null)
  return $rc
}
need_engine() { in_list "${1:-}" "${ENGINES[@]}" || { echo "엔진은 ${ENGINES[*]} 중 하나입니다: '${1:-}'" >&2; exit 2; }; }

# 모델 이름 줄임말 풀기: 낱말이 모두 들어간 모델이 하나뿐이면 그 id 를 쓴다
#   예) 'neon high' → gemini-4-neon-high,  'sonnet medium' → claude-sonnet-5-5-medium,  'Gemini 4 Carbon (Low)' → gemini-4-carbon-low
model_hits() {   # $1 engine $2 줄임말 → 맞는 "id<TAB>표시 이름" 줄들
  local e="$1" m="$2" full
  if [[ $e == agy ]]; then full="$(agy_models_full 2>/dev/null)"; else full="$(list_models "$e" 2>/dev/null | awk '{print $0 "\t" $0}')"; fi
  [[ -z "$full" ]] && return 1
  awk -F'\t' -v q="$m" 'BEGIN { q=tolower(q); gsub(/[()]/, " ", q); n=split(q, t, /[ _]+/) }
    { hay=tolower($1 " " $2); gsub(/[-_()]/, " ", hay); delete w; k=split(hay, ws, / +/); for (j=1;j<=k;j++) w[ws[j]]=1
      ok=1; for (i=1;i<=n;i++) if (t[i] != "" && !(t[i] in w)) ok=0; if (ok) print }' <<<"$full"
}
expand_model() {
  local e="$1" m="$2" list hits
  [[ -z "$m" || $e == claude ]] && { echo "$m"; return; }
  list="$(list_models "$e" 2>/dev/null)" || { echo "$m"; return; }
  grep -qxF "$m" <<<"$list" && { echo "$m"; return; }
  hits="$(model_hits "$e" "$m")"
  # 표시 이름이 정확히 같으면 그것, 아니면 하나로 정해질 때만
  local exact; exact="$(awk -F'\t' -v q="$m" 'tolower($2)==tolower(q){print $1}' <<<"$hits" | head -1)"
  if [[ -n "$exact" ]]; then echo "$exact"
  elif [[ -n "$hits" && $(wc -l <<<"$hits") -eq 1 ]]; then cut -f1 <<<"$hits"
  else echo "$m"; fi
}

apply_change() {   # $1 role $2 engine $3 model(빈 값 = 그대로/기본) $4 yes(0/1) $5 model_explicit(0/1)
  local r="$1" e="$2" m="$3" yes="$4" mexp="${5:-0}" rc=0 warn=0
  local tw im rv; engines_now tw im rv
  case "$r" in test-writer) tw="$e";; implementer) im="$e";; reviewer) rv="$e";; esac
  # 모델도 바꾸면 바꾼 뒤의 모델로 검사한다 (예전엔 지금 모델로 검사해, 경고가 권하는 'team.sh model reviewer opus' 가 거부됐음)
  if [[ $mexp == 1 ]]; then local mv; model_var_name mv "$e" "$r"; local "$mv"; if [[ $m == default ]]; then printf -v "$mv" '%s' ""; else printf -v "$mv" '%s' "$m"; fi; fi
  if in_list "$r" "${PB_ROLES[@]}"; then pb_pairs_check "$r=$e" || warn=1   # 플레이북 역할: 그 역할의 짝만 본다
  else
    check_rules "$tw" "$im" "$rv"; rc=$?
    [[ $rc == 3 ]] && exit 3
    [[ $rc == 4 ]] && warn=1
  fi
  installed "$e" || { echo "⚠ '$e' 실행 파일을 찾지 못했습니다. 설치돼 있는지 확인하세요 (bash ~/.aigongbang/bin/herdr-check.sh)." >&2; warn=1; }
  if [[ -n "$m" && "$m" != default ]]; then
    m="$(expand_model "$e" "$m")"
    model_known "$e" "$m"; case $? in
      1) local c; c="$(model_hits "$e" "$3" 2>/dev/null | head -8)"
         if [[ -n "$c" ]]; then echo "✖ '$3' 에 맞는 모델이 여럿입니다. 하나를 골라 다시 지정하세요:" >&2; awk -F'\t' '{printf "    %-32s %s\n", $1, $2}' <<<"$c" >&2; exit 4
         else echo "⚠ '$m' 은(는) $e 모델 목록에 없습니다. 목록: bash ~/.aigongbang/bin/team.sh models $e" >&2; fi
         warn=1;;
      2) echo "ℹ $e 모델 목록을 확인하지 못해 이름을 그대로 저장합니다: $m" >&2;;
    esac
  fi
  if [[ $warn == 1 && $yes != 1 ]]; then echo "확인이 필요해 저장하지 않았습니다. 그래도 바꾸려면 --yes 를 붙이세요." >&2; exit 4; fi
  local old_engine key; engine_var old_engine "$r"; up_var key "$r"
  set_conf "$key" "$e"
  if [[ "$old_engine" != "$e" ]]; then load; mark_team; fi
  if [[ $mexp == 1 ]]; then local mvn; model_var_name mvn "$e" "$r"; if [[ $m == default ]]; then set_conf "$mvn" ""; else set_conf "$mvn" "$m"; fi; fi
  load
  local e2 m2 l2 dv2; engine_var e2 "$r"; model_val m2 "$e2" "$r"; label_var l2 "$r"
  if [[ -z "$m2" ]]; then default_model_var dv2 "$e2"; m2="($dv2)"; fi
  echo "✔ $l2($r): $e2 · 모델 $m2"
}

cmd_preset() {
  mkdir -p "$PRESETS"
  case "${1:-list}" in
    list)
      for f in "$PRESETS"/*.conf; do [[ -f "$f" ]] || continue
        printf '%-14s %s\n' "$(basename "$f" .conf)" "$(tr -d '\r' < "$f" | grep -m1 '^# ' | sed 's/^# //')"; done;;
    show) [[ -f "$PRESETS/${2:-}.conf" ]] || { echo "프리셋 없음: ${2:-}" >&2; exit 2; }; tr -d '\r' < "$PRESETS/$2.conf";;
    apply)
      local f="$PRESETS/${2:-}.conf" yes=0; [[ "${3:-}" == --yes ]] && yes=1
      [[ -f "$f" ]] || { echo "프리셋 없음: ${2:-} (bash ~/.aigongbang/bin/team.sh preset list)" >&2; exit 2; }
      local -A P=(); local line k v
      while IFS= read -r line; do
        line="${line%%#*}"; [[ "$line" =~ ^[[:space:]]*([A-Z_]+)=\"?([^\"]*)\"?[[:space:]]*$ ]] || continue
        P[${BASH_REMATCH[1]}]="${BASH_REMATCH[2]}"
      done < <(tr -d '\r' < "$f")
      local tw="${P[TEST_WRITER]:-$(engine_of test-writer)}" im="${P[IMPLEMENTER]:-$(engine_of implementer)}" rv="${P[REVIEWER]:-$(engine_of reviewer)}" rc
      local CLAUDE_MODEL_REVIEWER="${P[CLAUDE_MODEL_REVIEWER]-${CLAUDE_MODEL_REVIEWER:-}}" CLAUDE_MODEL_IMPLEMENTER="${P[CLAUDE_MODEL_IMPLEMENTER]-${CLAUDE_MODEL_IMPLEMENTER:-}}"
      check_rules "$tw" "$im" "$rv"; rc=$?
      [[ $rc == 3 ]] && exit 3
      [[ $rc == 4 && $yes != 1 ]] && { echo "확인이 필요해 적용하지 않았습니다. 그래도 적용하려면 --yes 를 붙이세요." >&2; exit 4; }
      for k in "${!P[@]}"; do set_conf "$k" "${P[$k]}"; done
      load; mark_team; echo "✔ 프리셋 '$2' 적용"; cmd_show;;
    save)
      [[ "${2:-}" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "프리셋 이름은 영문·숫자·-_ 만: '${2:-}'" >&2; exit 2; }
      { echo "# ${3:-사용자 저장 ($(date '+%Y-%m-%d'))}"
        for r in "${ROLES[@]}"; do local e k m mn; engine_var e "$r"; up_var k "$r"; echo "$k=$e"
          model_val m "$e" "$r"; if [[ -n "$m" ]]; then model_var_name mn "$e" "$r"; echo "$mn=\"$m\""; fi; done
      } > "$PRESETS/$2.conf"
      echo "✔ 지금 배정을 프리셋 '$2' 로 저장: $PRESETS/$2.conf";;
    *) echo "preset list | show <이름> | apply <이름> [--yes] | save <이름> [설명]" >&2; exit 2;;
  esac
}

# ---- 못 쓰는 엔진 (disable / enable / fallback) ---------------------------------------------
SAVED="$KIT_DIR/team.saved.conf"
is_disabled() { [[ " ${DISABLED_ENGINES:-} " == *" $1 "* ]]; }
order_var() { local _k; up_var _k "$2"; _k="FALLBACK_$_k"; printf -v "$1" '%s' "${!_k:-${FALLBACK_ORDER:-codex agy claude}}"; }
order_for() { local _o; order_var _o "$1"; echo "$_o"; }
# 역할 $1 를 대신 맡을 엔진: 순서대로 보며 (꺼짐·제외·설치 안 됨 제외) 규칙 위반 없는 것 > 확인 필요(4)인 것
pick_for() {   # $1 role $2 tw $3 im $4 rv $5 제외(공백 구분) $6 strict(1 = 경고 있는 배정은 고르지 않음)
  local r="$1" tw="$2" im="$3" rv="$4" ex=" ${5:-} " strict="${6:-0}" c t i v rc warnpick="" order
  order_var order "$r"
  for c in $order claude; do
    is_disabled "$c" && continue; [[ "$ex" == *" $c "* ]] && continue; installed "$c" || continue
    t="$tw"; i="$im"; v="$rv"; case "$r" in test-writer) t="$c";; implementer) i="$c";; reviewer) v="$c";; esac
    check_rules "$t" "$i" "$v" 2>/dev/null; rc=$?
    (( rc == 0 )) && { echo "$c"; return 0; }
    (( rc == 4 )) && [[ -z "$warnpick" ]] && warnpick="$c"
  done
  [[ -n "$warnpick" && $strict != 1 ]] && { echo "$warnpick"; return 0; }
  return 1
}
cmd_disable() {
  local e="$1" r k new moved=0 e2 tw im rv l
  need_engine "$e"
  is_disabled "$e" && { echo "이미 꺼져 있습니다: $e"; cmd_show; return 0; }
  local left=0; for x in claude codex agy copilot; do [[ $x != "$e" ]] && ! is_disabled "$x" && installed "$x" && left=1; done
  (( left )) || { echo "✖ 쓸 수 있는 엔진이 하나도 남지 않습니다." >&2; exit 2; }
  if [[ ! -f "$SAVED" ]]; then
    { echo "# team.sh disable 전 배정 ($(date '+%Y-%m-%d %H:%M')) — enable 하면 이것으로 되돌림"
      for r in "${ROLES[@]}"; do engine_var e2 "$r"; up_var k "$r"; echo "$k=$e2"; done; } > "$SAVED"
  fi
  set_conf DISABLED_ENGINES "$(echo ${DISABLED_ENGINES:-} $e)"; load
  for r in "${ROLES[@]}" "${PB_ROLES[@]}"; do
    if in_list "$r" "${PB_ROLES[@]}"; then up_var k "$r"; [[ -n "${!k:-}" ]] || continue; fi   # 비워 둔 플레이북 역할은 기본(다른 역할)을 따라간다
    engine_var e2 "$r"; [[ "$e2" == "$e" ]] || continue
    label_var l "$r"; engines_now tw im rv
    new="$(pick_for "$r" "$tw" "$im" "$rv")" || { echo "✖ $l 을(를) 맡을 엔진이 없습니다" >&2; continue; }
    up_var k "$r"; set_conf "$k" "$new"; load; moved=1
    echo "→ $l($r): $e → $new"
  done
  (( moved )) || echo "($e 가 맡은 역할이 없었습니다)"
  echo "✔ '$e' 끔. 다시 쓸 수 있게 되면: team.sh enable $e"
  cmd_show
}
cmd_enable() {
  local e="$1" rest="" x
  need_engine "$e"
  is_disabled "$e" || { echo "꺼져 있지 않습니다: $e"; return 0; }
  for x in ${DISABLED_ENGINES:-}; do [[ $x != "$e" ]] && rest="$rest $x"; done
  set_conf DISABLED_ENGINES "$(echo $rest)"
  if [[ -f "$SAVED" ]]; then
    local line; while IFS= read -r line; do [[ "$line" =~ ^([A-Z_]+)=(.*)$ ]] && set_conf "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"; done < <(grep -v '^#' "$SAVED")
    load; echo "✔ '$e' 켬. 끄기 전 배정으로 되돌렸습니다."
    if [[ -n "$(echo $rest)" ]]; then   # 아직 꺼진 엔진이 있으면 그 역할만 다시 옮긴다
      local still="$rest"; set_conf DISABLED_ENGINES ""; load
      for x in $still; do cmd_disable "$x" >/dev/null; done; load
      echo "  (아직 꺼져 있는 엔진:$still — 그 역할은 다시 옮김)"
    else rm -f "$SAVED"; fi
  else load; echo "✔ '$e' 켬. (보관된 배정이 없어 배정은 그대로입니다)"; fi
  cmd_show
}

sub="${1:-show}"; shift || true
YES=0; ARGS=(); for a in "$@"; do [[ "$a" == --yes ]] && YES=1 || ARGS+=("$a"); done
case "$sub" in
  show)   if [[ "${ARGS[0]:-}" == --all ]]; then AK_TEAM_ALL=1 cmd_show; else cmd_show "${ARGS[@]+"${ARGS[@]}"}"; fi;;
  auto)
    cd_name="${ARGS[0]:-$(ak_conductor)}"
    case "$cd_name" in claude|codex|agy|copilot) ;; *) echo "지휘자 이름을 확인하세요." >&2; exit 2;; esac
    (( ${#ARGS[@]} <= 1 )) || exit 2
    if [[ "$cd_name" != "$(ak_conductor)" ]]; then
      AK_CONDUCTOR="$cd_name" exec bash "$0" auto $([[ $YES == 1 ]] && echo --yes)
    fi
    mode=preview
    if [[ $YES == 1 ]]; then mode=apply
    elif [[ "${AK_TEAM_START:-}" == 1 && -t 0 && -t 2 ]]; then mode=start; fi
    args=()
    for e in claude codex agy copilot; do
      if is_disabled "$e"; then args+=(off)
      elif [[ "$e" == claude ]]; then
        if installed claude; then args+=(on); else args+=(missing); fi
      elif bash "$KIT_DIR/bin/delegate.sh" --which "$e" >/dev/null 2>&1; then args+=(on)
      else args+=(missing); fi
    done
    for r in "${ROLES[@]}"; do engine_var e "$r"; args+=("$e"); done
    node "$KIT_DIR/bin/team-auto.js" "$mode" "$cd_name" "${USAGE_WARN_PERCENT:-90}" "${args[@]}";;
  resolve) need_role "${ARGS[0]:-}"; [[ -n "${ARGS[1]:-}" ]] || exit 2   # 줄임말 → 실제 모델 이름 (AK_MODEL 용)
          expand_model "$(engine_of "${ARGS[0]}")" "${ARGS[1]}";;
  get)    need_role "${ARGS[0]:-}"; engine_var e "${ARGS[0]}"; model_val m "$e" "${ARGS[0]}"; printf '%s\t%s\n' "$e" "$m";;
  set)    need_role "${ARGS[0]:-}"; need_engine "${ARGS[1]:-}"
          if [[ -n "${ARGS[2]:-}" ]]; then apply_change "${ARGS[0]}" "${ARGS[1]}" "${ARGS[2]}" "$YES" 1
          else apply_change "${ARGS[0]}" "${ARGS[1]}" "" "$YES" 0; fi;;
  model)  need_role "${ARGS[0]:-}"; [[ -n "${ARGS[1]:-}" ]] || { echo "모델 이름이나 default 를 주세요" >&2; exit 2; }
          apply_change "${ARGS[0]}" "$(engine_of "${ARGS[0]}")" "${ARGS[1]}" "$YES" 1;;
  models) IDS=0; [[ "${ARGS[0]:-}" == --ids ]] && { IDS=1; ARGS=("${ARGS[@]:1}"); }
          for e in ${ARGS[0]:-claude codex agy copilot}; do
            if [[ $IDS == 1 ]]; then list_models "$e" 2>/dev/null; continue; fi
            echo "[$e] (지금 기본: $(default_model "$e"))"
            if [[ $e == agy ]] && full="$(agy_models_full 2>/dev/null)" && [[ -n "$full" ]]; then
              while IFS=$'\t' read -r id name; do printf '  %-32s %-28s %s\n' "$id" "$name" "$(agy_group "$id")"; done <<<"$full"
              echo "  (같은 그룹의 모델은 5시간·주간 한도를 함께 씁니다. 줄여 쓰기 가능: 'neon high', 'sonnet medium')"
              continue
            fi
            out="$(list_models "$e" 2>/dev/null)"
            if [[ -n "$out" ]]; then sed 's/^/  /' <<<"$out"
            elif [[ $e == codex ]]; then echo "  (Codex CLI 는 모델 목록 명령이 없습니다. 이름을 직접 적으면 그대로 씁니다)"
            elif [[ $e == copilot ]]; then echo "  (Copilot CLI 는 모델 목록 명령이 없습니다. copilot 안의 /model 에서 이름을 보고 그대로 적으세요. 예: gpt-5.4, auto)"
            else echo "  (목록을 얻지 못했습니다)"; fi
          done;;
  disable) [[ -n "${ARGS[0]:-}" ]] || { echo "엔진 이름을 주세요 (codex·agy·copilot·claude)" >&2; exit 2; }; cmd_disable "${ARGS[0]}";;
  enable)  [[ -n "${ARGS[0]:-}" ]] || { echo "엔진 이름을 주세요" >&2; exit 2; }; cmd_enable "${ARGS[0]}";;
  fallback) need_role "${ARGS[0]:-}"; r="${ARGS[0]}"; engines_now tw im rv; ex=""
          for ((i=1; i<${#ARGS[@]}; i++)); do case "${ARGS[$i]}" in
            --exclude) ex="${ARGS[$((i+1))]//,/ }"; i=$((i+1));; --tw) tw="${ARGS[$((i+1))]}"; i=$((i+1));;
            --im) im="${ARGS[$((i+1))]}"; i=$((i+1));; --rv) rv="${ARGS[$((i+1))]}"; i=$((i+1));; --strict) st=1;; esac; done
          pick_for "$r" "$tw" "$im" "$rv" "$ex" "${st:-0}";;
  disabled) echo "${DISABLED_ENGINES:-}";;
  conductor)
    # team.sh conductor                       지금 지휘자와 쓰는 배정 파일
    # team.sh conductor <codex|agy> <프리셋>   그 지휘자가 지휘할 때 쓸 배정을 프리셋으로 만든다 (agents.<지휘자>.conf)
    # team.sh conductor <codex|agy> off        그 지휘자가 지휘할 때도 agents.conf 를 그대로
    if [[ -z "${ARGS[0]:-}" ]]; then
      echo "지금 지휘자: $(ak_conductor)"
      for c in codex agy copilot; do OVF="$KIT_DIR/agents.$c.conf"; cl="$(ak_conductor_label "$c")"
        if [[ -f "$OVF" ]]; then echo "$cl 지휘용 배정: $OVF ($(sed -n 's/^# 프리셋: //p' "$OVF"))"; else echo "$cl 지휘용 배정: 없음 ($cl 가 지휘해도 agents.conf 배정)"; fi
      done
      exit 0
    fi
    CD="${ARGS[0]}"; [[ $CD == codex || $CD == agy || $CD == copilot ]] || { echo "지휘자별 배정은 codex·agy·copilot 만 지원 (claude 는 agents.conf 그대로)" >&2; exit 2; }
    OVF="$KIT_DIR/agents.$CD.conf"; CL="$(ak_conductor_label "$CD")"
    case "${ARGS[1]:-}" in
      off) rm -f "$OVF"; echo "✔ $CL 지휘 때도 agents.conf 배정을 씁니다";;
      "") [[ -f "$OVF" ]] && cat "$OVF" || echo "(없음)";;
      *) pf="$PRESETS/${ARGS[1]}.conf"; [[ -f "$pf" ]] || { echo "프리셋 없음: ${ARGS[1]} (team.sh preset list)" >&2; exit 2; }
         { echo "# $CL 가 지휘할 때 쓰는 역할 배정 (ak $CD / $CL 자리 비움). agents.conf 의 같은 항목보다 우선"
           echo "# 프리셋: ${ARGS[1]} ($(date '+%Y-%m-%d'))"
           tr -d '\r' < "$pf" | grep -E '^[A-Z_]+=' | while IFS= read -r l; do is_role_key "${l%%=*}" && echo "$l"; done; } > "$OVF"
         echo "✔ $CL 지휘용 배정: 프리셋 '${ARGS[1]}' → $OVF"
         AK_CONDUCTOR=$CD OVERLAY="$OVF"; load; mark_team; rules_now || true
         AK_CONDUCTOR=$CD bash "$0" show;;
    esac;;
  check)  rc=0; rules_now || rc=$?; if pb_in_use; then pb_pairs_check || { (( rc == 3 )) || rc=4; }; fi
          if (( rc == 0 )); then echo "✔ 규칙 위반 없음"; fi; exit $rc;;
  preset) cmd_preset "${ARGS[@]+"${ARGS[@]}"}" $([[ $YES == 1 ]] && echo --yes);;
  -h|--help|help) sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//';;
  *) echo "알 수 없는 명령: $sub (help 참고)" >&2; exit 2;;
esac
