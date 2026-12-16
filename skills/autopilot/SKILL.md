---
name: autopilot
description: 사용자가 "자리 비울게", "자는 동안 진행해 줘", "회의 동안 돌려 놔", "아침 7시까지 해 둬" 라고 할 때 쓴다. 자리를 비운 동안(잠, 외출, 회의) 테스트까지 승인된 기능을 사람 없이 진행한다 — 구현, 테스트 통과까지 반복, 교차 리뷰, 리뷰 지적 수정, 문서. 승인·머지·push 는 하지 않고, 사람이 정해야 할 일이 생기면 그 기능만 멈추고 다음 기능으로 간다. 돌아오면 /endpilot. "/autopilot schedule ..." 은 작업 스케줄러 예약을 관리한다.
argument-hint: "[기간: 90m | 6h | until 07:30] [기능 id...] | schedule <HH:MM> [기간] [daily|weekdays|once] | schedule off | schedule list"
---

# /autopilot — 자리 비움 실행

인자: $ARGUMENTS

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따르고, 아래 **부재 규칙**이 그 위에 덧붙는다.
```bash
A="bash $HOME/.agent-kit/bin/autopilot.sh"
```

## 0. `schedule` 이면 (예약 관리) — 여기서 끝
메인 체크아웃 경로를 `<P>` 로 (`git rev-parse --show-toplevel`, Windows 는 `cygpath -w`).
- **Windows** (`uname -s` 가 `MINGW*`/`MSYS*`/`CYGWIN*`):
  - `schedule 01:00 6h daily` → `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w ~/.agent-kit/bin/autopilot-task.ps1)" -Project "<P>" -At 01:00 -Duration 6h -Daily` (`weekdays` → `-Weekdays`, `once` → `-Once`, 생략 시 매일)
  - 예약을 등록하는 지휘자가 Codex 면 `-Conductor codex`, Antigravity 면 `-Conductor agy`, Copilot 이면 `-Conductor copilot` 을 붙인다.
  - `schedule off` → `... -Project "<P>" -Remove` / `schedule list` → `... -List`
- **macOS (`launchd`) · Linux (`cron`)**:
  - `schedule 01:00 6h daily` → `bash ~/.agent-kit/bin/autopilot-task.sh --project "<P>" --at 01:00 --duration 6h --daily` (`weekdays` → `--weekdays`, `once` → `--once`, 지휘자 지정 `--conductor claude|codex|agy|copilot`)
  - `schedule off` → `bash ~/.agent-kit/bin/autopilot-task.sh --project "<P>" --remove` / `schedule list` → `bash ~/.agent-kit/bin/autopilot-task.sh --list`
예약은 프로젝트 전체 경로로 구분한다. 기존 이름의 예약이 있으면 해당 경로를 확인하고 사용자가 해제를 요청한 경우에만 `schedule off`로 해제한다.

등록 전에 `$A preflight` 를 실행해 보여 주고, 경고가 있으면 먼저 고칠지 묻는다 (예약 실행 중에는 권한을 물을 수 없다). 등록 결과와 주의(PC 가 꺼져 있으면 안 됨, 로그인 상태 필요, Windows 절전 해제 타이머)를 전한다. **예약 등록은 사용자가 이 명령으로 요청했을 때만** 한다.

## 1. 시작
1. 메인 체크아웃(main 브랜치)인지 확인한다.
2. `$A start <기간> [--scheduled] [id...]` — 기간이 없으면 8h. `AK_CONDUCTOR` 가 설정된 `ak` 세션이면 지휘자를 자동 판별하며, 필요하면 `--conductor <claude|codex|agy|copilot>` 을 직접 지정할 수 있다(`preflight` 도 같음). 이미 진행 중이면 이어 간다 (`--resume` 인자도 같은 뜻).
3. `$A preflight` — 경고가 있으면:
   - 사용자가 아직 앞에 있으면(직접 시작, 예약 아님): 경고를 보여 주고 고칠지 묻는다. 고치거나 "그냥 진행" 이라고 하면 진행. **이 질문이 사용자에게 묻는 마지막 질문이다.**
   - 예약 실행이면: 보고서에 남았으니 그대로 진행한다. 거부되는 명령은 그때 그 기능을 멈춤 처리한다.
3-1. `ak github sync` (연동이 꺼져 있으면 아무것도 안 함) — `~/.agent-kit/GITHUB.md` 4절대로: 갈라짐·설계 확인 `REVISE` 가 나와도 멈추지 않고 저널에 남긴 채 진행한다 (`--ack` 하지 않음). 대기열의 기능 브랜치는 건드리지 않는다.
4. `$A queue` 로 대기열을 본다. 비어 있으면 `$A finish "할 일 없음 (tests-approved 이후 단계의 기능이 없음)"` 하고 끝낸다.
5. 사용자가 앞에 있으면 한 번에 보여 준다: 대기열, 마감 시각, "이제 자리를 비우셔도 됩니다. 돌아오면 `/endpilot` 을 입력하세요." 그 뒤로는 묻지 않는다.

## 2. 기능마다 반복 (대기열 순서대로)
각 단계를 시작하기 전에 `$A check` — 0 이 아니면 지금 단계를 마무리하고 4번으로.
외부 엔진에 맡기기 직전에 `$A wait-quota <claude|codex|agy|copilot>` — 1 이면 그 엔진이 필요한 기능은 `$A note <id> 건너뜀 "<엔진> 한도"` 하고 다음 기능으로.
복수 작업은 `ak steps '<id>'`로 남은 순서와 기준을 확인한다. 계획·테스트 충돌, 반복 실패의 새로운 근거 부족은 해당 기능만 blocked로 남긴다.

남은 시간(`$A time-left`)이 20분 미만이면 새 단계를 시작하지 않는다.

| 지금 상태 | 할 일 |
|---|---|
| `tests-approved` / `implementing` | `implement` 스킬 2~4단계 (4단계의 review 진입은 한 번만, ask는 실행, off는 사유 보고, 정리 ask는 생략 후 보고) |
| `in-review` | `review` 스킬 |
| `review-passed` / `review-skipped` | `docs` 스킬 (끝나면 `documented`). 스크린샷은 이미 설정된 프로젝트에서만 찍는다 — Playwright 설치·`SHOT_*` 변경은 하지 않고 보고서에 남긴다. 시연 데이터(`SHOT_SEED`)가 없으면 찍지 않는다 |

- 단계가 끝날 때마다 `$A note <id> 진행 "<무엇을 했나, 결과>"`.
- 기능이 `documented` 가 되면 `$A note <id> 완료 "리뷰 <판정>, 라운드 N, 커밋 N개 — /finish 대기"` 하고 다음 기능. **`/finish`(머지)는 하지 않는다.**
- 여러 기능을 병렬로 돌릴 수 있으면 평소처럼 병렬로 한다 (`implement` 스킬의 묶음 규칙).

## 3. 부재 규칙 — 사람에게 묻는 대신
스킬 지침에 "사용자에게 묻는다/판단을 요청한다/보고한다" 가 나오면 **묻지 않고** 그 기능을 멈춘다:
```bash
$A blocked <id> "<사람이 답해야 할 질문 한두 문장 + 선택지와 각 선택의 결과>"
```
그리고 다음 기능으로 간다. 대표 경우:
- 구현자의 `DESIGN_CHANGE_NEEDED`, 테스트/스펙 문제 제기, 리뷰어가 스펙 자체의 문제를 지적함, 설계 이탈
- 리뷰 `CHANGES_REQUIRED` 가 최대 회차(2회)를 넘음
- 지휘자 검증에서 테스트 파일이 바뀐 것을 발견함 (즉시 멈춤)
- 권한 거부(종료코드 4), 같은 단계 실패 2회 (재시도 1회 후)
- 의도가 불분명해 진행하려면 추측해야 함

**엔진이 안 될 때**: 외부 엔진 실행이 실패(장애·로그인 만료·사용량 기준 초과)하면 `delegate.sh` 가 규칙(테스트 작성자 ≠ 구현자, 리뷰어 ≠ 구현자)을 지키는 다음 엔진으로 스스로 넘기고 보고서에 `대체` 줄을 남긴다. 종료코드 3 이 오면 Claude 서브에이전트로 그 역할을 하되, 앞 역할과 다른 새 서브에이전트로 한다. 규칙을 지키며 넘길 엔진이 없거나 실패한 실행이 작업 폴더를 바꿨으면 그 기능만 멈춘다. 배정 자체를 바꾸는 일(`team.sh disable`·`set`·프리셋)은 하지 않는다 — 돌아온 사용자가 정한다.

**절대 하지 않는 것**: AskUserQuestion, 승인(`/approve`)·승인 토큰 만들기, 테스트 파일 수정, 스펙·설계 문서의 결정 변경, `/finish`·main 머지·push, 대기열 밖 기능 시작, 실패를 숨기려는 우회(검사 끄기, 훅 우회, `--no-verify`). 막히면 멈추는 것이 이 모드의 정상 동작이다.

## 4. 끝내기
대기열이 비었거나, `check` 가 멈춤/마감을 알리거나, Claude 자신의 한도가 거의 찼다고 판단되면:
1. 진행 중인 외부 실행이 있으면 끝날 때까지 기다린다 (마감이 지났으면 최대 15분, 그 뒤엔 `progress.sh` 로 상태만 기록).
2. `$A finish "<이유>"` — 보고서에 남은 질문, 종료 시 사용량, 기능 상태가 붙는다.
3. 보고서 경로와 한 줄 요약(완료 N, 멈춤 N)을 마지막 메시지로 남긴다.

기능 예산 소진(종료코드 11)이면 재시도하지 않고 중단한다.

## 웹 UI

웹 UI는 `~/.agent-kit/reference/frontend.md`의 검증을 적용한다. 환경이 없으면 임의 설치 없이 미검증 사유를 보고한다. 필수 검사 실패는 기존 중단 규칙을 따른다.

승인된 구현 작업만 implement 절차로 진행한다. ak steps에서 진행·실패가 남은 병렬 작업은 자동으로 다시 시작하지 않는다. 회고 추천은 ak recommend --unattended로 기록하고 적용하지 않는다.
