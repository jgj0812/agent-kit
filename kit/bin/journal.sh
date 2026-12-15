#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 작업 기록(저널)에 한 줄 남긴다. 중단 후 /resume 이 "마지막으로 무엇을 하던 중이었는지" 알 수 있게 한다.
# 사용: journal.sh <id|-|_> <단계/스킬> <내용>
#   예: journal.sh 003-search write-tests "TEST_WRITER 위임 시작 (codex)"
# 기록 위치: <메인 체크아웃>/.agents/journal.md  (git 에 올리지 않음)
ID="${1:--}"; STEP="${2:--}"; shift 2 2>/dev/null; MSG="$*"
[[ "$ID" == _ ]] && ID=-   # `_` = 기능 없음 (Codex 는 PowerShell 에서 `-` 하나짜리 인자를 해석하지 못해 매번 허락을 물음)
ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
MAIN="$(dirname "$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || echo "$ROOT/.git")")"
mkdir -p "$MAIN/.agents"
# 예전 템플릿으로 만든 프로젝트도 저널이 커밋에 섞이지 않도록 무시 목록을 보강한다
GI="$MAIN/.agents/.gitignore"
grep -qx 'journal.md' "$GI" 2>/dev/null || printf 'journal.md\n' >> "$GI"
printf '%s | %s | %s | %s\n' "$(date '+%Y-%m-%d %H:%M')" "$ID" "$STEP" "$MSG" | node "$(dirname "$0")/evidence.js" >> "$MAIN/.agents/journal.md"
