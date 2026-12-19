#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 프로젝트를 설치된 키트 템플릿으로 올리기. 옵션은 upgrade-project.js 참고 (인자 없음 = 계획만, --apply, --resolved <경로>, --init)
KIT_DIR="${AGENT_KIT_HOME:-$HOME/.aigongbang}"
[[ -f "$KIT_DIR/bin/env.sh" ]] && source "$KIT_DIR/bin/env.sh" 2>/dev/null
command -v node >/dev/null 2>&1 || { echo "node 를 찾지 못했습니다 (bash ~/.aigongbang/bin/env.sh --check)" >&2; exit 2; }
exec node "$KIT_DIR/bin/upgrade-project.js" "$@"
