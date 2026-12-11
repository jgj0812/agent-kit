#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 외부 에이전트 실행 진행 상황 요약
# 사용법: progress.sh [로그파일...]   (생략하면 현재 저장소 .agents/runs/*.log 중 최근 것)
set -u
if [[ $# -eq 0 ]]; then
  ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
  MAIN="$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || echo "$ROOT/.git")")"
  mapfile -t LOGS < <(ls -t "$MAIN"/.agents/runs/*.log 2>/dev/null | head -5)
else
  LOGS=("$@")
fi
[[ ${#LOGS[@]} -gt 0 ]] || { echo "실행 기록이 없습니다."; exit 0; }

NOW=$(date +%s)
for f in "${LOGS[@]}"; do
  [[ -f "$f" ]] || continue
  HEAD="$(head -1 "$f")"
  ROLE="$(sed -n 's/.*role=\([^ ]*\).*/\1/p' <<<"$HEAD")"
  ENGINE="$(sed -n 's/.*engine=\([^ ]*\).*/\1/p' <<<"$HEAD")"
  START="$(sed -n 's/.*start_epoch=\([0-9]*\).*/\1/p' <<<"$HEAD")"
  CMDS=$(grep -c '▶ 명령 실행' "$f" || true)
  BASE="${f%.log}"; ALIVE=""
  for pf in "$BASE.pid" "$BASE.runner.pid"; do [[ -f "$pf" ]] && kill -0 "$(cat "$pf")" 2>/dev/null && ALIVE=1; done
  if grep -q '\] 종료 (코드' "$f"; then
    STATE="$(grep '\] 종료 (코드' "$f" | tail -1 | sed 's/^\[[^]]*\] //')"
  elif [[ -f "$BASE.done" ]]; then
    STATE="패널 실행은 끝남 (호출 쪽이 결과를 받기 전에 중단됨 → /resume)"
  elif [[ -z "$ALIVE" && ( -f "$BASE.pid" || -f "$BASE.runner.pid" ) ]]; then
    STATE="⚠ 중단됨 (실행 프로세스 없음 → /resume)"
  else
    E=$(( NOW - ${START:-$NOW} )); IDLE=$(( NOW - $(date -r "$f" +%s) ))
    STATE="진행 중 $((E/60))분 $((E%60))초 경과 (마지막 활동 ${IDLE}초 전)"
  fi
  echo "■ $(basename "$f" .out.md.log)  [$ROLE / $ENGINE]  $STATE  · 실행한 명령 ${CMDS}개"
  grep -v '^#' "$f" | tail -n 4 | sed 's/^/    /'
done
