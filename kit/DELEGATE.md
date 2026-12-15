# 다른 에이전트에게 일 맡기기 — 지휘자용 세부 절차

`WORKFLOW.md` "다른 에이전트에게 일 맡기기" 절의 세부다. 테스트 작성·구현·리뷰·문서·설계 검토·되읽기 검사·정리·GitHub 자료 정리를 맡길 때 읽는다.

## 1. 누가 맡는지
- 확인: `bash ~/.agent-kit/bin/team.sh get <role>` → `엔진<TAB>모델`. 배정 바꾸기는 `/team` 스킬로만 한다 (파일 직접 수정 금지).
- **엔진이 `claude`**: Claude Code 가 지휘자면 같은 이름의 서브에이전트를 쓴다 (`delegate.sh` 는 종료코드 3). 모델이 `opus`·`sonnet`·`haiku` 면 model 로 넘기고, `inherit`·빈 값이면 넘기지 않는다. Codex·Antigravity 가 지휘자면 `delegate.sh` 가 `claude -p` 를 외부 엔진으로 실행한다.
- **Claude 서브에이전트가 여러 역할을 맡을 때** (Claude 만 남은 경우 등): 테스트 작성·구현·리뷰는 **각각 새 서브에이전트 호출**로 한다 — 앞 역할의 대화를 이어 쓰지 않는다. 다른 회사 모델의 교차 검증이 없으므로 리뷰 결과를 보고할 때 그 점을 한 줄 덧붙인다.
- **Codex·Antigravity·Copilot 단독 구성**에서도 테스트·구현·리뷰는 각각 별도 위임으로 실행하고 리뷰 결과에 교차 검증의 한계를 알린다.
- **엔진이 `copilot`** (GitHub Copilot CLI): `delegate.sh` 가 `copilot -p` 로 실행한다. **Copilot 작업자는 커밋하지 않는다** (키트가 막음) — 구현·정리가 끝나면 지휘자가 테스트를 돌려 확인하고 `feat(<id>): …`·`refactor(<id>): …` 로 커밋한다. 셸 명령은 프로젝트 `AGENTS.md` 명령표의 빌드·테스트·lint 명령과 읽기용 git 만 허용되니, 명령표가 비어 있으면 테스트를 못 돌린다.
- **그 외 (`codex`, `agy`, `copilot`, `custom`)**:
  ```
  bash ~/.agent-kit/bin/delegate.sh <role> <작업폴더> <프롬프트파일> <결과파일>
  ```
  프롬프트 파일 첫 줄은 반드시 `ROLE: <role>`. 역할 지침(`roles/<role>.md`)은 스크립트가 붙이므로 넣지 않는다.
- **이번 한 번만 다른 모델**: 사용자가 스킬 인자에 `--model <이름>` 을 붙이면 (예: `/implement 003 --model neon xhigh`) `team.sh resolve <role> <이름>` 으로 실제 이름을 얻어 `AK_MODEL=<실제이름> bash ~/.agent-kit/bin/delegate.sh ...` 로 실행한다 (claude 엔진이면 서브에이전트 model 로). 설정 파일은 바꾸지 않고, 어떤 모델로 돌았는지 보고에 적는다.

## 2. 진행 상황 알리기
- **Herdr 안** (`HERDR_ENV=1` 또는 `HC_TERMINAL_ID`): `delegate.sh` 가 외부 에이전트를 Herdr 칸에 띄운다 (stderr 에 "Herdr 패널 ..." 또는 "Herdr App 터미널 '...'"). 어디서 볼 수 있는지(옆 칸 / 사이드바 Agents 의 지휘자 아래 그 이름) 한 번 알리고, 2분 간격 보고는 하지 않는다. 5분 넘게 끝나지 않을 때만 한 줄 보고.
- **Herdr 밖**: Bash 도구의 백그라운드 실행으로 `delegate.sh` 를 띄우고, 끝날 때까지 약 2분마다 `bash ~/.agent-kit/bin/progress.sh` 를 실행해 **한 줄로** 알린다 (예: "Codex 설계 검토 중 · 4분 경과 · 명령 6개 실행 · 최근: 화면 목록과 AC 대조"). 처음 한 번은 다른 창에서 `Get-Content .agents\runs\<파일>.out.md.log -Wait` 로 실시간 기록을 볼 수 있다고 안내한다.
- **Claude 서브에이전트**: `ak claude` 세션에서는 키트 플러그인의 훅(`subagent-hook.js`)이 키트 프로젝트의 시작·끝을 기록하고, Herdr 안이면 옆 칸에 진행 화면이 뜬다. 이 세션에서 처음 서브에이전트에 맡길 때 한 번만 알린다: "진행은 상태줄 🧩, Herdr 옆 칸, 다른 창에서 `bash ~/.agent-kit/bin/runs.sh sub --follow`, 또는 Claude Code 의 `/tasks` 에서 Enter 로 볼 수 있어요."
- **멈춘 것 같을 때**: 5분 넘게 새 활동이 없으면 (progress.sh 의 마지막 활동 시각, 상태줄 ⚠, `subwatch.js list` 의 "멈췄을 수 있음") 사용자에게 알리고 계속 기다릴지 중단할지 묻는다.

## 3. 맡기기 전 준비
- **의존 서비스**: 프로젝트에 `SERVICES_UP` 이 있으면 `delegate.sh` 가 테스트 작성·구현 전에 서비스를 띄우고 접속 정보를 프롬프트에 붙인다 (Codex 는 그 실행에만 네트워크를 켬). 지휘자가 직접 테스트를 돌릴 때(Red 확인, 구현 검증)도 먼저 `bash ~/.agent-kit/bin/services.sh up`.
- **MCP**: 외부 에이전트가 MCP 를 새로 연결하거나 설정 파일을 바꾸는 일은 없다. 프로젝트 전용 MCP 는 `/mcp-setup project` 로만 추가한다.

## 4. 종료코드
| 코드 | 뜻 | 할 일 |
|---|---|---|
| `0` | 성공 | `<결과파일>` 을 읽는다. stderr 에 "사용량 경고"가 있으면 한 줄로 알린다 |
| `1` | 실패 | stderr 에 `ℹ ... 대신 맡을 수 있는 엔진: <엔진>` 이 있으면 엔진 자체가 안 되는 것(장애·로그인 만료·설치 안 됨). 한 번 재시도하고, 또 실패하면 묻는다: 이번만 그 엔진으로(`AK_ENGINE=<엔진> bash ~/.agent-kit/bin/delegate.sh ...`, `claude` 면 서브에이전트) / 당분간 끄기(`team.sh disable <엔진>`, 역할이 규칙대로 재배정) / 원인 확인(`/doctor`). `작업 폴더에 변경이 남아 있어` 가 보이면 변경부터 확인한다 |
| `3` | Claude 가 맡음 | 같은 이름의 서브에이전트로 처리. stderr 에 `ℹ ... → claude` 가 있으면 원래 엔진 대신 맡은 것 (자리 비움 중 자동 대체, 또는 꺼진 엔진) |
| `4` | 끝났지만 거부된 동작이 있을 수 있음 | `<결과파일>.err` 확인. 테스트 실행·git 명령이 거부됐다면 결과를 그대로 믿지 말고 지휘자가 직접 확인하고 알린다. stderr 에 `approval tokens … invalidated` 가 있으면 copilot 실행 중에 승인 토큰이 생겨 무효로 돌린 것 — 사용자에게 알리고(그사이 직접 `/approve` 했다면 다시 입력), 작업 폴더 변경을 의심하고 확인한다 |
| `5` | 리뷰어가 작업 폴더를 수정함 | `git -C <작업폴더> stash -u` 로 치우고, 리뷰 결과를 무효로 보고 알린다 |
| `6` | 문서 작성자가 모드별 범위(dev 는 `docs/maintenance/`, 그 외는 `docs/manual/`·`CHANGELOG.md`) 밖을 수정함 | 그 파일만 `git -C <작업폴더> checkout -- <파일>` (새 파일은 삭제)로 되돌리고, 문서 결과는 검토 후 사용 |
| `7` | 시간 초과 | `<결과파일>.log` 로 어디까지 했는지 알리고, 다시 시도 / 다른 엔진 / 건너뛰기를 묻는다 |
| `8` | 사용량 기준 초과로 맡기지 않음 (자리 비움 중이면 다른 엔진으로 먼저 넘어가고, 그래도 안 될 때만) | 남은 사용량과 초기화 시각을 알리고, 기다릴지 / 이 역할만 다른 엔진으로 바꿀지(`/team` 방식으로 `team.sh set`) 묻는다 |
| `11` | 기능별 일일 위임 예산 소진 | 다른 엔진으로 넘기지 않고 중단한다. `ak budget <id>`로 확인하고 UTC 자정 이후 재개한다. |
| `9` | 의존 서비스(`.agents/project.conf` 의 `SERVICES_*`)를 띄우지 못함 | 출력의 원인(대개 Docker Desktop 꺼짐)을 알리고, 고친 뒤 다시 실행 |

- 결과 맨 위에 `SERVICE_UNAVAILABLE:` 이 있으면 외부 에이전트가 서비스에 접속하지 못한 것이다 — 결과를 받아들이지 말고 `bash ~/.agent-kit/bin/services.sh check` 로 확인한 뒤 다시 맡긴다.
- 대체가 일어났는지는 `<결과파일>.engine`(실제로 맡은 엔진)으로 확인하고, 보고할 때 "agy 대신 codex 가 구현" 처럼 한 줄 알린다.

## 민감정보 최소화
프롬프트·로그·결과는 필요한 부분만 쓴다. 실명·연락처는 시연 값으로 바꾸고 인증 헤더·쿠키·접속 문자열은 제거한다. 보고서와 PR을 저장하거나 전달하기 전에 원문과 캡처를 확인한다. 위임 중에는 임시 파일에 원문이 남을 수 있다. `ak evidence check`로 표준 입력을 검사하고 비식별 처리한 내용만 전달한다. 기존 gitleaks --redact와 품질 검사를 유지한다.
