#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 읽기 전용. 지휘자별 배정과 역할 분리 규칙은 team.sh 가 판단한다.
set -u
usage() { echo "사용법: ak plan [기능-id ...] [--engine claude|codex|agy|copilot] [--json]"; }
bin="$(cd "$(dirname "$0")" && pwd)" || exit 1
source "$bin/conductor.sh"
engine="$(ak_conductor)"; format=text; ids=()
while (( $# )); do
  case "$1" in
    --help|-h) usage; exit 0;;
    --json) format=json;;
    --engine) [[ ${2:-} =~ ^(claude|codex|agy|copilot)$ ]] || { usage >&2; exit 2; }
      engine="$2"; shift;;
    *) [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || { usage >&2; exit 2; }
      ids+=("$1");;
  esac
  shift
done
common="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || { echo "Git 저장소 안에서 실행하세요." >&2; exit 1; }
cd "$(dirname "$common")" || exit 1
[[ -d .agents && -d specs ]] || { echo "키트 프로젝트에서 실행하세요." >&2; exit 1; }
export AK_CONDUCTOR="$engine"
roles="$(bash "$bin/team.sh" show --json)" || exit 1
rc=0
note="$(bash "$bin/team.sh" check 2>&1)" || rc=$?
case "$rc" in
  0) note="";;
  3|4) ;;
  *) echo "$note" >&2; exit 1;;
esac
exec bash "$bin/feature-state.sh" plan "$format" "$roles" "$rc" "$note" "${ids[@]}"
