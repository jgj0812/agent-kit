#!/usr/bin/env bash
# Git Bash 직접 실행 시 기본 경로 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
set -u
bin="$(cd "$(dirname "$0")" && pwd)"
phase=$1
shift
manifest="$bin/../reference/prerequisites.json"
json=0
for arg in "$@"; do
  case "$arg" in
    --json) json=1 ;;
    --manifest=*) manifest=${arg#*=} ;;
    *) echo "지원하지 않는 옵션: $arg" >&2; exit 2 ;;
  esac
done
# Node가 없거나 실행되지 않아도 로컬 도구를 진단한다.
# 내려받은 요구사항은 아래의 JSON 파서로만 처리한다.
if ! node -e 'process.exit(0)' >/dev/null 2>&1; then
  case "$phase" in
    install) names="git bash node npm gh unzip"; engines="codex claude agy copilot" ;;
    check) names="node gh"; engines="" ;;
    rollback) names="node"; engines="" ;;
    update) names="git bash node gh unzip"; engines="" ;;
    *) exit 2 ;;
  esac
  if ((json)); then printf '{"ok":false,"platform":"%s","tools":[' "$(uname -s)"; fi
  sep=''
  for tool in $names; do
    required=true
    if [[ $phase == install && $tool =~ ^(gh|npm|unzip)$ ]]; then required=false; fi
    ok=false
    value=''
    case "$tool" in
      bash) value="$BASH_VERSION" ;;
      node) ;;
      unzip) value="$(unzip -v 2>/dev/null)" || value='' ;;
      *) value="$("$tool" --version 2>/dev/null)" || value='' ;;
    esac
    version=''
    if [[ $value =~ ([0-9]+\.[0-9]+(\.[0-9]+)?) ]]; then
      version=${BASH_REMATCH[1]}
      ok=true
    fi
    if ((json)); then
      printf '%s{"name":"%s","required":%s,"version":"%s","ok":%s}' "$sep" "$tool" "$required" "$version" "$ok"
      sep=','
    else
      echo "$tool  ${version:-실행 불가}"
    fi
  done
  if ((json)); then printf '],"engines":{'; fi
  sep=''
  for tool in $engines; do
    ok=false
    command -v "$tool" >/dev/null && ok=true
    if ((json)); then printf '%s"%s":%s' "$sep" "$tool" "$ok"; sep=','
    else echo "$tool  $ok"; fi
  done
  if ((json)); then echo '}}'
  else echo 'Node.js LTS를 설치하거나 버전 관리자를 활성화하고 다시 점검하세요. https://nodejs.org/'; fi
  exit 1
fi
export AK_BASH_VERSION="$BASH_VERSION"
exec node "$bin/prerequisites.js" "$phase" "$manifest" "$json"
