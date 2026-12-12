#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 프로젝트 의존 서비스(DB 등) 관리. 설정: .agents/project.conf 의 SERVICES_*
#   services.sh up      준비 안 됐으면 SERVICES_UP 실행 → SERVICES_CHECK 가 성공할 때까지 대기
#   services.sh check   준비됐는지만 확인 (0 준비됨 / 1 안 됨 / 3 설정 없음)
#   services.sh note    외부 에이전트에게 붙일 안내문 (설정 없으면 빈 출력)
#   services.sh down    SERVICES_DOWN 실행
#   services.sh show    설정 보기
# 종료코드: 0 성공 / 1 실패 / 3 설정 없음 (서비스를 쓰지 않는 프로젝트)
set -uo pipefail
sub="${1:-check}"; shift || true
[[ "${1:-}" == --project ]] && { cd "${2:-.}" || exit 2; shift 2; }
MAIN="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)")"
[[ -n "$MAIN" && -f "$MAIN/.agents/project.conf" ]] || { echo "키트 프로젝트가 아닙니다" >&2; exit 2; }
source <(tr -d '\r' < "$MAIN/.agents/project.conf")
UP="${SERVICES_UP:-}"; CHECK="${SERVICES_CHECK:-}"; WAIT="${SERVICES_WAIT:-90}"
cd "$MAIN" || exit 2
run_check() { [[ -n "$CHECK" ]] || return 0; bash -c "$CHECK" >/dev/null 2>&1; }
case "$sub" in
  show) echo "UP:    ${UP:-(없음)}"; echo "CHECK: ${CHECK:-(없음)}"; echo "DOWN:  ${SERVICES_DOWN:-(없음)}"; echo "NOTE:  ${SERVICES_NOTE:-(없음)}";;
  check)
    [[ -z "$UP$CHECK" ]] && exit 3
    if run_check; then echo "서비스 준비됨"; exit 0; else echo "서비스 준비 안 됨"; exit 1; fi;;
  up)
    [[ -z "$UP" ]] && exit 3
    # 동시에 여러 실행이 띄우지 않게 잠금
    L="$MAIN/.agents/runs/.services.lock"; mkdir -p "$MAIN/.agents/runs"; w=0
    until mkdir "$L" 2>/dev/null; do sleep 1; w=$((w+1)); (( w > 300 )) && { rm -rf "$L"; mkdir "$L"; break; }; done
    trap 'rmdir "$L" 2>/dev/null' EXIT
    if [[ -n "$CHECK" ]] && run_check; then echo "서비스 이미 준비됨"; exit 0; fi
    echo "서비스 띄우는 중: $UP"
    if command -v timeout >/dev/null 2>&1; then out="$(timeout 600 bash -c "$UP" 2>&1)"; rc=$?
    elif command -v gtimeout >/dev/null 2>&1; then out="$(gtimeout 600 bash -c "$UP" 2>&1)"; rc=$?
    else out="$(bash -c "$UP" 2>&1)"; rc=$?; fi
    if [[ $rc != 0 ]]; then
      echo "✖ 서비스를 띄우지 못했습니다 (코드 $rc):"; tail -15 <<<"$out"
      grep -qiE 'docker.*(daemon|pipe|connect)|cannot connect to the docker' <<<"$out" && echo "→ Docker Desktop 이 켜져 있는지 확인하세요."
      exit 1
    fi
    [[ -z "$CHECK" ]] && { echo "✔ 실행함 (준비 확인 명령 SERVICES_CHECK 가 없어 바로 진행)"; exit 0; }
    for ((i=0; i<WAIT; i+=3)); do run_check && { echo "✔ 서비스 준비됨 (${i}초)"; exit 0; }; sleep 3; done
    echo "✖ ${WAIT}초 안에 준비되지 않았습니다 (확인 명령: $CHECK)"; exit 1;;
  note)
    [[ -z "$UP$CHECK$SERVICES_NOTE" ]] && exit 3
    cat <<NOTE
## 실행 환경: 의존 서비스
- 테스트에 필요한 서비스는 지휘자가 이미 띄워 두었다. ${SERVICES_NOTE:-}
- **docker, docker compose 명령은 쓰지 않는다** (이 샌드박스에서는 Docker 에 접근할 수 없다). 서비스를 띄우거나 내리거나 초기화하지 않는다.
- 서비스에 접속하지 못하면 우회하지 말고(mock 으로 바꾸기, 테스트 건너뛰기 금지) 결과 맨 위에 \`SERVICE_UNAVAILABLE: <무엇에 어떻게 접속하려 했는지와 오류>\` 를 적고 끝낸다.
NOTE
    ;;
  down) [[ -n "${SERVICES_DOWN:-}" ]] || exit 3; bash -c "$SERVICES_DOWN";;
  *) sed -n '4,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
esac
