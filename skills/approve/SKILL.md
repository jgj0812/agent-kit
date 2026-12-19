---
name: approve
description: 사용자가 스펙·설계, 테스트, 설계 변경(CHG), 작업 유형(번역 등)의 승인 단계를 승인할 때 직접 입력하는 명령. 에이전트는 호출할 수 없다.
argument-hint: "<기능 id> [메모]"
disable-model-invocation: true
---

# /approve

사용자가 직접 승인했다: $ARGUMENTS

이 명령은 사용자만 입력할 수 있다. 입력되는 순간 프로젝트 훅이 승인 토큰을 만들었고, git 훅은 그 토큰이 있을 때만 승인 상태 변경 커밋을 허용한다.

## 0. 대상 확인
- 첫 단어가 기능 id 다. id 가 없으면 승인 대기 중인 항목(`status: draft` 이면서 승인 요청을 보낸 스펙, `tests-draft`, 결정이 비어 있는 CHG, 다음 단계가 사람 승인인 플레이북 작업)을 표로 보여주고 "`/approve <id>` 로 다시 입력해 주세요"라고 안내한 뒤 멈춘다.
- 메인 체크아웃(main 브랜치)에서 작업한다.
- id 가 `_check` 이면 승인 훅 동작 확인용이다. "승인 훅이 실행되었습니다. 이제 `/ak:approve <id>`(Codex 에서는 `$ak:approve <id>`) 로 승인할 수 있어요."라고만 답하고 끝낸다.

## 1. 무엇을 승인하는지 판단
**개발이 아닌 작업**(`spec.md` 머리말에 `playbook:` 이 있고 `dev` 가 아님, 예: `translation`)이면 아래 표 대신 이것을 따른다:
1. `ak playbook next <플레이북> <지금 상태>` 를 실행한다. 출력은 `다음 상태<TAB>종류<TAB>역할<TAB>안내` 다.
2. 종류가 `human` 이 아니면 지금은 승인할 단계가 아니다. 안내 칸을 보여 주고 멈춘다 (토큰은 24시간 남아 있다).
   - 즉석 편성(`custom`)을 `approved` 로 올릴 때는 먼저 `ak playbook team '<id>'` 를 실행한다. 문제가 있으면 승인하지 않고 출력을 보여 준 뒤 멈춘다.
3. `human` 이면 `status` 를 그 다음 상태로만 바꾸고(다른 파일은 고치지 않음) `git add specs/<id>/spec.md && git commit -m "<id>: <다음 상태>"`. 훅이 한 단계씩만 허용하고, 이 커밋부터 그 단계의 잠금(예: 번역 용어집)이 걸린다.
4. 이어서 `~/.aigongbang/reference/playbooks/<플레이북>/PLAYBOOK.md` 의 다음 절을 따른다. 승인한 단계 다음이 `done` 이면 `status: done` 커밋까지 하고 결과를 요약한다 (`done` 은 승인 단계가 아니라 토큰이 필요 없다).

개발 작업(`playbook:` 이 없거나 `dev`)은 아래 표를 따른다:
`specs/<id>/spec.md` 의 `status` 와 `specs/<id>/changes.md` 를 보고 하나를 고른다:

| 현재 상태 | 승인 대상 | 할 일 |
|---|---|---|
| `draft` (기능) | 스펙 + 설계 | `status: approved`, 이번 기능의 ADR `proposed→accepted`, 화면 문서 `draft→approved`, 변경 이력 추가. `git add specs docs/design && git commit -m "spec(<id>): approved with design"` → `write-tests` 진행 여부를 묻는다 |
| `tests-draft` | 테스트 (버그 수정이면 버그 정의 + 재현 테스트) | ① worktree(`../<저장소>.worktrees/<id>`)에 커밋 안 된 테스트 변경이 있으면(설계 변경 B등급) 먼저 그 worktree 에서 커밋 `test(<id>): update tests` ② 메인 체크아웃에서 `status: tests-approved`, 커밋 `spec(<id>): tests approved` (이 커밋이 토큰을 소비하므로 반드시 ①보다 뒤) → `implement` 진행 여부를 묻는다 |
| 결정이 빈 CHG 가 있음 | 설계 변경 요청 | `changes.md` 해당 CHG 의 "결정"에 `승인 (<날짜>, /approve)` 기록 → `design-change` 스킬 4단계부터 이어간다 |

여러 개가 해당하면(예: CHG 대기 + tests-draft) 무엇을 승인하는지 사용자에게 묻고, 답을 받은 뒤 다시 `/approve <id>` 를 입력해 달라고 한다 (토큰은 한 번 쓰면 사라진다).

## 1-1. 스펙 승인 뒤: 새 세션 권유
스펙+설계를 승인했고, 이번 스펙에 의도 확인 인터뷰를 했거나(`## 의도` 의 확인 방식이 인터뷰) 이 대화가 길었다면, 다음 단계를 묻기 전에 한 줄 안내한다:
"의도가 파일로 확정됐어요. 여기서 새 세션을 열고(`ak claude`, Codex 는 `ak codex`, agy 는 `ak agy`) `/resume` 하면 파일만 기준으로 깨끗하게 이어 갑니다 (이대로 계속해도 됩니다)."
강제하지 않는다. 사용자가 계속하겠다고 하면 그대로 `write-tests` 로 간다.

## 2. 커밋이 거부되면
pre-commit 훅이 **"의도가 파일로 확정돼야 합니다"** 로 거부하면: 성공 기준이나 되읽기 검사 기록이 비어 있는 것이다. 토큰은 아직 남아 있으니, `spec` 스킬의 2단계(의도 확인)나 3-2단계(되읽기 검사)를 마친 뒤 같은 커밋을 다시 시도한다 (24시간 안이면 `/approve` 재입력 불필요). 

pre-commit 훅이 "사용자 승인이 필요합니다"로 거부하면 승인 토큰이 없는 것이다. 원인과 안내:
- 이 프로젝트의 `.claude/settings.json` 에 승인 훅이 없거나, 설정 변경 후 Claude Code 를 다시 시작하지 않았음 → `ak claude` 로 다시 시작 후 `/approve <id>` 재입력.
- 키트 1.37.0부터 `ak claude` 플러그인 자체에 `ak:approve` 승인 훅이 포함돼 있어 예전 프로젝트에서도 동작한다. 그래도 1.24 이전에 만든 프로젝트는 설정을 최신으로 맞추기 위해 `/ak:upgrade-project` 후 `ak claude` 를 다시 시작하고 `/ak:approve <id>` 를 재입력하는 것을 권장한다.
- 마지막 `/approve` 후 24시간이 지났음 → 재입력.
- 훅을 쓸 수 없는 환경이면, 사용자가 **직접 터미널에서** 토큰을 만들 수 있다고 안내한다 (에이전트가 대신 만들지 않는다):
  ```
  mkdir .agents\approvals 2>nul & echo approved-by=user > .agents\approvals\<id>
  ```

## 3. 메모
`$ARGUMENTS` 에 id 뒤로 메모가 있으면(예: `/approve 003 AC-4는 다음 버전으로`) 해당 스펙·CHG 의 변경 이력에 함께 기록한다.
