# 작업별 명령 찾기

터미널 명령은 `ak`로 시작합니다. 표의 세션 명령은 Claude Code·Antigravity·Copilot 기준입니다. Codex에서는 `/ak:` 대신 `$ak:`를 사용하세요. 예를 들어 `/ak:spec`은 `$ak:spec`으로 입력합니다.

| 하려는 일 | 명령 |
|---|---|
| 새 프로젝트 / 기존 프로젝트에 키트 적용 | `/ak:new-project <설명>` (번역·기획서·보고서용 작업 폴더도) / `/ak:adopt` |
| 새 기능, 동작 변경 | `/ak:spec <설명>` |
| 버그 수정 | `/ak:bugfix <현상, 오류 메시지>` |
| 오타·문구·설정값 같은 사소한 변경 | `/ak:quick <내용>` |
| 진행 중인 기능의 설계·요구 변경 | `/ak:design-change <id> <내용>` |
| 만들기 전에 "정말 이게 맞는지" 따져 보기 | `/ak:interview` (또는 "인터뷰해 줘") |
| 승인 | `/ak:approve <id>` |
| [실행 전 계획](workflow.md#실행-전-계획) | `/ak:status plan` · 터미널에서 `ak plan` (특정 기능은 `ak plan '003-search'`) |
| 진행 상황·다음에 칠 명령 / 중단된 작업 이어 하기 | 세션에서 `/ak:status` (또는 "다음 뭐 해?") / `/ak:resume` · 터미널에서 [`ak resume`](autopilot.md#터미널에서-이어-하기) |
| 자리를 비우는 동안 맡기기 / 돌아와서 확인 | `/ak:autopilot [기간]` / `/ak:autopilot end` |
| 자리 비움 실행 예약 (작업 스케줄러) | `/ak:autopilot schedule 01:00 6h` |
| 역할·모델 배정 보기와 바꾸기 | `/ak:team` |
| [변경에 맞는 설계 점검](workflow.md#변경에-맞는-설계-점검) | `ak design-check '003-search'`로 선택한 설계 항목의 누락 확인. `--guide`로 해당 지침만 조회 |
| [웹 UI 동작 검증](workflow.md#웹-ui-동작-검증) | `ak browser-test`로 시연 환경에서 사용자 흐름과 화면 상태, 브라우저·네트워크 오류 확인 |
| [작업 단위 구현과 재개](workflow.md#작업-단위-구현과-재개) | `ak steps '003-search'`로 승인된 계획과 완료 커밋·남은 작업 확인. `ak stats`로 키트 버전별 시간·토큰·재시도 비교 |
| [직접 구현과 병렬 작업](workflow.md#구현-방식과-병렬-작업) | `ak workflow implementation auto` · `ak workflow parallel auto` · `ak steps '003-search'` |
| [설계 반론](workflow.md#설계-반론) | `ak workflow challenge auto`로 고위험 설계에만 독립 검토를 추가합니다. |
| 개발이 아닌 일 (번역·기획서·보고서) | `/ak:task <하고 싶은 일>` · 이어 하기 `/ak:task <작업 id>` · 단계마다 `/ak:approve <작업 id>` (직접 입력) |
| [작업 유형(플레이북)](workflow.md#작업-유형플레이북) | `ak playbook list` · `ak playbook show <플레이북>` · `ak playbook check <플레이북>` · 다음 할 일 `ak playbook next <플레이북> <상태>` · 관문: `ak playbook run <플레이북> <상태> . '<작업 id>'`·`rubric`·`verdict` · 즉석 편성: `ak playbook team '<작업 id>'`(검사·요약)·`save-team '<작업 id>' '<이름>'`·`teams` |
| [전문 팩](workflow.md#전문-팩) | `ak pack list` · `ak pack enable frontend browser` · `/ak:workflow pack` |
| [진행 방식·팀·팩 추천](workflow.md#추천과-승인) | `/ak:workflow recommend` 또는 `ak recommend`로 변경 전후와 근거를 확인합니다. 승인해야 적용합니다. |
| [검토와 문서 작성 방식](workflow.md#프로젝트별-진행-방식) | `ak workflow` · `/ak:workflow` (Codex `$ak:workflow`). 프리셋은 사용자가 선택할 때만 적용합니다. |
| [설치 환경에 맞는 팀 추천](engines.md#설치-환경에-맞는-팀-추천) | `/ak:team auto` (Codex `$ak:team auto`) 또는 터미널에서 `ak team auto codex` |
| 남은 AI 사용량 / 기능별 위임 예산 | `/ak:quota` / `/ak:quota budget` |
| [예산·추천·현황·복구 지점](watching.md#예산과-작업-현황) | `ak budget` · `ak recommend` · `ak dashboard` · `ak checkpoint` |
| [스킬·프리셋 평가와 리뷰 품질](evaluation.md) | `ak eval workflow` · `ak eval skill review` · `ak eval compare full balanced`로 평가 범위 미리보기. `ak stats`로 리뷰 분류와 수정 회차 확인 |
| [프로젝트 사용량·성과 통계](watching.md#위임-통계) | `/ak:quota stats` · 터미널에서 `ak stats` (최근 7일 저장은 `ak stats --days '7' --export 'week.csv'`) |
| 품질 기준 정하기·바꾸기·예외 | `/ak:constraints` |
| 리뷰 통과 후 동작은 그대로 두고 정리 | `/ak:review simplify <id>` |
| 매뉴얼 스크린샷 / MCP 연결 | `/ak:shots` / `/ak:doctor mcp` |
| 개발자 유지보수 매뉴얼 전체 생성·갱신 | `/ak:docs dev` (Codex `$ak:docs dev`) → [사용법](workflow.md#개발자-유지보수-매뉴얼) |
| 개발자 유지보수 매뉴얼 일부만 고치기 | `/ak:docs dev <고칠 내용>` (예: `/ak:docs dev api.md 로그인 응답 예시를 지금 코드에 맞게`) |
| 닫힌 Herdr 칸 내용 다시 보기 | `/ak:status runs [기능id] [역할]` |
| AI공방에서 엔진 띄우기 | `agb claude` (키트 없이) · `agb ak claude` (키트 지휘자) · `agb` (지금 폴더 작업 공간) · 칸 화면 키 `Ctrl+]` 다음 `c` 셸 칸·`w` 작업 공간·`d` 떼기 → [사용법](remote.md#ai공방-명령) |
| [폰·다른 PC 에서 이어서 작업](remote.md) | 집 PC 터미널에서 직접 `agb serve` (Tailscale HTTPS: `agb serve --https`) · 다시 붙기 `agb attach` · 상태·끄기 `agb serve status`·`agb serve stop` · 로그인 때 자동 `agb serve autostart on` · 기기 `agb serve devices`·`agb serve revoke '<이름>'` |
| 키트 점검 (설치·엔진·권한·실제 실행) | `/ak:doctor` |
| 누락된 스킬·플러그인·승인 훅 [복구](troubleshooting.md#키트-자동-복구) | 터미널에서 `ak doctor --fix --dry-run`으로 미리 보고 `ak doctor --fix` 실행 |
| 기존 프로젝트를 새 키트로 올리기 | `/ak:upgrade-project` |
| GitHub 연동 켜기·끄기, 원격 동기화, CI 만들기·CI 없이 쓰기 | `/ak:github` / `/ak:github mode solo` / `/ak:github ci-setup` |
| GitHub 에 올리기(PR)·머지 (solo) | `/ak:push` → `/ak:merge` (사용자가 직접 입력할 때만) |
| GitHub 기능별 PR·머지 (team) | `/ak:push 003-search` → `/ak:merge 003-search` (두 명령 모두 기능 ID 필수) |
| 회고 (보통 자동) | `/ak:retro <id>` / `/ak:retro all` |

## 프로젝트 진행 설정

| 목적 | 터미널 명령 |
|---|---|
| 프리셋과 항목별 허용값 확인 | `ak workflow --help` |
| 다음 작업에만 검토 설정 적용 | `ak workflow preset balanced --once` |
| 작업에 적용된 설정 확인 | `ak workflow show '003-search'` |
| 활성 팩의 역할별 지침 읽기 | `ak pack guide documents conductor` |
| 추천 거절 기록 | `ak recommend --reject '<추천 번호>'` |
| 무인 실행에서 추천만 기록 | `ak recommend --unattended` |

지휘자는 작업을 시작할 때 `ak workflow begin '003-search'`로 대기 설정을 한 번 적용합니다. 설정만 확인할 때는 `show`를 사용하세요. [프리셋과 승인 규칙](workflow.md#프로젝트별-진행-방식)에서 적용 범위를 확인할 수 있습니다.

## 예산과 작업 현황

Claude Code·Antigravity·Copilot에서는 **/ak:status**, Codex에서는 **$ak:status**로 시작하세요. 아래 세션 명령도 Codex 에서는 `$ak:` 로 씁니다.

| 목적 | 세션에서 입력 | 터미널에서 실행 |
|---|---|---|
| 전체 현황 | `/ak:status` | `ak dashboard --watch 30` |
| 기능별 예산 확인 | `/ak:quota budget 003-search` | `ak budget 003-search --engine codex --check` |
| 구현 엔진 비교 | `/ak:workflow recommend implementer` | `ak recommend implementer --days 30` |
| 변경 목록 비교 | `/ak:resume checkpoint diff 003-search` | `ak checkpoint diff 003-search` |

아래는 가상 프로젝트의 출력 예시입니다. 대시보드는 최근 7일 성과와 30일 추천을 구분합니다.

```text
$ ak dashboard
Agent Kit <버전> · sample
003-search [4/20] · implementing · 구현
7일 · 시도 28 · 실패 2 · 성공률 92.9%

$ ak budget 003-search --engine codex
codex 86% 차단
기능별 일일 한도(UTC) 20 사용 4 재시도 1

$ ak recommend implementer
유지 · 표본 부족 또는 새 추천 없음

$ ak checkpoint list 003-search
복구 지점 003-search 2026-12-13T02:15:00.000Z impl/003-search 12abc345de implementing after implementer 0
```

[예산 설정과 복구 지점](watching.md#예산과-작업-현황)에서 제한 기준과 기록 범위를 확인하세요.
