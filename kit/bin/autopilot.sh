#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 자리 비움 실행(/autopilot)과 복귀(/autopilot end)의 상태 관리. 프로젝트 메인 체크아웃에서 실행한다.
#
#   autopilot.sh start [기간] [--scheduled] [id...]   시작 (기간: 90m, 6h, until 07:30 / 없으면 8h). 이미 돌고 있으면 이어 감
#   autopilot.sh preflight                    시작 전 점검 (권한·엔진). 문제는 보고서에 남긴다
#   autopilot.sh queue                        처리할 기능 목록 (id<TAB>status<TAB>type), 처리 순서대로
#   autopilot.sh check                        계속해도 되나: 0 계속 / 10 멈춤 요청 / 11 시간 다 됨 / 12 진행 중 아님
#   autopilot.sh time-left                    남은 분
#   autopilot.sh wait-quota <codex|agy>       한도가 찼으면 초기화까지 기다림: 0 써도 됨 / 1 마감 전에 안 풀림
#   autopilot.sh note <id> <결과> <내용>       보고서에 한 줄 (결과: 완료|멈춤|실패|건너뜀|진행)
#   autopilot.sh blocked <id> <질문>           사람이 답해야 할 질문을 보고서에 남김
#   autopilot.sh finish [이유]                 끝내기: 요약·사용량 기록, 잠자기 방지 해제
#   autopilot.sh stop                         멈춤 요청 (지금 단계가 끝나면 멈춘다) — /autopilot end 가 쓴다
#   autopilot.sh status [--json]              진행 중/마지막 실행 요약
#   autopilot.sh reports [--unread]           보고서 목록 (--unread: /autopilot end 가 아직 안 본 것)
#   autopilot.sh ack <보고서>                  /autopilot end 가 봤다고 표시
set -uo pipefail
KIT_DIR="${AGENT_KIT_HOME:-$HOME/.aigongbang}"
[[ -f "$KIT_DIR/bin/env.sh" ]] && source "$KIT_DIR/bin/env.sh" 2>/dev/null
[[ -f "$KIT_DIR/agents.conf" ]] && source <(tr -d '\r' < "$KIT_DIR/agents.conf")

ROOT="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null | sed 's#/\.git$##')"
[[ -n "$ROOT" && -d "$ROOT/.agents" ]] || { echo "키트 프로젝트의 git 저장소 안에서 실행하세요." >&2; exit 2; }
DIR="$ROOT/.agents/autopilot"; mkdir -p "$DIR"
CUR="$DIR/current.env"; STOP="$DIR/stop"; AWAKE="$DIR/awake.flag"
now() { date +%s; }
fmt() { date -d "@$1" '+%m-%d %H:%M' 2>/dev/null || date -r "$1" '+%m-%d %H:%M'; }
load() { if [[ -f "$CUR" ]]; then source <(tr -d '\r' < "$CUR"); fi; }
report() { load; echo "$DIR/${RUN_ID:-none}.md"; }
row() {   # 진행 기록 표에 한 줄 (표 머리는 첫 줄을 쓸 때 만든다 — 시작 전 점검 절이 표 사이에 끼지 않게)
  local R; R="$(report)"
  grep -q '^## 진행 기록' "$R" 2>/dev/null || printf '\n## 진행 기록\n| 시각 | 기능 | 결과 | 내용 |\n|---|---|---|---|\n' >> "$R"
  echo "| $(date '+%H:%M') | $1 | $2 | $3 |" >> "$R"
}
mins_of() {   # 90m / 6h / 1h30m / until 07:30 → 분
  local s="$*" n=0
  if [[ "$s" =~ ^until[[:space:]]+([0-9]{1,2}):([0-9]{2})$ ]]; then
    local hh="${BASH_REMATCH[1]}" mm="${BASH_REMATCH[2]}" t
    t="$(date -d "today ${hh}:${mm}" +%s 2>/dev/null || date -j -f '%Y-%m-%d %H:%M:%S' "$(date '+%Y-%m-%d') ${hh}:${mm}:00" +%s 2>/dev/null || echo 0)"
    (( t > 0 )) || { echo 0; return; }
    (( t <= $(now) )) && t=$((t + 86400))
    echo $(( (t - $(now)) / 60 )); return
  fi
  [[ "$s" =~ ([0-9]+)h ]] && n=$((n + ${BASH_REMATCH[1]} * 60))
  [[ "$s" =~ ([0-9]+)m ]] && n=$((n + ${BASH_REMATCH[1]}))
  [[ "$s" =~ ^[0-9]+$ ]] && n=$s
  echo "$n"
}
agy_env() { [[ -n "${AK_AGY:-}" ]] || export AK_AGY="$(bash "$KIT_DIR/bin/delegate.sh" --which agy 2>/dev/null)"; }
usage_snapshot() {   # 엔진별 "이름 5h% 7d%" 한 줄
  agy_env
  node "$KIT_DIR/bin/usage.js" --json 2>/dev/null | node -e '
    let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const r=JSON.parse(s);console.log(r.map(x=>{
      const g=k=>{const w=(x.windows||[]).filter(w=>(w.kind||w.label)===k&&!w.idle);return w.length?Math.round(Math.max(...w.map(w=>w.used)))+"%":"-"};
      return `${x.name.replace(/ \(agy\)/,"")} 5h ${g("5시간")} · 7d ${g("주간")}`}).join(" / "))}catch(e){console.log("(사용량 조회 실패)")}})' 2>/dev/null
}
keep_awake_on() {
  : > "$AWAKE"
  local ps; ps="$(command -v powershell.exe || command -v powershell || true)"
  if [[ -n "$ps" ]]; then
    local f; f="$(cygpath -w "$AWAKE" 2>/dev/null || echo "$AWAKE")"
    nohup "$ps" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$(cygpath -w "$KIT_DIR/bin/keep-awake.ps1" 2>/dev/null || echo "$KIT_DIR/bin/keep-awake.ps1")" \
      -FlagFile "$f" -MaxMinutes "$1" >/dev/null 2>&1 &
    echo "잠자기 방지: 켬 (Windows, 최대 $1분)"
  elif command -v systemd-inhibit >/dev/null 2>&1; then
    nohup systemd-inhibit --what=sleep --why=agent-kit-autopilot bash -c 'while [[ -f "$1" ]]; do sleep 60; done' _ "$AWAKE" >/dev/null 2>&1 &
    echo "잠자기 방지: 켬 (systemd-inhibit)"
  elif command -v caffeinate >/dev/null 2>&1; then
    nohup bash -c 'caffeinate -i -t "$1" & cpid=$!; while [[ -f "$2" ]]; do sleep 60; done; kill "$cpid" 2>/dev/null' _ "$(( $1 * 60 ))" "$AWAKE" >/dev/null 2>&1 &
    echo "잠자기 방지: 켬 (caffeinate)"
  else echo "잠자기 방지: 이 환경에선 못 함 — 절전 설정을 직접 확인하세요"; fi
}

sub="${1:-status}"; shift || true
case "$sub" in
start)
  SCHED=0; DUR=""; IDS=(); COND="${AK_CONDUCTOR:-claude}"
  while [[ $# -gt 0 ]]; do
    if [[ "$1" == --scheduled ]]; then SCHED=1
    elif [[ "$1" == --conductor ]]; then COND="${2:-claude}"; shift
    elif [[ "$1" == --resume ]]; then :
    elif [[ "$1" == until ]]; then DUR="until ${2:-}"; shift
    elif [[ -z "$DUR" && "$1" =~ ^[0-9]+(h|m|h[0-9]+m)$ ]]; then DUR="$1"   # 003-search 같은 기능 id 와 구분
    else IDS+=("$1"); fi; shift; done
  if [[ -f "$CUR" ]]; then load; echo "이어 감: $RUN_ID (마감 $(fmt "$DEADLINE"))"; rm -f "$STOP"; exit 0; fi
  M="$(mins_of "${DUR:-8h}")"; (( M > 0 )) || { echo "기간을 이해하지 못했습니다: $DUR (예: 90m, 6h, until 07:30)" >&2; exit 2; }
  RUN_ID="$(date '+%Y%m%d-%H%M%S')"; DEADLINE=$(( $(now) + M * 60 ))
  { echo "RUN_ID=$RUN_ID"; echo "STARTED=$(now)"; echo "DEADLINE=$DEADLINE"; echo "SCHEDULED=$SCHED"; echo "ONLY=\"${IDS[*]:-}\""; echo "CONDUCTOR=$COND"; } > "$CUR"
  rm -f "$STOP"
  {
    echo "# Autopilot $RUN_ID"
    echo
    echo "- 시작: $(fmt "$(now)") / 마감: $(fmt "$DEADLINE") ($M분) / 방식: $([[ $SCHED == 1 ]] && echo 예약 실행 || echo 직접 시작) / 지휘자: $COND"
    echo "- 대상: ${IDS[*]:-tests-approved 이후 단계의 모든 기능}"
    echo "- 역할 배정: $(cd "$ROOT" && AK_CONDUCTOR="$COND" bash "$KIT_DIR/bin/team.sh" show --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).map(r=>r.role+"="+r.engine).join(", "))}catch(e){console.log("?")}})')$( [[ "$COND" == codex && -f "$KIT_DIR/agents.codex.conf" ]] && echo " (Codex 지휘용 배정)"; [[ "$COND" == agy && -f "$KIT_DIR/agents.agy.conf" ]] && echo " (Antigravity 지휘용 배정)"; [[ "$COND" == copilot && -f "$KIT_DIR/agents.copilot.conf" ]] && echo " (Copilot 지휘용 배정)")"
    echo "- 시작 시 사용량: $(usage_snapshot)"
  } > "$DIR/$RUN_ID.md"
  keep_awake_on "$((M + 30))"
  bash "$KIT_DIR/bin/journal.sh" - autopilot "시작 $RUN_ID, 마감 $(fmt "$DEADLINE")" >/dev/null 2>&1 || true
  echo "시작: $RUN_ID, 마감 $(fmt "$DEADLINE"), 보고서 $DIR/$RUN_ID.md";;

preflight)
  load; R="$(report)"; issues=()
  [[ "${1:-}" == --conductor ]] && CONDUCTOR="${2:-claude}"
  CONDUCTOR="${CONDUCTOR:-${AK_CONDUCTOR:-claude}}"
  if [[ "${CONDUCTOR:-claude}" == codex ]]; then
    # Codex 지휘자: 키트 규칙·스킬이 설치돼 있는가, worktree 폴더가 샌드박스에서 쓰기 가능하게 열려 있는가(ak codex / --add-dir)
    out="$(node "$KIT_DIR/bin/conductor-setup.js" codex --check 2>&1)" || issues+=("codex-setup:$(grep -m1 '^✖' <<<"$out" | sed 's/^✖ //' | tr ' ' '_')")
    [[ "${AK_CODEX_ADDDIR:-}" == 1 ]] || issues+=("codex-adddir")
  elif [[ "${CONDUCTOR:-claude}" == agy ]]; then
    # Antigravity 지휘자: 키트 훅·권한 규칙·스킬이 설치돼 있는가, accept-edits 모드로 열었는가(ak agy — 샌드박스에서는 ak·커밋이 막힘),
    # 지휘자가 쓸 프로젝트 명령이 agy 허용 목록에 있는가 (자리 비움 중에는 물을 수 없다)
    out="$(node "$KIT_DIR/bin/conductor-setup.js" agy --check 2>&1)" || issues+=("agy-setup:$(grep -m1 '^✖' <<<"$out" | sed 's/^✖ //' | tr ' ' '_')")
    [[ "${AK_CONDUCTOR:-}" == agy ]] || issues+=("agy-mode")
    m="$(node "$KIT_DIR/bin/agy-perms.js" missing --project "$ROOT" 2>/dev/null | wc -l)"; (( m > 0 )) && issues+=("agy-perms:$m")
  elif [[ "${CONDUCTOR:-claude}" == copilot ]]; then
    out="$(node "$KIT_DIR/bin/conductor-setup.js" copilot --check 2>&1)" || issues+=("copilot-setup:$(grep -m1 '^✖' <<<"$out" | sed 's/^✖ //' | tr ' ' '_')")
    [[ "${AK_CONDUCTOR:-}" == copilot ]] || issues+=("copilot-mode")
  else
  # 1) 지휘자(Claude Code)가 쓸 명령이 미리 허용돼 있는가 — 자리 비움 중에는 권한을 물을 수 없다
  issues+=( $(node - "$ROOT" <<'EOF' 2>/dev/null
const fs=require('fs'),path=require('path');const root=process.argv[2];
let allow=[];for(const f of ['.claude/settings.json','.claude/settings.local.json']){try{allow.push(...((JSON.parse(fs.readFileSync(path.join(root,f),'utf8')).permissions||{}).allow||[]))}catch(e){}}
try{allow.push(...((JSON.parse(fs.readFileSync(path.join(require('os').homedir(),'.claude/settings.json'),'utf8')).permissions||{}).allow||[]))}catch(e){}
const md=fs.existsSync(path.join(root,'AGENTS.md'))?fs.readFileSync(path.join(root,'AGENTS.md'),'utf8'):'';
const out=[];
for(const line of md.split(/\r?\n/)){const m=line.match(/^\|\s*([^|]+?)\s*\|\s*(.+?)\s*\|\s*$/);if(!m||!/빌드|build|테스트|test|lint/i.test(m[1])||/개발 실행|dev/i.test(m[1]))continue;
 for(const b of m[2].matchAll(/`([^`]+)`/g)){for(let c of b[1].split(/\s*(?:&&|;)\s*/)){c=c.trim();const cut=c.search(/[<{\[]/);if(cut>=0)c=c.slice(0,cut).trim();if(!c||/\{\{/.test(c))continue;
  const ok=allow.some(r=>{const mm=String(r).match(/^Bash\((.*)\)$/);if(!mm)return String(r)==='Bash';const p=mm[1].replace(/:?\*$/,'').trim();return c===mm[1]||c.startsWith(p)});
  if(!ok)out.push(`claude-allow:${c.replace(/\s+/g,'_')}`)}}}
console.log(out.join(' '));
EOF
) )
  fi
  if [[ "${CONDUCTOR:-claude}" != agy && " $(cd "$ROOT" && AK_CONDUCTOR="${CONDUCTOR:-claude}" bash "$KIT_DIR/bin/team.sh" show --json 2>/dev/null) " == *'"engine":"agy"'* ]]; then
    m="$(node "$KIT_DIR/bin/agy-perms.js" missing --project "$ROOT" 2>/dev/null | wc -l)"; (( m > 0 )) && issues+=("agy-perms:$m")
  fi
  svo="$(cd "$ROOT" && bash "$KIT_DIR/bin/services.sh" up 2>&1)"; svrc=$?; (( svrc == 1 || svrc == 2 )) && issues+=("services:$(tail -1 <<<"$svo" | tr ' ' '_')")
  msg=""
  while IFS= read -r l; do [[ -n "$l" ]] && msg+="- ⚠ MCP $l"$'\n'; done < <(cd "$ROOT" && bash "$KIT_DIR/bin/mcp.sh" check 2>/dev/null)
  for i in "${issues[@]+"${issues[@]}"}"; do
    case "$i" in
      claude-allow:*) msg+="- ⚠ Claude Code 허용 목록에 없는 명령: $(tr '_' ' ' <<<"${i#claude-allow:}") — 자리 비움 중에는 실행이 거부됨"$'\n';;
      services:*) msg+="- ✖ 의존 서비스를 띄우지 못함: $(tr '_' ' ' <<<"${i#services:}") — 테스트 작성·구현 단계가 종료코드 9 로 멈춤"$'\n';;
      codex-setup:*) msg+="- ✖ Codex 지휘자 설정 문제: $(tr '_' ' ' <<<"${i#codex-setup:}") — node ~/.aigongbang/bin/conductor-setup.js codex"$'\n';;
      agy-setup:*) msg+="- ✖ Antigravity 지휘자 설정 문제: $(tr '_' ' ' <<<"${i#agy-setup:}") — node ~/.aigongbang/bin/conductor-setup.js agy"$'\n';;
      copilot-setup:*) msg+="- ✖ Copilot 지휘자 설정 문제: $(tr '_' ' ' <<<"${i#copilot-setup:}") — node ~/.aigongbang/bin/conductor-setup.js copilot"$'\n';;
      copilot-mode) msg+="- ⚠ ak copilot 으로 열지 않은 세션 (AK_CONDUCTOR=copilot 없음) — 프로젝트 폴더에서 ak copilot 으로 다시 열기"$'\n';;
      agy-mode) msg+="- ⚠ agy 를 'ak agy'(accept-edits 모드)로 시작하지 않았으면 터미널 샌드박스 때문에 키트 도구(ak)·커밋이 막힐 수 있음"$'\n';;
      codex-adddir) msg+="- ⚠ Codex 를 'ak codex' 로 시작하지 않았으면 worktree 폴더(../<저장소>.worktrees)에 쓸 수 없어 테스트·구현 검증이 막힐 수 있음"$'\n';;
      agy-perms:*) msg+="- ⚠ agy 허용 목록에 빠진 규칙 ${i#agy-perms:}개 (/doctor 로 추가)"$'\n';;
    esac
  done
  if [[ -z "$msg" ]]; then echo "✔ 점검 통과"; exit 0; fi
  printf '%s' "$msg"
  [[ -f "$R" ]] && printf '\n## 시작 전 점검\n%s\n' "$msg" >> "$R"
  exit 10;;

queue)
  load
  rows="$(cd "$ROOT" && bash "$KIT_DIR/bin/feature-state.sh" queue)" || exit 1
  while IFS=$'\t' read -r id st ty; do
    [[ -n "$id" ]] || continue
    [[ -n "${ONLY:-}" && " $ONLY " != *" $id "* ]] && continue
    if [[ -f "$(report)" ]] && awk -F ' [|] ' -v id="$id" '$2==id && $3~/^(멈춤|실패|건너뜀)$/ {hit=1} END {exit !hit}' "$(report)"; then continue; fi
    printf '%s\t%s\t%s\n' "$id" "$st" "$ty"
  done <<<"$rows";;

check)
  [[ -f "$CUR" ]] || exit 12; load
  [[ -f "$STOP" ]] && { echo "멈춤 요청 있음"; exit 10; }
  (( $(now) >= DEADLINE )) && { echo "마감 시각 지남"; exit 11; }
  echo "계속 (남은 $(( (DEADLINE - $(now)) / 60 ))분)"; exit 0;;

time-left) load; [[ -f "$CUR" ]] && echo $(( (DEADLINE - $(now)) / 60 )) || echo 0;;

wait-quota)
  [[ -f "$CUR" ]] || { echo "진행 중인 자리 비움 실행 없음" >&2; exit 12; }
  load; agy_env; e="${1:-}"; warn="${USAGE_WARN_PERCENT:-90}"
  while :; do
    info="$(node "$KIT_DIR/bin/usage.js" --engine "$e" --json 2>/dev/null | node -e '
      let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const x=JSON.parse(s)[0];const lim=Number(process.argv[1]);
        const hot=(x.windows||[]).filter(w=>!w.idle&&w.used>=lim);
        if(!hot.length){console.log("ok");return}
        const r=Math.max(...hot.map(w=>w.resetsAt||0));console.log(r?"wait "+Math.ceil(r/1000):"wait 0")}catch(e){console.log("ok")}})' "$warn")"
    [[ "$info" == ok ]] && exit 0
    r="${info#wait }"
    if [[ "$r" == 0 ]] || (( r + 120 > DEADLINE )); then echo "$e 한도가 마감($(fmt "$DEADLINE")) 전에 풀리지 않음"; exit 1; fi
    [[ -f "$STOP" ]] && exit 1
    echo "$e 한도 도달 → $(fmt "$r") 초기화까지 대기"; bash "$0" note - 진행 "$e 한도 도달, $(fmt "$r") 까지 대기" >/dev/null
    while (( $(now) < r + 60 )); do [[ -f "$STOP" ]] && exit 1; sleep 60; done
  done;;

note)
  load; id="${1:--}"; res="${2:-진행}"; shift 2 || true; [[ "$id" == _ ]] && id=-
  row "$id" "$res" "$*"
  bash "$KIT_DIR/bin/journal.sh" "$id" autopilot "$res: $*" >/dev/null 2>&1 || true;;

blocked)
  load; id="${1:-}"; shift || true; R="$(report)"
  [[ -f "$R.blocked" ]] || printf '\n## 사람이 답할 것\n' > "$R.blocked"
  echo "- **$id**: $*" >> "$R.blocked"
  row "$id" 멈춤 "질문 남김: $*";;

finish)
  [[ -f "$CUR" ]] || { echo "진행 중인 자리 비움 실행 없음"; exit 0; }
  load; R="$(report)"
  {
    [[ -f "$R.blocked" ]] && { cat "$R.blocked"; rm -f "$R.blocked"; }
    echo
    echo "## 끝"
    echo "- 종료: $(fmt "$(now)") — ${*:-대기열 비움}"
    echo "- 종료 시 사용량: $(usage_snapshot)"
    echo "- 기능 상태:"
    for f in "$ROOT"/specs/*/spec.md; do [[ -f "$f" ]] || continue; id="$(basename "$(dirname "$f")")"; [[ "$id" == _template ]] && continue
      grep -q "| $id |" "$R" && echo "  - $id: $(tr -d '\r' < "$f" | sed -n 's/^status:[[:space:]]*//p' | head -1)"; done
  } >> "$R"
  rm -f "$CUR" "$STOP" "$AWAKE"
  bash "$KIT_DIR/bin/journal.sh" - autopilot "끝 $RUN_ID: ${*:-대기열 비움}" >/dev/null 2>&1 || true
  echo "끝: $R";;

stop) [[ -f "$CUR" ]] && { : > "$STOP"; echo "멈춤 요청함 (지금 단계가 끝나면 멈춥니다)"; } || echo "진행 중인 자리 비움 실행 없음";;

status)
  if [[ -f "$CUR" ]]; then load
    alive=""; [[ -f "$DIR/runner.pid" ]] && alive=" (예약 실행 프로세스 $(cat "$DIR/runner.pid"))"
    [[ "${1:-}" == --json ]] && { printf '{"active":true,"run":"%s","deadline":%s,"stop":%s}\n' "$RUN_ID" "$DEADLINE" "$([[ -f $STOP ]] && echo true || echo false)"; exit 0; }
    echo "진행 중: $RUN_ID, 마감 $(fmt "$DEADLINE"), 남은 $(( (DEADLINE - $(now)) / 60 ))분$([[ -f $STOP ]] && echo ', 멈춤 요청됨')$alive"
    echo "보고서: $(report)"
  else
    [[ "${1:-}" == --json ]] && { echo '{"active":false}'; exit 0; }
    last="$(ls -1t "$DIR"/*.md 2>/dev/null | head -1)"; echo "진행 중 아님${last:+ (마지막 보고서: $last)}"
  fi;;

reports)
  while IFS= read -r f; do
    [[ -f "$f" ]] || continue
    [[ "${1:-}" == --unread ]] && grep -q '^<!-- endpilot 확인' "$f" && continue
    echo "$f"
  done < <(ls -1t "$DIR"/*.md 2>/dev/null);;

ack) [[ -f "${1:-}" ]] && echo "<!-- endpilot 확인: $(date '+%Y-%m-%d %H:%M') -->" >> "$1";;

*) sed -n '4,18p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
esac
