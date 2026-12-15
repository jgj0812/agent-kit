#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# Git Bash의 PID와 Windows PID는 다르므로 위임을 실행한 셸에서 확인한다.
set -u
bin="$(cd "$(dirname "$0")" && pwd)" || exit 1
AK_ACTIVE_RUNS=""
for pf in .agents/runs/*.out.md.pid .agents/runs/*.out.md.runner.pid .agents/runs/parallel/*/T*/*.out.md.pid .agents/runs/parallel/*/T*/*.out.md.runner.pid; do
  [[ -f "$pf" ]] || continue
  pid="$(tr -d '\r\n' < "$pf")"
  if [[ $pid =~ ^[1-9][0-9]*$ ]] && kill -0 "$pid" 2>/dev/null; then
    name="${pf##*/}"
    AK_ACTIVE_RUNS+="${name%.out.md*}"$'\n'
  fi
done
export AK_ACTIVE_RUNS
case "${1:-}" in
  plan) shift; exec node "$bin/plan-report.js" "$@";;
  state|resume|queue) exec node "$bin/feature-state.js" "$@";;
  *) exit 2;;
esac
