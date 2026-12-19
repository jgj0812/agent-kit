# 역할 지침 머리말 읽기 모듈 (source 전용) — delegate.sh·delegate-herdr.sh·runs.sh 가 쓴다
# 역할 지침(roles/<역할>.md, reference/maintenance.md) 맨 위 --- 사이의 "키: 값" 줄을 읽는다.
# 같은 형식을 role-meta.js 가 node 쪽에서 읽는다 — 키를 더하면 둘 다 고친다 (자체 시험이 두 결과를 대조).
#   label           진행 화면·상태줄에 보이는 이름
#   readonly        true 면 작업 폴더를 고치지 못한다 (고치면 종료코드 5)
#   write_scope     정규식. 비어 있지 않으면 이 밖의 파일을 고칠 때 종료코드 6
#   needs_services  true 면 맡기기 전에 의존 서비스(DB 등)를 띄운다
#   runs_commands   true 면 Copilot 작업자에게 프로젝트 빌드·테스트 명령을 허용한다
#   light           true 면 읽고 요약만 하는 가벼운 역할 — 설정이 없을 때 추론 강도 low, Claude 는 sonnet
#   long_running    true 면 agy·copilot 기본 제한시간 60m (아니면 30m)
#   default_engine  agents.conf 에 배정이 비었을 때: "role:<다른 역할>" 이면 그 역할의 엔진,
#                   엔진 이름 목록이면 쓸 수 있는 첫 엔진 (claude 는 늘 쓸 수 있다). 없으면 claude
# 머리말이 없는 지침은 예전 규칙(이름이 reviewer 로 끝나거나 spec-reader·github 이면 읽기 전용)을 따른다.

_rm_bool() { [[ "$1" == true ]] && echo 1 || echo 0; }

# role_file_of <역할> → 역할 지침 경로. 키트 roles/ 가 먼저, 없으면 내장 플레이북의 roles/ (이름은 겹치지 않게 ak playbook check 가 지킴)
role_file_of() {
  local kit="${KIT_DIR:-${AGENT_KIT_HOME:-$HOME/.aigongbang}}" f
  [[ "$1" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { printf '%s/roles/%s.md' "$kit" "$1"; return 0; }
  if [[ ! -f "$kit/roles/$1.md" ]]; then
    for f in "$kit"/reference/playbooks/*/roles/"$1".md; do [[ -f "$f" ]] && { printf '%s' "$f"; return 0; }; done
  fi
  printf '%s/roles/%s.md' "$kit" "$1"
}

# role_meta_read <지침 파일> [역할 이름] → RM_HAS RM_LABEL RM_READONLY RM_WRITE_SCOPE RM_NEEDS_SERVICES
#                                          RM_RUNS_COMMANDS RM_LIGHT RM_LONG_RUNNING RM_DEFAULT_ENGINE
role_meta_read() {
  local f="$1" name="${2:-}" line k v n=0 closed=0
  local -A kv=()
  [[ -z "$name" ]] && { name="${f##*/}"; name="${name%.md}"; }
  if [[ -f "$f" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
      line="${line%$'\r'}"
      if (( n == 0 )); then line="${line#$'\xef\xbb\xbf'}"; [[ "$line" == --- ]] || break; n=1; continue; fi
      [[ "$line" == --- ]] && { closed=1; break; }
      [[ "$line" =~ ^([a-z_]+):[\ $'\t']*(.*)$ ]] || continue
      # 끝 공백 지우기: [[:space:]] 는 C 로캘에서 0xA0(한글 끝 바이트일 수 있음)도 공백으로 봐 글자가 깨진다 → 공백·탭만
      k="${BASH_REMATCH[1]}"; v="${BASH_REMATCH[2]}"; while [[ "$v" == *' ' || "$v" == *$'\t' ]]; do v="${v%?}"; done
      kv[$k]="$v"
    done < "$f"
  fi
  RM_HAS=$closed
  if (( closed )); then
    RM_LABEL="${kv[label]:-$name}"
    RM_READONLY="$(_rm_bool "${kv[readonly]:-}")"
    RM_WRITE_SCOPE="${kv[write_scope]:-}"
    RM_NEEDS_SERVICES="$(_rm_bool "${kv[needs_services]:-}")"
    RM_RUNS_COMMANDS="$(_rm_bool "${kv[runs_commands]:-}")"
    RM_LIGHT="$(_rm_bool "${kv[light]:-}")"
    RM_LONG_RUNNING="$(_rm_bool "${kv[long_running]:-}")"
    RM_DEFAULT_ENGINE="${kv[default_engine]:-}"
  else
    RM_LABEL="$name"; RM_WRITE_SCOPE=""; RM_NEEDS_SERVICES=0; RM_RUNS_COMMANDS=0; RM_LIGHT=0; RM_LONG_RUNNING=0; RM_DEFAULT_ENGINE=""
    RM_READONLY=0; [[ "$name" == *reviewer || "$name" == spec-reader || "$name" == github ]] && RM_READONLY=1
  fi
  return 0
}

# role_meta_body <지침 파일> → 머리말을 뺀 본문 (작업자 프롬프트에 붙인다)
role_meta_body() {
  local f="$1"
  [[ -f "$f" ]] || return 0
  role_meta_read "$f"
  if (( RM_HAS )); then
    awk 'NR==1 { sub(/^\xef\xbb\xbf/, ""); sub(/\r$/, ""); if ($0 == "---") { h = 1; next } }
         h == 1 { l = $0; sub(/\r$/, "", l); if (l == "---") h = 2; next }
         h == 2 && !started && /^[ \t\r]*$/ { next }
         { started = 1; print }' "$f"
  else
    cat "$f"
  fi
}

# role_meta_label <역할> → 화면에 보일 이름 (지침이 없으면 역할 이름 그대로, 비었으면 ?)
declare -gA _RM_LABELS=() 2>/dev/null || true
role_meta_label() {
  local r="${1:-}"
  [[ -z "$r" ]] && { echo "?"; return 0; }
  if [[ -z "${_RM_LABELS[$r]+x}" ]]; then
    # 지금 역할의 RM_* 값을 건드리지 않도록 저장했다가 되돌린다
    local -a saved=("${RM_HAS-}" "${RM_LABEL-}" "${RM_READONLY-}" "${RM_WRITE_SCOPE-}" "${RM_NEEDS_SERVICES-}" "${RM_RUNS_COMMANDS-}" "${RM_LIGHT-}" "${RM_LONG_RUNNING-}" "${RM_DEFAULT_ENGINE-}")
    role_meta_read "$(role_file_of "$r")" "$r"
    _RM_LABELS[$r]="$RM_LABEL"
    RM_HAS="${saved[0]}" RM_LABEL="${saved[1]}" RM_READONLY="${saved[2]}" RM_WRITE_SCOPE="${saved[3]}" RM_NEEDS_SERVICES="${saved[4]}"
    RM_RUNS_COMMANDS="${saved[5]}" RM_LIGHT="${saved[6]}" RM_LONG_RUNNING="${saved[7]}" RM_DEFAULT_ENGINE="${saved[8]}"
  fi
  echo "${_RM_LABELS[$r]}"
}
