#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 기능 worktree 정리. /finish 가 쓰고, 남은 찌꺼기를 치울 때 직접 써도 된다. 메인 체크아웃에서 실행한다.
#   wt-clean.sh <기능id>        그 기능의 worktree 를 지운다 (열려 있는 키트 칸을 닫고, 지워질 때까지 재시도)
#   wt-clean.sh --list          worktree 폴더 상태: 등록됨/등록 안 된 찌꺼기, 기능 상태
#   wt-clean.sh --stale [--yes] 끝난 기능(done)의 worktree 와, git 에 등록되지 않은 남은 폴더를 지운다 (--yes 없으면 목록만)
# 마지막에 <저장소>.worktrees 폴더가 비면 그 폴더도 지운다.
# 종료코드: 0 정리됨 / 1 일부 못 지움 (다른 프로그램이 파일을 쓰는 중) / 4 확인 필요 (커밋 안 된 변경)
set -uo pipefail
MAIN="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)")"
[[ -n "$MAIN" && -d "$MAIN/.agents" ]] || { echo "키트 프로젝트의 git 저장소 안에서 실행하세요" >&2; exit 2; }
NAME="$(basename "$MAIN")"; WTROOT="$(dirname "$MAIN")/$NAME.worktrees"
RUNS="$MAIN/.agents/runs"
norm_path() {
  local p="$1"
  command -v cygpath >/dev/null 2>&1 && p="$(cygpath -u "$p" 2>/dev/null || echo "$p")"
  p="${p%/}"
  printf '%s\n' "$p" | sed 's#^/\([A-Z]\)/#/\L\1/#'
}
registered() { git -C "$MAIN" worktree list --porcelain | sed -n 's/^worktree //p' | while IFS= read -r p; do norm_path "$p"; done; }
is_reg() { grep -qxF "$(norm_path "$1")" <<<"$(registered)"; }   # (파이프로 grep -q 를 쓰면 pipefail 때문에 SIGPIPE 를 실패로 봄)
status_of() { tr -d '\r' 2>/dev/null < "$MAIN/specs/$1/spec.md" | sed -n 's/^status:[[:space:]]*\([a-z-]*\).*/\1/p' | head -1; }

close_panes() {   # 이 기능의 키트 칸(결과를 보여 주며 열려 있는 것 포함)을 닫는다 — Windows 는 칸의 현재 폴더가 그 안이면 지울 수 없다
  local id="$1" f pid n=0
  for f in "$RUNS"/"$id"-*.pane; do [[ -f "$f" ]] || continue
    pid="$(sed -n 's/^pid=//p' "$f")"
    [[ -n "$pid" ]] && kill "$pid" 2>/dev/null && n=$((n+1))
    rm -f "$f"
  done
  for f in "$RUNS"/"$id"-*.runner.pid; do [[ -f "$f" ]] && kill "$(cat "$f")" 2>/dev/null && n=$((n+1)); rm -f "$f"; done
  (( n > 0 )) && { echo "  키트 칸 ${n}개를 닫음"; sleep 2; }
  return 0
}
rm_dir() {   # 지워질 때까지 몇 번 재시도 (백신·색인·에디터가 잠깐 잡고 있는 경우)
  local d="$1" i
  for i in 1 2 3 4 5; do
    [[ -e "$d" ]] || return 0
    rm -rf "$d" 2>/dev/null
    [[ -e "$d" ]] && command -v cmd.exe >/dev/null 2>&1 && cmd.exe //c "rmdir /s /q \"$(cygpath -w "$d")\"" >/dev/null 2>&1
    [[ -e "$d" ]] || return 0
    sleep $((i * 2))
  done
  return 1
}
remove_one() {   # $1 = id
  local id="$1" wt="$WTROOT/$1" out
  echo "■ $id"
  close_panes "$id"
  if is_reg "$wt"; then
    if [[ -n "$(git -C "$wt" status --porcelain --untracked-files=normal 2>/dev/null)" ]]; then
      echo "  ⚠ 커밋 안 된 변경이 있습니다:"; git -C "$wt" status --short | head -10 | sed 's/^/    /'
      [[ "${FORCE:-0}" == 1 ]] || { echo "  → 확인 후 버려도 되면: wt-clean.sh $id --force"; return 4; }
    fi
    out="$(git -C "$MAIN" worktree remove --force "$wt" 2>&1)" || echo "  git worktree remove: ${out:0:200}"
  fi
  if [[ -e "$wt" ]] && ! rm_dir "$wt"; then
    echo "  ✖ 폴더를 다 지우지 못했습니다: $wt"
    echo "    다른 프로그램이 그 안의 파일을 쓰고 있습니다 — 그 폴더를 연 에디터·탐색기·터미널, 개발 서버, rust-analyzer 등을 닫고 다시 실행하세요."
    [[ -d "$wt" ]] && echo "    남은 것: $(cd "$wt" 2>/dev/null && ls -A | head -5 | tr '\n' ' ')"
    git -C "$MAIN" worktree prune
    return 1
  fi
  git -C "$MAIN" worktree prune
  echo "  ✔ 지움"
}
tidy_root() { [[ -d "$WTROOT" ]] && [[ -z "$(ls -A "$WTROOT" 2>/dev/null)" ]] && rmdir "$WTROOT" 2>/dev/null && echo "빈 폴더 $(basename "$WTROOT") 도 지움"; return 0; }

FORCE=0; YES=0; ARGS=()
for a in "$@"; do case "$a" in --force) FORCE=1;; --yes) YES=1;; *) ARGS+=("$a");; esac; done
case "${ARGS[0]:---list}" in
  --list)
    [[ -d "$WTROOT" ]] || { echo "worktree 폴더 없음 ($WTROOT)"; exit 0; }
    for d in "$WTROOT"/*/; do [[ -d "$d" ]] || continue; d="${d%/}"; id="$(basename "$d")"
      reg="등록 안 됨(찌꺼기)"; is_reg "$d" && reg="등록됨"
      printf '%-36s %-18s %s\n' "$id" "$reg" "$(status_of "$id")"
    done;;
  --stale)
    [[ -d "$WTROOT" ]] || { echo "worktree 폴더 없음"; tidy_root; exit 0; }
    targets=()
    for d in "$WTROOT"/*/; do [[ -d "$d" ]] || continue; d="${d%/}"; id="$(basename "$d")"
      st="$(status_of "$id")"
      if ! is_reg "$d"; then targets+=("$id"); echo "  $id — git 에 등록되지 않은 남은 폴더"
      elif [[ "$st" == done ]]; then targets+=("$id"); echo "  $id — 끝난 기능(done)"; fi
    done
    [[ ${#targets[@]} -eq 0 ]] && { echo "지울 것 없음"; tidy_root; exit 0; }
    (( YES )) || { echo "→ 지우려면: wt-clean.sh --stale --yes"; exit 0; }
    rc=0; for id in "${targets[@]}"; do remove_one "$id" || rc=$?; done
    tidy_root; exit $rc;;
  -*) sed -n '4,9p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
  *) remove_one "${ARGS[0]}"; rc=$?; tidy_root; exit $rc;;
esac
