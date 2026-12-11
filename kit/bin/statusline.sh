#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# Claude Code 상태줄 진입점 (settings.json 의 statusLine.command 에서 호출)
DIR="$(dirname "$0")"
source "$DIR/env.sh" >/dev/null 2>&1
# 뒤에서 사용량을 다시 조회할 때 쓸 agy 경로 (agents.conf 의 AGY_BIN 우선)
if [[ -z "${AK_AGY:-}" ]]; then
  AGY_BIN_CONF="$(sed -n 's/^AGY_BIN="\(.*\)"/\1/p' "$DIR/../agents.conf" 2>/dev/null | tr -d '\r')"
  if [[ -n "$AGY_BIN_CONF" ]]; then export AK_AGY="$AGY_BIN_CONF"
  elif command -v agy >/dev/null 2>&1; then export AK_AGY="$(command -v agy)"
  elif [[ -f "${LOCALAPPDATA:-/nonexistent}/agy/bin/agy.exe" ]]; then export AK_AGY="$LOCALAPPDATA/agy/bin/agy.exe"; fi
fi
exec node "$DIR/statusline.js"
