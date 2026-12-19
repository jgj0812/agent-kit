#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# GitHub 연동. 설정: 프로젝트 .agents/project.conf 의 GITHUB_FLOW 등. 절차: ~/.aigongbang/GITHUB.md
#   github.sh status                 모드·원격·로컬 main 과 원격의 차이·열린 키트 PR (네트워크 안 씀)
#   github.sh mode [off|solo|team]   모드 보기 / 바꾸기 (project.conf 를 고침 — 커밋은 부른 쪽이)
#   github.sh sync                   작업 전 동기화: fetch → 로컬 main fast-forward → 설계 확인 1단계
#   github.sh design-check [--ack]   설계 확인 1단계만 (fetch 없이) / --ack: 확인 기준점을 지금 원격 main 으로 옮김
#   github.sh plan [id]              /ak:push 로 올라갈 것 정리 (fetch 함, team 은 기능 id 필수) → .agents/runs/github/plan*.md   AK_PLAN=nothing|ready|diverged
#   github.sh push [id] --title <제목> --body <파일>   올리기 (사용자가 입력한 /ak:push 토큰 필요 — pre-push 훅이 확인)  AK_PR=<번호> (gh 없으면 web)
#   github.sh ci [id] [--wait <분>]  열린 키트 PR 의 CI 결과 (실패면 로그를 .agents/runs/github/ci*.md 로)   AK_CI=pass|fail|pending|none|skipped|web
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
# 저장소 위치를 git 한 번으로 (Windows 는 프로세스 하나에 ~50ms): 첫 줄 작업 트리 최상위, 둘째 줄 공통 .git 폴더
_GITDIRS="$(git rev-parse --show-toplevel --path-format=absolute --git-common-dir 2>/dev/null)" || _GITDIRS=""
ROOT="${_GITDIRS%%$'\n'*}"; COMMON_GIT="${_GITDIRS#*$'\n'}"
[[ -n "$ROOT" && -n "$COMMON_GIT" && "$COMMON_GIT" != "$_GITDIRS" ]] || { echo "git 저장소가 아닙니다: $(pwd)" >&2; exit 3; }
MAIN="$(dirname "$COMMON_GIT")"
CONF="$MAIN/.agents/project.conf"
[[ -f "$CONF" ]] || { echo "키트 프로젝트가 아닙니다 (.agents/project.conf 없음): $MAIN" >&2; exit 3; }
GITHUB_FLOW="off"; MAIN_BRANCH="main"; GITHUB_CI=""; PUSH_BRANCH_PREFIX="push/"; PUSH_SYNC="auto"; IMPL_BRANCH_PREFIX="impl/"
source <(tr -d '\r' < "$CONF")
MB="${MAIN_BRANCH:-main}"; REM="origin/$MB"
STATE="$COMMON_GIT/agent-kit"   # 사람·PC 마다 다른 기록 (커밋 안 됨)
CKF="$STATE/design-checked"
g() { git -C "$MAIN" "$@"; }
journal() { bash "$BIN/journal.sh" - github "$1" >/dev/null 2>&1 || true; }
RUNS="$MAIN/.agents/runs/github"
PRF="$STATE/pr"              # solo 열린 키트 PR: number=… branch=… url=…  (team 은 $STATE/pr-<id>)
PUSH_BRANCH_PREFIX="${PUSH_BRANCH_PREFIX:-push/}"
PUSH_SYNC="${PUSH_SYNC:-auto}"
IMPL_BRANCH_PREFIX="${IMPL_BRANCH_PREFIX:-impl/}"
FENCE='```'

remote_url() { g config --get remote.origin.url 2>/dev/null; }   # 설정에 적힌 주소 그대로 (insteadOf 로 바꾸기 전)
is_github() { [[ "$(remote_url)" =~ github\.com[:/] ]]; }
repo_web() {   # https://github.com/<owner>/<repo> (https·ssh 주소 모두)
  local u; u="$(remote_url)"; u="${u%/}"; u="${u%.git}"
  u="$(sed -E 's#^(ssh://)?git@github\.com[:/]#https://github.com/#; s#^https?://[^@/]*@github\.com/#https://github.com/#' <<<"$u")"
  echo "$u"
}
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
run_timeout() {
  local dur="$1"; shift
  if command -v timeout >/dev/null 2>&1; then timeout "$dur" "$@"
  elif command -v gtimeout >/dev/null 2>&1; then gtimeout "$dur" "$@"
  else "$@"; fi
}

GH=""
find_gh() {   # AK_GH_BIN: gh 경로를 직접 주거나 none(gh 없는 것으로 봄)
  case "${AK_GH_BIN:-}" in
    none) GH=""; return 1;;
    "") GH="$(command -v gh 2>/dev/null)"
        [[ -z "$GH" && -x "/c/Program Files/GitHub CLI/gh.exe" ]] && GH="/c/Program Files/GitHub CLI/gh.exe";;
    *) GH="$AK_GH_BIN";;
  esac
  [[ -n "$GH" ]]
}
need_gh() {
  find_gh || { echo "gh(GitHub CLI)가 없습니다. 설치: winget install --id GitHub.cli, 그다음 사용자가 직접 gh auth login" >&2; exit 4; }
  (cd "$MAIN" && "$GH" auth status >/dev/null 2>&1) || { echo "gh 가 GitHub 에 로그인돼 있지 않습니다. 사용자가 직접 gh auth login 을 하세요." >&2; exit 4; }
}
try_gh() {   # gh 가 있고 로그인돼 있으면 0 (없어도 멈추지 않음)
  [[ -n "$GH" ]] && return 0
  find_gh && (cd "$MAIN" && "$GH" auth status >/dev/null 2>&1) || { GH=""; return 1; }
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

source "$BIN/github-sync.sh"
source "$BIN/github-push.sh"
source "$BIN/github-merge.sh"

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
