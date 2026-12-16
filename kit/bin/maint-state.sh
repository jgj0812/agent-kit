#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 중단된 /docs dev (개발자 유지보수 매뉴얼) 작업을 찾는다 (읽기 전용). state.sh·resume.sh 가 쓴다.
# 메인 체크아웃에서 실행. 이어 쓸 작업이 있으면 한 줄 출력: <브랜치>\t<docs/maintenance 미커밋 수>\t<위임 상태>
# 없으면 아무것도 출력하지 않는다.
set -u
cur="$(git symbolic-ref --short HEAD 2>/dev/null)"
branch=""
[[ "$cur" == docs/maintenance-* ]] && branch="$cur"
if [[ -z "$branch" ]]; then
  branch="$(git branch --list 'docs/maintenance-*' --sort=-committerdate --format='%(refname:short)' | head -1)"
fi
[[ -n "$branch" ]] || exit 0
dirty="$(git status --porcelain --no-renames -uall -- docs/maintenance 2>/dev/null | wc -l | tr -d ' ')"
base=".agents/runs/maintenance-doc-writer.out.md"
rc=""; run=""
if [[ -f "$base.log" ]]; then
  rc="$(sed -n 's/^\[[^]]*\] 종료 (코드 \([0-9][0-9]*\).*/\1/p' "$base.log" | tail -1)"
fi
if [[ -z "$rc" && -f "$base.done" ]]; then rc="$(tr -d '\r\n' < "$base.done")"; fi
if [[ $rc =~ ^[1-9][0-9]*$ ]]; then run="실패(코드 $rc)"
elif [[ -s "$base" && ! .agents/runs/maintenance-doc-writer.prompt.md -nt "$base" ]]; then run="결과 있음"
elif [[ "$rc" == 0 ]]; then run="종료했지만 결과 없음"
elif [[ -f "$base.log" || -f "$base.done" || -f "$base.pid" ]]; then run="중단됨"
fi
# 지금 그 브랜치에 있거나, 써 둔 문서가 남았거나, 위임이 끝나지 않은 채 멈췄을 때만 이어 쓸 작업으로 본다
# (main 에 합친 뒤 남은 브랜치만 있으면 알리지 않는다)
if [[ "$cur" == "$branch" || $dirty != 0 || "$run" == 중단됨 ]]; then
  printf '%s\t%s\t%s\n' "$branch" "$dirty" "${run:-기록 없음}"
fi
exit 0
