---
name: implement
description: 테스트가 승인된 기능들을 각자의 worktree 에서 구현한다. 여러 기능을 병렬로 맡길 수 있고, 끝나면 자동으로 리뷰까지 진행한다.
argument-hint: "<기능 id...> | ready"
---

# /implement

대상: $ARGUMENTS  (`ready` 면 `tests-approved` 상태인 기능 전부)

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. 너는 지휘자(오케스트레이터)다. 구현은 IMPLEMENTER 에게 맡긴다.

## 0. 대상 선정 (메인 체크아웃에서)
- `ak plan` 또는 `ak plan '003-search' '004-list'`로 역할 배정·선행 기능·worktree와 병렬 후보를 확인한다. 계획만 요청받았으면 여기서 결과를 보고하고 끝낸다. 실행할 때는 아래 규칙에 따라 실제 수정 범위도 대조한다.
- 각 기능의 `status` 가 `tests-approved` 인지 확인. 아니면 제외하고 이유를 알린다.
- `depends_on` 이 `done` 이 아닌 기능은 제외(또는 순서를 뒤로).
- **병렬 계획**: `parallel_safe: false` 이거나 서로 같은 모듈을 크게 바꿀 것 같은 기능은 같은 묶음에 넣지 않는다.
  동시에 3개 넘게 돌릴 때는 사용자에게 먼저 확인한다 (사용량·PC 부하).
- 계획(묶음, 순서)을 한 줄씩 알려주고 진행한다.

## 1. 기능마다 준비
```bash
REPO="$(git rev-parse --show-toplevel)"; NAME="$(basename "$REPO")"
WT="$REPO/../$NAME.worktrees/$ID"
git -C "$WT" switch -c "impl/$ID"      # tests/<id> 에서 분기 — 승인된 테스트를 포함한 상태
```
- worktree 에 개발 서버·포트가 필요하면 기능마다 다른 포트를 정해 프롬프트에 적는다.
- 첫 구현은 메인 체크아웃의 spec 상태를 `implementing` 으로 바꾸고 커밋한다. 리뷰 수정 중에는 `in-review`를 유지한다.

## 2. 구현 위임
기능마다 프롬프트 파일 `$REPO/.agents/runs/$ID-implementer.prompt.md`:
```
ROLE: implementer
작업 폴더: <WT 절대경로>  (이 폴더 밖은 수정 금지)
기능: <id>, 스펙: specs/<id>/spec.md
브랜치: impl/<id> (테스트 파일 수정 금지 — 훅이 막는다)
사용할 포트(필요시): <port>
```
- IMPLEMENTER 엔진이 `claude` 이면: 각 기능을 `implementer` 서브에이전트에게 맡기는데, **한 묶음의 기능들을 한 번에(동시에) 호출**해서 병렬로 돌린다.
- 그 외 엔진이면: `delegate.sh implementer ...` 를 기능마다 백그라운드로 실행하고 모두 끝날 때까지 기다린다. 종료코드 처리는 `~/.agent-kit/DELEGATE.md` 4절을 따른다.

## 3. 지휘자 검증 (기능마다 직접)
```bash
source <(tr -d '\r' < "$REPO/.agents/project.conf")
git -C "$WT" diff --name-only "tests/$ID...impl/$ID" -- $TEST_GLOBS   # 비어 있어야 한다
```
- 테스트 파일 변경이 있으면 즉시 중단하고 사용자에게 보고한다.
- `bash ~/.agent-kit/bin/services.sh up` 후 worktree 에서 전체 테스트·lint 를 직접 실행해 통과를 확인한다.
- **품질 바닥 검사**: `(cd "$WT" && bash ~/.agent-kit/bin/floor-guard.sh --base "tests/$ID" --head "impl/$ID")`
  - 종료코드 1(위반: 검사 끄기 주석·빈 구현·테스트 건너뛰기·비밀값) → 리뷰로 넘기지 않고, 출력 전체를 프롬프트에 넣어 IMPLEMENTER 에게 "검사를 끄지 말고 원인을 고칠 것"으로 되돌린다 (리뷰 수정과 같은 방식, 최대 2회). 결과에 `CONSTRAINT_EXCEPTION_NEEDED:` 가 있으면 사용자에게 예외로 둘지 묻는다 (자리 비움 중이면 `autopilot.sh blocked`).
  - 종료코드 10(기준 파일이 바뀜) → 진행하되 리뷰어가 보도록 두고(리뷰 프롬프트에 자동으로 붙음), 사용자에게 한 줄로 알린다.
- **프로젝트 기준**: `(cd "$WT" && bash ~/.agent-kit/bin/constraints.sh check 검증)` — CONSTRAINTS.md 의 "숫자로 강제하는 기준" 중 `언제`가 "검증"인 명령. 실패하면 출력과 함께 IMPLEMENTER 에게 되돌린다.
- 커밋되지 않은 변경이 남아 있으면 정리해 커밋한다.
- 구현자가 "테스트/스펙 문제 제기"를 했다면 리뷰로 넘기지 말고 사용자에게 먼저 판단을 받는다.
- 구현자 결과가 `DESIGN_CHANGE_NEEDED` 로 시작하면 그 기능은 멈추고 `design-change` 스킬로 처리한다 (다른 기능은 계속 진행).
- 구현자의 "설계 메모" 중 설계 문서에 반영할 만한 결정(새 컴포넌트, 데이터 구조)이 있으면, 머지 후 `/design all` 때 반영하도록 메모해 두고 사용자에게 알린다.

## 4. 리뷰로 이어가기
검증을 통과한 기능은 사람 승인 없이 바로 `review` 스킬로 진행한다 (기능마다).

## 5. 보고
기능별로: 결과(통과/중단), 커밋 수, 리뷰 판정. 다음 행동(머지 `/finish <id>`, 수정 필요 등)을 제안한다.
