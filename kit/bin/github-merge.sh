# github.sh CI 설정/확인 및 머지 모듈 (source 전용)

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

web_pr_num() {   # $1 fid — gh 없이 웹에서 만든 PR 이면, gh 가 생긴 뒤 브랜치로 번호를 찾는다
  local fid="${1:-}" n=""
  [[ "$(pr_get web "$fid")" == 1 && -n "$GH" ]] && n="$(ghc pr view "$(pr_get branch "$fid")" --json number,state --jq 'select(.state=="OPEN") | .number' 2>/dev/null | tr -d '\r')"
  echo "$n"
}
no_gh_url() {   # $1 fid — 웹에서 볼 PR 주소 (기록이 없으면 저장소의 PR 목록)
  local u; u="$(pr_get url "${1:-}")"
  if [[ -z "$u" || "$u" == */compare/* ]]; then u="$(repo_web)/pulls"; fi
  echo "$u"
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
  if [[ "$GITHUB_FLOW" == team ]]; then
    fid="$(resolve_team_pr_id "$fid")"; rrc=$?
    if (( rrc == 2 )); then exit 2; fi
    if (( rrc != 0 )); then echo "열린 키트 PR 이 없습니다."; echo "AK_CI=none"; return; fi
    num="$(pr_get number "$fid")"; br="$(pr_get branch "$fid")"
  else
    num="$(pr_get number)"; br="$(pr_get branch)"
  fi
  if ! try_gh; then
    echo "gh 가 없거나 로그인돼 있지 않아 CI 결과는 GitHub 웹에서 확인하세요: $(no_gh_url "$fid")"; echo "AK_CI=web"; return
  fi
  [[ -n "$num" ]] || num="$(web_pr_num "$fid")"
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

sync_local_main_after_merge() {   # $1 pushed_oid, $2 method
  local pushed="$1" method="$2"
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
  need_flow
  if [[ "$GITHUB_FLOW" == team ]]; then
    fid="$(resolve_team_pr_id "$fid")"; rrc=$?
    if (( rrc == 2 )); then exit 2; fi
    if (( rrc != 0 )); then echo "열린 팀 키트 PR 이 없습니다 (/ak:push <id> 먼저)." >&2; exit 10; fi
    prf="$(pr_file "$fid")"; num="$(pr_get number "$fid")"; br="$(pr_get branch "$fid")"
    echo "ℹ 팀 모드: 보통 리뷰어가 GitHub 에서 머지합니다 (브랜치 보호가 있으면 GitHub 가 리뷰 승인 여부를 확인합니다)."
  else
    prf="$PRF"; num="$(pr_get number)"; br="$(pr_get branch)"
  fi
  if ! try_gh; then
    echo "gh 가 없거나 로그인돼 있지 않아 머지는 GitHub 웹의 PR 화면에서 하세요: $(no_gh_url "$fid")" >&2
    echo "머지한 뒤 ak github sync 로 로컬 $MB 를 맞춥니다. gh 로 머지하려면 사용자가 직접 gh 를 설치하고 gh auth login 을 하세요." >&2
    exit 4
  fi
  [[ -n "$num" ]] || num="$(web_pr_num "$fid")"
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
  sync_local_main_after_merge "$pushed" "$method"
  if [[ -n "$br" ]]; then g branch -D "$br" >/dev/null 2>&1; fi
  if [[ "$GITHUB_FLOW" == team && -n "$fid" ]]; then
    echo "기능 '$fid' 머지 완료 — specs/$fid/spec.md 를 done 으로 갱신하고 worktree 를 정리하세요 (ak wt-clean $fid)."
    echo "AK_FEATURE=$fid"
  fi
  echo "AK_MERGE=done"
}
