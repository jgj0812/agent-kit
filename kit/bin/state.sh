#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 프로젝트 진행 상태 진단 (읽기 전용). /resume, /status 가 사용한다.
# 사용: bash ~/.aigongbang/bin/state.sh
set -u
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "git 저장소가 아닙니다: $(pwd)"; exit 1; }
MAIN="$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)")"
cd "$MAIN" || exit 1

echo "## 저장소"
echo "- 메인 체크아웃: $MAIN  (브랜치: $(git symbolic-ref --short HEAD 2>/dev/null || echo '분리된 HEAD'))"
DIRTY=$(git status --porcelain | wc -l | tr -d ' ')
echo "- 커밋 안 된 변경: ${DIRTY}개$( [[ $DIRTY -gt 0 ]] && echo ' → '"$(git status --porcelain | head -5 | cut -c4- | tr '\n' ' ')")"
git rev-parse -q --verify MERGE_HEAD >/dev/null && echo "- ⚠ 병합이 진행 중인 상태로 멈춰 있음 (MERGE_HEAD: $(git name-rev --name-only MERGE_HEAD 2>/dev/null))"
[[ -n "$(git log -1 --format=%h 2>/dev/null)" ]] || echo "- 커밋 없음 (초기 설정 전)"

KV="$(tr -d '\r' 2>/dev/null < "${AGENT_KIT_HOME:-$HOME/.aigongbang}/VERSION")"
PV="$(tr -d '\r' 2>/dev/null < .agents/kit-version)"
if [[ -d .agents ]]; then
  if [[ -z "$PV" ]]; then echo "- 키트 버전: 설치 ${KV:-?}, 이 프로젝트 기록 없음 → /upgrade-project"
  elif [[ "$PV" != "$KV" ]]; then echo "- 키트 버전: 설치 ${KV:-?}, 이 프로젝트 $PV → /upgrade-project"
  else echo "- 키트 버전: $PV (최신)"; fi
  [[ -d .agents/upgrade ]] && echo "- ⚠ 키트 업그레이드 충돌이 해결되지 않은 채 남아 있음 (.agents/upgrade/) → /upgrade-project"
fi

if [[ -d .agents ]]; then
  AP="$(bash "${AGENT_KIT_HOME:-$HOME/.aigongbang}/bin/autopilot.sh" status 2>/dev/null | head -1)"
  [[ -n "$AP" ]] && echo "- 자리 비움: $AP"
  UNREAD="$(bash "${AGENT_KIT_HOME:-$HOME/.aigongbang}/bin/autopilot.sh" reports --unread 2>/dev/null | wc -l)"
  (( UNREAD > 0 )) && echo "- ⚠ 아직 안 본 자리 비움 보고서 ${UNREAD}개 → /autopilot end"
fi

echo
echo "## 초기 설정 (/new-project, /adopt)"
chk() { if eval "$2"; then echo "- [x] $1"; else echo "- [ ] $1"; fi; }
KIND=dev; grep -qE '^PROJECT_KIND=["'"'"']?work' .agents/project.conf 2>/dev/null && KIND=work
chk "에이전트 키트 파일 (AGENTS.md, .agents/)" '[[ -f AGENTS.md && -d .agents ]]'
if [[ $KIND == work ]]; then   # 작업 폴더(번역·기획서·보고서): 개발용 항목(스택·스캐폴딩·설계)은 없다
  chk "작업 폴더 정보 기록 (AGENTS.md 에 {{ }} 없음)" '[[ -f AGENTS.md ]] && ! grep -q "{{" AGENTS.md'
  chk "git 훅 설정 (core.hooksPath=.githooks)" '[[ "$(git config core.hooksPath)" == ".githooks" ]]'
  chk "첫 커밋" 'git log -1 >/dev/null 2>&1'
else
chk "제품 개요 작성 (specs/PRODUCT.md 에 {{ }} 없음)" '[[ -f specs/PRODUCT.md ]] && ! grep -q "{{" specs/PRODUCT.md'
chk "인터뷰 기록 있음 (specs/PRODUCT.md '인터뷰 기록')" 'grep -q "## 인터뷰 기록" specs/PRODUCT.md 2>/dev/null && [[ $(sed -n "/## 인터뷰 기록/,\$p" specs/PRODUCT.md | grep -c "^- ") -gt 0 ]]'
chk "스택 결정 기록 (docs/design/decisions/ADR-001-*)" 'ls docs/design/decisions/ADR-001-* >/dev/null 2>&1'
chk "초기 아키텍처 (architecture.md 에 {{ }} 없음)" '[[ -f docs/design/architecture.md ]] && ! grep -q "{{" docs/design/architecture.md'
chk "스캐폴딩 (빌드/패키지 파일 존재)" 'ls package.json Cargo.toml go.mod pyproject.toml requirements.txt *.csproj *.sln pubspec.yaml build.gradle* settings.gradle* CMakeLists.txt composer.json Gemfile project.godot 2>/dev/null | grep -q .'
chk "프로젝트 정보 기록 (AGENTS.md 에 {{ }} 없음)" '[[ -f AGENTS.md ]] && ! grep -q "{{" AGENTS.md'
chk "git 훅 설정 (core.hooksPath=.githooks)" '[[ "$(git config core.hooksPath)" == ".githooks" ]]'
chk "첫 커밋" 'git log -1 >/dev/null 2>&1'
fi

echo
if [[ $KIND == work ]]; then echo "## 작업별 상태 (/ak:task)"; else echo "## 기능별 상태"; fi
if ls specs/*/spec.md >/dev/null 2>&1; then
  printf '| id | 종류 | 상태 | worktree | 브랜치 | worktree 미커밋 | 보류 이유 |\n|---|---|---|---|---|---|---|\n'
  bash "${AGENT_KIT_HOME:-$HOME/.aigongbang}/bin/feature-state.sh" state || exit 1
else
  echo "(스펙 없음)"
fi

echo
echo "## 기능 밖 중단된 작업 (/docs dev·all, /shots, quick, main 미커밋, 끝나지 않은 단계, 멈춘 위임)"
SIDE="$(bash "${AGENT_KIT_HOME:-$HOME/.aigongbang}/bin/side-state.sh")"
if [[ -n "$SIDE" ]]; then
  while IFS=$'\t' read -r k w d n; do echo "- $k · $w — $d → $n"; done <<<"$SIDE"
else
  echo "(없음)"
fi

echo
echo "## 외부 에이전트 실행 (.agents/runs)"
found=0
for log in $(ls -t .agents/runs/*.log .agents/runs/github/*.log 2>/dev/null | head -8); do
  found=1; base="${log%.log}"; name="$(basename "$base" .out.md)"; [[ "$log" == .agents/runs/github/* ]] && name="github/$name"
  if grep -q '\] 종료 (코드' "$log"; then
    rc="$(grep '\] 종료 (코드' "$log" | tail -1 | sed 's/.*코드 \([0-9]*\).*/\1/')"
    res="결과 파일 없음"; [[ -s "$base" ]] && res="결과 있음"
    echo "- $name: 끝남 (코드 $rc, $res, $(date -r "$log" '+%m-%d %H:%M'))"
  else
    alive=""
    for pf in "$base.pid" "$base.runner.pid"; do
      [[ -f "$pf" ]] && kill -0 "$(cat "$pf")" 2>/dev/null && alive=1
    done
    if [[ -f "$base.done" ]]; then echo "- $name: 패널 실행은 끝났지만 호출 쪽이 결과를 받기 전에 중단됨 (결과 $( [[ -s "$base" ]] && echo 있음 || echo 없음))"
    elif [[ -n "$alive" ]]; then echo "- $name: 아직 실행 중 (마지막 활동 $(( $(date +%s) - $(date -r "$log" +%s) ))초 전)"
    else echo "- $name: ⚠ 중단됨 (실행 프로세스 없음, $(date -r "$log" '+%m-%d %H:%M'))"; fi
  fi
done
[[ $found == 0 ]] && echo "(기록 없음)"

echo
echo "## 승인"
appr_found=0
if [[ -d .agents/approvals ]]; then
  while IFS= read -r t; do
    [[ -f "$t" ]] || continue
    appr_found=1
    echo "- 사용되지 않은 승인 토큰: ${t#.agents/approvals/} ($(date -r "$t" '+%m-%d %H:%M'))"
  done < <(find .agents/approvals -type f ! -name '*.suspect-*' 2>/dev/null | sort)
fi
[[ $appr_found == 0 ]] && echo "- 남아 있는 승인 토큰 없음"

echo
echo "## 최근 작업 기록 (.agents/journal.md)"
if [[ -f .agents/journal.md ]]; then tail -n 12 .agents/journal.md | sed 's/^/    /'; else echo "(기록 없음)"; fi
