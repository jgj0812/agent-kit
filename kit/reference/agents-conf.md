# agents.conf 설정 목록

`~/.agent-kit/agents.conf` 에는 **역할 배정만** 들어 있고, 나머지는 아래 기본값으로 동작합니다.
바꾸고 싶은 항목만 파일 끝에 `이름="값"` 한 줄로 더하세요. 재설치해도 이 파일은 그대로 남습니다.
역할·모델·엔진 켜고 끄기는 직접 고치지 말고 `/team` 으로 바꿉니다 (규칙 검사와 모델 이름 확인을 거칩니다).

`<역할>` 자리에는 `TEST_WRITER`, `IMPLEMENTER`, `REVIEWER`, `DOC_WRITER`, `DESIGN_REVIEWER`, `SPEC_READER`, `SIMPLIFIER`, `GITHUB` 가 들어갑니다.

## 역할 배정 (`/team`)

| 이름 | 값 | 설명 |
|---|---|---|
| `TEST_WRITER` `IMPLEMENTER` `REVIEWER` `DOC_WRITER` `DESIGN_REVIEWER` `SPEC_READER` | `claude` · `codex` · `agy` · `copilot` · `custom` | 역할을 맡을 엔진. 비어 있으면 `claude` |
| `SIMPLIFIER` | 위와 같음 | 정리(`/simplify`) 담당. 비우면 구현자와 같은 엔진 |
| `GITHUB` | 위와 같음 | GitHub 정리(`/push` 의 PR 초안, CI 실패 분석, PR·이슈 정리 — 읽기 전용) 담당. 비우면 Copilot 이 설치돼 있고 꺼져 있지 않으면 `copilot`, 아니면 `claude` |
| `<엔진>_MODEL_<역할>` | 모델 이름 | 예: `AGY_MODEL_DOC_WRITER="gemini-4-carbon-low"`, `CLAUDE_MODEL_IMPLEMENTER="sonnet"`(opus·sonnet·haiku·inherit). 엔진마다 따로 저장돼서 엔진을 바꿔도 남음. 없으면 엔진 기본 모델 |
| `CODEX_EFFORT_<역할>` | `minimal` · `low` · `medium` · `high` · `xhigh` | Codex 추론 강도. 없으면 검토 역할(리뷰·설계 검토)은 `medium`, 나머지는 Codex 기본 |
| `COPILOT_EFFORT_<역할>` | `none` · `minimal` · `low` · `medium` · `high` · `xhigh` · `max` | Copilot 추론 강도 (`--reasoning-effort`). 없으면 모델 기본 |
| `DISABLED_ENGINES` | 엔진 이름들 | 꺼진 엔진. `/team disable`·`enable` 이 적음 |

엔진 뜻: `claude` = Claude Code 서브에이전트 (Codex·Antigravity·Copilot 이 지휘하면 `claude -p`), `codex` = `codex exec`, `agy` = `agy -p`, `copilot` = GitHub Copilot CLI `copilot -p` (커밋은 지휘자가 함), `custom` = `CUSTOM_<역할>_CMD` 명령.
규칙: 테스트 작성자 ≠ 구현자 (Codex 끼리는 확인 후 허용), 리뷰어도 구현자와 다르게.
Codex 가 지휘할 때는 `~/.agent-kit/agents.codex.conf`, Antigravity 가 지휘할 때는 `~/.agent-kit/agents.agy.conf` 의 배정이 이 파일보다 우선합니다 (`/team conductor`).

## 리뷰 뒤 정리

| 이름 | 기본값 | 설명 |
|---|---|---|
| `SIMPLIFY_AFTER_REVIEW` | `ask` | 리뷰가 통과했고 `[정리]` 제안이 있을 때: `ask` 물어봄 (자리 비움 중이면 건너뛰고 보고) / `auto` 바로 정리 / `off` |
| `REVIEW_LENS_MAX` | `3` | 리뷰 프롬프트에 붙일 체크리스트(보안·성능·접근성·테스트 패턴) 최대 개수 |

## 사용량

| 이름 | 기본값 | 설명 |
|---|---|---|
| `BUDGET_DAILY` | `0` | 기능별 UTC 하루 외부 위임 시도 한도. 0은 무제한 |
| `BUDGET_RETRIES` | 미설정 | 위임 한 건의 자동 엔진 대체 횟수 상한. 0이면 자동 재시도 없음 |
| `BUDGET_CLAUDE` · `BUDGET_CODEX` · `BUDGET_AGY` · `BUDGET_COPILOT` | 미설정 | 사용률 1~100 정수. 지정 시 기존 경고·차단 설정에 우선하며 기준 이상인 엔진을 차단 |
| `USAGE_CHECK` | `on` | 외부 엔진에 맡기기 전에 남은 사용량 확인 |
| `STATS_ENABLED` | `on` | `off`이면 새 외부 위임 통계를 기록하지 않음. 기존 통계 조회와 서브에이전트 훅은 유지 |
| `STATS_RETENTION_DAYS` | `0` | 양의 정수로 지정하면 다음 기록 때 해당 일수보다 오래된 외부 위임 통계를 삭제. 0은 무기한 보관 |
| `USAGE_WARN_PERCENT` | `90` | 5시간·주간·월간 창 중 하나라도 이 비율(%) 이상이면 경고. `ak team auto` 는 최근 1시간 기록에서 이 기준을 넘거나 같으면 다른 후보를 우선 추천 |
| `USAGE_BLOCK` | `no` | `yes` 면 경고 기준을 넘었을 때 맡기지 않고 멈춤 (종료코드 8) |
| `COPILOT_MONTHLY_AIC` | 없음 | Copilot 월간 기본 크레딧(AIC) 한도 (예: Free `200`, Pro `1500`, Pro+ `7000`, Max `20000`). 적으면 4개 지휘자 상태줄과 `/ak:quota` 에 이번 달 CLI 로컬 합산 사용률(`%`)과 90% 경고를 표시. 비우면 누적 `AIC` 만 표시 |
| `COPILOT_USAGE_REFRESH_MIN` | `5` | 상태줄이 `~/.copilot/session-state` 로컬 사용량 캐시를 다시 집계하는 간격(분) |

## 엔진 장애 때 대체

| 이름 | 기본값 | 설명 |
|---|---|---|
| `AUTO_FALLBACK` | `autopilot` | 엔진 실행이 실패하면 다른 엔진으로 넘길지: `autopilot` 자리 비움 중에만 자동 (대화 중에는 지휘자가 물음) / `always` / `off`. 실패한 실행이 작업 폴더를 바꿨으면 어느 경우든 넘기지 않음 |
| `FALLBACK_ORDER` | `codex agy claude` | 대신 맡을 엔진을 찾는 순서. 역할별: `FALLBACK_<역할>="codex claude"` |
| `MAX_PARALLEL` | `4` | 외부 엔진 동시 실행 수. 넘으면 자리가 날 때까지 기다림 (0 = 제한 없음) |

## 엔진별 옵션

| 이름 | 기본값 | 설명 |
|---|---|---|
| `CODEX_BIN` | 자동으로 찾음 | 못 찾을 때만. fnm 을 쓰면 `(Get-Command codex).Source` 의 임시 경로 말고 `$env:FNM_DIR\aliases\default\codex.cmd` |
| `CODEX_TIMEOUT` | `20m` | 한 번 실행의 최대 시간 (넘으면 종료코드 7). 역할별: `CODEX_TIMEOUT_<역할>` |
| `CODEX_NETWORK_<역할>` | `auto` | 샌드박스 안 네트워크. `auto` 는 의존 서비스(DB 등)를 쓰는 테스트 작성·구현에서만 켬 / `on` / `off` |
| `CODEX_EXTRA_ARGS` | 없음 | `codex exec` 에 덧붙일 옵션 (역할별 모델이 있으면 그쪽이 우선) |
| `AGY_CONDUCTOR_MODE` | `accept-edits` | 대화형 `ak agy`의 시작 모드. `auto`, `plan`, `accept-edits` 지원. 명령줄 `--mode` 우선 |
| `AGY_BIN` | 자동으로 찾음 | 못 찾을 때만 `(Get-Command agy).Source` |
| `AGY_TIMEOUT` | `30m` (구현 `60m`) | agy 는 기본 시간 제한이 없어서 키트가 정함. 이 값을 적으면 모든 역할에 적용. 역할별: `AGY_TIMEOUT_<역할>` |
| `AGY_STREAM` | `auto` | node 가 있으면 도구 실행·응답을 실시간 표시 / `off` 끝날 때 결과만 |
| `AGY_REVIEWER_MODE` | 자동 | 검토 역할의 실행 모드: `plan` · `accept-edits` · `auto` |
| `AGY_EXTRA_ARGS` | 없음 | 예: `"--effort high"` |
| `COPILOT_BIN` | 자동으로 찾음 | 못 찾을 때만 `(Get-Command copilot).Source` |
| `COPILOT_TIMEOUT` | `30m` (구현 `60m`) | `copilot -p` 한 번 실행의 최대 시간. 역할별: `COPILOT_TIMEOUT_<역할>` |
| `COPILOT_STREAM` | `auto` | node 가 있으면 `--output-format json` 으로 도구 실행·응답을 실시간 표시 / `off` 글 출력(`-s`)만 |
| `COPILOT_EXTRA_ARGS` | 없음 | `copilot -p` 에 덧붙일 옵션. 키트는 `--allow-all-tools` 없이 허용 목록(파일 쓰기·읽기용 git·명령표의 빌드·테스트·lint)으로 연다. 더 허용하려면 예: `"--allow-tool=shell(make:*)"` |
| `CLAUDE_TIMEOUT` | `30m` | Codex·Antigravity·Copilot 이 지휘할 때 `claude -p` 실행 시간. 역할별: `CLAUDE_TIMEOUT_<역할>` |
| `CLAUDE_EXTRA_ARGS` | 없음 | `claude -p` 에 덧붙일 옵션 |
| `CUSTOM_<역할>_CMD` | 없음 | `custom` 엔진 명령. `{WORKDIR}` 작업 폴더, `{PROMPT_FILE}` 역할 지침까지 합친 프롬프트, `{OUT_FILE}` 결과 파일이 치환됨. 예: `CUSTOM_REVIEWER_CMD='cd "{WORKDIR}" && my-agent run --prompt-file "{PROMPT_FILE}" > "{OUT_FILE}"'` |

## 진행 화면 (Herdr · 서브에이전트)

| 이름 | 기본값 | 설명 |
|---|---|---|
| `USE_HERDR` | `auto` | Herdr 안이면 외부 엔진을 옆 칸에 띄움 / `off` 항상 백그라운드 |
| `HERDR_PLACEMENT` | `smart` | 칸 배치. `smart` 지휘자 옆 → 넘치면 `agents` 탭 2×2 / `split` 항상 옆 / `agents-tab` / `new-tab` 실행마다 새 탭 / `child` (App) 사이드바 자식 |
| `HERDR_MAX_SPLITS` | `2` | `smart` 에서 지휘자 옆에 둘 칸 수 |
| `HERDR_SPLIT_DIRECTION` | `right` | 새 칸 방향: `right` · `down` |
| `HERDR_PANE_SHELL` | `auto` | 칸의 셸: `auto`(Windows 면 powershell) · `powershell` · `posix` |
| `HERDR_KEEP_OPEN_OK` | `300` | 성공한 칸을 닫기까지 초 |
| `HERDR_KEEP_OPEN_FAIL` | `0` | 실패한 칸을 닫기까지 초 (0 = Enter 를 누를 때까지) |
| `HC_BIN` | 자동으로 찾음 | Herdr App 의 `hc` 경로 |
| `HC_PARENT` | `auto` | (App) 지휘자에 묶을지: `auto` · `yes` · `no` |
| `HC_RUN_EXTRA_ARGS` | 없음 | `hc run` 에 덧붙일 옵션 |
| `SUBAGENT_WATCH` | `kit` | Claude 서브에이전트 진행 기록: `kit` 키트 역할만 / `all` / `off` |
| `SUBAGENT_PANES` | `on` | Herdr 안이면 서브에이전트도 옆 칸에 진행 화면 표시 |

예전 설정 `HC_PLACEMENT`, `HC_KEEP_OPEN_SECONDS` 는 쓰지 않습니다 (`HERDR_PLACEMENT`, `HERDR_KEEP_OPEN_*` 로 바뀜). 파일에 남아 있으면 지워도 됩니다.

## 프로젝트별 진행 방식

`ak workflow`는 메인 체크아웃의 `.agents/project.conf`를 사용합니다. `ak team`의 역할 배정과 독립적입니다. 우선순위는 작업에 귀속된 일회 설정 → 프로젝트 → 전역 agents.conf → 기본값 순입니다.

| 항목 | 변수 | 허용값 | 기본값 |
|---|---|---|---|
| spec-review | WORKFLOW_SPEC_REVIEW | on, off, ask | on |
| design-review | WORKFLOW_DESIGN_REVIEW | on, off, ask | on |
| browser-test | WORKFLOW_BROWSER_TEST | auto, on, off | auto |
| review | WORKFLOW_REVIEW | on, off, ask | on |
| simplify | WORKFLOW_SIMPLIFY | auto, off, ask | ask |
| docs | WORKFLOW_DOCS | delegate, direct | delegate |
| github | WORKFLOW_GITHUB | delegate, direct | delegate |

`browser-test`는 웹 UI 변경 감지(auto), 명시적 검증 요청(on), 추가 검증 생략(off)을 선택합니다. 필수 E2E와 품질 검사는 유지합니다. `.agents/project.conf`에서 시연 앱·데이터·서비스가 격리된 경우에만 `SHOT_DEMO=yes`를 설정합니다(기본 no, 앱별 `SHOT_<앱>_DEMO`). [검증 절차](frontend.md)를 참고하세요.

전역 정리 설정은 기존 `SIMPLIFY_AFTER_REVIEW`도 읽습니다. `ak workflow preset full`은 기본값을 명시하고 `ak workflow reset`은 프로젝트의 진행 설정과 대기 중인 일회 설정을 지웁니다. 이미 작업에 지정한 값은 재개를 위해 유지합니다.
`ak workflow review on --once` 등은 로컬 `.agents/runs/workflow/state.json`에 대기합니다. 지휘자가 `ak workflow begin '003-search'`로 귀속한 뒤 `ak workflow show '003-search'`로 읽습니다. 작업마다 고유 ID를 쓰세요. 같은 ID는 재개로 취급합니다.

### 작업 단위 구현과 통계

구현 계획은 별도 설정 없이 기능별로 사용합니다. `ak steps '003-search'`는 기록만 읽습니다. `STATS_ENABLED`가 켜져 있으면 외부 위임 기록에 키트 버전도 저장합니다. `ak stats --json`의 `versions`에는 버전별 소요 시간·보고된 토큰·자동 재시도 합계가 있습니다. 이전 기록은 `미기록`으로 묶습니다.

### 설계 점검 범위

`WORKFLOW_DESIGN_REVIEW`는 독립 검토 호출만 제어합니다. `off`에서도 작성자가 필요한 항목을 확인합니다. 전역 설정 추가 없이 스펙의 `## 설계 반영` 아래에 `- 설계 점검: api, migration`처럼 필요한 값만 지정합니다. 허용값은 decision, api, migration, library, operations입니다. 해당 사항이 없으면 줄을 생략하거나 `없음`을 씁니다. `ak design-check '003-search' --guide`는 선택된 지침만 보여주며 파일이나 승인 상태를 변경하지 않습니다.

## 평가와 리뷰 통계

`ak eval`은 agents.conf와 프로젝트 설정을 바꾸지 않습니다. `--run --model 이름`을 함께 지정해야 실제 Codex 호출이 발생합니다. `ak stats`의 리뷰 분류는 각 작업의 review.md에서 읽습니다. 별도 모델 호출은 없습니다.

ak workflow implementation auto|direct|delegate [--once]. 팀 구성 때 AK_NEW_SOLO에 지휘 엔진을 기록한다. 신규 단독은 auto, 기존·혼합은 delegate가 기본이다. 프로젝트 지정값을 우선하며 프리셋 변경에도 보존한다. auto는 단독의 단일 기능·버그만 직접 구현하고 direct는 단독에서 순차 실행한다. quick은 그대로다.

ak workflow parallel off|auto [--once]. 기본 off. 계획 승인 전 독립 작업에만 "- 병렬: 계약 확정, 테스트 독립, 환경 격리" 한 줄과 쉼표로 나눈 정확한 파일 경로를 적는다. direct는 항상 순차, auto·delegate는 parallel auto일 때만 작업 병렬 위임이 가능하다. 선행 통합·파일 분리·공유 계약·포트와 데이터 격리·독립 테스트를 재확인하고 모호하면 동일 구현자가 순차 처리한다.
구현 2단계에서 delegate로 결정되면 ak steps '<id>' parallel start로 순서상 최대 세 작업 폴더를 만들고 각각 출력된 impl 브랜치와 폴더만 사용하도록 지정한다. 기능 간 동시 실행까지 합쳐 기존 한도를 지킨다. 작업별 관련 테스트와 AK-Step·AK-Test를 담은 커밋 하나를 확인하고 ak steps '<id>' parallel ready T1로 기록한다. 실패하면 fail T1, 남은 변경 확인 후 해당 작업만 retry T1. 재개 시 ak steps '<id>'로 중복 호출을 피한다. 통과한 순서가 아닌 계획 순으로 integrate T1을 실행한다. 범위 이탈·충돌·기록 불일치는 보류한다. 다음 묶음도 조건을 확인하고 전체 통합 후 기능 단위 검증과 리뷰만 진행한다.

ak workflow challenge off|auto|on [--once]. 기본 off에서도 첫 검토에서 가정·실패 조건·대안·호환성·복구 가능성을 확인한다. 인증·권한, 데이터 이관, 기존 API 호환성, 핵심 아키텍처, 복구가 어려운 변경, 공통 계약 변경은 고위험이다. auto는 고위험만, on은 모든 설계에 독립 반론을 더한다. design-review off 또는 ask 거절이면 두 호출 모두 생략한다.

ak pack list·status·info documents로 확인하고 enable frontend browser 또는 disable documents로 선택한다. all은 전체, reset은 초기화다. 메인 .agents/project.conf의 AK_PACKS="frontend,browser"를 모든 worktree에서 공유하며 기본은 비어 있다. 외부 팩 설치와 자동 업데이트는 지원하지 않는다.
