#!/usr/bin/env bash
# Git 의 usr\bin\bash.exe 를 바로 실행하면 PATH 에 /usr/bin 이 없어 tr·sed 같은 기본 명령을 못 찾는다 → 보충
case ":$PATH:" in *:/usr/bin:*) ;; *) PATH="/usr/bin:/bin:/mingw64/bin:$PATH"; export PATH ;; esac
# 자리 비움 실행(/ak:autopilot)을 macOS(launchd) 또는 Linux(cron) 예약에 등록·해제·조회한다.
#   등록:  autopilot-task.sh --project <경로> --at 01:00 [--duration 6h] [--daily|--weekdays|--once] [--conductor claude|codex|agy|copilot]
#   해제:  autopilot-task.sh --project <경로> --remove
#   조회:  autopilot-task.sh --list
#   옵션:  --backend auto|launchd|cron   --dry-run (등록 명령 호출 없이 파일/줄만 확인)
set -u

read_cron() {
  local data
  if data="$(LC_ALL=C crontab -l 2>&1)"; then printf '%s' "$data"
  elif [[ "$data" == "no crontab for "* ]]; then return 0
  else echo "예약 조회 실패: $data" >&2; return 1; fi
}
PROJECT=""
AT=""
DURATION="6h"
CONDUCTOR="claude"
FREQ="daily"
REMOVE=0
LIST=0
DRY_RUN=0
BACKEND="${AK_SCHEDULE_BACKEND:-auto}"

while (( $# )); do
  case "$1" in
    --project) PROJECT="${2:-}"; shift 2;;
    --at) AT="${2:-}"; shift 2;;
    --duration) DURATION="${2:-6h}"; shift 2;;
    --conductor) CONDUCTOR="${2:-claude}"; shift 2;;
    --daily) FREQ="daily"; shift;;
    --weekdays) FREQ="weekdays"; shift;;
    --once) FREQ="once"; shift;;
    --remove) REMOVE=1; shift;;
    --list) LIST=1; shift;;
    --dry-run) DRY_RUN=1; shift;;
    --backend) BACKEND="${2:-auto}"; shift 2;;
    -h|--help) sed -n '4,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0;;
    *) echo "모르는 옵션: $1" >&2; exit 2;;
  esac
done

[[ "$CONDUCTOR" =~ ^(claude|codex|agy|copilot)$ ]] || { echo "--conductor 는 claude·codex·agy·copilot 중 하나: $CONDUCTOR" >&2; exit 2; }
[[ "$BACKEND" =~ ^(auto|launchd|cron)$ ]] || { echo "--backend 는 auto·launchd·cron 중 하나: $BACKEND" >&2; exit 2; }

if [[ "$BACKEND" == auto ]]; then
  case "$(uname -s 2>/dev/null)" in
    Darwin) BACKEND="launchd";;
    Linux)  BACKEND="cron";;
    *) echo "Windows 에서는 autopilot-task.ps1 을 사용하세요 (시험용: --backend launchd|cron)." >&2; exit 2;;
  esac
fi

KIT_DIR="${AGENT_KIT_HOME:-$HOME/.aigongbang}"
RUNNER="$KIT_DIR/bin/autopilot-run.sh"
TASK_SH="$KIT_DIR/bin/autopilot-task.sh"
LA_DIR="${AK_LAUNCHAGENTS_DIR:-$HOME/Library/LaunchAgents}"
CRON_FILE="${AK_CRONTAB_FILE:-}"

safe_name() {
  local base; base="$(basename "$1" | sed -E 's/[^A-Za-z0-9_-]/_/g')"
  echo "autopilot-${base:-project}"
}
xml_esc() {
  printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g' -e 's/"/\&quot;/g'
}
sh_q() {
  printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

# ---- 조회 (--list) ------------------------------------------------------------------------
if (( LIST )); then
  if [[ "$BACKEND" == launchd ]]; then
    found=0
    for f in "$LA_DIR"/com.agent-kit.autopilot-*.plist; do
      [[ -f "$f" ]] || continue
      found=1
      lbl="$(sed -n '/<key>Label<\/key>/{n;s/.*<string>\(.*\)<\/string>.*/\1/p;}' "$f" | head -1)"
      wd="$(sed -n '/<key>WorkingDirectory<\/key>/{n;s/.*<string>\(.*\)<\/string>.*/\1/p;}' "$f" | head -1)"
      echo "이름: ${lbl:-$(basename "$f" .plist)}  |  프로젝트: ${wd:-?}  |  파일: $f"
    done
    (( found )) || echo "(등록된 launchd 예약 없음)"
  else
    cur=""
    if [[ -n "$CRON_FILE" ]]; then
      [[ -f "$CRON_FILE" ]] && cur="$(cat "$CRON_FILE")"
    else
      cur="$(read_cron)" || exit 1
    fi
    hits="$(grep '# agent-kit:autopilot-' <<<"$cur" || true)"
    if [[ -n "$hits" ]]; then echo "$hits"; else echo "(등록된 cron 예약 없음)"; fi
  fi
  exit 0
fi

[[ -n "$PROJECT" && -d "$PROJECT" ]] || { echo "--project 경로가 필요합니다: ${PROJECT:-비어 있음}" >&2; exit 2; }
PROJECT="$(cd "$PROJECT" && pwd -P)" || exit 1
key="$(printf '%s' "$PROJECT" | node -e 'process.stdout.write(require("crypto").createHash("sha256").update(require("fs").readFileSync(0)).digest("hex").slice(0,16))')" || exit 1
legacy="$(safe_name "$PROJECT")"
NAME="$legacy-$key"
LABEL="com.agent-kit.$NAME"
PLIST="$LA_DIR/$LABEL.plist"
TAG="# agent-kit:$NAME"

# 이전 이름은 프로젝트 경로까지 일치할 때만 이 프로젝트의 예약으로 인정한다.
without_project() {
  AK_JOB_PROJECT="--project $(sh_q "$PROJECT") " awk -v tag="$TAG" -v old="# agent-kit:$legacy" '
    function ends(t) { return length($0)>=length(t) && substr($0,length($0)-length(t)+1)==t }
    !ends(tag) && !(ends(old) && index($0,ENVIRON["AK_JOB_PROJECT"]))'
}
old_plist="$LA_DIR/com.agent-kit.$legacy.plist"
if [[ "$BACKEND" == launchd && -f "$old_plist" ]] &&
   grep -Fq "<string>$(xml_esc "$PROJECT")</string>" "$old_plist"; then
  if (( REMOVE )); then
    NAME="$legacy"; PLIST="$old_plist"
  else
    echo "기존 예약을 먼저 --remove 로 해제하세요: $old_plist" >&2
    exit 2
  fi
fi

# ---- 해제 (--remove) ----------------------------------------------------------------------
if (( REMOVE )); then
  if [[ "$BACKEND" == launchd ]]; then
    if (( !DRY_RUN )) && command -v launchctl >/dev/null 2>&1; then
      launchctl bootout "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || launchctl unload "$PLIST" >/dev/null 2>&1 || true
    fi
    if (( !DRY_RUN )); then rm -f "$PLIST" || exit 1; fi
    echo "해제(launchd): $NAME"
  else
    cur=""
    if [[ -n "$CRON_FILE" ]]; then
      [[ -f "$CRON_FILE" ]] && cur="$(cat "$CRON_FILE")"
    else
      cur="$(read_cron)" || exit 1
    fi
    next="$(without_project <<<"$cur")" || exit 1
    if (( !DRY_RUN )); then
      if [[ -n "$CRON_FILE" ]]; then
        mkdir -p "$(dirname "$CRON_FILE")"
        if [[ -n "$next" ]]; then printf '%s\n' "$next" > "$CRON_FILE"; else : > "$CRON_FILE"; fi
      else
        printf '%s\n' "$next" | crontab - || exit 1
      fi
    fi
    echo "해제(cron): $NAME"
  fi
  exit 0
fi

# ---- 등록 ---------------------------------------------------------------------------------
[[ "$AT" =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]] || { echo "--at 는 HH:MM 형식(00:00~23:59)이어야 합니다: ${AT:-비어 있음}" >&2; exit 2; }
HH=$((10#${BASH_REMATCH[1]}))
MM=$((10#${BASH_REMATCH[2]}))

# --once 의 다음 실행 날짜 계산 (오늘 HH:MM 이 지났으면 내일)
ONCE_MONTH="" ; ONCE_DAY=""
if [[ "$FREQ" == once ]]; then
  read -r ONCE_MONTH ONCE_DAY < <(node -e '
    const [h,m] = process.argv.slice(1).map(Number);
    const now = new Date(), t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
    if (t <= now) t.setDate(t.getDate() + 1);
    console.log((t.getMonth() + 1) + " " + t.getDate());
  ' "$HH" "$MM")
fi

if [[ "$BACKEND" == launchd ]]; then
  cal=""
  if [[ "$FREQ" == weekdays ]]; then
    cal="  <array>"$'\n'
    for wd in 1 2 3 4 5; do
      cal+="    <dict><key>Weekday</key><integer>$wd</integer><key>Hour</key><integer>$HH</integer><key>Minute</key><integer>$MM</integer></dict>"$'\n'
    done
    cal+="  </array>"
  elif [[ "$FREQ" == once ]]; then
    cal="  <dict><key>Month</key><integer>$ONCE_MONTH</integer><key>Day</key><integer>$ONCE_DAY</integer><key>Hour</key><integer>$HH</integer><key>Minute</key><integer>$MM</integer></dict>"
  else
    cal="  <dict><key>Hour</key><integer>$HH</integer><key>Minute</key><integer>$MM</integer></dict>"
  fi

  cmd_run="bash $(sh_q "$RUNNER") --project $(sh_q "$PROJECT") --duration $(sh_q "$DURATION") --conductor $(sh_q "$CONDUCTOR")"
  if [[ "$FREQ" == once ]]; then
    cmd_run="$cmd_run; bash $(sh_q "$TASK_SH") --project $(sh_q "$PROJECT") --remove --backend launchd"
  fi

  (( DRY_RUN )) || mkdir -p "$LA_DIR" "$PROJECT/.agents/autopilot" || exit 1
  plist_body="$(cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$(xml_esc "$LABEL")</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>-lc</string>
    <string>$(xml_esc "$cmd_run")</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$(xml_esc "$PROJECT")</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>AGENT_KIT_HOME</key>
    <string>$(xml_esc "$KIT_DIR")</string>
  </dict>
  <key>StartCalendarInterval</key>
$cal
  <key>StandardOutPath</key>
  <string>$(xml_esc "$PROJECT/.agents/autopilot/launchd.log")</string>
  <key>StandardErrorPath</key>
  <string>$(xml_esc "$PROJECT/.agents/autopilot/launchd.log")</string>
</dict>
</plist>
EOF
)"
  if (( DRY_RUN )); then
    echo "$plist_body"
    exit 0
  fi
  printf '%s\n' "$plist_body" > "$PLIST"
  if command -v launchctl >/dev/null 2>&1; then
    launchctl bootout "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || launchctl unload "$PLIST" >/dev/null 2>&1 || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || launchctl load "$PLIST" >/dev/null 2>&1 || { echo "✖ launchctl 등록 실패: $PLIST" >&2; exit 1; }
  fi
  echo "등록(launchd): $LABEL — 시각 $AT ($FREQ), 기간 $DURATION, 지휘자 $CONDUCTOR"
  echo "파일: $PLIST"
  echo "주의: Mac 이 켜져 있고 로그인돼 있어야 합니다. 절전 중에는 실행되지 않거나 깨어난 뒤 실행됩니다."
else
  if [[ "$FREQ" == weekdays ]]; then spec="$MM $HH * * 1-5"
  elif [[ "$FREQ" == once ]]; then spec="$MM $HH $ONCE_DAY $ONCE_MONTH *"
  else spec="$MM $HH * * *"; fi

  cmd_line="AGENT_KIT_HOME=$(sh_q "$KIT_DIR") /usr/bin/env bash $(sh_q "$RUNNER") --project $(sh_q "$PROJECT") --duration $(sh_q "$DURATION") --conductor $(sh_q "$CONDUCTOR")"
  if [[ "$FREQ" == once ]]; then
    cmd_line="$cmd_line; AGENT_KIT_HOME=$(sh_q "$KIT_DIR") /usr/bin/env bash $(sh_q "$TASK_SH") --project $(sh_q "$PROJECT") --remove --backend cron"
  fi
  entry="$spec $cmd_line $TAG"
  if (( DRY_RUN )); then
    echo "$entry"
    exit 0
  fi
  cur=""
  if [[ -n "$CRON_FILE" ]]; then
    [[ -f "$CRON_FILE" ]] && cur="$(cat "$CRON_FILE")"
  else
    command -v crontab >/dev/null 2>&1 || { echo "crontab 명령을 찾지 못했습니다 (cron 설치 확인)." >&2; exit 1; }
    cur="$(read_cron)" || exit 1
  fi
  kept="$(without_project <<<"$cur")" || exit 1
  if [[ -n "$CRON_FILE" ]]; then
    mkdir -p "$(dirname "$CRON_FILE")"
    { [[ -n "$kept" ]] && printf '%s\n' "$kept"; printf '%s\n' "$entry"; } > "$CRON_FILE"
  else
    { [[ -n "$kept" ]] && printf '%s\n' "$kept"; printf '%s\n' "$entry"; } | crontab - || exit 1
  fi
  echo "등록(cron): $NAME — 시각 $AT ($FREQ), 기간 $DURATION, 지휘자 $CONDUCTOR"
  echo "주의: PC 가 켜져 있고 cron 데몬이 실행 중이어야 합니다. 절전 중에는 실행되지 않습니다."
fi
exit 0
