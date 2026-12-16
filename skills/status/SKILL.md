---
name: status
description: 사용자가 "다음 뭐 해?", "무슨 스킬 써야 돼?", "리뷰 로그 보여 줘", "서브에이전트 뭐 해?" 라고 할 때 쓴다. 진행 상황·다음 명령·스킬 지도와 실행 계획(plan)·계속 보기(watch)·실행 기록(runs)을 보여 준다. 읽기만 한다.
argument-hint: "[plan [기능-id ...] [--engine 엔진] | watch | runs [기능 id] [역할] [prev N | open | sub]]"
---

# /status — 현황·다음 할 일·실행 계획·실행 기록

인자: $ARGUMENTS — 첫 낱말이 `plan` 이면 "실행 계획", `watch` 면 "계속 보기", `runs` 면 "실행 기록", 그 밖(비어 있음)은 "현황" 절을 따른다.

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. **조회만 한다** — 파일·worktree 를 만들거나 외부 엔진에 위임하거나 배정을 바꾸지 않는다 (`runs open` 이 Herdr 칸에 기록을 띄우는 것은 보기만 하는 것이라 괜찮다).

## 현황 (인자 없음)
1. `bash ~/.agent-kit/bin/state.sh` 로 저장소·기능·외부 실행·저널 상태를 한 번에 읽는다. 엔진별 사용률·기능 예산·최근 7일 위임 성과가 필요하면 `ak dashboard --json` 도 한 번 읽는다 (오류 항목은 확인하지 못한 이유를 밝히고 나머지를 보여 준다).
2. 필요하면 `specs/*/spec.md` 의 frontmatter(depends_on, parallel_safe)를 추가로 본다.
3. 표로 보여준다: id | 제목 | 상태 | worktree 유무 | 보류 사유 | 다음 행동.
4. 상태와 실제 git 상태가 어긋나거나 의존성 순환·선행 기능 대기가 있으면 보류 사유와 해결 순서를 함께 표시한다.
5. `state.sh` 에 확인하지 않은 자리 비움 보고서가 있으면 `/autopilot end` 로 확인하자고 안내한다.
6. `.agents/lessons.md` 의 "기능별 기록" 최근 5줄로 **하네스 성적표**를 한 줄 요약한다 (예: "최근 5개 기능: 리뷰 평균 1.4회, 설계 변경 2건, 교정 0건 — 개선 중"). `candidate` 교훈이 3개 이상 쌓였으면 `/retro all` 을 제안한다.
7. `bash ~/.agent-kit/bin/usage.sh` 로 남은 사용량을 한 줄씩 요약한다 (예: "사용량: Claude 5h 34%·7d 12% / Codex 5h 39%·7d 15% / agy 62% 남음"). 90% 이상인 창이 있으면 ⚠ 와 함께 `/quota` 를 제안한다. 위임 통계는 `/quota stats` 로 안내한다.
8. state.sh 의 "키트 버전" 줄을 그대로 보여 준다. 프로젝트 버전이 낡았거나 기록이 없으면 `/upgrade-project` 를 제안한다.
9. `bash ~/.agent-kit/bin/team.sh show` 로 역할 배정을 한 줄로 요약한다 (예: "배정: 테스트 codex · 구현 agy(neon-high) · 리뷰 codex · 문서 agy(carbon-low)"). 규칙 경고가 있으면 함께 보여 주고 `/team` 을 제안한다.
10. 중단된 흔적(외부 실행 중단, 병합 진행 중, 미커밋 변경이 남은 worktree)이 있으면 `/resume` 을 제안한다.
11. **다음 명령**을 1~3개, 바로 칠 수 있는 모양으로 끝에 적는다 (예: "`002` `003` 은 tests-approved 이고 병렬 안전 → `/implement 002 003`"). 사용자만 입력하는 명령(`/approve`·`/finish`·`/push`·`/merge`)은 "(직접 입력)" 을 붙인다. 진행 중인 기능이 없거나 사용자가 어떤 스킬을 써야 하는지 물으면 아래 "상황별 스킬 지도" 에서 지금 상황에 맞는 줄만 골라 보여 준다.

## 실행 계획 (`plan`)
1. `ak plan --json` 을 실행한다. 사용자가 기능 ID나 `--engine` 을 지정했으면 그대로 붙인다 (예: `ak plan '003-search' '004-list' --engine codex --json`).
2. 결과를 표와 요약으로 정리한다:
   - 기능별 현재 상태, 남은 단계와 담당 역할·엔진·모델, 승인 지점, worktree(생성/재사용/확인 필요), 보류 사유.
   - progress가 있으면 작업별 커밋과 다음 작업을 보여준다. 관련 테스트와 최종 전체 검증은 구분한다. 계획 문서는 설계 단계에서만 쓴다.
   - 생략·직접 작성은 위임에서 빼고 ask는 실행 가정임을 알린다. 일회 설정은 첫 실행 가능 작업 기준 미리보기이며 소비하지 않는다. 예상 위임 횟수 합계, 새로 만들·재사용할 worktree 수.
   - `tests-approved` 이고 보류 사유가 없는 구현 후보 묶음(병렬 후보 최대 3개씩 / 단독 실행).
3. 보류 사유(선행 기능 미완료, 의존성 순환 경로, 스펙 미커밋, 미결 설계 변경, worktree 미커밋·브랜치 불일치, 자리 비움 진행 중)가 있으면 먼저 해결할 순서를 짚어 준다.
4. 종료코드가 3(역할 배정 규칙 위반)이면 `/team` 으로 배정을 먼저 고치도록 안내한다.
5. 마지막에 바로 진행할 수 있는 다음 명령 1~2개를 제안한다 (예: `/implement 003-search 004-list`, `/approve 005-export` (직접 입력)).

## 계속 보기 (`watch`)
세션 안에서 무기한 기다리지 않는다. 터미널에서 `ak dashboard --watch '30'` 을 실행하라고 안내한다 (요청한 초 간격으로 갱신, Ctrl+C 로 끝냄). 지금 한 번 보는 것은 위 "현황" 을 따른다.

## 실행 기록 (`runs`)
외부 에이전트와 Claude 서브에이전트의 실행 기록·화면을 다시 보여 준다. 아래 "인자" 는 `runs` 뒤의 낱말이다.
```bash
R="bash $HOME/.agent-kit/bin/runs.sh"
```
- 인자 없음 → `$R list` 를 표로 보여 준다 (실행 · 시작 · 상태 · 화면 기록). 어느 것을 볼지 묻는다.
- `<id> [역할]` → `$R show <id> [역할]`. 길면 처음 20줄과 끝 40줄, 오류·경고·결과 부분을 골라 보여 주고 전체 경로를 알려 준다. 역할은 한국어로 말해도 된다 (구현=implementer, 리뷰=reviewer, 테스트=test-writer, 문서=doc-writer, 설계 검토=design-reviewer, 되읽기=spec-reader, 정리=simplifier, GitHub=github).
- `prev N` → `--prev N` (같은 기능·역할의 N번째 전 실행, 최근 3개까지 보관)
- `open` → `$R open <id> [역할]` — Herdr 옆 칸에 기록을 다시 띄운다 (q 로 닫기). 사용자가 직접 스크롤하며 보고 싶어 할 때.
- 진행 중인 실행이면 지금까지의 화면을 보여 주고, 계속 보려면 `open` 을 제안한다.
- **Claude 서브에이전트** (`sub`, "서브에이전트 뭐 해?", "구현 서브에이전트 보여 줘"):
  - 목록: `$R sub` (진행 중 · 마지막 활동 · 완료 시간)
  - 지금까지 한 일: `$R sub <id 앞 몇 글자|역할>` — 실행한 명령·수정한 파일·중간 메시지가 시간순으로 나온다. 길면 끝 40줄과 마지막 보고만 보여 준다.
  - 사용자가 직접 계속 보고 싶어 하면: 다른 창(또는 Herdr 칸)에서 `bash ~/.agent-kit/bin/runs.sh sub --follow` 를 실행하라고 안내한다. Claude Code 안에서는 `/tasks` 에서 그 서브에이전트를 골라 Enter 로도 볼 수 있다.

## 상황별 스킬 지도
| 상황 | 명령 |
|---|---|
| 빈 폴더에서 새 프로젝트 | `/new-project` (직접 입력) |
| 이미 있는 저장소에 키트 붙이기 | `/adopt` (직접 입력) |
| 원하는 게 아직 흐릿할 때 (한 질문씩 확인) | `/interview` |
| 새 기능·큰 변경 | `/spec` → 사용자가 `/approve <id>` |
| 설계 문서(아키텍처·화면설계서·ADR) · 승인한 설계 바꾸기 | `/design <id>` · `/design-change <id>` → 사용자가 `/approve <id>` |
| 버그 | `/bugfix` |
| 오타·문구·설정값 같은 사소한 수정 | `/quick` |
| 스펙 승인 뒤 테스트 만들기 | `/write-tests <id>` → 사용자가 `/approve <id>` |
| 구현 | `/implement <id>` |
| 리뷰 · 정리 · 문서 | `/review <id>` · `/review simplify <id>` · `/docs <id>` |
| 매뉴얼 전체 점검 · 개발자 매뉴얼 · 스크린샷 | `/docs all` · `/docs dev` · `/shots` |
| main 에 반영 | `/finish <id>` (직접 입력) · GitHub 은 `/push`·`/merge` (직접 입력) |
| GitHub 연동·원격 동기화·CI·PR 정리 | `/github` |
| 같은 실수 막기 (회고) | `/retro <id>` · `/retro all` |
| 자리 비울 때 · 돌아왔을 때 | `/autopilot` · `/autopilot end` |
| 끊긴 작업 이어 하기 · 복구 지점 | `/resume` · `/resume checkpoint` |
| 리뷰 로그·닫힌 칸·서브에이전트 다시 보기 | `/status runs` |
| 사용량 · 예산 · 위임 통계 | `/quota` · `/quota budget` · `/quota stats` |
| 역할별 엔진·모델 | `/team` |
| 진행 방식 · 전문 팩 · 설정 추천 | `/workflow` · `/workflow pack` · `/workflow recommend` |
| 품질 기준·예외 | `/constraints` |
| 설치·실행이 이상할 때 · MCP 연결 | `/doctor` · `/doctor mcp` |
| 프로젝트의 키트 파일 올리기 | `/upgrade-project` |

지휘자가 Codex 면 `/ak:` 대신 `$ak:` 로 적는다 (`ak claude`·`ak agy`·`ak copilot` 은 `/ak:<스킬>`).
