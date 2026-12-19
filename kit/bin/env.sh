#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# agent-kit 공통 환경: node 를 PATH 에서 못 찾으면 Node 버전 관리자(fnm, nvm-windows, volta)의
# "기본 버전" 고정 경로나 일반 설치 경로를 찾아 PATH 앞에 붙인다.
# 사용: source ~/.aigongbang/bin/env.sh    (delegate.sh, herdr-check.sh 가 자동으로 source 한다)
# 진단: bash ~/.aigongbang/bin/env.sh --check

_ak_upath() { cygpath -u "$1" 2>/dev/null || printf '%s' "$1"; }

ak_node_candidates() {
  local d
  for d in "${FNM_DIR:-}" "${APPDATA:-}/fnm" "${LOCALAPPDATA:-}/fnm" "${HOME:-}/.fnm" "${HOME:-}/.local/share/fnm"; do
    [[ -n "$d" && "$d" != "/fnm" ]] || continue
    printf '%s\n' "$d/aliases/default" "$d/aliases/default/bin"
  done
  [[ -n "${NVM_SYMLINK:-}" ]] && printf '%s\n' "$NVM_SYMLINK"
  [[ -n "${LOCALAPPDATA:-}" ]] && printf '%s\n' "$LOCALAPPDATA/Volta/bin"
  [[ -n "${ProgramFiles:-}" ]] && printf '%s\n' "$ProgramFiles/nodejs"
  printf '%s\n' "/c/Program Files/nodejs" "${HOME:-}/.volta/bin"
}

ak_find_node_dir() {  # node 실행 파일이 있는 폴더 (PATH 에 이미 있으면 그 폴더)
  local n d u
  n="$(command -v node 2>/dev/null || command -v node.exe 2>/dev/null)"
  [[ -n "$n" ]] && { dirname "$n"; return 0; }
  while IFS= read -r d; do
    u="$(_ak_upath "$d")"
    [[ -f "$u/node.exe" || -f "$u/node" ]] && { printf '%s' "$u"; return 0; }
  done < <(ak_node_candidates)
  return 1
}

ak_setup_node_path() {
  command -v node >/dev/null 2>&1 && return 0
  local d; d="$(ak_find_node_dir)" || return 1
  export PATH="$d:$PATH"
  # npm 전역 설치 폴더가 node 폴더와 다른 경우(일반 설치의 %APPDATA%\npm)도 추가
  [[ -n "${APPDATA:-}" && -d "$(_ak_upath "$APPDATA/npm")" ]] && export PATH="$PATH:$(_ak_upath "$APPDATA/npm")"
  return 0
}

ak_setup_node_path

if [[ "${BASH_SOURCE[0]}" == "$0" && "${1:-}" == "--check" ]]; then
  if command -v node >/dev/null 2>&1; then
    echo "node: $(command -v node)  ($(node --version 2>&1))"
    echo "npm:  $(command -v npm || echo 없음)"
  else
    echo "node: 찾지 못함. 확인한 위치:"; ak_node_candidates | sed 's/^/  - /'
    exit 1
  fi
fi
