#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# agent-kit 종합 점검. /doctor 스킬이 쓴다.
#   bash ~/.aigongbang/bin/doctor.sh            전체 점검 (외부 엔진마다 실제로 작은 일을 맡겨 본다: 1~3분, 사용량 조금 씀)
#   bash ~/.aigongbang/bin/doctor.sh --quick    실제 실행 없이 설치·설정만 확인
#   ak doctor --fix [--dry-run]               로컬 복구·재검사 (미리보기)
#   bash ~/.aigongbang/bin/doctor.sh --herdr    실제 실행을 Herdr 탭/터미널로 띄워서 (Herdr 안에서 실행할 때)
#   --project <dir>  권한·버전을 확인할 프로젝트 (기본: 현재 폴더의 git 저장소)
# 종료코드: 0 문제 없음, 10 경고만, 1 실패 있음
set -u
KIT_DIR="${AGENT_KIT_HOME:-$HOME/.aigongbang}"
BIN="$KIT_DIR/bin"
QUICK=0; VIA_HERDR=0; PROJ=""; FIX=0; PREVIEW=0
while [[ $# -gt 0 ]]; do case "$1" in
  --fix) FIX=1;; --dry-run) PREVIEW=1;;
  --quick) QUICK=1;; --herdr) VIA_HERDR=1;; --project) [[ $# -ge 2 && $2 != --* ]] || { echo "--project 뒤에 경로가 필요합니다" >&2; exit 2; }; PROJ="$2"; shift;;
  *) echo "알 수 없는 옵션: $1" >&2; exit 2;; esac; shift; done
[[ -f "$BIN/env.sh" ]] && source "$BIN/env.sh" 2>/dev/null
if (( FIX || PREVIEW )); then
  if (( !FIX || VIA_HERDR )) || [[ -n "$PROJ" ]]; then echo "사용법: ak doctor --fix [--dry-run]" >&2; exit 2; fi
  command -v node >/dev/null || { echo "복구하려면 Node.js가 필요합니다" >&2; exit 1; }
  exec node "$BIN/conductor-setup.js" repair "$PREVIEW"
fi
[[ -z "$PROJ" ]] && PROJ="$(git rev-parse --show-toplevel 2>/dev/null || true)"

[[ -f "$KIT_DIR/agents.conf" ]] && source <(tr -d '\r' < "$KIT_DIR/agents.conf")

FAILS=0; WARNS=0
ok()   { printf '✔ %s — %s\n' "$1" "$2"; }
warn() { printf '⚠ %s — %s\n' "$1" "$2"; [[ -n "${3:-}" ]] && printf '    → %s\n' "$3"; WARNS=$((WARNS+1)); }
bad()  { printf '✖ %s — %s\n' "$1" "$2"; [[ -n "${3:-}" ]] && printf '    → %s\n' "$3"; FAILS=$((FAILS+1)); }
sec()  { printf '\n## %s\n' "$1"; }
first(){ head -1 | tr -d '\r'; }

# ---------------------------------------------------------------------------
sec "1. 기본 도구"
missing=""; for c in tr sed grep awk head mktemp; do command -v "$c" >/dev/null 2>&1 || missing+=" $c"; done
[[ -z "$missing" ]] && ok "bash 기본 명령" "있음" || bad "bash 기본 명령" "없음:$missing" "Git for Windows 의 bash 로 실행하세요 (C:\\Program Files\\Git\\bin\\bash.exe)"
command -v git >/dev/null 2>&1 && ok git "$(git --version | first)" || bad git "없음" "Git for Windows 설치"
if command -v node >/dev/null 2>&1; then ok node "$(node --version | first) ($(command -v node))"
else bad node "없음" "Node 설치 또는 fnm default 설정 (상태줄·사용량·agy 진행 표시에 필요)"; fi
if command -v claude >/dev/null 2>&1 || command -v claude.exe >/dev/null 2>&1; then ok "Claude Code" "$(claude --version 2>/dev/null | first)"
else warn "Claude Code" "이 셸의 PATH 에서 못 찾음" "Claude Code 안에서 실행 중이면 무시해도 됩니다"; fi

# ---------------------------------------------------------------------------
sec "2. 키트"
KV="$(tr -d '\r' 2>/dev/null < "$KIT_DIR/VERSION" || echo '?')"
ok "설치 버전" "$KV ($KIT_DIR)"
[[ -f "$KIT_DIR/agents.conf" ]] && ok "agents.conf" "있음" || bad "agents.conf" "없음" "install.ps1 다시 실행"
if out="$(bash "$BIN/team.sh" check 2>&1)"; then ok "역할 배정 규칙" "위반 없음"
else rc=$?; [[ $rc == 3 ]] && bad "역할 배정 규칙" "$(echo "$out" | first)" "/team 으로 배정 수정" || warn "역할 배정 규칙" "$(echo "$out" | first)" "/team 으로 확인"; fi
check_statusline() {
  if [[ -f "$KIT_DIR/state/$1-statusline.off" ]]; then ok "ak $1 상태줄" "꺼짐"
  elif node "$BIN/check-statusline.js" "$1" >/dev/null 2>&1; then ok "ak $1 상태줄" "켜짐 · 출력 정상"
  else warn "ak $1 상태줄" "실행 실패 또는 출력 형식 오류" "node ~/.aigongbang/bin/check-statusline.js $1 로 확인 후 키트를 다시 설치하세요"; fi
}
check_statusline claude
# 키트 세션(ak claude): 키트 스킬 플러그인. 키트 규칙·스킬은 ak 로 연 세션에만 실린다
while IFS= read -r l; do
  case "$l" in "✔ ak 명령"*|"✔ ak claude 상태줄 "*) ;; "✔ "*) ok "키트 세션 (ak claude)" "${l#✔ }";; "⚠ "*) warn "키트 세션 (ak claude)" "${l#⚠ }" "install.ps1 다시 실행";; "✖ "*) bad "키트 세션 (ak claude)" "${l#✖ }" "install.ps1 다시 실행";; esac
done < <(node "$BIN/conductor-setup.js" claude --check 2>&1)
while IFS= read -r l; do
  case "$l" in "⚠ "*) warn "예전 전역 설치" "${l#⚠ }" "node ~/.aigongbang/bin/conductor-setup.js legacy (또는 install.ps1 다시 실행)";; esac
done < <(node "$BIN/conductor-setup.js" legacy --check 2>&1)
if [[ -z "${AK_CONDUCTOR:-}" ]]; then
  if [[ "${CLAUDECODE:-}" == 1 ]]; then warn "키트 세션" "이 Claude Code 는 ak claude 로 열지 않은 것 같음 (AK_CONDUCTOR 없음)" "프로젝트 폴더에서 ak claude 로 다시 열기"
  elif [[ "${ANTIGRAVITY_AGENT:-}" == 1 ]]; then warn "키트 세션" "이 Antigravity 는 ak agy 로 열지 않은 것 같음 (AK_CONDUCTOR 없음)" "프로젝트 폴더에서 ak agy 로 다시 열기"
  elif [[ -n "${CODEX_THREAD_ID:-}" ]]; then warn "키트 세션" "이 Codex 는 ak codex 로 열지 않은 것 같음 (AK_CONDUCTOR 없음)" "프로젝트 폴더에서 ak codex 로 다시 열기"; fi
fi

# ---------------------------------------------------------------------------
sec "3. 엔진과 모델"
mapfile -t ROWS < <(bash "$BIN/team.sh" show --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{for(const r of JSON.parse(s))console.log([r.role,r.engine,r.model].join("\t"))}catch(e){}})' 2>/dev/null)
[[ ${#ROWS[@]} -gt 0 ]] || bad "배정 읽기" "team.sh show --json 실패"
used_engines="$(printf '%s\n' "${ROWS[@]}" | cut -f2 | sort -u | tr '\n' ' ')"
for e in codex agy copilot; do
  if p="$(bash "$BIN/delegate.sh" --which "$e" 2>/dev/null)"; then
    v="$("$p" --version 2>/dev/null | first)"
    ok "$e 실행 파일" "$p ${v:+($v)}"
    [[ $e == codex && "$p" == *.cmd ]] && warn "codex 설치 방식" "npm 버전을 쓰고 있음 (Node 버전을 바꾸면 영향받음)" "독립 설치로 바꾸려면: powershell -ExecutionPolicy ByPass -c \"irm https://chatgpt.com/codex/install.ps1 | iex\" 후 npm uninstall -g @openai/codex"
  elif [[ " $used_engines " == *" $e "* ]]; then bad "$e 실행 파일" "못 찾음 (배정된 역할 있음)" "설치하거나 agents.conf 의 $(echo "$e" | tr a-z A-Z)_BIN 에 경로 지정. 당분간 못 쓰면: bash ~/.aigongbang/bin/team.sh disable $e (역할을 규칙대로 다른 엔진으로)"
  else ok "$e 실행 파일" "없음 (배정된 역할 없음)"; fi
done
DIS="$(bash "$BIN/team.sh" disabled 2>/dev/null)"
[[ -n "$DIS" ]] && warn "꺼진 엔진" "$DIS — 그 엔진의 역할은 다른 엔진이 맡는 중" "다시 쓸 수 있으면: bash ~/.aigongbang/bin/team.sh enable <엔진>"
ok "엔진 장애 대체" "AUTO_FALLBACK=$(. <(tr -d '\r' < "$KIT_DIR/agents.conf" 2>/dev/null); echo "${AUTO_FALLBACK:-autopilot}") · 순서 $(. <(tr -d '\r' < "$KIT_DIR/agents.conf" 2>/dev/null); echo "${FALLBACK_ORDER:-codex agy claude}")"
AGY_LIST="$(bash "$BIN/team.sh" models --ids agy 2>/dev/null)"
for row in "${ROWS[@]}"; do
  IFS=$'\t' read -r role eng model <<<"$row"
  [[ -z "$model" ]] && continue
  case "$eng" in
    agy) if [[ -z "$AGY_LIST" ]]; then warn "모델 $role" "$model (agy 모델 목록을 못 읽어 확인 못 함)" "agy models 출력을 확인하세요"
         elif grep -qxF "$model" <<<"$AGY_LIST"; then ok "모델 $role" "$model"
         else bad "모델 $role" "$model 은 agy 모델 목록에 없음" "/team model $role <이름>"; fi;;
    claude) [[ "$model" =~ ^(opus|sonnet|haiku|inherit|claude-.*)$ ]] && ok "모델 $role" "$model" || bad "모델 $role" "$model (opus|sonnet|haiku|inherit)" "/team model $role sonnet";;
    *) ok "모델 $role" "$model (실제 실행으로 확인)";;
  esac
done

# ---------------------------------------------------------------------------
sec "4. 사용량 조회"
if command -v node >/dev/null 2>&1; then
  ujson="$(mktemp "${TMPDIR:-/tmp}/ak-doctor-usage.XXXXXX")"
  utsv="$(mktemp "${TMPDIR:-/tmp}/ak-doctor-usage.XXXXXX")"
  AK_AGY="$(bash "$BIN/delegate.sh" --which agy 2>/dev/null)" node "$BIN/usage.js" --json 2>/dev/null > "$ujson"
  node -e '
    const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
    for (const x of r) {
      const w=(x.windows||[]).map(w=>`${w.kind||w.label} ${Math.round(w.used)}%`).join(", ");
      const st = !x.ok ? "FAIL" : (x.windows||[]).length ? "OK" : "WARN";
      console.log([st, x.name, w || x.note || (x.text ? "형식을 해석하지 못함: "+String(x.text).slice(0,120) : "정보 없음")].join("\t"));
    }' "$ujson" 2>/dev/null > "$utsv"
  while IFS=$'\t' read -r st name msg; do
      case "$st" in OK) ok "$name" "$msg";; WARN) warn "$name" "$msg" "agy 면 'agy usage --json' 출력을 알려 주세요. Claude 는 대화에서 응답이 한 번 와야 기록됩니다";; *) warn "$name" "$msg";; esac
    done < "$utsv"
  rm -f "$ujson" "$utsv"
else warn "사용량" "node 가 없어 건너뜀"; fi

# ---------------------------------------------------------------------------
sec "5. agy 권한"
AGY_SET="${AGY_SETTINGS:-$HOME/.gemini/antigravity-cli/settings.json}"
AGY_COND_ACTIVE=0
[[ "${AK_CONDUCTOR:-}" == agy || "${ANTIGRAVITY_AGENT:-}" == 1 || -f "${AGY_CONFIG_HOME:-$HOME/.gemini/config}/agents/agent-kit.md" ]] && AGY_COND_ACTIVE=1
if [[ " $used_engines " != *" agy "* && $AGY_COND_ACTIVE == 0 ]]; then ok "agy 권한" "agy 에 배정된 역할과 지휘자 설정이 없어 건너뜀"
elif ! command -v node >/dev/null 2>&1; then warn "agy 권한" "node 가 없어 확인 못 함"
else
  node "$BIN/agy-perms.js" show --json >/dev/null 2>&1 || bad "agy 설정 파일" "$AGY_SET 이 올바른 JSON 이 아님" "파일을 열어 고치거나 백업(.bak-*)으로 되돌리기"
  STALE="$(node "$BIN/agy-perms.js" stale 2>/dev/null)"
  if [[ -n "$STALE" ]]; then
    if [[ -n "$PROJ" && -f "$PROJ/AGENTS.md" ]]; then
      stale_fix="프로젝트 안에서 교체: ak agy-perms add --missing --project \"$PROJ\"  (단독 정리: ak agy-perms remove --stale)"
    else
      stale_fix="단독 정리: ak agy-perms remove --stale  (또는 프로젝트 폴더에서 ak agy-perms add --missing)"
    fi
    warn "agy 예전 키트 규칙" "$(grep -c . <<<"$STALE")개 — 1.6.0 이 만든 규칙은 자리표시자가 낱말 중간에 있으면(예: ./<패키지>) 실제 명령을 못 통과시키고, 명령 뒤에 && 로 다른 명령을 이어도 통과시킴" "$stale_fix"
  fi
  if [[ -n "$PROJ" && -f "$PROJ/AGENTS.md" ]]; then
    MISS="$(node "$BIN/agy-perms.js" missing --project "$PROJ" 2>/dev/null)"
    if [[ -z "$MISS" ]]; then ok "agy 권한 ($(basename "$PROJ"))" "프로젝트 명령과 git 명령 모두 허용됨"
    else warn "agy 권한 ($(basename "$PROJ"))" "허용 목록에 없는 규칙 $(grep -c . <<<"$MISS")개: $(tr '\n' ' ' <<<"$MISS" | cut -c1-160)" "/doctor 가 추가할지 묻습니다 (직접: node ~/.aigongbang/bin/agy-perms.js add --missing --project \"$PROJ\")"; fi
  else ok "agy 권한" "프로젝트 밖에서 실행해 프로젝트 명령은 확인 안 함 (git 기본 명령만 실제 실행으로 확인)"; fi
fi

# ---------------------------------------------------------------------------
sec "5-0. Codex 지휘자"
if command -v codex >/dev/null 2>&1 || bash "$BIN/delegate.sh" --which codex >/dev/null 2>&1; then
  if [[ -f "${CODEX_HOME:-$HOME/.codex}/skills/spec/.agent-kit-skill" ]] ||
     grep -q '^# agent-kit:skills:start' "${CODEX_HOME:-$HOME/.codex}/config.toml" 2>/dev/null; then
    check_statusline codex
    while IFS= read -r l; do
      case "$l" in "✔ ak codex 상태줄 "*) ;; "✔ "*) ok "Codex 지휘자" "${l#✔ }";; "⚠ "*) warn "Codex 지휘자" "${l#⚠ }" "node ~/.aigongbang/bin/conductor-setup.js codex";; "✖ "*) bad "Codex 지휘자" "${l#✖ }" "node ~/.aigongbang/bin/conductor-setup.js codex";; esac
    done < <(node "$BIN/conductor-setup.js" codex --check 2>&1)
    ok "Codex 지휘자" "시작은 프로젝트 폴더에서 ak codex (키트 규칙·스킬은 이 세션에만)"
  else ok "Codex 지휘자" "설정 안 함 (Codex 로도 지휘하려면: node ~/.aigongbang/bin/conductor-setup.js codex)"; fi
fi

# ---------------------------------------------------------------------------
sec "5-0b. Antigravity 지휘자"
if command -v agy >/dev/null 2>&1 || bash "$BIN/delegate.sh" --which agy >/dev/null 2>&1; then
  if [[ -f "${AGY_CONFIG_HOME:-$HOME/.gemini/config}/agents/agent-kit.md" ]] ||
     grep -q 'agy-approve-hook.js' "${AGY_CONFIG_HOME:-$HOME/.gemini/config}/hooks.json" 2>/dev/null; then
    check_statusline agy
    while IFS= read -r l; do
      case "$l" in "✔ ak agy 상태줄 "*) ;; "✔ "*) ok "Antigravity 지휘자" "${l#✔ }";; "⚠ "*) warn "Antigravity 지휘자" "${l#⚠ }" "node ~/.aigongbang/bin/conductor-setup.js agy";; "✖ "*) bad "Antigravity 지휘자" "${l#✖ }" "node ~/.aigongbang/bin/conductor-setup.js agy";; esac
    done < <(node "$BIN/conductor-setup.js" agy --check 2>&1)
    ok "Antigravity 지휘자" "시작은 프로젝트 폴더에서 ak agy (키트 에이전트 agent-kit · /ak: 스킬, accept-edits 모드 — auto 모드의 샌드박스에서는 ak·커밋이 막힘)"
  else ok "Antigravity 지휘자" "설정 안 함 (Antigravity 로도 지휘하려면: node ~/.aigongbang/bin/conductor-setup.js agy)"; fi
fi

# ---------------------------------------------------------------------------
sec "5-0c. Copilot 지휘자"
if command -v copilot >/dev/null 2>&1 || bash "$BIN/delegate.sh" --which copilot >/dev/null 2>&1; then
  if [[ -f "$KIT_DIR/copilot-plugin/plugin.json" ]]; then
    check_statusline copilot
    while IFS= read -r l; do
      case "$l" in "✔ ak copilot 상태줄 "*) ;; "✔ "*) ok "Copilot 지휘자" "${l#✔ }";; "⚠ "*) warn "Copilot 지휘자" "${l#⚠ }" "node ~/.aigongbang/bin/conductor-setup.js copilot";; "✖ "*) bad "Copilot 지휘자" "${l#✖ }" "node ~/.aigongbang/bin/conductor-setup.js copilot";; esac
    done < <(node "$BIN/conductor-setup.js" copilot --check 2>&1)
    ok "Copilot 지휘자" "시작은 프로젝트 폴더에서 ak copilot (플러그인 ak:agent-kit · /ak: 스킬 · 승인/안전 훅 · 상태줄)"
  else ok "Copilot 지휘자" "설정 안 함 (GitHub Copilot 으로도 지휘하려면: node ~/.aigongbang/bin/conductor-setup.js copilot)"; fi
fi

sec "5-1. MCP"
mj="$(cd "${PROJ:-.}" 2>/dev/null && bash "$BIN/mcp.sh" status --json 2>/dev/null)"
if [[ -z "$mj" ]]; then warn "MCP" "확인 실패" "bash ~/.aigongbang/bin/mcp.sh status"
else
  for eng in claude codex agy; do
    st="$(node -e 'const j=JSON.parse(process.argv[1]);const e=j.engines[process.argv[2]];process.stdout.write(e.state+"|"+e.perm)' "$mj" "$eng" 2>/dev/null)"
    case "$st" in
      연결됨\|허용\ 목록에\ 없음) warn "MCP context7 · $eng" "연결됐지만 허용 목록에 없음 (자리 비움·맡긴 실행에서 멈출 수 있음)" "$([[ $eng == claude ]] && echo 'bash ~/.aigongbang/bin/mcp.sh setup --engines claude  (사용자 허용 목록에 추가)' || echo 'bash ~/.aigongbang/bin/mcp.sh setup --engines agy')";;
      연결됨*) ok "MCP context7 · $eng" "연결됨";;
      없음*) warn "MCP context7 · $eng" "연결 안 됨 — 라이브러리 최신 문서를 못 봄" "bash ~/.aigongbang/bin/mcp.sh setup --engines $eng  (또는 /doctor mcp)";;
      *) ok "MCP context7 · $eng" "엔진 없음 (건너뜀)";;
    esac
  done
fi

sec "6. 프로젝트"
if [[ -z "$PROJ" ]]; then ok "프로젝트" "git 저장소 밖에서 실행 (건너뜀)"
else
  PV="$(tr -d '\r' 2>/dev/null < "$PROJ/.agents/kit-version")"
  if [[ ! -d "$PROJ/.agents" ]]; then ok "프로젝트" "$(basename "$PROJ") 는 키트 프로젝트가 아님"
  elif [[ -z "$PV" ]]; then warn "프로젝트 키트 버전" "기록 없음 (1.6.0 이전에 만든 프로젝트)" "/upgrade-project"
  elif [[ "$PV" != "$KV" ]]; then warn "프로젝트 키트 버전" "프로젝트 $PV, 설치 $KV" "/upgrade-project"
  else ok "프로젝트 키트 버전" "$PV (최신)"; fi
  if [[ -d "$PROJ/.agents" ]]; then
    sv="$(cd "$PROJ" && bash "$BIN/services.sh" check 2>&1)"; case $? in
      0) ok "의존 서비스" "준비됨 ($(cd "$PROJ" && bash "$BIN/services.sh" show | sed -n 's/^UP: *//p'))";;
      3) if grep -qsE 'postgres|mysql|redis|mongo' "$PROJ"/docker-compose.y*ml "$PROJ"/compose.y*ml 2>/dev/null; then
           warn "의존 서비스" "설정 없음 — docker compose 파일에 DB 가 보입니다. Codex·agy 는 docker 를 쓸 수 없어 테스트가 DB 에 접속하지 못할 수 있음" ".agents/project.conf 의 SERVICES_UP·SERVICES_CHECK·SERVICES_NOTE 를 채우세요"
         else ok "의존 서비스" "설정 없음 (쓰지 않는 프로젝트)"; fi;;
      *) warn "의존 서비스" "설정은 있지만 지금 준비 안 됨" "Docker Desktop 을 켜고: bash ~/.aigongbang/bin/services.sh up";;
    esac
  fi
  if [[ -d "$PROJ/.agents" ]]; then
    sh_out="$(cd "$PROJ" && bash "$BIN/shots.sh" status 2>&1)"; sh_rc=$?
    if (( sh_rc == 3 )); then
      if [[ -d "$PROJ/docs/manual" ]] && grep -rqs 'SCREENSHOT:' "$PROJ/docs/manual"; then
        warn "스크린샷" "매뉴얼에 직접 찍어야 할 자리가 있지만 자동 캡처 설정이 없음" "/shots setup"
      else ok "스크린샷" "자동 캡처 설정 없음"; fi
    elif grep -q 'Playwright: 없음' <<< "$sh_out"; then warn "스크린샷" "설정은 있지만 Playwright 가 없음" "bash ~/.aigongbang/bin/shots.sh install"
    else ok "스크린샷" "$(sed -n 's/^\[\([^]]*\)\] 방식=\([^ ]*\).*/\1:\2/p' <<< "$sh_out" | tr '\n' ' ')"; fi
  fi
  if [[ -d "$PROJ/.agents" ]]; then
    st="$(cd "$PROJ" && bash "$BIN/wt-clean.sh" --stale 2>/dev/null | grep -c '^  ')"
    (( st > 0 )) && warn "worktree 찌꺼기" "끝난 기능이나 git 에 등록되지 않은 worktree 폴더 ${st}개" "bash ~/.aigongbang/bin/wt-clean.sh --stale --yes"
  fi
  [[ -d "$PROJ/.agents" ]] && { [[ "$(git -C "$PROJ" config core.hooksPath)" == ".githooks" ]] && ok "git 훅" "켜짐" || bad "git 훅" "core.hooksPath 가 .githooks 가 아님 (승인 잠금이 동작 안 함)" "git config core.hooksPath .githooks"; }
  if [[ -f "$PROJ/.agents/project.conf" ]]; then
    gf="$(tr -d '\r' < "$PROJ/.agents/project.conf" | sed -n 's/^GITHUB_FLOW="\{0,1\}\([a-z]*\)"\{0,1\}.*/\1/p' | head -1)"
    gu="$(git -C "$PROJ" remote get-url origin 2>/dev/null)"
    if [[ -z "$gf" || "$gf" == off ]]; then
      if [[ "$gu" =~ github\.com[:/] ]]; then ok "GitHub 연동" "꺼짐 (origin 이 GitHub — 켜려면 /github)"; else ok "GitHub 연동" "꺼짐"; fi
    elif [[ -z "$gu" ]]; then warn "GitHub 연동" "$gf 인데 원격(origin)이 없음 — 동기화를 건너뜀" "git remote add origin <주소> 또는 /github mode off"
    else ok "GitHub 연동" "$gf (origin: $gu)"; fi
  fi
fi

# ---------------------------------------------------------------------------
sec "7. Herdr"
if [[ "${HERDR_ENV:-}" == "1" ]]; then ok "Herdr" "TUI 안에서 실행 중 (패널 ${HERDR_PANE_ID:-미확인})"
elif [[ -n "${HC_TERMINAL_ID:-}" ]]; then ok "Herdr" "Herdr App 안에서 실행 중 ($HC_TERMINAL_ID)"
else ok "Herdr" "Herdr 밖 (외부 에이전트는 백그라운드로 실행)"; fi
[[ "${HERDR_ENV:-}${HC_TERMINAL_ID:-}" != "" && $VIA_HERDR == 0 ]] && echo "    (탭 열기까지 시험하려면 --herdr, 자세한 점검은 herdr-check.sh)"

# ---------------------------------------------------------------------------
sec "8. 실제 실행 (엔진마다 작은 일 맡기기)"
if [[ $QUICK == 1 ]]; then echo "  --quick: 건너뜀"
else
  # 배정에 쓰인 (엔진, 모델) 조합마다 한 번씩
  declare -A SEEN=()
  CLAUDE_SUB_MODE=0
  if [[ ( "${CLAUDECODE:-}" == 1 || "${AK_CONDUCTOR:-}" == claude ) && "${AK_CONDUCTOR:-}" != codex && "${AK_CONDUCTOR:-}" != agy && "${AK_CONDUCTOR:-}" != copilot ]]; then CLAUDE_SUB_MODE=1; fi
  for row in "${ROWS[@]}"; do
    IFS=$'\t' read -r role eng model <<<"$row"
    # claude: Claude Code 가 지휘자면 서브에이전트라 여기서 시험하지 않는다. 다른 지휘자(Codex·Antigravity)면 claude -p 외부 실행을 시험한다
    if [[ $eng == claude ]]; then [[ $CLAUDE_SUB_MODE == 1 ]] && continue; [[ "$model" == inherit ]] && model=""
    elif [[ $eng != codex && $eng != agy && $eng != copilot ]]; then continue; fi
    k="$eng|$model"; [[ -n "${SEEN[$k]:-}" ]] && { SEEN[$k]+=", $role"; continue; }; SEEN[$k]="$role"
  done
  [[ ${#SEEN[@]} -eq 0 ]] && echo "  외부 엔진에 배정된 역할이 없음"
  [[ $CLAUDE_SUB_MODE == 0 ]] && grep -q $'\tclaude\t' <<<"$(printf '%s\n' "${ROWS[@]}")" && echo "  (지휘자가 Claude Code 가 아니라서 claude 역할은 claude -p 로 시험)"
  for k in "${!SEEN[@]}"; do
    eng="${k%%|*}"; model="${k#*|}"; who="${SEEN[$k]}"
    name="$eng${model:+ ($model)}"
    T="$(mktemp -d "${TMPDIR:-/tmp}/ak-doctor-XXXX")"
    git -C "$T" init -q 2>/dev/null
    cat > "$T/.prompt.md" <<EOF
ROLE: doctor
작업 폴더: $T  (이 폴더 밖은 건드리지 않는다)

1. 이 폴더에 doctor-ok.txt 파일을 만든다. 내용은 정확히 한 줄: 한글 OK 123
   (UTF-8 로 쓴다. Windows 라면 PowerShell 의 Set-Content 대신 파일 쓰기 도구나 [IO.File]::WriteAllText 를 쓴다.)
2. 명령 git status --short 를 실행한다.
3. 마지막 답은 정확히 이 형식 한 줄: DOCTOR_DONE <git status 출력>
EOF
    mv "$T/.prompt.md" "$T.prompt.md"
    # claude -p 는 프로젝트의 허용 목록을 따른다 → 시험 폴더에도 git status 허용을 둔다 (실제 프로젝트는 .claude/settings.json)
    [[ $eng == claude ]] && { mkdir -p "$T/.claude"; printf '{"permissions":{"allow":["Bash(git status *)","Bash(git status)"]}}\n' > "$T/.claude/settings.json"; }
    echo "  … $name 시험 중 (배정: $who)"
    S=$(date +%s)
    AK_ENGINE="$eng" AK_MODEL="$model" AK_NO_HERDR=$([[ $VIA_HERDR == 1 ]] && echo 0 || echo 1) \
      AGY_TIMEOUT_DOCTOR="5m" CODEX_TIMEOUT_DOCTOR="5m" CLAUDE_TIMEOUT_DOCTOR="5m" COPILOT_TIMEOUT_DOCTOR="5m" \
      bash "$BIN/delegate.sh" doctor "$T" "$T.prompt.md" "$T.out.md" >/dev/null 2>"$T.stderr"
    rc=$?; secs=$(( $(date +%s) - S ))
    content="$(tr -d '\r' < "$T/doctor-ok.txt" 2>/dev/null | head -1 | sed 's/[[:space:]]*$//')"
    reply="$(cat "$T.out.md" 2>/dev/null)"
    problems=()
    case $rc in 0) ;; 4) problems+=("거부된 동작 있음(종료코드 4)");; 7) problems+=("시간 초과");; *) problems+=("실행 실패(종료코드 $rc): $(tail -3 "$T.out.md.err" 2>/dev/null | tr '\n' ' ' | cut -c1-200)");; esac
    if [[ ! -f "$T/doctor-ok.txt" ]]; then problems+=("파일을 만들지 못함 (쓰기 권한?)")
    elif [[ "$content" != "한글 OK 123" ]]; then problems+=("파일 내용이 다름/한글 깨짐: '$content'"); fi
    grep -q 'DOCTOR_DONE' <<<"$reply" || problems+=("결과 메시지를 받지 못함")
    grep -q 'doctor-ok' <<<"$reply" || problems+=("git status 를 실행하지 못한 듯함 (명령 권한?)")
    if [[ ${#problems[@]} -eq 0 ]]; then ok "$name" "파일 쓰기·한글·명령 실행·응답 모두 정상 (${secs}초)"; rm -rf "$T" "$T".*
    else
      hint="기록: $T.out.md.log"
      [[ $eng == agy ]] && hint+=" / agy 권한: node ~/.aigongbang/bin/agy-perms.js show"
    [[ $eng == claude ]] && hint+=" / Claude Code 로그인 확인: claude 실행 후 /login"
    [[ $eng == copilot ]] && hint+=" / Copilot 로그인: copilot login (거부된 명령은 기록의 'tool error' 줄)"
      joined="$(printf '%s; ' "${problems[@]}")"; bad "$name" "${joined%; } (${secs}초)" "$hint"
    fi
  done
fi

# ---------------------------------------------------------------------------
echo
if [[ $FAILS -gt 0 ]]; then echo "결과: 실패 $FAILS, 경고 $WARNS"; exit 1
elif [[ $WARNS -gt 0 ]]; then echo "결과: 경고 $WARNS (실패 없음)"; exit 10
else echo "결과: 모두 정상"; exit 0; fi
