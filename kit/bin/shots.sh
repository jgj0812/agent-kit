#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 매뉴얼 스크린샷 자동 캡처: 의존 서비스 → 시연 데이터 → 앱 실행 → 캡처 → 앱 종료. 메인 체크아웃이나 worktree 에서 실행.
#   shots.sh run [--only id,id] [--screens S-03,L-05] [--missing] [--app 이름]   찍기 (기본: 전부)
#   shots.sh test [id] [--ui] [--app 이름]  격리된 시연 환경의 화면 상태 검증
#   shots.sh check                 매뉴얼의 이미지 자리와 shots.yml·파일이 맞는지 (찍지 않음)
#   shots.sh status                설정·도구 준비 상태
#   shots.sh install               Playwright 설치 (키트 캐시, 브라우저는 설치된 Edge·Chrome 을 씀)
# 설정: .agents/project.conf 의 SHOT_* (앱이 여럿이면 SHOT_APPS + SHOT_<앱>_*)
# 종료코드: 0 모두 성공 / 10 확인 필요(빈 화면·오류 화면 의심) / 1 실패 / 3 설정 없음
set -uo pipefail
KIT_DIR="${AGENT_KIT_HOME:-$HOME/.aigongbang}"
[[ -f "$KIT_DIR/bin/env.sh" ]] && source "$KIT_DIR/bin/env.sh" 2>/dev/null
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "git 저장소 안에서 실행하세요" >&2; exit 2; }
MAIN="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
[[ -f "$MAIN/.agents/project.conf" ]] && source <(tr -d '\r' < "$MAIN/.agents/project.conf")
CACHE="$KIT_DIR/cache/shots"
MANIFEST="$ROOT/docs/manual/shots.yml"
RUNS="$MAIN/.agents/runs"; mkdir -p "$RUNS"
sub="${1:-run}"; shift || true

app_var() {   # $1 앱 이름(없으면 공통), $2 변수 이름(DRIVER 등) → 값
  local a="$1" v="$2" k
  # 앱별 값이 적혀 있으면(빈 값이어도) 그것을 쓰고, 아예 없으면 공통 값
  if [[ -n "$a" && "$a" != default ]]; then k="SHOT_$(echo "$a" | tr 'a-z-' 'A-Z_')_$v"; [[ -n "${!k+x}" ]] && { echo "${!k}"; return; }; fi
  k="SHOT_$v"; echo "${!k:-}"
}
APPS=(${SHOT_APPS:-default})
configured() { local a; for a in "${APPS[@]}"; do [[ -n "$(app_var "$a" DRIVER)" ]] && return 0; done; return 1; }
needs_browser() { local a d; for a in "${APPS[@]}"; do d="$(app_var "$a" DRIVER)"; [[ "$d" == web || "$d" == webview ]] && return 0; done; return 1; }
pw_ok() { node -e 'const m=require("module");for(const t of [process.argv[1]+"/package.json",process.argv[2]+"/package.json"]){try{m.createRequire(t).resolve("playwright");process.exit(0)}catch(e){}}try{require.resolve("playwright");process.exit(0)}catch(e){process.exit(1)}' "$ROOT" "$CACHE" 2>/dev/null; }

kill_tree() {   # $1 pid — 앱과 그 자식까지 (Windows 는 taskkill /T)
  local p="$1"; [[ -z "$p" ]] && return
  if command -v taskkill.exe >/dev/null 2>&1; then
    local wp; wp="$(ps -p "$p" 2>/dev/null | awk 'NR==2{print $4}')"   # Git Bash 의 ps: PID PPID PGID WINPID …
    [[ -n "$wp" ]] && taskkill.exe //PID "$wp" //T //F >/dev/null 2>&1
  fi
  pkill -TERM -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; sleep 1; pkill -KILL -P "$p" 2>/dev/null; kill -9 "$p" 2>/dev/null; true
}
wait_url() {   # $1 주소, $2 최대 초
  local u="$1" t="${2:-120}" i
  for ((i=0; i<t; i+=2)); do
    node -e 'fetch(process.argv[1],process.argv[2]==="test"?{redirect:"manual",signal:AbortSignal.timeout(3000)}:{}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))' "$u" "$sub" 2>/dev/null && return 0
    sleep 2
  done; return 1
}

# 기능 검증은 캡처용 파일을 만들지 않고 앱별 독립 시연 환경만 사용한다.
check_browser_app() (
  local a="$1" drv="$2" start seed wait_s pid="" report
  cd "$ROOT" || exit 2
  export SHOT_DRIVER="$drv" SHOT_URL="$(app_var "$a" URL)" SHOT_MOCK="$(app_var "$a" MOCK)"
  export SHOT_VIEWPORT="$(app_var "$a" VIEWPORT)" SHOT_DEMO="$(app_var "$a" DEMO)"
  export SHOT_BROWSER="$(app_var "$a" BROWSER)" SHOT_TIMEOUT="$(app_var "$a" TIMEOUT)"
  report="$RUNS/browser-$task-$a.json"
  local -a params=("$MANIFEST" "$a" "${APPS[0]}" "$report")
  node "$KIT_DIR/bin/browser-check.js" preflight "${params[@]}" || exit $?
  start="$(app_var "$a" START)"; seed="$(app_var "$a" SEED)"; wait_s="$(app_var "$a" WAIT)"
  if [[ -n "$start" ]] && wait_url "$SHOT_URL" 1; then echo "미검증 — 시연 포트가 이미 사용 중입니다"; exit 3; fi
  bash "$KIT_DIR/bin/services.sh" up >/dev/null 2>&1
  if [[ $? == 1 ]]; then echo "미검증 — 의존 서비스 준비 실패"; exit 3; fi
  if [[ -n "$seed" ]]; then bash -c "$seed" >/dev/null 2>&1 || { echo "미검증 — 시연 데이터 준비 실패"; exit 3; }; fi
  if [[ -n "$start" ]]; then
    trap 'kill_tree "$pid"' EXIT
    trap 'exit 130' INT TERM HUP
    bash -c "$start" >/dev/null 2>&1 & pid=$!
  fi
  [[ -n "$start" ]] || wait_s="${wait_s:-1}"
  wait_url "$SHOT_URL" "${wait_s:-120}" || { echo "미검증 — 시연 앱 응답 없음"; exit 3; }
  node "$KIT_DIR/bin/browser-check.js" run "${params[@]}"
)

case "$sub" in
test)
  task=""; ui=no; only=""
  while (( $# )); do
    case "$1" in
      --ui) ui=yes;;
      --app) [[ ${2:-} =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2; only="$2"; shift;;
      *) [[ -z "$task" && "$1" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]] || exit 2; task="$1";;
    esac
    shift
  done
  cd "$ROOT" || exit 2
  if [[ -z "$task" ]]; then
    branch="$(git branch --show-current)"
    if [[ "$branch" =~ ^impl/([a-zA-Z0-9][a-zA-Z0-9._-]*)$ ]]; then task="${BASH_REMATCH[1]}"; fi
  fi
  scope="$(MAIN_BRANCH="${MAIN_BRANCH:-main}" node "$KIT_DIR/bin/browser-check.js" scope "$task" "$ui")" || exit 2
  case "$scope" in
    off) echo "추가 브라우저 검증 꺼짐 — 필수 검사는 유지"; exit 0;;
    skip) echo "웹 UI 변경 감지 안 됨 — 추가 브라우저 검증 생략"; exit 0;;
    on|auto) ;;
    *) exit 2;;
  esac
  if ! needs_browser; then
    if configured && [[ "$scope" == auto && "$ui" == no ]]; then echo "웹 앱 아님 — 추가 브라우저 검증 생략"; exit 0; fi
    echo "미검증 — web 또는 webview 설정 없음"; exit 3
  fi
  task="${task:-manual}"; count=0; overall=0
  for a in "${APPS[@]}"; do
    [[ "$a" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2
    [[ -n "$only" && "$a" != "$only" ]] && continue
    drv="$(app_var "$a" DRIVER)"
    [[ "$drv" == web || "$drv" == webview ]] || continue
    echo "── $a ($drv)"; count=$((count+1))
    check_browser_app "$a" "$drv"; rc=$?
    if (( rc == 3 )); then
      if (( overall == 0 )); then overall=3; fi
    elif (( rc != 0 )); then overall="$rc"; fi
  done
  if (( !count )); then echo "미검증 — 일치하는 웹 앱 없음"; exit 3; fi
  exit "$overall";;
install)
  mkdir -p "$CACHE" && cd "$CACHE" || exit 1
  [[ -f package.json ]] || echo '{"name":"agent-kit-shots","private":true}' > package.json
  echo "Playwright 설치 중 ($CACHE) …"
  npm install --no-audit --no-fund playwright@latest >/dev/null 2>&1 || { echo "✖ npm install playwright 실패"; exit 1; }
  # 브라우저: Windows 는 Edge 가 항상 있어 따로 받지 않는다. 그 밖에서 Chrome 이 없으면 chromium 을 받는다
  if [[ "$(uname -s)" != MINGW* && "$(uname -s)" != MSYS* ]] && ! command -v google-chrome >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
    npx --yes playwright install chromium >/dev/null 2>&1 || echo "⚠ chromium 내려받기 실패 — Chrome 을 설치하거나 SHOT_BROWSER 를 지정하세요"
  fi
  echo "✔ 설치됨"; exit 0;;
status)
  configured || { echo "스크린샷 설정 없음 (.agents/project.conf 의 SHOT_DRIVER) — /shots setup"; exit 3; }
  for a in "${APPS[@]}"; do echo "[$a] 방식=$(app_var "$a" DRIVER) 시작=$(app_var "$a" START) 주소=$(app_var "$a" URL) 시연데이터=$(app_var "$a" SEED) 가짜응답=$(app_var "$a" MOCK)"; done
  [[ -f "$MANIFEST" ]] && echo "목록: $(node "$KIT_DIR/bin/shots.js" --manifest "$MANIFEST" --dump 2>/dev/null | grep -c '"id"') 개 ($MANIFEST)" || echo "목록 없음: $MANIFEST"
  if needs_browser; then pw_ok && echo "Playwright: 있음" || echo "Playwright: 없음 → shots.sh install"; fi
  exit 0;;
check)
  # 매뉴얼의 이미지 자리 ↔ shots.yml ↔ 실제 파일
  [[ -d "$ROOT/docs/manual" ]] || exit 0
  node - "$ROOT/docs/manual" "$MANIFEST" "$KIT_DIR/bin/shots.js" <<'EOF'
const fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const [dir,man,js]=process.argv.slice(2);
let listed=[];try{const d=JSON.parse(execFileSync('node',[js,'--manifest',man,'--dump'],{encoding:'utf8'}));listed=((Array.isArray(d)?d:d&&d.shots)||[]).filter(Boolean).map(s=>s.file)}catch(e){}
const refs=[];(function walk(p){for(const f of fs.readdirSync(p,{withFileTypes:true})){const q=path.join(p,f.name);if(f.isDirectory())walk(q);else if(/\.md$/.test(f.name)){const t=fs.readFileSync(q,'utf8');for(const m of t.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)){if(/^https?:/.test(m[1]))continue;refs.push({md:path.relative(dir,q),img:path.relative(dir,path.resolve(path.dirname(q),m[1])).replace(/\\/g,'/')})}}}})(dir);
let bad=0;for(const r of refs){const inList=listed.includes(r.img)||listed.includes(r.img.replace(/\.png$/,'.svg'));const exists=fs.existsSync(path.join(dir,r.img));
 if(!exists&&!inList){bad++;console.log(`✖ ${r.md}: ${r.img} — 파일도 없고 shots.yml 에도 없음`)}else if(!exists){bad++;console.log(`⚠ ${r.md}: ${r.img} — 아직 안 찍음 (shots.sh run --missing)`)}else if(!inList)console.log(`· ${r.md}: ${r.img} — 직접 넣은 이미지 (자동 캡처 아님)`)}
console.log(`이미지 자리 ${refs.length}개, 문제 ${bad}개`);process.exit(bad?1:0);
EOF
  exit $?;;
run)
  configured || { echo "스크린샷 설정 없음 — /shots setup"; exit 3; }
  [[ -f "$MANIFEST" ]] || { echo "캡처 목록이 없습니다: $MANIFEST"; exit 3; }
  ARGS=("$@"); ONLY_APP=""; for ((i=0; i<${#ARGS[@]}; i++)); do [[ "${ARGS[$i]}" == --app ]] && ONLY_APP="${ARGS[$((i+1))]:-}"; done
  if needs_browser && ! pw_ok; then echo "✖ Playwright 가 없습니다 — 'bash ~/.aigongbang/bin/shots.sh install' (또는 /shots setup)"; exit 1; fi
  bash "$KIT_DIR/bin/services.sh" up >/dev/null 2>&1; [[ $? == 1 ]] && { echo "✖ 의존 서비스를 띄우지 못했습니다 (services.sh up)"; exit 1; }
  overall=0
  for a in "${APPS[@]}"; do
    [[ -n "$ONLY_APP" && "$ONLY_APP" != "$a" ]] && continue
    drv="$(app_var "$a" DRIVER)"; [[ -z "$drv" ]] && continue
    start="$(app_var "$a" START)"; url="$(app_var "$a" URL)"; seed="$(app_var "$a" SEED)"; mock="$(app_var "$a" MOCK)"; wait_s="$(app_var "$a" WAIT)"
    echo "── $a ($drv)"
    APP_ARGS=(); [[ "$a" != default ]] && APP_ARGS=(--app "$a" --first-app "${APPS[0]}")
    # --app 은 여기서 처리했으므로 shots.js 에는 앱별로 다시 넘긴다
    CLEAN=(); skip=0; for x in "${ARGS[@]+"${ARGS[@]}"}"; do (( skip )) && { skip=0; continue; }; [[ "$x" == --app ]] && { skip=1; continue; }; CLEAN+=("$x"); done
    n="$(cd "$ROOT" && node "$KIT_DIR/bin/shots.js" --manifest "$MANIFEST" --count ${APP_ARGS[@]+"${APP_ARGS[@]}"} ${CLEAN[@]+"${CLEAN[@]}"} 2>/dev/null)"
    [[ "$n" == 0 ]] && { echo "찍을 것 없음"; continue; }
    if [[ -n "$seed" ]]; then echo "시연 데이터: $seed"; (cd "$ROOT" && bash -c "$seed") > "$RUNS/shots-$a-seed.log" 2>&1 || { echo "✖ 시연 데이터 명령 실패 (기록: $RUNS/shots-$a-seed.log)"; overall=1; continue; }; fi
    APP_PID=""; started=0
    if [[ -n "$start" ]]; then
      if [[ -n "$url" && ( "$drv" == web || "$drv" == webview ) ]] && wait_url "$url" 1; then echo "앱이 이미 떠 있음: $url"
      else
        echo "앱 띄우는 중: $start"; (cd "$ROOT" && exec bash -c "$start") > "$RUNS/shots-$a-app.log" 2>&1 & APP_PID=$!; started=1
        if [[ -n "$url" && ( "$drv" == web || "$drv" == webview ) ]]; then
          wait_url "$url" "${wait_s:-120}" || { echo "✖ ${wait_s:-120}초 안에 $url 이 열리지 않았습니다 (기록: $RUNS/shots-$a-app.log)"; tail -5 "$RUNS/shots-$a-app.log" | sed 's/^/    /'; kill_tree "$APP_PID"; overall=1; continue; }
        else sleep "${SHOT_SETTLE_START:-5}"; fi
      fi
    fi
    (cd "$ROOT" && SHOT_DRIVER="$drv" SHOT_URL="$url" SHOT_MOCK="${mock:+$ROOT/$mock}" SHOT_VIEWPORT="$(app_var "$a" VIEWPORT)" \
      node "$KIT_DIR/bin/shots.js" --manifest "$MANIFEST" --out-root "$ROOT/docs/manual" --report "$RUNS/shots-$a-report.json" \
      ${APP_ARGS[@]+"${APP_ARGS[@]}"} ${CLEAN[@]+"${CLEAN[@]}"})
    rc=$?; if (( rc == 10 )); then (( overall == 0 )) && overall=10; elif (( rc != 0 )); then overall=1; fi
    (( started )) && { kill_tree "$APP_PID"; echo "앱 종료"; }
  done
  exit $overall;;
*) sed -n '4,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2;;
esac
