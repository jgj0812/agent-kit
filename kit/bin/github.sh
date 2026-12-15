#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# GitHub 연동. 설정: 프로젝트 .agents/project.conf 의 GITHUB_FLOW 등. 절차: ~/.agent-kit/GITHUB.md
#   github.sh status                 모드·원격·로컬 main 과 원격의 차이·열린 키트 PR (네트워크 안 씀)
#   github.sh mode [off|solo|team]   모드 보기 / 바꾸기 (project.conf 를 고침 — 커밋은 부른 쪽이)
#   github.sh sync                   작업 전 동기화: fetch → 로컬 main fast-forward → 설계 확인 1단계
#   github.sh design-check [--ack]   설계 확인 1단계만 (fetch 없이) / --ack: 확인 기준점을 지금 원격 main 으로 옮김
#   github.sh plan [id]              /ak:push 로 올라갈 것 정리 (fetch 함, team 은 기능 id 필수) → .agents/runs/github/plan*.md   AK_PLAN=nothing|ready|diverged
#   github.sh push [id] --title <제목> --body <파일>   올리기 (사용자가 입력한 /ak:push 토큰 필요 — pre-push 훅이 확인)  AK_PR=<번호>
#   github.sh ci [id] [--wait <분>]  열린 키트 PR 의 CI 결과 (실패면 로그를 .agents/runs/github/ci*.md 로)   AK_CI=pass|fail|pending|none|skipped
#   github.sh ci-setup [on|off]      CI 가 있는지·쓸지 보기 / 정하기 (project.conf 의 GITHUB_CI — 커밋은 부른 쪽이)   AK_CI_SETUP=present|off|ask
#                                    present: .github/workflows 에 CI 있음 / off: CI 없이 쓰기로 함 (CI 확인 생략) / ask: 없고 아직 안 정함
#   github.sh merge [id] [--method merge|squash|rebase]   머지 (사용자가 입력한 /ak:merge 토큰, CI 통과 필요)   AK_MERGE=done
#   github.sh gather repo|pr [번호|id]|issue <번호>   GitHub 내용을 읽어 .agents/runs/github/ 에 (github 역할이 읽는 자료, 읽기만)
#   github.sh token push|merge       사용자 토큰이 있는지만 확인 (0 있음 / 1 없음)
#   solo: 로컬 main 을 PR 하나로 / team: 기능 브랜치(impl/<id>)별 PR (PUSH_SYNC=auto|merge|rebase)
# sync·design-check 는 사람용 줄 뒤에 기계용 줄을 낸다:
#   AK_SYNC=off|uptodate|ff|ahead|diverged|dirty|elsewhere|offline|no-remote|no-remote-branch
#   AK_DESIGN=off|baseline|none|check|reset   (check 이면 AK_DESIGN_FILE=<키트 밖 변경 목록>)
# 종료코드: sync·design-check 는 0 (작업을 막지 않는다). 2 사용법, 3 키트 프로젝트가 아님·설정 불가·모드가 맞지 않음,
#   4 gh 없음·로그인 안 됨, 5 메인 체크아웃이 main 이 아니거나 커밋 안 된 변경, 6 원격과 합치다 충돌, 7 테스트 실패,
#   8 push·PR 만들기 실패, 9 토큰 없음·만료, 10 CI 미통과·머지 불가
set -u
BIN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "git 저장소가 아닙니다: $(pwd)" >&2; exit 3; }
MAIN="$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)")"
CONF="$MAIN/.agents/project.conf"
[[ -f "$CONF" ]] || { echo "키트 프로젝트가 아닙니다 (.agents/project.conf 없음): $MAIN" >&2; exit 3; }
GITHUB_FLOW="off"; MAIN_BRANCH="main"; GITHUB_CI=""; PUSH_BRANCH_PREFIX="push/"; PUSH_SYNC="auto"; IMPL_BRANCH_PREFIX="impl/"
source <(tr -d '\r' < "$CONF")
MB="${MAIN_BRANCH:-main}"; REM="origin/$MB"
STATE="$(git -C "$MAIN" rev-parse --path-format=absolute --git-common-dir)/agent-kit"   # 사람·PC 마다 다른 기록 (커밋 안 됨)
CKF="$STATE/design-checked"
g() { git -C "$MAIN" "$@"; }
journal() { bash "$BIN/journal.sh" - github "$1" >/dev/null 2>&1 || true; }
RUNS="$MAIN/.agents/runs/github"
PRF="$STATE/pr"              # solo 열린 키트 PR: number=… branch=… url=…  (team 은 $STATE/pr-<id>)
PUSH_BRANCH_PREFIX="${PUSH_BRANCH_PREFIX:-push/}"
PUSH_SYNC="${PUSH_SYNC:-auto}"
IMPL_BRANCH_PREFIX="${IMPL_BRANCH_PREFIX:-impl/}"
remote_url() { g config --get remote.origin.url 2>/dev/null; }   # 설정에 적힌 주소 그대로 (insteadOf 로 바꾸기 전)
is_github() { [[ "$(remote_url)" =~ github\.com[:/] ]]; }
ci_count() { find "$MAIN/.github/workflows" -maxdepth 1 -type f \( -name '*.yml' -o -name '*.yaml' \) 2>/dev/null | grep -c . || true; }
ci_state() {   # present | off | ask
  if (( $(ci_count) > 0 )); then echo present
  elif [[ "$GITHUB_CI" == off ]]; then echo off
  else echo ask; fi
}
set_conf() {   # $1 이름, $2 값, $3 줄이 없을 때 앞에 붙일 설명
  local tmp="$CONF.tmp"
  if grep -q "^$1=" "$CONF"; then sed "s/^$1=.*/$1=\"$2\"/" "$CONF" > "$tmp" && mv "$tmp" "$CONF"
  else printf '\n%s\n%s="%s"\n' "$3" "$1" "$2" >> "$CONF"; fi
}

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
    echo; printf '%s' "$list"; } | node "$BIN/evidence.js" > "$f" || exit 2
  echo "설계 확인: 키트를 거치지 않은 코드 변경 ${n}개 → 설계 문서와 맞는지 확인이 필요합니다 ($f)"
  journal "키트 밖 코드 변경 ${n}개 — 설계 확인 필요"
  echo "AK_DESIGN=check"; echo "AK_DESIGN_FILE=$f"
}

run_timeout() {
  local dur="$1"; shift
  if command -v timeout >/dev/null 2>&1; then timeout "$dur" "$@"
  elif command -v gtimeout >/dev/null 2>&1; then gtimeout "$dur" "$@"
  else "$@"; fi
}
cmd_sync() {
  if [[ "$GITHUB_FLOW" == off ]]; then echo "AK_SYNC=off"; echo "AK_DESIGN=off"; return; fi
  remote_url >/dev/null || { echo "⚠ 원격(origin)이 없습니다 — 동기화를 건너뜁니다."; echo "AK_SYNC=no-remote"; echo "AK_DESIGN=off"; return; }
  mkdir -p "$STATE"
  if ! GIT_TERMINAL_PROMPT=0 run_timeout 60 git -C "$MAIN" fetch --quiet origin 2>"$STATE.fetch.err"; then
    echo "⚠ 원격에 닿지 못했습니다 ($(head -1 "$STATE.fetch.err" 2>/dev/null)) — 로컬 기준으로 진행합니다."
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
  if command -v gh >/dev/null 2>&1 || [[ -x "/c/Program Files/GitHub CLI/gh.exe" ]]; then echo "gh: 있음"; else echo "gh: 없음 (/push·/merge 에 필요 — winget install --id GitHub.cli)"; fi
  case "$(ci_state)" in
    present) echo "CI: 있음 (.github/workflows 에 $(ci_count)개)";;
    off) echo "CI: 없이 쓰기로 함 — /push 의 CI 확인을 건너뜀 (바꾸기: /github ci-setup)";;
    *) echo "CI: 없음 — 만들지 아직 정하지 않음 (/github ci-setup)";;
  esac
  [[ "$GITHUB_FLOW" != off ]] && echo "브랜치 맞추기(PUSH_SYNC): $PUSH_SYNC  (auto 자동 / merge / rebase)"
  if [[ -n "$(pr_get number)" ]]; then echo "열린 키트 PR: #$(pr_get number) ($(pr_get branch)) $(pr_get url)"; fi
  local pf fid
  for pf in "$STATE"/pr-*; do
    [[ -f "$pf" ]] || continue
    fid="${pf##*/pr-}"
    echo "열린 키트 PR ($fid): #$(pr_get number "$fid") ($(pr_get branch "$fid")) $(pr_get url "$fid")"
  done
  if [[ "$GITHUB_FLOW" == team && -d "$MAIN/specs" ]]; then
    local sf s_id s_st ready_list="" pushed_list=""
    for sf in "$MAIN"/specs/*/spec.md; do
      [[ -f "$sf" ]] || continue
      s_id="$(basename "$(dirname "$sf")")"
      s_st="$(tr -d '\r' < "$sf" | awk 'NR>1&&/^---[ \t]*$/{exit} /^status:/{sub(/^status:[ \t]*/,"");sub(/[ \t]+#.*/,"");gsub(/^["'\'']|["'\'']$/,"");print;exit}')"
      [[ "$s_st" == ready ]] && ready_list+="${ready_list:+, }$s_id"
      [[ "$s_st" == pushed ]] && pushed_list+="${pushed_list:+, }$s_id"
    done
    [[ -n "$ready_list" ]] && echo "올릴 준비 됨(ready): $ready_list  (/ak:push <id>)"
    [[ -n "$pushed_list" ]] && echo "PR 올림(pushed): $pushed_list"
  fi
}

cmd_mode() {
  local to="${1:-}"
  [[ -z "$to" ]] && { echo "$GITHUB_FLOW"; return; }
  [[ "$to" =~ ^(off|solo|team)$ ]] || { echo "모드는 off·solo·team 중 하나입니다: $to" >&2; exit 2; }
  if [[ "$to" == "$GITHUB_FLOW" ]]; then echo "이미 $to 입니다."; return; fi
  if [[ "$to" != off ]]; then
    remote_url >/dev/null || { echo "원격(origin)이 없어 $to 로 바꿀 수 없습니다. 먼저 GitHub 저장소를 만들어 origin 으로 연결하세요." >&2; exit 3; }
    is_github || echo "⚠ origin 이 GitHub 가 아닙니다 ($(remote_url)). 동기화·설계 확인은 되지만, push·PR 은 GitHub 에서만 됩니다."
  fi
  if [[ "$to" == team ]] && g rev-parse -q --verify "$REM" >/dev/null; then
    local a; a="$(g rev-list --count "$REM..$MB" 2>/dev/null || echo 0)"
    (( a > 0 )) && echo "ℹ 로컬 $MB 에 아직 올리지 않은 커밋이 ${a}개 있습니다. 팀 모드에서는 이것들을 먼저 올려 두는 것이 좋습니다 (solo 에서 /ak:push 또는 직접 git push)."
  fi
  set_conf GITHUB_FLOW "$to" "# GitHub 연동: off(지금처럼 로컬만) | solo(혼자) | team(팀)"
  echo "GitHub 연동 모드: $GITHUB_FLOW → $to (.agents/project.conf — 커밋해야 팀원에게도 적용됩니다)"
  journal "GitHub 연동 모드 $GITHUB_FLOW → $to"
}

# ---- push·merge (solo & team) ------------------------------------------------------------
GH=""
need_gh() {
  GH="$(command -v gh 2>/dev/null)"
  [[ -z "$GH" && -x "/c/Program Files/GitHub CLI/gh.exe" ]] && GH="/c/Program Files/GitHub CLI/gh.exe"
  [[ -n "$GH" ]] || { echo "gh(GitHub CLI)가 없습니다. 설치: winget install --id GitHub.cli, 그다음 사용자가 직접 gh auth login" >&2; exit 4; }
  (cd "$MAIN" && "$GH" auth status >/dev/null 2>&1) || { echo "gh 가 GitHub 에 로그인돼 있지 않습니다. 사용자가 직접 gh auth login 을 하세요." >&2; exit 4; }
}
try_gh() {
  [[ -n "$GH" ]] && return 0
  GH="$(command -v gh 2>/dev/null)"
  [[ -z "$GH" && -x "/c/Program Files/GitHub CLI/gh.exe" ]] && GH="/c/Program Files/GitHub CLI/gh.exe"
  [[ -n "$GH" ]] && (cd "$MAIN" && "$GH" auth status >/dev/null 2>&1)
}
ghc() { (cd "$MAIN" && "$GH" "$@"); }
need_flow() {
  case "$GITHUB_FLOW" in
    solo|team) ;;
    *) echo "GitHub 연동이 꺼져 있습니다 (/ak:github 로 켜기)." >&2; exit 3;;
  esac
  is_github || { echo "origin 이 GitHub 가 아닙니다 ($(remote_url)). push·PR 은 GitHub 에서만 됩니다." >&2; exit 3; }
}
valid_id() { [[ "${1:-}" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; }
pr_file() { [[ -n "${1:-}" ]] && echo "$STATE/pr-$1" || echo "$PRF"; }
pr_get() { local f; f="$(pr_file "${2:-}")"; tr -d '\r' 2>/dev/null < "$f" | sed -n "s/^$1=//p" | head -1; }
resolve_team_pr_id() {   # $1 선택적 id → 열린 team PR 의 기능 id 출력 (없으면 1, 여러 개면 2)
  local given="${1:-}"
  if [[ -n "$given" ]]; then
    valid_id "$given" || { echo "기능 id 형식이 올바르지 않습니다: $given" >&2; return 2; }
    [[ -f "$STATE/pr-$given" ]] || return 1
    echo "$given"; return 0
  fi
  local found=() pf
  for pf in "$STATE"/pr-*; do
    [[ -f "$pf" ]] || continue
    found+=("${pf##*/pr-}")
  done
  if (( ${#found[@]} == 0 )); then return 1
  elif (( ${#found[@]} == 1 )); then echo "${found[0]}"; return 0
  else
    echo "열린 팀 PR 이 여러 개입니다. 기능 id 를 지정하세요: ${found[*]}" >&2
    return 2
  fi
}
linear_history_required() {
  try_gh || return 1
  local v; v="$(ghc api "repos/{owner}/{repo}/branches/$MB/protection" --jq '.required_linear_history.enabled // false' 2>/dev/null | tr -d '\r\n')"
  [[ "$v" == "true" ]]
}
decide_push_sync() {   # $1 mode(solo|team), $2 already_pushed(0|1) → merge|rebase|blocked
  local mode="$1" pushed="$2"
  case "$PUSH_SYNC" in
    rebase) (( pushed )) && echo blocked || echo rebase ;;
    merge)  echo merge ;;
    *)
      if linear_history_required; then
        (( pushed )) && echo blocked || echo rebase
      elif [[ "$mode" == team ]]; then
        (( pushed )) && echo merge || echo rebase
      else
        echo merge
      fi ;;
  esac
}
find_branch_worktree() {   # $1 로컬 브랜치명 (예: impl/002-x) → 체크아웃된 worktree 경로
  local target="refs/heads/$1" wt="" br="" line
  while IFS= read -r line; do
    line="${line%$'\r'}"
    case "$line" in
      worktree\ *) wt="${line#worktree }"; br="";;
      branch\ *) br="${line#branch }";;
      "") if [[ "$br" == "$target" && -n "$wt" ]]; then echo "$wt"; return 0; fi; wt=""; br="";;
    esac
  done < <(g worktree list --porcelain; echo)
  return 1
}
current_verified_engine() {
  case "${AK_CONDUCTOR:-}" in
    codex|agy|copilot) echo "$AK_CONDUCTOR"; return;;
    claude) return;;
  esac
  if [[ "${CLAUDECODE:-}" == 1 ]]; then return
  elif [[ "${ANTIGRAVITY_AGENT:-}" == 1 ]]; then echo agy
  elif [[ -n "${CODEX_THREAD_ID:-}" ]]; then echo codex; fi
}
token_ok() {   # $1 push|merge → 30분 안의 사용자 토큰 (Codex·agy·Copilot 환경이거나 토큰이면 세션 기록과 대조)
  local t="$MAIN/.agents/approvals/$1/main" why exp feature=""
  if [[ "$GITHUB_FLOW" == team ]]; then
    feature="${2:-}"
    valid_id "$feature" || { TOKEN_WHY="팀 승인에는 기능 ID가 필요합니다"; return 1; }
  fi
  [[ -f "$t" && -n "$(find "$t" -mmin -30 2>/dev/null)" ]] || return 1
  grep -q '^approved-by=user$' "$t" || { TOKEN_WHY="올바른 토큰 형식이 아님"; return 1; }
  exp="$(current_verified_engine)"
  if [[ -n "$feature" || -n "$exp" ]] || grep -qE '^engine=(codex|agy|copilot)' "$t"; then
    why="$(node "$BIN/approval-verify.js" "$t" main "$1" "$exp" "$feature" 2>&1)" || { TOKEN_WHY="$why"; return 1; }
  fi
  return 0
}
need_clean_main() {
  [[ "$(g symbolic-ref -q --short HEAD)" == "$MB" ]] || { echo "메인 체크아웃이 $MB 브랜치가 아닙니다 ($(g symbolic-ref -q --short HEAD || echo '분리된 HEAD'))." >&2; exit 5; }
  [[ -z "$(g status --porcelain --untracked-files=no)" ]] || { echo "메인 체크아웃에 커밋 안 된 변경이 있습니다:" >&2; g status --short --untracked-files=no >&2; exit 5; }
}
fetch_or_die() { GIT_TERMINAL_PROMPT=0 run_timeout 60 git -C "$MAIN" fetch --quiet origin || { echo "원격에 닿지 못했습니다." >&2; exit 8; }; }
test_cmd() {   # 프로젝트 AGENTS.md 명령표의 전체 테스트 명령
  node -e 'const {projectCommands}=require(process.argv[1]);const c=projectCommands(process.argv[2],{splitCommands:false}).cmds;
    const t=c.find(x=>/전체 테스트/.test(x.purpose))||c.find(x=>/테스트|test/i.test(x.purpose)&&!/단일|one|single/i.test(x.purpose));
    if(t)console.log(t.cmd)' "$BIN/project-commands.js" "$MAIN" 2>/dev/null
}
FENCE='```'

review_verdict() {
  awk '/^(최종 판정|판정|Verdict)/ && match($0, /CHANGES_REQUIRED|PASS_WITH_NOTES|PASS|SKIPPED/) {v=substr($0,RSTART,RLENGTH)} END {print v}'
}

cmd_plan() {
  need_flow
  fetch_or_die
  mkdir -p "$RUNS"
  g rev-parse -q --verify "$REM" >/dev/null || { echo "원격에 $MB 가 없습니다. 처음 한 번은 사용자가 직접 git push -u origin $MB 하세요." >&2; exit 3; }
  if [[ "$GITHUB_FLOW" == team ]]; then
    local id="${1:-}"
    if [[ -z "$id" ]]; then
      local brs; brs="$(g branch --list "${IMPL_BRANCH_PREFIX}*" --format='%(refname:short)' | sed "s#^${IMPL_BRANCH_PREFIX}##" | tr '\n' ' ')"
      echo "팀 모드에서는 올릴 기능 id 를 지정하세요: github.sh plan <id>${brs:+  (구현 브랜치: $brs)}" >&2
      exit 2
    fi
    valid_id "$id" || { echo "기능 id 형식이 올바르지 않습니다: $id" >&2; exit 2; }
    local src_br="${IMPL_BRANCH_PREFIX}${id}" push_br="${PUSH_BRANCH_PREFIX}${id}"
    g rev-parse -q --verify "refs/heads/$src_br" >/dev/null || { echo "기능 브랜치 '$src_br' 가 없습니다." >&2; exit 3; }
    local a b extra="" already=0 sync_mode=""
    a="$(g rev-list --count "$REM..$src_br")"; b="$(g rev-list --count "$src_br..$REM")"
    if (( a == 0 )); then echo "올릴 것이 없습니다 (브랜치 $src_br 에 원격 $MB 에 없는 커밋이 없음)."; echo "AK_PLAN=nothing"; return; fi
    if [[ -n "$(pr_get number "$id")" ]] || g rev-parse -q --verify "refs/remotes/origin/$push_br" >/dev/null; then already=1; fi
    if (( b > 0 )); then
      sync_mode="$(decide_push_sync team "$already")"
      extra=", 원격에만 있는 커밋 ${b}개 (올리기 전: $sync_mode)"
    fi
    local f="$RUNS/plan-$id.md" t v
    t="$(tr -d '\r' 2>/dev/null < "$MAIN/specs/$id/spec.md" | sed -n 's/^# *//p' | head -1)"
    v="$(g show "$src_br:specs/$id/review.md" 2>/dev/null | review_verdict)"
    {
      echo "# /ak:push $id 로 올라갈 것 ($(date '+%Y-%m-%d %H:%M'))"
      echo "기능: $id — ${t:-(제목 없음)}${v:+ — 리뷰 $v}"
      echo "브랜치: $src_br → $push_br (커밋 ${a}개${extra})"
      echo; echo "## 커밋"; g log --format='- %h %s' "$REM..$src_br"
      if [[ -f "$MAIN/specs/$id/spec.md" ]]; then
        echo; echo "## 스펙 요약 (specs/$id/spec.md)"
        tr -d '\r' < "$MAIN/specs/$id/spec.md" | head -60
      fi
      echo; echo "## CHANGELOG [Unreleased]"
      tr -d '\r' 2>/dev/null < "$MAIN/CHANGELOG.md" | awk '/^## \[Unreleased\]/{f=1;next} /^## /{if(f)exit} f' | head -60
    } | node "$BIN/evidence.js" > "$f" || exit 2
    echo "올릴 것(team): 기능 $id, 커밋 ${a}개 ($src_br → $push_br)${extra:+ — 원격 새 커밋 ${b}개 ($sync_mode)}"
    [[ -n "$(pr_get number "$id")" ]] && echo "열린 키트 PR #$(pr_get number "$id") ($(pr_get branch "$id")) 에 이어서 올립니다."
    if (( b > 0 )); then echo "AK_PLAN=diverged"; echo "AK_PUSH_SYNC=$sync_mode"; else echo "AK_PLAN=ready"; fi
    echo "AK_FEATURE=$id"; echo "AK_PUSH_BRANCH=$push_br"; echo "AK_PLAN_FILE=$f"
    return
  fi
  local a b; a="$(g rev-list --count "$REM..$MB")"; b="$(g rev-list --count "$MB..$REM")"
  if (( a == 0 )); then echo "올릴 것이 없습니다 (로컬 $MB 에 원격에 없는 커밋이 없음)."; echo "AK_PLAN=nothing"; return; fi
  local f="$RUNS/plan.md" ids n=0 extra=""
  ids="$(g log --format=%s "$REM..$MB" | sed -n 's/^merge(\([^)]*\)):.*/\1/p' | sort -u)"
  [[ -n "$ids" ]] && n="$(grep -c . <<<"$ids")"
  (( b > 0 )) && extra=", 원격에만 있는 커밋 ${b}개 (올리기 전에 합침)"
  {
    echo "# /ak:push 로 올라갈 것 ($(date '+%Y-%m-%d %H:%M'))"
    echo "로컬 $MB 에만 있는 커밋 ${a}개${extra}"
    echo; echo "## 기능·버그 수정"
    if [[ -n "$ids" ]]; then
      local id t v
      while read -r id; do
        t="$(tr -d '\r' 2>/dev/null < "$MAIN/specs/$id/spec.md" | sed -n 's/^# *//p' | head -1)"
        v="$(review_verdict 2>/dev/null < "$MAIN/specs/$id/review.md")"
        echo "- $id: ${t:-(제목 없음)}${v:+ — 리뷰 $v}  (스펙: specs/$id/spec.md)"
      done <<<"$ids"
    else echo "- (merge(<id>) 커밋 없음)"; fi
    echo; echo "## 커밋"; g log --format='- %h %s' "$REM..$MB"
    echo; echo "## CHANGELOG [Unreleased]"
    tr -d '\r' 2>/dev/null < "$MAIN/CHANGELOG.md" | awk '/^## \[Unreleased\]/{f=1;next} /^## /{if(f)exit} f' | head -60
  } | node "$BIN/evidence.js" > "$f" || exit 2
  echo "올릴 것: 커밋 ${a}개, 기능 ${n}개${extra:+ — 원격에 새 커밋 ${b}개가 있어 올리기 전에 합칩니다}"
  [[ -n "$(pr_get number)" ]] && echo "열린 키트 PR #$(pr_get number) ($(pr_get branch)) 에 이어서 올립니다."
  if (( b > 0 )); then echo "AK_PLAN=diverged"; else echo "AK_PLAN=ready"; fi
  echo "AK_PLAN_FILE=$f"
}

verify_push() {
    local wt="$1" src_br="$2" br="$3" tested tc
    tested="$(git -C "$wt" rev-parse HEAD)" || { return 7; }
    tc="$(test_cmd)" || { return 7; }
    if [[ -n "$tc" ]]; then
      echo "전체 테스트: $tc"
      if ! (set -o pipefail; (cd "$wt" && bash -c "$tc") 2>&1 | node "$BIN/evidence.js" > "$STATE.test.log"); then
        echo "테스트 실패 (push 하지 않음)" >&2; tail -20 "$STATE.test.log" >&2
        return 7
      fi
    else echo "⚠ AGENTS.md 에 전체 테스트 명령이 없어 건너뜁니다."; fi
    if [[ "$(g rev-parse "$src_br")" != "$tested" ]] || ! git -C "$wt" diff --quiet "$tested" --; then
      echo "테스트 중 기능 코드가 변경되었습니다." >&2; return 7
    fi
    if [[ -n "$tc" && "$GITHUB_FLOW" == team ]]; then (cd "$wt" && node "$BIN/checkpoint.js" save "$id" verified tests 0 >/dev/null) || echo "복구 지점 기록 실패" >&2; fi
    g branch -f "$br" "$tested" >/dev/null || { return 8; }
}

cmd_push() {
  local title="" body="" id=""
  while (( $# )); do
    case "$1" in
      --title) title="${2:-}"; shift 2;;
      --body) body="${2:-}"; shift 2;;
      --*) echo "모르는 인자: $1" >&2; exit 2;;
      *) [[ -z "$id" ]] && id="$1" || { echo "모르는 인자: $1" >&2; exit 2; }; shift;;
    esac
  done
  need_flow; need_gh
  if [[ "$GITHUB_FLOW" == team && -z "$id" ]]; then echo "팀 모드에서는 기능 ID가 필요합니다." >&2; exit 2; fi
  if [[ -f "$body" ]]; then
    { printf "%s\n" "$title"; cat "$body"; } | node "$BIN/evidence.js" check || exit 2
  fi
  token_ok push "$id" || { echo "push 하려면 사용자가 직접 /ak:push (Codex 는 \$ak:push, 기존 /push·\$push 호환) 를 입력해야 합니다 (토큰이 없거나 30분이 지남${TOKEN_WHY:+: $TOKEN_WHY})." >&2; exit 9; }
  if [[ "$GITHUB_FLOW" == team ]]; then
    [[ -n "$id" ]] || { echo "팀 모드에서는 올릴 기능 id 를 지정하세요: github.sh push <id> --title … --body …" >&2; exit 2; }
    valid_id "$id" || { echo "기능 id 형식이 올바르지 않습니다: $id" >&2; exit 2; }
    local src_br="${IMPL_BRANCH_PREFIX}${id}"
    g rev-parse -q --verify "refs/heads/$src_br" >/dev/null || { echo "기능 브랜치 '$src_br' 가 없습니다." >&2; exit 3; }
    fetch_or_die
    g rev-parse -q --verify "$REM" >/dev/null || { echo "원격에 $MB 가 없습니다. 처음 한 번은 사용자가 직접 git push -u origin $MB 하세요." >&2; exit 3; }
    mkdir -p "$STATE"
    local wt="" tmp_wt=""
    if wt="$(find_branch_worktree "$src_br")"; then
      local dirty
      dirty="$(git -C "$wt" status --porcelain --untracked-files=all)" || exit 5
      [[ -z "$dirty" ]] || { echo "기능 '$id' worktree에 커밋 안 된 변경이 있습니다: $dirty" >&2; exit 5; }
    else
      tmp_wt="$STATE/push-wt-$id-$$"
      g worktree add --quiet "$tmp_wt" "$src_br" >/dev/null 2>&1 || { echo "임시 worktree 생성 실패 ($src_br)" >&2; exit 8; }
      wt="$tmp_wt"
    fi
    cleanup_push_wt() {
      if [[ -n "$tmp_wt" && -d "$tmp_wt" ]]; then
        g worktree remove --force "$tmp_wt" >/dev/null 2>&1 || rm -rf "$tmp_wt"
      fi
    }
    local prf num br state="" already=0 b tc sync_mode url
    prf="$(pr_file "$id")"
    num="$(pr_get number "$id")"; br="$(pr_get branch "$id")"
    [[ -n "$num" ]] && state="$(ghc pr view "$num" --json state --jq .state 2>/dev/null)"
    if [[ "$state" != OPEN ]]; then
      num=""; br="${PUSH_BRANCH_PREFIX}${id}"
    fi
    if [[ -n "$num" ]] || g rev-parse -q --verify "refs/remotes/origin/$br" >/dev/null; then already=1; fi
    b="$(g rev-list --count "$src_br..$REM")"
    if (( b > 0 )); then
      sync_mode="$(decide_push_sync team "$already")"
      if [[ "$sync_mode" == blocked ]]; then
        cleanup_push_wt
        echo "이미 원격에 올라간 브랜치($br)는 force push 없이 rebase 할 수 없습니다 (PUSH_SYNC=$PUSH_SYNC / 선형 기록 강제). 사용자가 직접 처리하거나 새 브랜치로 올리세요." >&2
        exit 6
      elif [[ "$sync_mode" == rebase ]]; then
        if ! git -C "$wt" rebase --quiet "$REM" >/dev/null 2>&1; then
          echo "원격의 새 커밋 위로 rebase 하다 충돌이 났습니다. rebase 를 취소했습니다. 충돌 파일:" >&2
          git -C "$wt" diff --name-only --diff-filter=U >&2
          git -C "$wt" rebase --abort 2>/dev/null
          cleanup_push_wt; exit 6
        fi
        echo "원격의 새 커밋 ${b}개 위로 $src_br 를 다시 쌓았습니다 (rebase)."
      else
        if ! git -C "$wt" merge --no-edit --quiet "$REM" >/dev/null 2>&1; then
          echo "원격의 새 커밋과 합치다 충돌이 났습니다. 합치기를 취소했습니다. 충돌 파일:" >&2
          git -C "$wt" diff --name-only --diff-filter=U >&2
          git -C "$wt" merge --abort 2>/dev/null
          cleanup_push_wt; exit 6
        fi
        echo "원격의 새 커밋 ${b}개를 $src_br 에 합쳤습니다 (merge)."
      fi
    fi
    if (( $(g rev-list --count "$REM..$src_br") == 0 )); then cleanup_push_wt; echo "올릴 것이 없습니다."; echo "AK_PR=none"; return; fi
    if [[ -z "$num" ]] && [[ -z "$title" || ! -f "$body" ]]; then
      cleanup_push_wt; echo "새 PR 을 만들려면 제목(--title)과 본문 파일(--body)이 필요합니다." >&2; exit 2
    fi
    # 동기화 뒤 테스트가 실패했다면 재시도 때도 같은 커밋을 검증한다.
    verify_push "$wt" "$src_br" "$br" || { local failure=$?; cleanup_push_wt; exit "$failure"; }
    if ! g push -u origin "$br" 2>"$STATE.push.err"; then
      echo "push 실패:" >&2; cat "$STATE.push.err" >&2; cleanup_push_wt; exit 8
    fi
    rm -f "$MAIN/.agents/approvals/push/main"
    if [[ -z "$num" ]]; then
      url="$(ghc pr create --base "$MB" --head "$br" --title "$title" --body-file "$body" 2>"$STATE.pr.err")" \
        || { echo "PR 만들기 실패 (브랜치 $br 는 올라감):" >&2; cat "$STATE.pr.err" >&2; cleanup_push_wt; exit 8; }
      url="$(grep -oE 'https?://[^ ]+' <<<"$url" | tail -1)"
      num="${url##*/}"
      printf 'number=%s\nbranch=%s\nurl=%s\nfeature=%s\n' "$num" "$br" "$url" "$id" > "$prf"
      echo "PR #$num 을 만들었습니다 ($id): $url"; journal "push(team): $id ($br) → PR #$num"
    else
      echo "열린 PR #$num ($br) 에 이어서 올렸습니다."; journal "push(team): $id ($br) → PR #$num 갱신"
    fi
    cleanup_push_wt
    echo "AK_PR=$num"; echo "AK_PR_URL=$(pr_get url "$id")"; echo "AK_FEATURE=$id"
    return
  fi
  need_clean_main; fetch_or_die
  mkdir -p "$STATE"
  local b tc; b="$(g rev-list --count "$MB..$REM")"
  if (( b > 0 )); then
    if ! g merge --no-edit --quiet "$REM" >/dev/null 2>&1; then
      echo "원격의 새 커밋과 합치다 충돌이 났습니다. 합치기를 취소했습니다. 충돌 파일:" >&2
      g diff --name-only --diff-filter=U >&2; g merge --abort 2>/dev/null; exit 6
    fi
    echo "원격의 새 커밋 ${b}개를 로컬 $MB 에 합쳤습니다 (merge)."
  fi
  if (( $(g rev-list --count "$REM..$MB") == 0 )); then echo "올릴 것이 없습니다."; echo "AK_PR=none"; return; fi
  local num br state="" i=2 url
  num="$(pr_get number)"; br="$(pr_get branch)"
  [[ -n "$num" ]] && state="$(ghc pr view "$num" --json state --jq .state 2>/dev/null)"
  if [[ "$state" != OPEN ]]; then
    [[ -n "$title" && -f "$body" ]] || { echo "새 PR 을 만들려면 제목(--title)과 본문 파일(--body)이 필요합니다." >&2; exit 2; }
    num=""; br="$PUSH_BRANCH_PREFIX$(date +%Y-%m-%d)"
    while g rev-parse -q --verify "refs/heads/$br" >/dev/null || g rev-parse -q --verify "refs/remotes/origin/$br" >/dev/null; do
      br="$PUSH_BRANCH_PREFIX$(date +%Y-%m-%d)-$i"; i=$((i+1))
    done
  fi
  verify_push "$MAIN" "$MB" "$br" || exit $?
  if ! g push -u origin "$br" 2>"$STATE.push.err"; then echo "push 실패:" >&2; cat "$STATE.push.err" >&2; exit 8; fi
  rm -f "$MAIN/.agents/approvals/push/main"   # 한 번 = 한 번 사용 (에이전트 셸이면 pre-push 훅이 이미 지움)
  if [[ -z "$num" ]]; then
    url="$(ghc pr create --base "$MB" --head "$br" --title "$title" --body-file "$body" 2>"$STATE.pr.err")" \
      || { echo "PR 만들기 실패 (브랜치 $br 는 올라감):" >&2; cat "$STATE.pr.err" >&2; exit 8; }
    url="$(grep -oE 'https?://[^ ]+' <<<"$url" | tail -1)"
    num="${url##*/}"
    mkdir -p "$STATE"
    printf 'number=%s\nbranch=%s\nurl=%s\n' "$num" "$br" "$url" > "$PRF"
    echo "PR #$num 을 만들었습니다: $url"; journal "push: $br → PR #$num"
  else
    echo "열린 PR #$num ($br) 에 이어서 올렸습니다."; journal "push: $br → PR #$num 갱신"
  fi
  echo "AK_PR=$num"; echo "AK_PR_URL=$(pr_get url)"
}

cmd_ci_setup() {
  local to="${1:-}" st
  if [[ -n "$to" ]]; then
    [[ "$to" =~ ^(on|off)$ ]] || { echo "ci-setup 은 on·off 중 하나입니다: $to" >&2; exit 2; }
    set_conf GITHUB_CI "$to" '# GitHub CI: ""(아직 안 정함) | on(CI 를 씀) | off(CI 없이 — /push 의 CI 확인을 건너뜀). 바꾸기: /github ci-setup'
    GITHUB_CI="$to"
    echo "GitHub CI 설정: $to (.agents/project.conf — 커밋해야 팀원에게도 적용됩니다)"; journal "GitHub CI 설정 → $to"
  fi
  st="$(ci_state)"
  case "$st" in
    present) echo "CI 있음: .github/workflows 에 $(ci_count)개";;
    off) echo "CI 없이 쓰기로 했습니다 — /push 는 CI 결과를 기다리지 않습니다.";;
    *) if [[ "$GITHUB_CI" == on ]]; then echo "CI 를 쓰기로 했지만 .github/workflows 에 아직 파일이 없습니다."
       else echo "CI 가 없습니다 (.github/workflows 에 파일 없음). 만들지, CI 없이 쓸지 정해야 합니다."; fi;;
  esac
  echo "AK_CI_SETUP=$st"
}

cmd_ci() {
  local wait=0 fid="" num end rc f br id rrc
  while (( $# )); do
    case "$1" in
      --wait) wait="${2:-20}"; shift 2;;
      --*) echo "모르는 인자: $1" >&2; exit 2;;
      *) [[ -z "$fid" ]] && fid="$1" || { echo "모르는 인자: $1" >&2; exit 2; }; shift;;
    esac
  done
  if [[ "$(ci_state)" == off ]]; then
    echo "CI 없이 쓰기로 해서 CI 확인을 건너뜁니다 (바꾸기: /ak:github ci-setup)."; echo "AK_CI=skipped"; return
  fi
  need_gh
  if [[ "$GITHUB_FLOW" == team ]]; then
    fid="$(resolve_team_pr_id "$fid")"; rrc=$?
    if (( rrc == 2 )); then exit 2; fi
    if (( rrc != 0 )); then echo "열린 키트 PR 이 없습니다."; echo "AK_CI=none"; return; fi
    num="$(pr_get number "$fid")"; br="$(pr_get branch "$fid")"
  else
    num="$(pr_get number)"; br="$(pr_get branch)"
  fi
  [[ -n "$num" ]] || { echo "열린 키트 PR 이 없습니다."; echo "AK_CI=none"; return; }
  end=$(( $(date +%s) + wait * 60 ))
  while :; do
    ghc pr checks "$num" > "$STATE.checks" 2>&1; rc=$?
    (( rc == 8 && $(date +%s) < end )) || break
    sleep 30
  done
  if (( rc == 0 )); then echo "PR #$num 의 CI 가 모두 통과했습니다."; echo "AK_CI=pass"
  elif (( rc == 8 )); then echo "PR #$num 의 CI 가 아직 진행 중입니다."; echo "AK_CI=pending"
  elif grep -qi "no checks" "$STATE.checks"; then echo "PR #$num 에 CI 가 없습니다."; echo "AK_CI=none"
  else
    mkdir -p "$RUNS"; f="$RUNS/ci${fid:+-$fid}.md"
    {
      echo "# PR #$num CI 실패 ($(date '+%Y-%m-%d %H:%M'))"
      echo; echo "## 검사 목록"; echo "$FENCE"; cat "$STATE.checks"; echo "$FENCE"
      echo; echo "## 실패한 실행의 로그 (끝부분)"
      for id in $(ghc run list --branch "$br" --limit 5 --json databaseId,conclusion --jq '.[] | select(.conclusion=="failure") | .databaseId' 2>/dev/null); do
        echo; echo "### 실행 $id"; echo "$FENCE"; ghc run view "$id" --log-failed 2>&1 | tail -150; echo "$FENCE"
      done
    } | node "$BIN/evidence.js" > "$f" || exit 2
    echo "PR #$num 의 CI 가 실패했습니다 → $f"; journal "CI 실패: PR #$num"
    echo "AK_CI=fail"; echo "AK_CI_FILE=$f"
  fi
}

cmd_merge() {
  local method=merge fid="" num br prf st rc mg pushed rrc
  while (( $# )); do
    case "$1" in
      --method) method="${2:-merge}"; shift 2;;
      --*) echo "모르는 인자: $1" >&2; exit 2;;
      *) [[ -z "$fid" ]] && fid="$1" || { echo "모르는 인자: $1" >&2; exit 2; }; shift;;
    esac
  done
  [[ "$method" =~ ^(merge|squash|rebase)$ ]] || { echo "머지 방식은 merge·squash·rebase 중 하나: $method" >&2; exit 2; }
  need_flow; need_gh
  if [[ "$GITHUB_FLOW" == team ]]; then
    fid="$(resolve_team_pr_id "$fid")"; rrc=$?
    if (( rrc == 2 )); then exit 2; fi
    if (( rrc != 0 )); then echo "열린 팀 키트 PR 이 없습니다 (/ak:push <id> 먼저)." >&2; exit 10; fi
    prf="$(pr_file "$fid")"; num="$(pr_get number "$fid")"; br="$(pr_get branch "$fid")"
    echo "ℹ 팀 모드: 보통 리뷰어가 GitHub 에서 머지합니다 (브랜치 보호가 있으면 GitHub 가 리뷰 승인 여부를 확인합니다)."
  else
    prf="$PRF"; num="$(pr_get number)"; br="$(pr_get branch)"
  fi
  [[ -n "$num" ]] || { echo "열린 키트 PR 이 없습니다 (/ak:push 먼저)." >&2; exit 10; }
  token_ok merge "$fid" || { echo "머지하려면 사용자가 직접 /ak:merge (Codex 는 \$ak:merge, 기존 /merge·\$merge 호환) 를 입력해야 합니다 (토큰이 없거나 30분이 지남${TOKEN_WHY:+: $TOKEN_WHY})." >&2; exit 9; }
  need_clean_main
  mkdir -p "$STATE"
  st="$(ghc pr view "$num" --json state --jq .state 2>/dev/null)"
  if [[ "$st" != OPEN ]]; then
    echo "PR #$num 이 열려 있지 않습니다 (${st:-확인 실패})." >&2; [[ "$st" == MERGED || "$st" == CLOSED ]] && rm -f "$prf"; exit 10
  fi
  local head_oid
  head_oid="$(ghc pr view "$num" --json headRefOid --jq .headRefOid)" || exit 10
  [[ "$head_oid" =~ ^[0-9a-f]{40,64}$ ]] || exit 10
  ghc pr checks "$num" > "$STATE.checks" 2>&1; rc=$?
  if (( rc != 0 )) && ! grep -qi "no checks" "$STATE.checks"; then
    if (( rc == 8 )); then echo "PR #$num 의 CI 가 아직 진행 중입니다. 머지하지 않습니다." >&2; else echo "PR #$num 의 CI 가 실패했습니다. 머지하지 않습니다." >&2; fi
    exit 10
  fi
  mg="$(ghc pr view "$num" --json mergeable --jq .mergeable 2>/dev/null)"
  [[ "$mg" == CONFLICTING ]] && { echo "PR #$num 이 $MB 와 충돌합니다. 머지하지 않습니다 (/ak:push${fid:+ $fid} 로 합쳐 다시 올리기)." >&2; exit 10; }
  rm -f "$MAIN/.agents/approvals/merge/main"   # 한 번 = 한 번 사용
  ghc pr merge "$num" "--$method" --match-head-commit "$head_oid" > "$STATE.merge.log" 2>&1 || { echo "머지 실패:" >&2; cat "$STATE.merge.log" >&2; exit 10; }
  echo "PR #$num 을 머지했습니다 ($method)."; journal "merge: PR #$num${fid:+ ($fid)} ($method)"
  rm -f "$prf"
  fetch_or_die
  pushed="$(g rev-parse -q --verify "refs/heads/$br")"
  if g merge-base --is-ancestor "$MB" "$REM"; then
    if [[ "$(g symbolic-ref -q --short HEAD)" == "$MB" ]]; then
      if g merge --ff-only --quiet "$REM" >/dev/null 2>&1; then echo "로컬 $MB 를 원격에 맞췄습니다 (fast-forward)."
      else echo "⚠ 머지는 끝났지만 로컬 $MB 를 원격에 맞추지 못했습니다 (커밋 안 된 변경 확인)."; fi
    else
      g update-ref "refs/heads/$MB" "$(g rev-parse "$REM")" && echo "로컬 $MB 를 원격에 맞췄습니다 (fast-forward)."
    fi
  elif [[ "$GITHUB_FLOW" == solo && -n "$pushed" && "$(g rev-parse "$MB")" == "$pushed" ]] && g diff --quiet "$MB" "$REM"; then
    # squash·rebase 머지: 내용은 같고 커밋만 다름 → 잃는 것 없이 원격으로 맞춤
    if [[ "$(g symbolic-ref -q --short HEAD)" == "$MB" ]]; then
      if g reset -q --keep "$REM"; then echo "로컬 $MB 를 원격에 맞췄습니다 ($method 머지라 커밋이 새로 만들어짐 — 내용은 같음)."
      else echo "⚠ 머지는 끝났지만 로컬 $MB 를 원격에 맞추지 못했습니다 (커밋 안 된 변경 확인)."; fi
    else
      g update-ref "refs/heads/$MB" "$(g rev-parse "$REM")" && echo "로컬 $MB 를 원격에 맞췄습니다 ($method 머지라 커밋이 새로 만들어짐 — 내용은 같음)."
    fi
  else
    echo "⚠ 머지 뒤 로컬 $MB 에 원격에 없는 변경이 있어 그대로 두었습니다."
  fi
  [[ -n "$br" ]] && g branch -D "$br" >/dev/null 2>&1
  if [[ "$GITHUB_FLOW" == team && -n "$fid" ]]; then
    echo "기능 '$fid' 머지 완료 — specs/$fid/spec.md 를 done 으로 갱신하고 worktree 를 정리하세요 (ak wt-clean $fid)."
    echo "AK_FEATURE=$fid"
  fi
  echo "AK_MERGE=done"
}

cmd_gather() {
  local what="${1:-}" n="${2:-}" f
  need_gh; mkdir -p "$RUNS"
  case "$what" in
    repo)
      f="$RUNS/repo.md"
      {
        echo "# 저장소 설정 ($(date '+%Y-%m-%d %H:%M'))"; echo "${FENCE}json"
        ghc repo view --json nameWithOwner,defaultBranchRef,visibility,mergeCommitAllowed,squashMergeAllowed,rebaseMergeAllowed,deleteBranchOnMerge 2>&1; echo "$FENCE"
        echo; echo "## $MB 브랜치 보호"; echo "${FENCE}json"
        ghc api "repos/{owner}/{repo}/branches/$MB/protection" 2>&1 | head -80; echo "$FENCE"
      } | node "$BIN/evidence.js" > "$f" || exit 2;;
    pr)
      if [[ -n "$n" && -f "$STATE/pr-$n" ]]; then n="$(pr_get number "$n")"
      elif [[ -z "$n" ]]; then
        if [[ "$GITHUB_FLOW" == team ]]; then
          local fid; fid="$(resolve_team_pr_id "")" && n="$(pr_get number "$fid")"
        else
          n="$(pr_get number)"
        fi
      fi
      [[ -n "$n" ]] || { echo "PR 번호(또는 팀 모드 기능 id)가 필요합니다." >&2; exit 2; }
      f="$RUNS/pr-$n.md"
      { echo "# PR #$n ($(date '+%Y-%m-%d %H:%M'))"; echo "${FENCE}json"
        ghc pr view "$n" --json number,title,state,author,body,reviews,comments,reviewDecision,mergeable,statusCheckRollup 2>&1; echo "$FENCE"; } | node "$BIN/evidence.js" > "$f" || exit 2;;
    issue)
      [[ -n "$n" ]] || { echo "이슈 번호가 필요합니다." >&2; exit 2; }
      f="$RUNS/issue-$n.md"
      { echo "# 이슈 #$n ($(date '+%Y-%m-%d %H:%M'))"; echo "${FENCE}json"
        ghc issue view "$n" --json number,title,state,author,body,labels,comments 2>&1; echo "$FENCE"; } | node "$BIN/evidence.js" > "$f" || exit 2;;
    *) echo "gather repo|pr [번호|id]|issue <번호>" >&2; exit 2;;
  esac
  echo "자료: $f"; echo "AK_GATHER_FILE=$f"
}

case "${1:-}" in
  status) cmd_status;;
  plan) shift; cmd_plan "$@";;
  push) shift; cmd_push "$@";;
  ci) shift; cmd_ci "$@";;
  ci-setup) shift; cmd_ci_setup "$@";;
  merge) shift; cmd_merge "$@";;
  gather) shift; cmd_gather "$@";;
  token) [[ "${2:-}" =~ ^(push|merge)$ ]] || exit 2; if token_ok "$2" "${3:-}"; then echo "토큰 있음"; else echo "토큰 없음${TOKEN_WHY:+: $TOKEN_WHY}"; exit 1; fi;;
  mode) shift; cmd_mode "$@";;
  sync) cmd_sync;;
  design-check)
    if [[ "${2:-}" == --ack ]]; then
      t="$(g rev-parse -q --verify "$REM^{commit}")" || { echo "원격 $MB 가 없습니다." >&2; exit 3; }
      mkdir -p "$STATE"; echo "$t" > "$CKF"; echo "설계 확인 기준점을 $(g rev-parse --short "$t") 로 옮겼습니다."; journal "설계 확인 기준점 → $(g rev-parse --short "$t")"
    elif [[ "$GITHUB_FLOW" == off ]]; then echo "AK_DESIGN=off"
    else design_check; fi;;
  *) sed -n '4,25p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
esac
exit 0
