#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 기능(spec) 밖에서 하다 끊긴 작업을 찾는다 (읽기 전용). state.sh·resume.sh 가 쓴다.
# 메인 체크아웃에서 실행. 찾은 것마다 한 줄: <종류>\t<어디>\t<자세히>\t<다음 단계>
# 기능 단계(상태값·worktree·<id>-<역할> 위임)는 feature-state.sh 가 맡으므로 여기서 다루지 않는다.
set -u
cur="$(git symbolic-ref --short HEAD 2>/dev/null)"
main=main
git show-ref -q --verify refs/heads/main || { git show-ref -q --verify refs/heads/master && main=master; }
paths="$(git status --porcelain --no-renames -uall 2>/dev/null | cut -c4-)"
used=""      # 브랜치 작업이 이미 설명한 경로·위임 (아래에서 다시 알리지 않음)
emit() { printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "$4"; }

# 위임 기록 상태 (resume.sh run_state 와 같은 판정)
run_state() {
  local base="$1" rc=""
  if [[ -f "$base.log" ]]; then rc="$(sed -n 's/^\[[^]]*\] 종료 (코드 \([0-9][0-9]*\).*/\1/p' "$base.log" | tail -1)"; fi
  if [[ -z "$rc" && -f "$base.done" ]]; then rc="$(tr -d '\r\n' < "$base.done")"; fi
  if [[ $rc =~ ^[1-9][0-9]*$ ]]; then echo "실패(코드 $rc)"
  elif [[ -s "$base" && ! "${base%.out.md}.prompt.md" -nt "$base" ]]; then echo "결과 있음"
  elif [[ "$rc" == 0 ]]; then echo "종료했지만 결과 없음"
  elif [[ -f "$base.log" || -f "$base.done" ]]; then
    local pf
    for pf in "$base.pid" "$base.runner.pid"; do
      if [[ -f "$pf" ]] && kill -0 "$(cat "$pf")" 2>/dev/null; then echo "실행 중"; return; fi
    done
    echo "중단됨"
  fi
}

# 작업 브랜치: 지금 그 브랜치에 있거나, 작업 범위에 미커밋 변경이 있거나, 위임이 멈췄을 때만
# (main 에 합친 뒤 남은 브랜치만 있으면 알리지 않는다)
work_branch() {
  local label="$1" pattern="$2" scope="$3" base="$4" next="$5" b d r=""
  b=""
  [[ "$cur" == $pattern ]] && b="$cur"
  [[ -n "$b" ]] || b="$(git branch --list "$pattern" --sort=-committerdate --format='%(refname:short)' | head -1)"
  [[ -n "$b" ]] || return 0
  d="$(grep -cE "^($scope)" <<<"$paths")"
  [[ -n "$base" ]] && r="$(run_state "$base")"
  if [[ "$cur" == "$b" || $d != 0 || "$r" == 중단됨 ]]; then
    emit "$label" "$b" "미커밋 ${d}개 · 위임 ${r:-기록 없음}" "$next"
    used+="${used:+|}$scope"
    [[ -n "$base" ]] && used_runs+=" $base "
  fi
  return 0
}
used_runs=""
work_branch "개발자 매뉴얼" 'docs/maintenance-*' 'docs/maintenance/' .agents/runs/maintenance-doc-writer.out.md "/ak:docs dev (이어 하기 — 남은 문서부터 이어 씀)"
work_branch "매뉴얼 전체 점검" 'docs/sync-*' 'docs/manual/|CHANGELOG\.md' "" "/ak:docs all (이어 하기 — 남은 브랜치에서 계속)"
work_branch "매뉴얼 그림" 'docs/shots-*' 'docs/manual/images/|docs/manual/shots\.yml' "" "/ak:shots (이어 하기 — 남은 브랜치에서 계속)"

# quick 브랜치: 남아 있으면 모두 (지금 브랜치이거나 main 보다 앞선 커밋 수 표시)
while IFS= read -r q; do
  [[ -n "$q" ]] || continue
  ahead="$(git rev-list --count "$main..$q" 2>/dev/null || echo '?')"
  emit "quick" "$q" "main 보다 앞선 커밋 ${ahead}개$( [[ "$cur" == "$q" ]] && echo ' · 지금 브랜치')" "/ak:quick 3단계(확인) — diff·테스트 확인 후 병합 또는 정리"
done < <(git branch --list 'quick/*' --format='%(refname:short)')

# main 에서 기능 밖 미커밋 변경 (기능 스펙·키트 기록·위에서 설명한 범위는 뺀다)
if [[ "$cur" == "$main" ]]; then
  skip='\.agents/|specs/[^/]+/'; [[ -n "$used" ]] && skip+="|$used"
  rest="$(grep -vE "^($skip)" <<<"$paths" | sed '/^$/d')"
  if [[ -n "$rest" ]]; then
    n="$(wc -l <<<"$rest" | tr -d ' ')"
    j=""
    [[ -f .agents/journal.md ]] && j="$(awk -F ' [|] ' '$2=="-" {l=$0} END {print l}' .agents/journal.md)"
    emit "main 미커밋 변경" "$main" "${n}개 ($(head -3 <<<"$rest" | tr '\n' ' ' | sed 's/ $//'))${j:+ · 최근 기록 $j}" "/ak:resume 에서 무엇을 하던 중이었는지 확인 — 이어 할지 정리할지 사용자에게 묻기"
  fi
fi

# 저널에 `시작` 은 있고 그 뒤 `완료` 가 없는 기능 밖 단계
if [[ -f .agents/journal.md ]]; then
  while IFS=$'\t' read -r step line; do
    [[ -n "$step" ]] || continue
    case "$step" in
      docs-dev) next="/ak:docs dev";;
      docs-all) next="/ak:docs all";;
      *) next="/ak:$step";;
    esac
    emit "끝나지 않은 단계" "$step" "$line" "$next (같은 명령을 다시 입력하면 남은 단계부터)"
  done < <(awk -F ' [|] ' '$2=="-" { if ($4 ~ /^시작/) open[$3]=$0; else if ($4 ~ /^완료/) delete open[$3] }
    END { for (s in open) printf "%s\t%s\n", s, open[s] }' .agents/journal.md | tr -d '\r' | sort)
fi

# 기능 밖 위임이 끝나지 않은 채 멈춤 (7일 안의 것만)
ids=" "
for d in specs/*/; do [[ -d "$d" ]] && ids+="$(basename "$d") "; done
for log in .agents/runs/*.log .agents/runs/github/*.log; do
  [[ -f "$log" ]] || continue
  base="${log%.log}"
  [[ "$base" == *.out.md ]] || continue
  [[ "$used_runs" == *" $base "* ]] && continue
  name="$(basename "$base" .out.md)"
  skip=""
  for id in $ids; do [[ "$name" == "$id"-* ]] && skip=1 && break; done
  [[ -z "$skip" ]] || continue
  [[ -n "$(find "$log" -mtime -7 2>/dev/null)" ]] || continue
  [[ "$(run_state "$base")" == 중단됨 ]] || continue
  emit "중단된 위임" "${base#.agents/runs/}" "멈춘 시각 $(date -r "$log" '+%m-%d %H:%M')" "같은 프롬프트(${base%.out.md}.prompt.md)로 다시 맡길지 사용자에게 확인"
done
exit 0
