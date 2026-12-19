#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 터미널에서 중단 지점을 읽는다. 실제 작업은 선택한 엔진의 resume 스킬이 재확인한다.
set -u
usage() { echo "사용법: ak resume [기능-id] [--engine claude|codex|agy|copilot]"; }
target=""; engine=""
while (( $# )); do
  case "$1" in
    -h|--help) usage; echo "엔진을 생략하면 파일을 변경하지 않고 다음 단계만 표시합니다."; exit 0;;
    --engine) [[ -z "$engine" && ${2:-} =~ ^(claude|codex|agy|copilot)$ ]] || { usage >&2; exit 2; }
      engine="$2"; shift;;
    *) [[ -z "$target" && $1 =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || { usage >&2; exit 2; }
      target="$1";;
  esac
  shift
done
bin="$(cd "$(dirname "$0")" && pwd)" || exit 1
common="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || { echo "Git 저장소 안에서 실행하세요." >&2; exit 1; }
cd "$(dirname "$common")" || exit 1
side=""
[[ -z "$target" ]] && side="$(bash "$bin/side-state.sh")"
[[ -d .agents && ( -d specs || -n "$side" ) ]] || { echo "키트 프로젝트가 아닙니다. /new-project 또는 /adopt 로 시작하세요." >&2; exit 1; }
side_sum=""
if [[ -n "$side" ]]; then
  while IFS=$'\t' read -r sk sw sd sn; do
    echo
    echo "$sk · $sw"
    echo "  $sd"
    echo "  ⚠ 남은 변경 보존 — 지우거나 되돌리지 않음"
    echo "  다음 단계  $sn"
    side_sum+="${side_sum:+, }$sk $sw"
  done <<<"$side"
fi
hold=""; count=0; selected=""
rows=""
if [[ -d specs ]]; then rows="$(bash "$bin/feature-state.sh" resume "$target")" || exit 1; fi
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
while IFS=$'\t' read -r id st ty branch dirty spec_dirty reason; do
  [[ -n "$id" ]] || continue
  [[ "$branch" == - ]] && branch=""
  [[ "$reason" == - ]] && reason=""
  if [[ "$st" == done && $spec_dirty == 0 && -z "$branch" && -z "$(git branch --list "tests/$id" "impl/$id")" ]]; then
    [[ -z "$target" ]] || echo "$id · 완료 — 남은 정리 없음"
    continue
  fi
  if [[ "$st" == no-change && $spec_dirty == 0 ]]; then
    [[ -z "$target" ]] || echo "$id · 변경 없음으로 닫힘 — 할 일 없음"
    continue
  fi
  count=$((count+1)); selected="$id"; role=""
  if [[ "$ty" != feature && "$ty" != bug ]]; then
    # 개발이 아닌 작업(종류 칸 = 플레이북 이름): 다음 할 일은 플레이북 단계표에서
    # 빈 칸(역할 없음)이 있어 탭 그대로 read 하면 칸이 당겨진다 → 탭을 \x1f 로 바꿔 읽는다
    if pbn="$(node "$bin/playbook.js" next "$ty" "$st" 2>/dev/null)"; then
      IFS=$'\x1f' read -r _ns kind role next <<< "${pbn//$'\t'/$'\x1f'}"
    else reason="알 수 없는 상태 — spec.md 확인"; next="상태 확인"; kind=""; role=""; fi
    next="${next//<id>/$id}"
    [[ "$kind" == role || "$kind" == rubric ]] || role=""
    echo
    echo "$id · ${st:-상태 없음} · $ty 플레이북"
    if [[ -f .agents/journal.md ]]; then
      last="$(awk -F ' [|] ' -v id="$id" '$2==id {line=$0} END {print line}' .agents/journal.md)"
      [[ -z "$last" ]] || echo "  최근 기록  $last"
    fi
    if [[ -n "$role" && -z "$reason" ]]; then
      base=".agents/runs/$id-$role.out.md"; state="$(run_state "$base")"
      case "$state" in
        result) next="$role 결과 검증부터 — $base (다시 맡기기 전 현재 작업과 일치하는지 확인)";;
        "") ;;
        *) next="$role $state — 로그·변경 확인 후 다시 맡길지 질문";;
      esac
    fi
    if [[ -n "$reason" ]]; then echo "  ⚠ $reason"; hold="$reason"; else echo "  다음 단계  $next"; fi
    echo "  절차  ~/.aigongbang/reference/playbooks/$ty/PLAYBOOK.md"
    continue
  fi
  case "$st" in
    draft) next="스펙 작성·설계 검토 확인 후 사용자 승인 대기"
      if [[ "$ty" == bug ]]; then next="버그 재현 테스트 확인 후 /bugfix"; fi;;
    approved) role=test-writer; next="테스트 작성 또는 남은 변경 검증";;
    tests-draft) next="테스트 요약 확인 후 사용자 승인 대기"
      [[ $dirty == 0 ]] || next="남은 테스트 변경 검증 후 사용자 승인 대기";;
    tests-approved) next="의존 기능과 승인된 테스트 확인 후 구현 준비";;
    implementing) role=implementer; next="구현 변경·커밋과 테스트 확인 후 구현 계속 또는 리뷰";;
    in-review) role=reviewer; next="리뷰 진행 상황 확인";;
    review-passed|review-skipped) role=doc-writer; next="매뉴얼·변경 이력 확인 후 문서 작업";;
    documented) next="병합 준비 완료 — 사용자가 /ak:finish $id 입력";;
    ready) next="PR 올릴 준비 완료(team) — 사용자가 /ak:push $id 입력";;
    pushed) next="PR 열림(team) — CI·리뷰 확인 후 GitHub 또는 /ak:merge $id";;
    done) next="남은 브랜치·worktree 정리 여부 확인";;
    no-change) next="변경 없음으로 닫힌 스펙의 미커밋 변경 확인";;
    *) reason="알 수 없는 스펙 상태 — spec.md 확인"; next="상태 확인";;
  esac
  echo
  if [[ "$role" == doc-writer && -f .agents/project.conf ]]; then
    settings="$(node "$bin/workflow.js" show "$id")" || exit 1
    if grep -qx "docs direct" <<<"$settings"; then role=""; next="지휘자가 직접 문서 작성"; fi
  fi
  echo "$id · ${st:-상태 없음}"
  if [[ -n "$branch" ]]; then echo "  worktree $branch · 미커밋 ${dirty}개"; fi
  if [[ -f "specs/$id/implementation-plan.md" && -z "$reason" ]]; then
    case "$st" in
      tests-approved|implementing|in-review) node "$bin/steps.js" "$id" || exit 1;;
    esac
  fi
  if [[ -f .agents/journal.md ]]; then
    last="$(awk -F ' [|] ' -v id="$id" '$2==id {line=$0} END {print line}' .agents/journal.md)"
    [[ -z "$last" ]] || echo "  최근 기록  $last"
  fi
  if [[ -d ".agents/runs/checkpoints/$id" ]]; then node "$bin/checkpoint.js" resume "$id"; fi
  token=".agents/approvals/$id"
  if [[ -f "$token" ]]; then
    if [[ -z "$(find "$token" -mmin -1440 2>/dev/null)" ]]; then echo "  승인 기록 만료 — 승인으로 처리하지 않음"
    elif grep -qE '^engine=(codex|agy|copilot)$' "$token" && ! node "$bin/approval-verify.js" "$token" "$id" >/dev/null 2>&1; then
      echo "  승인 기록 대조 실패 — 승인으로 처리하지 않음"
    else echo "  미사용 승인 기록 있음 — /resume 에서는 사용하지 않음"; fi
  fi
  if [[ -n "$role" && -z "$reason" ]]; then
    base=".agents/runs/$id-$role.out.md"
    state="$(run_state "$base")"
    case "$state" in
      result) next="$role 결과 검증부터 — $base (재위임 전 현재 작업과 일치하는지 확인)";;
      "") ;;
      *) next="$role $state — 로그·변경 확인 후 재위임 여부 질문";;
    esac
  fi
  if [[ $dirty != 0 ]]; then echo "  ⚠ 미커밋 변경 보존 — 재위임·폐기 전 사용자 확인"; fi
  if [[ -n "$reason" ]]; then echo "  ⚠ $reason"; hold="$reason"; else echo "  다음 단계  $next"; fi
done <<<"$rows"
if (( !count )) && [[ -n "$side" ]]; then
  if [[ -z "$engine" ]]; then
    echo "새 세션에서 이어 하기: ak resume --engine codex (claude·agy·copilot 선택 가능)"
    exit 0
  fi
  prompt="agent-kit의 resume 스킬로 기능 밖 중단 작업($side_sum)을 이어 가세요. ak resume 및 ak state 로 다시 진단하세요. 남은 변경을 지우지 말고, 다시 맡기기·병합·삭제 전 사용자에게 확인하세요."
  if [[ "$engine" == agy ]]; then exec bash "$bin/ak" agy --prompt-interactive "$prompt"; fi
  if [[ "$engine" == copilot ]]; then exec bash "$bin/ak" copilot -i "$prompt"; fi
  exec bash "$bin/ak" "$engine" "$prompt"
fi
if (( !count )); then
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
  echo "새 세션에서 이어 하기: ak resume '$selected' --engine codex (claude·agy·copilot 선택 가능)"
  exit 0
fi
prompt="agent-kit의 resume 스킬로 기능 $selected 하나만 이어가세요. ak resume '$selected' 및 ak state 로 다시 진단하세요. 승인 대행 금지. 재위임·병합·삭제 전 사용자에게 확인하세요."
if [[ "$engine" == agy ]]; then exec bash "$bin/ak" agy --prompt-interactive "$prompt"; fi
if [[ "$engine" == copilot ]]; then exec bash "$bin/ak" copilot -i "$prompt"; fi
exec bash "$bin/ak" "$engine" "$prompt"
