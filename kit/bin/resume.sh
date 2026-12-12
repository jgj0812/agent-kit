#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 터미널에서 중단 지점을 읽는다. 실제 작업은 선택한 엔진의 resume 스킬이 재확인한다.
set -u
usage() { echo "사용법: ak resume [기능-id] [--engine claude|codex|agy]"; }
target=""; engine=""
while (( $# )); do
  case "$1" in
    -h|--help) usage; echo "엔진을 생략하면 파일을 변경하지 않고 다음 단계만 표시합니다."; exit 0;;
    --engine) [[ -z "$engine" && ${2:-} =~ ^(claude|codex|agy)$ ]] || { usage >&2; exit 2; }
      engine="$2"; shift;;
    *) [[ -z "$target" && $1 =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || { usage >&2; exit 2; }
      target="$1";;
  esac
  shift
done
bin="$(cd "$(dirname "$0")" && pwd)" || exit 1
common="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || { echo "Git 저장소 안에서 실행하세요." >&2; exit 1; }
cd "$(dirname "$common")" || exit 1
[[ -d .agents && -d specs ]] || { echo "키트 프로젝트가 아닙니다. /new-project 또는 /adopt 로 시작하세요." >&2; exit 1; }
wtroot="$(dirname "$PWD")/$(basename "$PWD").worktrees"
hold=""; count=0; selected=""
if git rev-parse -q --verify MERGE_HEAD >/dev/null; then hold="병합 진행 중 — 충돌과 테스트 결과를 확인하고 마무리 또는 중단을 결정하세요."
elif [[ -d .agents/upgrade ]]; then hold="업그레이드 충돌 — /upgrade-project 로 먼저 해결하세요."
elif [[ -f .agents/autopilot/current.env ]]; then hold="자리 비움 기록 확인 필요 — ak autopilot status 로 실행 여부를 확인하세요."
fi
[[ -z "$hold" ]] || echo "⚠ $hold"
field() { tr -d '\r' < "$1" | awk -v key="$2:" 'NR==1 && $0!="---"{exit} NR>1 && /^---/{exit} $1==key {print $2}'; }
# 종료 로그의 코드는 엔진 코드다. 위임 후 검사 통과 여부는 별도 확인해야 한다.
running() {
  local base="$1" pf pid
  for pf in "$base.pid" "$base.runner.pid"; do
    [[ -f "$pf" ]] || continue
    pid="$(tr -d '\r\n' < "$pf")"
    if [[ $pid =~ ^[1-9][0-9]*$ ]] && kill -0 "$pid" 2>/dev/null; then return 0; fi
  done
  return 1
}
run_state() {
  local base="$1" rc=""
  if [[ -f "$base.log" ]]; then
    rc="$(sed -n 's/^\[[^]]*\] 종료 (코드 \([0-9][0-9]*\).*/\1/p' "$base.log" | tail -1)"
  fi
  if [[ -z "$rc" && -f "$base.done" ]]; then rc="$(tr -d '\r\n' < "$base.done")"; fi
  if [[ $rc =~ ^[1-9][0-9]*$ ]]; then echo "실패(코드 $rc)"
  elif [[ -s "$base" && ! "${base%.out.md}.prompt.md" -nt "$base" ]]; then echo result
  elif [[ "$rc" == 0 ]]; then echo "종료했지만 결과 없음"
  elif [[ -f "$base.log" || -f "$base.done" || -f "$base.pid" ]]; then echo "중단 추정"
  fi
}
for file in specs/*/spec.md; do
  [[ -f "$file" ]] || continue
  id="${file%/spec.md}"; id="${id#specs/}"
  [[ "$id" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && ( -z "$target" || "$id" == "$target" ) ]] || continue
  st="$(field "$file" status)"; wt="$wtroot/$id"; dirty=""; branch=""
  if [[ -e "$wt/.git" ]]; then
    dirty="$(git -C "$wt" status --porcelain)" || exit 1
    branch="$(git -C "$wt" symbolic-ref --short HEAD 2>/dev/null || echo HEAD)"
  fi
  spec_dirty="$(git status --porcelain -- "$file")" || exit 1
  if [[ "$st" == done && -z "$spec_dirty" && -z "$branch" && -z "$(git branch --list "tests/$id" "impl/$id")" ]]; then
    [[ -z "$target" ]] || echo "$id · 완료 — 남은 정리 없음"
    continue
  fi
  count=$((count+1)); selected="$id"; role=""; reason=""
  case "$st" in
    draft) next="스펙 작성·설계 검토 확인 후 사용자 승인 대기"
      if [[ "$(field "$file" type)" == bug ]]; then next="버그 재현 테스트 확인 후 /bugfix"; fi;;
    approved) role=test-writer; next="테스트 작성 또는 남은 변경 검증";;
    tests-draft) next="테스트 요약 확인 후 사용자 승인 대기"
      [[ -z "$dirty" ]] || next="남은 테스트 변경 검증 후 사용자 승인 대기";;
    tests-approved) next="의존 기능과 승인된 테스트 확인 후 구현 준비";;
    implementing) role=implementer; next="구현 변경·커밋과 테스트 확인 후 구현 계속 또는 리뷰";;
    in-review) role=reviewer; next="리뷰 진행 상황 확인";;
    review-passed) role=doc-writer; next="매뉴얼·변경 이력 확인 후 문서 작업";;
    documented) next="병합 준비 완료 — 사용자가 /finish $id 입력";;
    done) next="남은 브랜치·worktree 정리 여부 확인";;
    *) reason="알 수 없는 스펙 상태 — spec.md 확인"; next="상태 확인";;
  esac
  echo
  echo "$id · ${st:-상태 없음}"
  if [[ -n "$branch" ]]; then echo "  worktree $branch · 미커밋 $(grep -c . <<<"$dirty")개"; fi
  if [[ -f .agents/journal.md ]]; then
    last="$(awk -F ' [|] ' -v id="$id" '$2==id {line=$0} END {print line}' .agents/journal.md)"
    [[ -z "$last" ]] || echo "  최근 기록  $last"
  fi
  token=".agents/approvals/$id"
  if [[ -f "$token" ]]; then
    if [[ -z "$(find "$token" -mmin -1440 2>/dev/null)" ]]; then echo "  승인 기록 만료 — 승인으로 처리하지 않음"
    elif grep -qE '^engine=(codex|agy)' "$token" && ! node "$bin/approval-verify.js" "$token" "$id" >/dev/null 2>&1; then
      echo "  승인 기록 대조 실패 — 승인으로 처리하지 않음"
    else echo "  미사용 승인 기록 있음 — /resume 에서는 사용하지 않음"; fi
  fi
  for r in test-writer implementer reviewer doc-writer design-reviewer spec-reader; do
    if running ".agents/runs/$id-$r.out.md"; then reason="$r 실행 중 — ak progress 로 확인"; break; fi
  done
  if [[ -n "$role" && -z "$reason" ]]; then
    base=".agents/runs/$id-$role.out.md"
    state="$(run_state "$base")"
    case "$state" in
      result) next="$role 결과 검증부터 — $base (재위임 전 현재 작업과 일치하는지 확인)";;
      "") ;;
      *) next="$role $state — 로그·변경 확인 후 재위임 여부 질문";;
    esac
  fi
  if [[ -n "$dirty" ]]; then echo "  ⚠ 미커밋 변경 보존 — 재위임·폐기 전 사용자 확인"; fi
  if grep -qE '^- 결정: *(\(승인 후 기록\))?[[:space:]]*$' "specs/$id/changes.md" 2>/dev/null; then next="설계 변경 결정 대기 — 사용자 승인 필요"; fi
  if [[ -n "$branch" && "$branch" != "tests/$id" && "$branch" != "impl/$id" ]]; then reason="worktree 브랜치 불일치 — $branch 확인"; fi
  if [[ -n "$branch" ]] && git -C "$wt" rev-parse -q --verify MERGE_HEAD >/dev/null; then reason="worktree 병합 진행 중 — 충돌 확인"; fi
  if [[ -n "$spec_dirty" ]]; then reason="스펙에 미커밋 변경이 있어 상태 확인 필요"; fi
  if [[ -n "$reason" ]]; then echo "  ⚠ $reason"; hold="$reason"; else echo "  다음 단계  $next"; fi
done
if (( !count )); then
  if [[ -n "$target" && ! -f "specs/$target/spec.md" ]]; then echo "기능을 찾지 못했습니다: $target" >&2; exit 1; fi
  echo "이어갈 기능이 없습니다. 초기 설정과 기타 작업은 ak state 로 확인하세요."
  exit 0
fi
if (( count > 1 )); then
  echo "기능 ID를 지정하세요. 예: ak resume '$selected' --engine codex"
  [[ -z "$engine" ]] || exit 2
  exit 0
fi
if [[ -n "$hold" ]]; then [[ -z "$engine" ]] || exit 10; exit 0; fi
if [[ -z "$engine" ]]; then
  echo "새 세션에서 이어 하기: ak resume '$selected' --engine codex (claude·agy 선택 가능)"
  exit 0
fi
prompt="agent-kit의 resume 스킬로 기능 $selected 하나만 이어가세요. ak resume '$selected' 및 ak state 로 다시 진단하세요. 승인 대행 금지. 재위임·병합·삭제 전 사용자에게 확인하세요."
if [[ "$engine" == agy ]]; then exec bash "$bin/ak" agy --prompt-interactive "$prompt"; fi
exec bash "$bin/ak" "$engine" "$prompt"
