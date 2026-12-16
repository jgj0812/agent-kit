# github.sh 계획(plan)·올리기(push)·PR 생성/갱신 모듈 (source 전용)

linear_history_required() {
  try_gh || return 1
  local v; v="$(ghc api "repos/{owner}/{repo}/branches/$MB/protection" --jq '.required_linear_history.enabled // false' 2>/dev/null | tr -d '\r\n')"
  [[ "$v" == "true" ]]
}

NO_GH=""
pr_state() {   # $1 PR 번호, $2 브랜치, $3 web 기록(1) → OPEN 이면 OPEN 출력
  local num="$1" br="$2" web="$3"
  if [[ -z "$NO_GH" && -n "$num" ]]; then ghc pr view "$num" --json state --jq .state 2>/dev/null; return; fi
  # gh 없이 웹에서 만든 PR: 올린 브랜치가 원격에 있고 원격 main 에 아직 안 합쳐졌으면 열린 것으로 본다
  if [[ "$web" == 1 && -n "$br" ]] && g rev-parse -q --verify "refs/remotes/origin/$br" >/dev/null \
     && ! g merge-base --is-ancestor "refs/remotes/origin/$br" "$REM" 2>/dev/null; then echo OPEN; fi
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

test_cmd() {   # 프로젝트 AGENTS.md 명령표의 전체 테스트 명령
  node -e 'const {projectCommands}=require(process.argv[1]);const c=projectCommands(process.argv[2],{splitCommands:false}).cmds;
    const t=c.find(x=>/전체 테스트/.test(x.purpose))||c.find(x=>/테스트|test/i.test(x.purpose)&&!/단일|one|single/i.test(x.purpose));
    if(t)console.log(t.cmd)' "$BIN/project-commands.js" "$MAIN" 2>/dev/null
}

review_verdict() {
  awk '/^(최종 판정|판정|Verdict)/ && match($0, /CHANGES_REQUIRED|PASS_WITH_NOTES|PASS|SKIPPED/) {v=substr($0,RSTART,RLENGTH)} END {print v}'
}

spec_title() {
  tr -d '\r' 2>/dev/null < "$MAIN/specs/$1/spec.md" | sed -n 's/^# *//p' | head -1
}

changelog_unreleased() {
  tr -d '\r' 2>/dev/null < "$MAIN/CHANGELOG.md" | awk '/^## \[Unreleased\]/{f=1;next} /^## /{if(f)exit} f' | head -60
}

merge_origin_into() {   # $1 worktree/repo 경로, $2 커밋 수, $3 대상 표시명 → 충돌 시 6
  local dir="$1" count="$2" label="$3"
  if ! git -C "$dir" merge --no-edit --quiet "$REM" >/dev/null 2>&1; then
    echo "원격의 새 커밋과 합치다 충돌이 났습니다. 합치기를 취소했습니다. 충돌 파일:" >&2
    git -C "$dir" diff --name-only --diff-filter=U >&2
    git -C "$dir" merge --abort 2>/dev/null
    return 6
  fi
  echo "원격의 새 커밋 ${count}개를 ${label} 에 합쳤습니다 (merge)."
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
    t="$(spec_title "$id")"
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
      changelog_unreleased
    } | node "$BIN/evidence.js" > "$f" || exit 2
    echo "올릴 것(team): 기능 $id, 커밋 ${a}개 ($src_br → $push_br)${extra:+ — 원격 새 커밋 ${b}개 ($sync_mode)}"
    if [[ -n "$(pr_get number "$id")" ]]; then echo "열린 키트 PR #$(pr_get number "$id") ($(pr_get branch "$id")) 에 이어서 올립니다."
    elif [[ "$(pr_state "" "$(pr_get branch "$id")" "$(pr_get web "$id")")" == OPEN ]]; then echo "웹에서 만든 PR 의 브랜치 $(pr_get branch "$id") 에 이어서 올립니다."; fi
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
        t="$(spec_title "$id")"
        v="$(review_verdict 2>/dev/null < "$MAIN/specs/$id/review.md")"
        echo "- $id: ${t:-(제목 없음)}${v:+ — 리뷰 $v}  (스펙: specs/$id/spec.md)"
      done <<<"$ids"
    else echo "- (merge(<id>) 커밋 없음)"; fi
    echo; echo "## 커밋"; g log --format='- %h %s' "$REM..$MB"
    echo; echo "## CHANGELOG [Unreleased]"
    changelog_unreleased
  } | node "$BIN/evidence.js" > "$f" || exit 2
  echo "올릴 것: 커밋 ${a}개, 기능 ${n}개${extra:+ — 원격에 새 커밋 ${b}개가 있어 올리기 전에 합칩니다}"
  if [[ -n "$(pr_get number)" ]]; then echo "열린 키트 PR #$(pr_get number) ($(pr_get branch)) 에 이어서 올립니다."
  elif [[ "$(pr_state "" "$(pr_get branch)" "$(pr_get web)")" == OPEN ]]; then echo "웹에서 만든 PR 의 브랜치 $(pr_get branch) 에 이어서 올립니다."; fi
  if (( b > 0 )); then echo "AK_PLAN=diverged"; else echo "AK_PLAN=ready"; fi
  echo "AK_PLAN_FILE=$f"
}

verify_push() {   # $1 wt, $2 src_br, $3 push_br, $4 feature_id(team 전용)
  local wt="$1" src_br="$2" br="$3" fid="${4:-}" tested tc
  tested="$(git -C "$wt" rev-parse HEAD)" || return 7
  tc="$(test_cmd)" || return 7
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
  if [[ -n "$tc" && "$GITHUB_FLOW" == team && -n "$fid" ]]; then
    (cd "$wt" && node "$BIN/checkpoint.js" save "$fid" verified tests 0 >/dev/null) || echo "복구 지점 기록 실패" >&2
  fi
  g branch -f "$br" "$tested" >/dev/null || return 8
}

push_and_upsert_pr() {   # $1 br, $2 num(기존 열린 PR), $3 prf, $4 title, $5 body, $6 fid(team 전용) → PR_NUM 설정
  local br="$1" num="$2" prf="$3" title="$4" body="$5" fid="${6:-}" url
  if ! g push -u origin "$br" 2>"$STATE.push.err"; then
    echo "push 실패:" >&2; cat "$STATE.push.err" >&2; return 8
  fi
  rm -f "$MAIN/.agents/approvals/push/main"   # 한 번 = 한 번 사용 (에이전트 셸이면 pre-push 훅이 이미 지움)
  if [[ -z "$num" && -n "$NO_GH" ]]; then
    local q
    q="$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$title")"
    url="$(repo_web)/compare/$MB...$br?expand=1&title=$q"
    mkdir -p "$STATE"
    { printf 'number=\nbranch=%s\nurl=%s\nweb=1\n' "$br" "$url"; [[ -n "$fid" ]] && printf 'feature=%s\n' "$fid"; } > "$prf"
    echo "브랜치 $br 를 올렸습니다. gh 가 없어 PR 은 GitHub 웹에서 만들어 주세요:"
    echo "  $url"
    echo "  본문: $body"
    journal "push: $br → 웹에서 PR 만들기${fid:+ ($fid)}"
    PR_NUM=web; return 0
  fi
  if [[ -z "$num" ]]; then
    url="$(ghc pr create --base "$MB" --head "$br" --title "$title" --body-file "$body" 2>"$STATE.pr.err")" \
      || { echo "PR 만들기 실패 (브랜치 $br 는 올라감):" >&2; cat "$STATE.pr.err" >&2; return 8; }
    url="$(grep -oE 'https?://[^ ]+' <<<"$url" | tail -1)"
    num="${url##*/}"
    mkdir -p "$STATE"
    if [[ -n "$fid" ]]; then
      printf 'number=%s\nbranch=%s\nurl=%s\nfeature=%s\n' "$num" "$br" "$url" "$fid" > "$prf"
      echo "PR #$num 을 만들었습니다 ($fid): $url"; journal "push(team): $fid ($br) → PR #$num"
    else
      printf 'number=%s\nbranch=%s\nurl=%s\n' "$num" "$br" "$url" > "$prf"
      echo "PR #$num 을 만들었습니다: $url"; journal "push: $br → PR #$num"
    fi
  elif [[ "$num" == web ]]; then
    echo "브랜치 $br 에 이어서 올렸습니다. 웹에서 만든 PR 에 그대로 더해집니다: $(pr_get url "$fid")"
    journal "push: $br 이어 올림 (웹 PR)${fid:+ ($fid)}"
  else
    echo "열린 PR #$num ($br) 에 이어서 올렸습니다."
    if [[ -n "$fid" ]]; then journal "push(team): $fid ($br) → PR #$num 갱신"
    else journal "push: $br → PR #$num 갱신"; fi
  fi
  PR_NUM="$num"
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
  need_flow
  if ! try_gh; then NO_GH=1; echo "gh 가 없거나 로그인돼 있지 않아 브랜치만 올리고, PR 은 GitHub 웹에서 만듭니다."; fi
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
    local prf num br state="" already=0 b sync_mode PR_NUM="" failure
    prf="$(pr_file "$id")"
    num="$(pr_get number "$id")"; br="$(pr_get branch "$id")"
    state="$(pr_state "$num" "$br" "$(pr_get web "$id")")"
    [[ "$state" == OPEN && -z "$num" ]] && num=web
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
        merge_origin_into "$wt" "$b" "$src_br" || { failure=$?; cleanup_push_wt; exit "$failure"; }
      fi
    fi
    if (( $(g rev-list --count "$REM..$src_br") == 0 )); then cleanup_push_wt; echo "올릴 것이 없습니다."; echo "AK_PR=none"; return; fi
    if [[ -z "$num" ]] && [[ -z "$title" || ! -f "$body" ]]; then
      cleanup_push_wt; echo "새 PR 을 만들려면 제목(--title)과 본문 파일(--body)이 필요합니다." >&2; exit 2
    fi
    # 동기화 뒤 테스트가 실패했다면 재시도 때도 같은 커밋을 검증한다.
    verify_push "$wt" "$src_br" "$br" "$id" || { failure=$?; cleanup_push_wt; exit "$failure"; }
    push_and_upsert_pr "$br" "$num" "$prf" "$title" "$body" "$id" || { failure=$?; cleanup_push_wt; exit "$failure"; }
    cleanup_push_wt
    echo "AK_PR=$PR_NUM"; echo "AK_PR_URL=$(pr_get url "$id")"; echo "AK_FEATURE=$id"
    return
  fi
  need_clean_main; fetch_or_die
  mkdir -p "$STATE"
  local b; b="$(g rev-list --count "$MB..$REM")"
  if (( b > 0 )); then
    merge_origin_into "$MAIN" "$b" "로컬 $MB" || exit $?
  fi
  if (( $(g rev-list --count "$REM..$MB") == 0 )); then echo "올릴 것이 없습니다."; echo "AK_PR=none"; return; fi
  local num br state="" i=2 PR_NUM=""
  num="$(pr_get number)"; br="$(pr_get branch)"
  state="$(pr_state "$num" "$br" "$(pr_get web)")"
  [[ "$state" == OPEN && -z "$num" ]] && num=web
  if [[ "$state" != OPEN ]]; then
    [[ -n "$title" && -f "$body" ]] || { echo "새 PR 을 만들려면 제목(--title)과 본문 파일(--body)이 필요합니다." >&2; exit 2; }
    num=""; br="$PUSH_BRANCH_PREFIX$(date +%Y-%m-%d)"
    while g rev-parse -q --verify "refs/heads/$br" >/dev/null || g rev-parse -q --verify "refs/remotes/origin/$br" >/dev/null; do
      br="$PUSH_BRANCH_PREFIX$(date +%Y-%m-%d)-$i"; i=$((i+1))
    done
  fi
  verify_push "$MAIN" "$MB" "$br" || exit $?
  push_and_upsert_pr "$br" "$num" "$PRF" "$title" "$body" || exit $?
  echo "AK_PR=$PR_NUM"; echo "AK_PR_URL=$(pr_get url)"
}
