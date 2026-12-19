# 자리 비움 예약 명령 (`/autopilot schedule`, 지휘자 절차)

`/autopilot schedule …` 을 받았을 때 운영체제별로 실행할 명령이다. 등록 전 점검(`preflight`)과 "사용자가 요청했을 때만 등록" 규칙은 `/autopilot` 스킬 0절에 있다.

메인 체크아웃 경로를 `<P>` 로 (`git rev-parse --show-toplevel`, Windows 는 `cygpath -w`).
- **Windows** (`uname -s` 가 `MINGW*`/`MSYS*`/`CYGWIN*`):
  - `schedule 01:00 6h daily` → `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w ~/.aigongbang/bin/autopilot-task.ps1)" -Project "<P>" -At 01:00 -Duration 6h -Daily` (`weekdays` → `-Weekdays`, `once` → `-Once`, 생략 시 매일)
  - 예약을 등록하는 지휘자가 Codex 면 `-Conductor codex`, Antigravity 면 `-Conductor agy`, Copilot 이면 `-Conductor copilot` 을 붙인다.
  - `schedule off` → `... -Project "<P>" -Remove` / `schedule list` → `... -List`
- **macOS (`launchd`) · Linux (`cron`)**:
  - `schedule 01:00 6h daily` → `bash ~/.aigongbang/bin/autopilot-task.sh --project "<P>" --at 01:00 --duration 6h --daily` (`weekdays` → `--weekdays`, `once` → `--once`, 지휘자 지정 `--conductor claude|codex|agy|copilot`)
  - `schedule off` → `bash ~/.aigongbang/bin/autopilot-task.sh --project "<P>" --remove` / `schedule list` → `bash ~/.aigongbang/bin/autopilot-task.sh --list`
예약은 프로젝트 전체 경로로 구분한다. 기존 이름의 예약이 있으면 해당 경로를 확인하고 사용자가 해제를 요청한 경우에만 `schedule off`로 해제한다.
