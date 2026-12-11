#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# GitHub 연동 (1.26: 모드·동기화·설계 확인 — push·머지는 아직 없음). 설정: 프로젝트 .agents/project.conf 의 GITHUB_FLOW 등
#   github.sh status                 모드·원격·로컬 main 과 원격의 차이 (네트워크 안 씀)
#   github.sh mode [off|solo|team]   모드 보기 / 바꾸기 (project.conf 를 고침 — 커밋은 부른 쪽이)
#   github.sh sync                   작업 전 동기화: fetch → 로컬 main fast-forward → 설계 확인 1단계
#   github.sh design-check [--ack]   설계 확인 1단계만 (fetch 없이) / --ack: 확인 기준점을 지금 원격 main 으로 옮김
# sync·design-check 는 사람용 줄 뒤에 기계용 줄을 낸다:
#   AK_SYNC=off|uptodate|ff|ahead|diverged|dirty|elsewhere|offline|no-remote|no-remote-branch
#   AK_DESIGN=off|baseline|none|check|reset   (check 이면 AK_DESIGN_FILE=<키트 밖 변경 목록>)
# 종료코드: 0 (위 상태들은 모두 0 — 작업을 막지 않는다), 2 사용법, 3 키트 프로젝트가 아님·설정 불가
set -u
BIN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "git 저장소가 아닙니다: $(pwd)" >&2; exit 3; }
MAIN="$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)")"
CONF="$MAIN/.agents/project.conf"
[[ -f "$CONF" ]] || { echo "키트 프로젝트가 아닙니다 (.agents/project.conf 없음): $MAIN" >&2; exit 3; }
GITHUB_FLOW="off"; MAIN_BRANCH="main"
source <(tr -d '\r' < "$CONF")
MB="${MAIN_BRANCH:-main}"; REM="origin/$MB"
STATE="$(git -C "$MAIN" rev-parse --path-format=absolute --git-common-dir)/agent-kit"   # 사람·PC 마다 다른 기록 (커밋 안 됨)
CKF="$STATE/design-checked"
g() { git -C "$MAIN" "$@"; }
journal() { bash "$BIN/journal.sh" - github "$1" >/dev/null 2>&1 || true; }
remote_url() { g remote get-url origin 2>/dev/null; }
is_github() { [[ "$(remote_url)" =~ github\.com[:/] ]]; }

# 키트를 거쳤는지: specs/·docs/design/ 를 같이 바꿨거나, 키트가 main 에 남기는 커밋 모양(merge(<id>): …, Agent-Kit: 꼬리말)
kit_commit() {   # $1 커밋, $2 바뀐 파일 목록
  grep -qE '^(specs|docs/design)/' <<<"$2" && return 0
  local msg; msg="$(g log -1 --format=%B "$1")"
  grep -qE '^merge\([^)]+\):' <<<"$msg" && return 0
  grep -qE '^Agent-Kit:' <<<"$msg" && return 0
  return 1
}
code_files() {   # 문서·키트 파일을 뺀 나머지 (설계와 어긋날 수 있는 것)
  grep -vE '^(specs|docs|\.agents|\.githooks|\.claude|\.github)/|\.md$' <<<"$1" || true
}

# 설계 확인 1단계: 기준점 이후 원격 main 에 들어온 커밋 중 키트를 거치지 않은 코드 변경을 고른다.
# 내 커밋(작성자 이메일 = 이 저장소의 git user.email)은 뺀다 — 내가 다른 PC 에서 키트 없이 고친 것도 빠진다.
design_check() {
  local tip ck list="" n=0 c files code me
  me="$(g config user.email | tr '[:upper:]' '[:lower:]')"
  tip="$(g rev-parse -q --verify "$REM^{commit}")" || { echo "AK_DESIGN=off"; return; }
  mkdir -p "$STATE"
  ck="$(tr -d '\r\n' 2>/dev/null < "$CKF")"
  if [[ -z "$ck" ]]; then
    echo "$tip" > "$CKF"; echo "설계 확인: 처음이라 지금 원격 main($(g rev-parse --short "$tip"))을 기준점으로 기록했습니다."
    echo "AK_DESIGN=baseline"; return
  fi
  if ! g merge-base --is-ancestor "$ck" "$tip" 2>/dev/null; then
    echo "$tip" > "$CKF"; echo "⚠ 설계 확인: 원격 main 기록이 바뀌어(강제 push 등) 이전 기준점을 찾지 못했습니다. 지금을 새 기준점으로 기록했습니다."
    journal "설계 확인 기준점 재설정 (원격 기록 바뀜)"; echo "AK_DESIGN=reset"; return
  fi
  while read -r c; do
    [[ -n "$c" ]] || continue
    g rev-parse -q --verify "$c^1" >/dev/null || continue
    [[ -n "$me" && "$(g log -1 --format=%ae "$c" | tr '[:upper:]' '[:lower:]')" == "$me" ]] && continue
    files="$(g diff --name-only "$c^1" "$c")"
    kit_commit "$c" "$files" && continue
    code="$(code_files "$files")"; [[ -n "$code" ]] || continue
    n=$((n+1))
    list+="## $(g log -1 --format='%h %ad %an — %s' --date=short "$c")"$'\n'
    list+="바뀐 코드 파일 ($(wc -l <<<"$code" | tr -d ' ')개): $(head -15 <<<"$code" | tr '\n' ' ')"$'\n'
    list+="자세히: git show $(g rev-parse --short "$c")"$'\n\n'
  done < <(g rev-list --first-parent --reverse "$ck..$tip")
  if (( n == 0 )); then
    echo "$tip" > "$CKF"; echo "설계 확인: 키트를 거치지 않은 코드 변경 없음."; echo "AK_DESIGN=none"; return
  fi
  local f="$MAIN/.agents/runs/external-changes.md"; mkdir -p "$(dirname "$f")"
  { echo "# 키트를 거치지 않은 코드 변경 ($(date '+%Y-%m-%d %H:%M'))"
    echo "원격 main 에 들어온 커밋 중 스펙·설계 문서 변경 없이 코드만 바꾼 것 ${n}개. 범위: $(g rev-parse --short "$ck")..$(g rev-parse --short "$tip")"
    echo; printf '%s' "$list"; } > "$f"
  echo "설계 확인: 키트를 거치지 않은 코드 변경 ${n}개 → 설계 문서와 맞는지 확인이 필요합니다 ($f)"
  journal "키트 밖 코드 변경 ${n}개 — 설계 확인 필요"
  echo "AK_DESIGN=check"; echo "AK_DESIGN_FILE=$f"
}

cmd_sync() {
  if [[ "$GITHUB_FLOW" == off ]]; then echo "AK_SYNC=off"; echo "AK_DESIGN=off"; return; fi
  remote_url >/dev/null || { echo "⚠ 원격(origin)이 없습니다 — 동기화를 건너뜁니다."; echo "AK_SYNC=no-remote"; echo "AK_DESIGN=off"; return; }
  if ! GIT_TERMINAL_PROMPT=0 timeout 60 git -C "$MAIN" fetch --quiet origin 2>"$STATE.fetch.err"; then
    mkdir -p "$STATE"; echo "⚠ 원격에 닿지 못했습니다 ($(head -1 "$STATE.fetch.err" 2>/dev/null)) — 로컬 기준으로 진행합니다."
    rm -f "$STATE.fetch.err"; journal "동기화 실패 (원격에 못 닿음) — 로컬 기준으로 진행"; echo "AK_SYNC=offline"; echo "AK_DESIGN=off"; return
  fi
  rm -f "$STATE.fetch.err"
  g rev-parse -q --verify "$REM" >/dev/null || { echo "원격에 $MB 브랜치가 아직 없습니다."; echo "AK_SYNC=no-remote-branch"; echo "AK_DESIGN=off"; return; }
  local pre rem st a b
  pre="$(g rev-parse -q --verify "refs/heads/$MB")" || { echo "로컬에 $MB 브랜치가 없습니다."; echo "AK_SYNC=no-remote-branch"; echo "AK_DESIGN=off"; return; }
  rem="$(g rev-parse "$REM")"
  a="$(g rev-list --count "$REM..$MB")"; b="$(g rev-list --count "$MB..$REM")"
  if [[ "$pre" == "$rem" ]]; then st=uptodate; echo "동기화: 로컬 $MB 브랜치가 원격과 같습니다."
  elif (( a == 0 )); then
    if [[ "$(g symbolic-ref -q --short HEAD)" == "$MB" ]]; then
      if g merge --ff-only --quiet "$REM" >/dev/null 2>&1; then st=ff; echo "동기화: 원격의 새 커밋 ${b}개를 로컬 $MB 에 반영했습니다 (fast-forward)."
      else st=dirty; echo "⚠ 동기화: 원격에 새 커밋 ${b}개가 있지만, 메인 체크아웃의 커밋 안 된 변경과 겹쳐 반영하지 않았습니다. 변경을 커밋하거나 치운 뒤 다시 하세요."; fi
    elif g worktree list --porcelain | grep -qxF "branch refs/heads/$MB"; then
      st=elsewhere; echo "⚠ 동기화: $MB 브랜치가 다른 곳에 체크아웃되어 있어 반영하지 않았습니다 (원격 새 커밋 ${b}개)."
    else g update-ref "refs/heads/$MB" "$rem" "$pre"; st=ff; echo "동기화: 원격의 새 커밋 ${b}개를 로컬 $MB 에 반영했습니다 (fast-forward)."; fi
  elif (( b == 0 )); then st=ahead; echo "동기화: 로컬 $MB 에 아직 올리지 않은 커밋이 ${a}개 있습니다 (원격은 새 커밋 없음)."
  else st=diverged; echo "⚠ 동기화: 로컬 $MB 브랜치와 원격이 갈라졌습니다 — 로컬에만 ${a}개, 원격에만 ${b}개. 자동으로 합치지 않았습니다. 그대로 진행해도 되고, 합칠 방법은 사용자가 정합니다."; fi
  case $st in ff) journal "동기화: 원격 새 커밋 ${b}개 반영";; diverged) journal "동기화: 로컬·원격 갈라짐 (로컬 ${a}, 원격 ${b}) — 합치지 않음";; dirty|elsewhere) journal "동기화: 원격 새 커밋 ${b}개 반영 못 함 ($st)";; esac
  echo "AK_SYNC=$st"
  design_check
}

cmd_status() {
  echo "GitHub 연동 모드: $GITHUB_FLOW  (off 지금처럼 로컬만 / solo 혼자 / team 팀)"
  local u; u="$(remote_url)"
  if [[ -z "$u" ]]; then echo "원격(origin): 없음"
  else echo "원격(origin): $u$(is_github || echo '  (GitHub 아님 — 동기화만 됨)')"; fi
  if g rev-parse -q --verify "$REM" >/dev/null && g rev-parse -q --verify "refs/heads/$MB" >/dev/null; then
    echo "로컬 $MB ↔ $REM (마지막 fetch 기준): 로컬에만 $(g rev-list --count "$REM..$MB")개, 원격에만 $(g rev-list --count "$MB..$REM")개"
  fi
  local ck; ck="$(tr -d '\r\n' 2>/dev/null < "$CKF")"
  if [[ -n "$ck" ]]; then echo "설계 확인 기준점: $(g rev-parse --short "$ck" 2>/dev/null || echo "$ck")"; else echo "설계 확인 기준점: 없음 (다음 동기화 때 기록)"; fi
  if command -v gh >/dev/null 2>&1; then echo "gh: 있음 (push·PR 은 다음 버전)"; else echo "gh: 없음 (push·PR 은 다음 버전에서 필요)"; fi
}

cmd_mode() {
  local to="${1:-}"
  [[ -z "$to" ]] && { echo "$GITHUB_FLOW"; return; }
  [[ "$to" =~ ^(off|solo|team)$ ]] || { echo "모드는 off·solo·team 중 하나입니다: $to" >&2; exit 2; }
  if [[ "$to" == "$GITHUB_FLOW" ]]; then echo "이미 $to 입니다."; return; fi
  if [[ "$to" != off ]]; then
    remote_url >/dev/null || { echo "원격(origin)이 없어 $to 로 바꿀 수 없습니다. 먼저 GitHub 저장소를 만들어 origin 으로 연결하세요." >&2; exit 3; }
    is_github || echo "⚠ origin 이 GitHub 가 아닙니다 ($(remote_url)). 동기화·설계 확인은 되지만, 다음 버전의 push·PR 은 GitHub 에서만 됩니다."
  fi
  if [[ "$to" == team ]] && g rev-parse -q --verify "$REM" >/dev/null; then
    local a; a="$(g rev-list --count "$REM..$MB" 2>/dev/null || echo 0)"
    (( a > 0 )) && echo "ℹ 로컬 $MB 에 아직 올리지 않은 커밋이 ${a}개 있습니다. 팀 모드에서는 이것들을 먼저 올려 두는 것이 좋습니다 (지금은 직접 git push, 다음 버전부터 /push)."
  fi
  local tmp="$CONF.tmp"
  if grep -q '^GITHUB_FLOW=' "$CONF"; then sed "s/^GITHUB_FLOW=.*/GITHUB_FLOW=\"$to\"/" "$CONF" > "$tmp" && mv "$tmp" "$CONF"
  else printf '\n# GitHub 연동: off(지금처럼 로컬만) | solo(혼자) | team(팀)\nGITHUB_FLOW="%s"\n' "$to" >> "$CONF"; fi
  echo "GitHub 연동 모드: $GITHUB_FLOW → $to (.agents/project.conf — 커밋해야 팀원에게도 적용됩니다)"
  journal "GitHub 연동 모드 $GITHUB_FLOW → $to"
}

case "${1:-}" in
  status) cmd_status;;
  mode) shift; cmd_mode "$@";;
  sync) cmd_sync;;
  design-check)
    if [[ "${2:-}" == --ack ]]; then
      t="$(g rev-parse -q --verify "$REM^{commit}")" || { echo "원격 $MB 가 없습니다." >&2; exit 3; }
      mkdir -p "$STATE"; echo "$t" > "$CKF"; echo "설계 확인 기준점을 $(g rev-parse --short "$t") 로 옮겼습니다."; journal "설계 확인 기준점 → $(g rev-parse --short "$t")"
    elif [[ "$GITHUB_FLOW" == off ]]; then echo "AK_DESIGN=off"
    else design_check; fi;;
  *) sed -n '4,12p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
esac
exit 0
