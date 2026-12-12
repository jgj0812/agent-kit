#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 키트가 권하는 MCP 를 세 엔진(Claude Code·Codex·agy)에 한 번에 연결·점검한다.
#   mcp.sh status [--json]               엔진마다 연결 여부 + 자리 비움 허용 목록
#   mcp.sh setup [이름] [--engines claude,codex,agy] [--key]   연결 (기본: context7, 세 엔진 모두)
#   mcp.sh remove [이름] [--engines ...]
#   mcp.sh check                         자리 비움 전 점검용: 연결돼 있는데 허용 목록에 없으면 한 줄씩 출력 (없으면 출력 없음)
#   mcp.sh list                          키트가 아는 MCP 목록
#   mcp.sh missing [이름]                연결 안 된 엔진 이름 (설치 스크립트용)
# 키트 목록은 원격(HTTP) 서버만 쓴다 — Windows 에서 npx 래핑 문제가 없고, 엔진 샌드박스와 무관하게 동작한다.
# API 키는 선택. --key 를 주면 환경변수 CONTEXT7_API_KEY 값을 헤더로 넣는다 (키가 각 엔진 설정 파일에 평문으로 저장됨).
set -uo pipefail
KIT_DIR="${AGENT_KIT_HOME:-$HOME/.agent-kit}"
[[ -f "$KIT_DIR/bin/env.sh" ]] && source "$KIT_DIR/bin/env.sh" 2>/dev/null
sub="${1:-status}"; shift || true

# 이름|주소|키 헤더 이름|키 환경변수|설명
CATALOG=(
  "context7|https://mcp.context7.com/mcp|CONTEXT7_API_KEY|CONTEXT7_API_KEY|라이브러리·프레임워크의 버전별 최신 문서"
)
entry() { local e; for e in "${CATALOG[@]}"; do [[ "${e%%|*}" == "$1" ]] && { echo "$e"; return 0; }; done; return 1; }

NAME="context7"; ENGINES="claude,codex,agy"; USE_KEY=0; JSON=0
while (( $# )); do case "$1" in
  --engines) ENGINES="${2:-}"; shift;; --key) USE_KEY=1;; --json) JSON=1;; -*) ;; *) NAME="$1";; esac; shift; done

bin_of() {   # 엔진 → 실행 파일 (키트가 실제로 쓰는 것)
  case "$1" in
    claude) command -v claude 2>/dev/null;;
    codex|agy) bash "$KIT_DIR/bin/delegate.sh" --which "$1" 2>/dev/null;;
  esac
}
has_server() {   # 엔진 이름 → 0 연결됨 / 1 없음 / 2 엔진 없음
  local b; b="$(bin_of "$1")"; [[ -z "$b" ]] && return 2
  case "$1" in
    claude) "$b" mcp get "$2" >/dev/null 2>&1;;
    codex)  "$b" mcp get "$2" >/dev/null 2>&1;;
    agy)    local out; out="$("$b" mcp list 2>/dev/null | tr -d '\r')" || return 1
            grep -Eq "^[[:space:]]*[•*-]?[[:space:]]*$2([[:space:]:]|$)" <<<"$out";;
  esac
}
# 자리 비움 중 허용 여부
claude_allowed() {   # 프로젝트 또는 사용자 settings 의 allow 에 mcp__<이름> 이 있는가
  local root; root="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
  node -e 'const fs=require("fs"),p=require("path"),os=require("os");const n=process.argv[1];let a=[];
for(const f of [p.join(process.argv[2],".claude/settings.json"),p.join(process.argv[2],".claude/settings.local.json"),p.join(os.homedir(),".claude/settings.json")]){try{a.push(...((JSON.parse(fs.readFileSync(f,"utf8")).permissions||{}).allow||[]))}catch(e){}}
process.exit(a.some(r=>r===`mcp__${n}`||r===`mcp__${n}__*`||r===`mcp__${n}*`)?0:1)' "$1" "$root"
}
agy_allowed() { node "$KIT_DIR/bin/agy-perms.js" show --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);const a=j.allow||((j.permissions||{}).allow)||[];process.exit(a.some(r=>r===`mcp(${process.argv[1]}/*)`||r==="mcp(*)")?0:1)}catch(e){process.exit(1)}})' "$1"; }

case "$sub" in
missing)   # 이 MCP 가 연결되지 않은 (설치된) 엔진 이름, 한 줄에 하나 — 설치 스크립트용
  for eng in claude codex agy; do has_server "$eng" "$NAME"; [[ $? == 1 ]] && echo "$eng"; done; exit 0;;
list)
  for e in "${CATALOG[@]}"; do IFS='|' read -r n u _ _ d <<< "$e"; echo "$n — $d ($u)"; done; exit 0;;
status|check)
  e="$(entry "$NAME")" || { echo "모르는 MCP: $NAME (mcp.sh list)"; exit 2; }
  out=(); probs=()
  for eng in claude codex agy; do
    has_server "$eng" "$NAME"; rc=$?
    case $rc in 0) st="연결됨";; 1) st="없음";; *) st="엔진 없음";; esac
    perm=""
    if (( rc == 0 )); then
      case "$eng" in
        claude) claude_allowed "$NAME" && perm="허용" || { perm="허용 목록에 없음"; probs+=("claude: mcp__$NAME 이 .claude/settings.json 의 allow 에 없음 — 자리 비움 중에는 호출이 거부됨"); };;
        agy) agy_allowed "$NAME" && perm="허용" || { perm="허용 목록에 없음"; probs+=("agy: mcp($NAME/*) 가 allow 에 없음 — 맡긴 실행에서 질문하다 멈출 수 있음 (mcp.sh setup 으로 추가)"); };;
        codex) perm="-";;
      esac
    fi
    out+=("$eng|$st|$perm")
  done
  if [[ "$sub" == check ]]; then (( ${#probs[@]} )) && printf '%s\n' "${probs[@]}"; exit 0; fi
  if (( JSON )); then
    printf '{"name":"%s","engines":{' "$NAME"; first=1
    for o in "${out[@]}"; do IFS='|' read -r a b c <<< "$o"; (( first )) || printf ','; first=0; printf '"%s":{"state":"%s","perm":"%s"}' "$a" "$b" "$c"; done; echo '}}'
  else
    echo "$NAME:"; for o in "${out[@]}"; do IFS='|' read -r a b c <<< "$o"; printf '  %-7s %s%s\n' "$a" "$b" "${c:+ · $c}"; done
    for p in "${probs[@]+"${probs[@]}"}"; do [[ -z "$p" ]] && continue; echo "  ⚠ $p"; done
  fi
  exit 0;;
setup)
  e="$(entry "$NAME")" || { echo "모르는 MCP: $NAME (mcp.sh list)"; exit 2; }
  IFS='|' read -r n URL HDR KEYVAR _ <<< "$e"
  KEY=""; if (( USE_KEY )); then KEY="${!KEYVAR:-}"; [[ -z "$KEY" ]] && { echo "✖ --key 를 주려면 환경변수 $KEYVAR 에 키를 넣고 실행하세요"; exit 2; }; fi
  fail=0
  for eng in ${ENGINES//,/ }; do
    b="$(bin_of "$eng")"; [[ -z "$b" ]] && { echo "· $eng: 설치 안 됨 — 건너뜀"; continue; }
    if has_server "$eng" "$n"; then echo "✔ $eng: 이미 연결됨"
    else
      case "$eng" in
        claude) args=(mcp add --scope user --transport http "$n" "$URL"); [[ -n "$KEY" ]] && args+=(--header "$HDR: $KEY");;
        codex)  args=(mcp add "$n" --url "$URL"); [[ -n "$KEY" ]] && echo "  (codex: 키는 ~/.codex/config.toml 의 [mcp_servers.$n] 에 env_http_headers = { \"$HDR\" = \"$KEYVAR\" } 로 넣으면 환경변수에서 읽음 — 여기서는 키 없이 연결)";;
        agy)    args=(mcp add -t http "$n" "$URL"); [[ -n "$KEY" ]] && args+=(-H "$HDR: $KEY");;
        *) echo "· 모르는 엔진: $eng"; continue;;
      esac
      if "$b" "${args[@]}" >/dev/null 2>&1; then echo "✔ $eng: 연결함"
      else
        local disp=() a; for a in "${args[@]}"; do [[ -n "$KEY" && "$a" == *"$KEY"* ]] && a="${a//"$KEY"/***}"; disp+=("$a"); done
        echo "✖ $eng: 연결 실패 — 직접: $(basename "$b") ${disp[*]}"; fail=1
      fi
    fi
    # 허용 목록 — 이 MCP 는 문서를 읽기만 하므로 묻지 않게 한다
    if [[ "$eng" == claude ]] && ! claude_allowed "$n"; then
      node -e 'const fs=require("fs"),p=require("path"),os=require("os");const f=p.join(os.homedir(),".claude","settings.json");let j={};
try{j=JSON.parse(fs.readFileSync(f,"utf8").replace(/^\uFEFF/,""))}catch(e){if(fs.existsSync(f)){console.error("~/.claude/settings.json 이 올바른 JSON 이 아님");process.exit(1)}}
if(fs.existsSync(f))fs.copyFileSync(f,f+".bak-"+Date.now());j.permissions=j.permissions||{};j.permissions.allow=j.permissions.allow||[];
const r="mcp__"+process.argv[1];if(!j.permissions.allow.includes(r))j.permissions.allow.push(r);fs.mkdirSync(p.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(j,null,2)+"\n")' "$n" \
        && echo "  Claude Code 사용자 허용 목록(~/.claude/settings.json)에 mcp__$n 추가 (문서 읽기 전용 도구)"
    fi
    if [[ "$eng" == agy ]] && ! agy_allowed "$n"; then node "$KIT_DIR/bin/agy-perms.js" add "mcp($n/*)" >/dev/null 2>&1 && echo "  agy 허용 목록에 mcp($n/*) 추가"; fi
  done
  echo "새로 연결한 엔진은 새 세션부터 적용됩니다."
  exit $fail;;
remove)
  for eng in ${ENGINES//,/ }; do
    b="$(bin_of "$eng")"; [[ -z "$b" ]] && continue
    case "$eng" in claude) "$b" mcp remove --scope user "$NAME" >/dev/null 2>&1;; codex|agy) "$b" mcp remove "$NAME" >/dev/null 2>&1;; esac \
      && echo "✔ $eng: 연결 해제" || echo "· $eng: 연결돼 있지 않음"
  done
  [[ ",$ENGINES," == *,agy,* ]] && node "$KIT_DIR/bin/agy-perms.js" remove "mcp($NAME/*)" >/dev/null 2>&1
  exit 0;;
*) sed -n '4,11p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
esac
