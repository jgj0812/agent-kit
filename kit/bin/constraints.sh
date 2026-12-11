#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# CONSTRAINTS.md 의 "숫자로 강제하는 기준" 표를 실행한다.
#   constraints.sh list                 표 보기
#   constraints.sh check [언제]          `언제` 칸에 이 낱말(기본: 검증)이 있는 줄의 확인 명령을 현재 폴더(worktree)에서 실행
# 종료코드: 0 모두 통과 (또는 기준 없음) / 1 실패 있음
set -uo pipefail
ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
CF="$ROOT/CONSTRAINTS.md"
[[ -f "$CF" ]] || { echo "CONSTRAINTS.md 없음 (바닥 규칙만 적용)"; exit 0; }
rows() { tr -d '\r' < "$CF" | awk -F'|' '/<!--/{cm=1} cm{ if (/-->/) cm=0; next } /^## 숫자로 강제|^## Enforced/{on=1; next} /^## /{on=0} on && NF>=5 && $2 !~ /항목|Dimension|---/ {
  for (i=2;i<=5;i++) { gsub(/^ +| +$/, "", $i) } c=$4; gsub(/`/, "", c); print $2 "\t" $3 "\t" c "\t" $5 }'; }
case "${1:-check}" in
  list) rows | awk -F'\t' '{printf "%-12s %-24s %-40s %s\n", $1, $2, $3, $4}';;
  check)
    when="${2:-검증}"; fail=0; n=0
    while IFS=$'\t' read -r name rule cmd at; do
      [[ -z "$cmd" || "$at" != *"$when"* ]] && continue
      n=$((n+1)); out="$(cd "$ROOT" && timeout 900 bash -c "$cmd" 2>&1)"; rc=$?
      if [[ $rc == 0 ]]; then echo "✔ $name — $rule"; else fail=1; echo "✖ $name — $rule (명령: $cmd, 코드 $rc)"; tail -15 <<<"$out" | sed 's/^/    /'; fi
    done < <(rows)
    (( n == 0 )) && echo "숫자로 강제하는 기준 없음 (바닥 규칙만 적용)"
    exit $fail;;
  *) sed -n '4,7p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
esac
