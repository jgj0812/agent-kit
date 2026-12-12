#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 외부 에이전트 실행 기록 보기 — Herdr 칸이 닫힌 뒤에도 그 화면 내용을 다시 볼 수 있다.
#   runs.sh [list] [개수]                  최근 실행 목록 (기본 10개)
#   runs.sh show <이름|기능id> [역할] [--prev N] [--follow] [--raw]
#                                          화면 기록 출력 (--prev 1 = 그 전 실행, --follow = 진행 중이면 계속 따라감)
#   runs.sh open <이름|기능id> [역할]       Herdr 에 칸을 열어 기록을 다시 띄움 (Herdr 밖이면 경로만 알려 줌)
#   runs.sh sub [id|역할] [--follow]       Claude 서브에이전트 — 목록 / 기록 / 실시간 따라가기 (다른 창에서)
set -u
KIT_DIR="${AGENT_KIT_HOME:-$HOME/.agent-kit}"
ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
MAIN="$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || echo "$ROOT/.git")")"
RUNS="$MAIN/.agents/runs"
[[ -d "$RUNS" ]] || { echo "실행 기록이 없습니다 ($RUNS)"; exit 0; }
strip() {
  local esc=$'\033' bel=$'\007'
  sed -E "s/${esc}\\[[0-9;?]*[A-Za-z]//g; s/${esc}\\][^${bel}${esc}]*(${bel}|${esc}\\\\)//g"
}
fmt_epoch() {
  date -d "@$1" '+%m-%d %H:%M' 2>/dev/null || date -r "$1" '+%m-%d %H:%M' 2>/dev/null || echo ""
}
title_of() { local b="$1" t; t="$(sed -n 's/^title=//p' "$b.pane" 2>/dev/null)"; [[ -n "$t" ]] && { echo "$t"; return; }
  local h; h="$(head -1 "$b.log" 2>/dev/null)"; local role eng; role="$(sed -n 's/.*role=\([^ ]*\).*/\1/p' <<<"$h")"; eng="$(sed -n 's/.*engine=\([^ ]*\).*/\1/p' <<<"$h")"
  local n lb; n="$(basename "$b" .out.md)"
  case "$role" in test-writer) lb=테스트;; implementer) lb=구현;; reviewer) lb=리뷰;; doc-writer) lb=문서;; design-reviewer) lb=설계검토;; spec-reader) lb=되읽기;; simplifier) lb=정리;; github) lb=GitHub;; doctor) lb=점검;; *) lb="${role:-?}";; esac
  echo "${n%-$role} · $lb · ${eng:-?}"; }
state_of() { local b="$1"
  if grep -q '\] 종료 (코드' "$b.log" 2>/dev/null; then grep '\] 종료 (코드' "$b.log" | tail -1 | sed 's/^\[[^]]*\] //'
  elif [[ -f "$b.done" ]]; then echo "끝남 (코드 $(tr -dc 0-9 < "$b.done"))"
  elif [[ -f "$b.runner.pid" ]] && kill -0 "$(cat "$b.runner.pid")" 2>/dev/null; then echo "진행 중"
  else echo "중단됨"; fi; }
find_base() {   # $1 이름 또는 기능 id, $2 역할(선택) → 가장 최근 것
  local q="$1" r="${2:-}" f
  while IFS= read -r f; do
    [[ -f "$f" ]] || continue
    local b="${f%.log}" n; n="$(basename "$b" .out.md)"
    [[ "$n" == "$q" || "$n" == "$q"-* ]] || continue
    [[ -z "$r" || "$n" == *-"$r" ]] || continue
    echo "$b"; return 0
  done < <(ls -1t "$RUNS"/*.out.md.log 2>/dev/null)
  return 1
}
sub="${1:-list}"; shift || true
case "$sub" in
  list)
    n="${1:-10}"; printf '%-36s %-12s %-24s %s\n' "실행" "시작" "상태" "화면 기록"
    while IFS= read -r f; do
      [[ -f "$f" ]] || continue
      b="${f%.log}"; st="$(sed -n 's/.*start_epoch=\([0-9]*\).*/\1/p' <<<"$(head -1 "$f")")"
      sc="-"; [[ -f "$b.screen" ]] && sc="있음 ($(wc -l < "$b.screen")줄)"; [[ -f "$b.pane" ]] && sc="$sc, 칸 열림"
      printf '%-36s %-12s %-24s %s\n' "$(title_of "$b")" "$( [[ -n "$st" ]] && fmt_epoch "$st")" "$(state_of "$b")" "$sc"
    done < <(ls -1t "$RUNS"/*.out.md.log 2>/dev/null | grep -v '/sub-[^/]*$' | head -n "$n")
    echo "다시 보기: runs.sh show <기능id> [역할]   예) runs.sh show 002-list implementer"
    sl="$(cd "$MAIN" && node "$KIT_DIR/bin/subwatch.js" list 2>/dev/null)"
    if [[ -n "$sl" && "$sl" != 진행* ]]; then echo; echo "Claude 서브에이전트:"; sed 's/^/  /' <<<"$sl"; fi;;
  sub)
    # Claude 서브에이전트: 목록 / 지금까지 기록 / 실시간 따라가기
    t="${1:-}"; f=""; [[ " $* " == *" --follow "* ]] && f=1; [[ "$t" == --follow ]] && t=""
    if [[ -z "$t" && -z "$f" ]]; then (cd "$MAIN" && node "$KIT_DIR/bin/subwatch.js" list --all)
    elif [[ -n "$f" ]]; then (cd "$MAIN" && node "$KIT_DIR/bin/subwatch.js" follow "${t:-latest}" --color)
    else (cd "$MAIN" && node "$KIT_DIR/bin/subwatch.js" show "$t"); fi;;
  show)
    PREV=0; FOLLOW=0; RAW=0; ARGS=()
    while [[ $# -gt 0 ]]; do case "$1" in --prev) PREV="${2:-1}"; shift;; --follow) FOLLOW=1;; --raw) RAW=1;; *) ARGS+=("$1");; esac; shift; done
    b="$(find_base "${ARGS[0]:-}" "${ARGS[1]:-}")" || { echo "그런 실행이 없습니다: ${ARGS[*]:-} (runs.sh list)" >&2; exit 1; }
    f="$b.screen"; (( PREV > 0 )) && f="$(ls -1t "$b".screen.* 2>/dev/null | sed -n "${PREV}p")"
    echo "── $(title_of "$b") · $(state_of "$b") ──"
    if [[ -n "$f" && -f "$f" ]]; then
      if (( FOLLOW )) && [[ "$(state_of "$b")" == "진행 중" ]]; then tail -n +1 -f "$f"
      elif (( RAW )) || [[ -t 1 ]]; then cat "$f"; else strip < "$f"; fi
    else
      echo "(화면 기록 없음 — Herdr 밖에서 돌았거나 1.10.0 이전 실행. 진행 기록과 결과를 보여 줍니다)"
      echo "## 진행 기록"; cat "$b.log" 2>/dev/null
      [[ -s "$b.err" ]] && { echo "## 오류 출력 (끝 30줄)"; tail -30 "$b.err"; }
      [[ -s "$b" ]] && { echo "## 결과"; cat "$b"; }
    fi;;
  open)
    b="$(find_base "${1:-}" "${2:-}")" || { echo "그런 실행이 없습니다: $* (runs.sh list)" >&2; exit 1; }
    f="$b.screen"; [[ -f "$f" ]] || f="$b.log"
    viewer="less -R +G $(printf '%q' "$f") || cat $(printf '%q' "$f")"
    if [[ "${HERDR_ENV:-}" == "1" && -n "${HERDR_PANE_ID:-}" ]]; then
      eval "$(sed -n '/^herdr_fix_pane()/,/^}/p' "$KIT_DIR/bin/delegate.sh")"
      PANE_RE='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
      log() { :; }
      herdr_fix_pane >/dev/null 2>&1 || true
      out="$(herdr pane split "$HERDR_PANE_ID" --direction right 2>&1)"; p="$(grep -oE "$PANE_RE|[A-Za-z0-9_-]+:p[0-9]+" <<<"$out" | grep -vxF "$HERDR_PANE_ID" | head -1)"
      if [[ -n "$p" ]]; then
        if command -v cygpath >/dev/null; then
          bx="$(cygpath -m "$(command -v bash)")"; [[ "$bx" == *.exe ]] || bx="$bx.exe"
          ps_v="${viewer//\'/\'\'}"
          herdr pane run "$p" "& '${bx//\'/\'\'}' -c '$ps_v'; exit" >/dev/null
        else herdr pane run "$p" "bash -c $(printf '%q' "$viewer"); exit" >/dev/null; fi
        echo "옆 칸 $p 에 열었습니다 (q 로 닫기)"; exit 0
      fi
    fi
    echo "Herdr 칸을 열 수 없어 경로만 알려 드립니다: $f"
    echo "보기: bash ~/.agent-kit/bin/runs.sh show $(basename "$b" .out.md)";;
  *) sed -n '4,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
esac
