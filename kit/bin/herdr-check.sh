#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# Herdr 패널 모드 점검: Claude Code 안에서 실행해야 Claude Code 가 받는 환경을 그대로 확인할 수 있다.
#   Claude Code 에게:  "bash ~/.agent-kit/bin/herdr-check.sh 실행해서 결과 보여줘"
[[ -f "$HOME/.agent-kit/agents.conf" ]] && source <(tr -d '\r' < "$HOME/.agent-kit/agents.conf")
source "$(dirname "$0")/env.sh"
eval "$(sed -n '/^winpath()/,/^}/p' "$(dirname "$0")/delegate.sh")"
eval "$(sed -n '/^resolve_bin()/,/^}/p' "$(dirname "$0")/delegate.sh")"
for f in hc_parent_label hc_placement_args hc_name; do eval "$(sed -n "/^$f()/,/^}/p" "$(dirname "$0")/delegate.sh")"; done
# 사용: herdr-check.sh [--placement split|agents-tab|new-tab|child]   (Herdr App 에서 자식 터미널 배치 방식 시험)
PLACE="${HERDR_PLACEMENT:-smart}"; [[ "$PLACE" == smart ]] && PLACE=split; [[ "${1:-}" == "--placement" && -n "${2:-}" ]] && PLACE="$2"

# ---- Herdr App (herdr-core) 모드 -------------------------------------------------
if [[ -n "${HC_TERMINAL_ID:-}" && "${HERDR_ENV:-}" != "1" ]]; then
  echo "■ Herdr App(herdr-core) 터미널 안에서 실행 중입니다 (HC_TERMINAL_ID=$HC_TERMINAL_ID)"
  HC="$(resolve_bin hc "${HC_BIN:-}")" || { echo "   ✖ hc 명령을 찾지 못했습니다. PowerShell 에서 (Get-Command hc).Source 로 경로를 확인해 agents.conf 의 HC_BIN 에 넣어 주세요."; exit 1; }
  echo "   hc: $HC ($("$HC" --version 2>&1 | head -1))"
  echo "   지휘자 라벨: space=$(hc_parent_label herdr.space | cut -c1-14)…  tab=$(hc_parent_label herdr.tab | cut -c1-14)…"
  echo "   시험할 배치 방식: $PLACE   (split=지휘자 옆 / agents-tab=agents 탭 / new-tab=새 탭 / child=지휘자 아래 자식)"
  mapfile -t PLACE_ARGS < <(hc_placement_args "$PLACE")
  TMPD="$(mktemp -d)"; RUNNER="$TMPD/check.run.sh"; DONE="$TMPD/check.done"
  cat > "$RUNNER" <<RUN
#!/usr/bin/env bash
export PATH=$(printf '%q' "/usr/bin:$PATH")
export LANG=C.UTF-8 LC_ALL=C.UTF-8
command -v chcp.com >/dev/null 2>&1 && chcp.com 65001 >/dev/null 2>&1
echo "agent-kit 점검 (Herdr App): bash=\$BASH"
echo "  node:  $(command -v node || echo 없음)"
echo "  codex: $(resolve_bin codex "${CODEX_BIN:-}" || echo 없음)"
echo "  agy:   $(resolve_bin agy "${AGY_BIN:-}" || echo 없음)"
echo "  한글 표시 확인: 가나다라 마바사"
echo "이 터미널이 보이면 성공입니다. 닫아도 됩니다."
echo ok > $(printf '%q' "$DONE")
read -r -t 600 -p 'Enter 를 누르면 닫힙니다 (10분 뒤 자동으로 닫힘)' _ || true
RUN
  BASH_EXE="$(winpath "$(command -v bash)")"; command -v cygpath >/dev/null && [[ "$BASH_EXE" != *.exe ]] && BASH_EXE="$BASH_EXE.exe"
  CNAME="$(hc_name "check-$PLACE")"
  REL=(--outlive-parent); [[ "${HC_PARENT:-auto}" == "no" || ( "${HC_PARENT:-auto}" == "auto" && "$PLACE" == "new-tab" ) ]] && REL=(--no-parent)
  echo "   부모 관계: ${REL[*]}"
  OUT="$("$HC" run --bg --no-notify "${REL[@]}" --name "$CNAME" --cwd "$(winpath "$PWD")" ${PLACE_ARGS[@]+"${PLACE_ARGS[@]}"} -- "$BASH_EXE" "$(winpath "$RUNNER")" 2>&1)" \
    || { echo "   ✖ hc run 실패: $OUT"; exit 1; }
  echo "   hc run: ${OUT:0:160}"
  for i in $(seq 1 20); do [[ -f "$DONE" ]] && break; sleep 1; done
  if [[ -f "$DONE" ]]; then
    echo "   ✔ 새 터미널($CNAME)에서 스크립트가 실행되고 완료 신호를 받았습니다."
    echo "     왼쪽 사이드바 Agents 목록의 지휘자(Claude Code) 항목 아래에 표시됩니다 (안 보이면 ▾ 로 펼치기). 10분 동안 열려 있습니다."
    echo "     배치 방식 '$PLACE' 로 열었습니다. 어디에 나타났는지 확인해 주세요. 마음에 들면 agents.conf 에 HERDR_PLACEMENT=\"$PLACE\""
    echo "     안 보이면:  hc attach $CNAME"
  else
    echo "   ✖ 20초 안에 완료 신호가 없습니다. 사이드바에서 agent-kit-check 터미널의 오류를 알려 주세요."; exit 1
  fi
  exit 0
fi

echo "1) Herdr 환경 변수"
echo "   HERDR_ENV=${HERDR_ENV:-<없음>}  HERDR_PANE_ID=${HERDR_PANE_ID:-<없음>}"
if [[ "${HERDR_ENV:-}" != "1" || -z "${HERDR_PANE_ID:-}" ]]; then
  echo "   ✖ Herdr 패널 안이 아니거나, 환경 변수가 전달되지 않았습니다."
  echo "     Herdr 를 실행한 뒤 그 패널 안에서 claude 를 실행하세요."; exit 1
fi
echo "2) herdr CLI"
command -v herdr >/dev/null || { echo "   ✖ herdr 명령을 PATH 에서 찾지 못했습니다."; exit 1; }
echo "   $(herdr --version 2>&1 | head -1)"
echo "3) 패널 목록 (api snapshot 에서 찾은 id)"
[[ -f "$HOME/.agent-kit/agents.conf" ]] && source <(tr -d '\r' < "$HOME/.agent-kit/agents.conf")
source "$(dirname "$0")/env.sh"
PANE_RE="$(printf '%s' "$HERDR_PANE_ID" | sed -E 's/[][\\.^$*+?(){}|]/\\&/g; s/[0-9]+/[0-9]+/g')"
IDS="$(herdr api snapshot 2>/dev/null | grep -oE "\"($PANE_RE|[A-Za-z0-9_-]+:p[0-9]+)\"" | tr -d '"' | sort -u)"
if [[ -z "$IDS" ]]; then
  echo "   ✖ snapshot 에서 패널 id 를 찾지 못했습니다. 아래 앞부분을 알려 주세요:"
  herdr api snapshot 2>&1 | head -c 600; echo; exit 1
fi
echo "$IDS" | sed 's/^/   - /'
if ! grep -qxF "$HERDR_PANE_ID" <<<"$IDS"; then
  eval "$(sed -n '/^herdr_fix_pane()/,/^}/p' "$(dirname "$0")/delegate.sh")"
  echo "   ⚠ 지금 패널 id($HERDR_PANE_ID)가 목록에 없습니다 — 이 셸이 시작된 뒤 Herdr 작업공간 id 가 바뀐 것 같습니다."
  if herdr_fix_pane 2>/dev/null; then echo "   → 키트가 $HERDR_PANE_ID 로 맞춰서 계속 시험합니다 (키트 실행도 같은 방식으로 자동으로 맞춤)"
  else echo "   ✖ 어느 패널인지 알 수 없습니다. 지휘자(Claude Code·Codex)를 Herdr 의 새 패널에서 다시 여세요."; exit 1; fi
  PANE_RE="$(printf '%s' "$HERDR_PANE_ID" | sed -E 's/[][\\.^$*+?(){}|]/\\&/g; s/[0-9]+/[0-9]+/g')"
fi
echo "4) 새 탭/패널 시험 (배치 방식: $PLACE)"
NEW=""
if [[ "$PLACE" == "new-tab" ]]; then
  WS="$(herdr pane get "$HERDR_PANE_ID" 2>/dev/null | grep -oE '"workspace_id":"[^"]+"' | head -1 | sed 's/.*":"//; s/"$//')"; WS="${WS:-${HERDR_PANE_ID%%:*}}"
  TOUT="$(herdr tab create --workspace "$WS" --cwd "$(winpath "$PWD")" --label "agent-kit 점검" --no-focus 2>&1)"
  NEW="$(grep -oE '"root_pane"[^}]*"pane_id":"[^"]+"' <<<"$TOUT" | grep -oE '"pane_id":"[^"]+"' | head -1 | sed 's/.*":"//; s/"$//')"
  echo "   tab create (workspace=$WS): ${TOUT:0:160}"
  [[ -n "$NEW" ]] && echo "   새 탭 'agent-kit 점검' 의 패널: $NEW" || echo "   ✖ 새 탭 생성 실패 → 패널 분할로 시험합니다"
fi
if [[ -z "$NEW" ]]; then
OUT="$(herdr pane split "$HERDR_PANE_ID" --direction right 2>&1)"; RC=$?
echo "   split 종료코드=$RC 출력=${OUT:0:200}"
NEW="$(grep -oE "$PANE_RE|[A-Za-z0-9_-]+:p[0-9]+" <<<"$OUT" | grep -vxF "$HERDR_PANE_ID" | head -1)"
if [[ -z "$NEW" ]]; then
  sleep 0.5
  NEW="$(comm -13 <(printf '%s\n' "$IDS") <(herdr api snapshot 2>/dev/null | grep -oE "\"($PANE_RE|[A-Za-z0-9_-]+:p[0-9]+)\"" | tr -d '"' | sort -u) | head -1)"
fi
[[ -n "$NEW" ]] || { echo "   ✖ 새 패널 id 를 알아내지 못했습니다."; exit 1; }
fi
echo "   새 패널: $NEW"

echo "5) 실제 방식으로 bash 실행 시험 (Git Bash, GNU timeout/tee 사용 가능 여부)"
# delegate.sh 의 pane_command 와 같은 함수를 가져와 쓴다
eval "$(sed -n '/^winpath()/,/^}/p' "$(dirname "$0")/delegate.sh")"
eval "$(sed -n '/^resolve_bin()/,/^}/p' "$(dirname "$0")/delegate.sh")"
eval "$(sed -n '/^pane_command()/,/^}/p' "$(dirname "$0")/delegate.sh")"
TMPD="$(mktemp -d)"; RUNNER="$TMPD/check.run.sh"; DONE="$TMPD/check.done"
cat > "$RUNNER" <<RUN
#!/usr/bin/env bash
export PATH=$(printf '%q' "/usr/bin:$PATH")
echo "agent-kit 점검: bash=\$BASH"
echo "  timeout: \$(timeout --version 2>&1 | head -1)"
echo "  tee:     \$(command -v tee)"
echo "  node:    $(command -v node || echo '없음') $(node --version 2>/dev/null)"
echo "  codex:   $(resolve_bin codex "${CODEX_BIN:-}" || echo '없음 → agents.conf 의 CODEX_BIN 지정 필요')"
echo "  agy:     $(resolve_bin agy "${AGY_BIN:-}" || echo '없음 → agents.conf 의 AGY_BIN 지정 필요')"
echo "이 메시지가 보이면 성공입니다. 이 패널은 닫아도 됩니다."
echo ok > $(printf '%q' "$DONE")
RUN
CMD="$(pane_command "$RUNNER")"
echo "   보낸 명령: $CMD"
herdr pane run "$NEW" "$CMD" >/dev/null 2>&1 || { echo "   ✖ pane run 실패"; exit 1; }
for i in $(seq 1 20); do [[ -f "$DONE" ]] && break; sleep 1; done
if [[ -f "$DONE" ]]; then
  echo "   ✔ 새 패널 $NEW 에서 bash 스크립트가 실행되고 완료 신호를 받았습니다. 패널 모드 준비 완료."
else
  echo "   ✖ 20초 안에 완료 신호가 없습니다. 패널 $NEW 화면의 오류 메시지를 알려 주세요."
  echo "     (패널 셸이 PowerShell 이 아니면 agents.conf 에 HERDR_PANE_SHELL=\"posix\" 를 넣어 보세요)"
  exit 1
fi
