---
name: implement
description: 사용자가 "구현해 줘", "003 진행해", "둘 다 같이 구현해" 라고 할 때 쓴다. 테스트가 승인된 기능을 각자의 worktree 에서 구현하고(병렬 가능) 이어서 리뷰한다.
argument-hint: "<기능 id...> | ready"
---

# /implement

대상: $ARGUMENTS  (`ready` 면 `tests-approved` 상태인 기능 전부)

전역 규칙 `~/.aigongbang/WORKFLOW.md` 를 따른다. 너는 지휘자(오케스트레이터)다. 직접 구현도 IMPLEMENTER 지침을 따른다.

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

## 2. 구현 주체 확인
상태 커밋 뒤 메인 체크아웃에서 `ak workflow run '<id>' start single` 을 실행한다 (여러 기능을 함께 요청했으면 `single` 대신 `multiple`). 실패하면 보류한다.
- 구현 주체가 `direct` 면 아래 위임 호출을 생략하고, `~/.aigongbang/roles/implementer.md` 와 같은 제약·커밋 절차로 그 기능의 worktree 에서만 직접 차례로 구현한다. `delegate` 면 아래 절차로 맡긴다.
- 재개할 때도 `start` 로 기존 주체와 보호 파일을 다시 확인한다.
- 기록: 전체 테스트가 실패하면 `ak workflow run '<id>' fail`, 수정 직전에 `ak workflow run '<id>' fix`, 전체 검증이 성공하면 `ak workflow run '<id>' pass`. `pass` 뒤에는 그 구현의 총 토큰 수가 확인될 때만 숫자를 붙인다.
- 설계 변경은 기존 승인 절차를 거친다.

### 위임하는 경우
- `parallel` 이 `auto` 이고 승인된 계획의 다음 작업들이 독립 실행 조건을 모두 만족하면 **일반 기능 위임 대신** `~/.aigongbang/reference/incremental.md` 에 따라 작업별로 맡긴다. 시작 전에 같은 기능의 다른 위임과 실행 한도를 확인한다. 작업 상태는 `ak steps '<id>'` 로 복원한다. 상태·승인·범위·통합 충돌 시 보류한다. 다음 작업이 독립적이지 않으면 기존 구현자가 순서대로 진행한다.
- 병렬 통합 후에도 아래 3~4단계를 기능별로 진행한다. 작업마다 리뷰어를 호출하지 않는다.

DELEGATE.md 3절대로 역할에 필요한 경로·기준 커밋·제약·관련 테스트 명령과 직전 결과만 선별한다. 구현 계획이 있으면 `~/.aigongbang/reference/incremental.md`를 읽고 `ak steps '<id>'`로 확인한다. 승인된 스펙·테스트와 충돌하거나 근거가 불명확하면 보류한다. 아래 병렬 조건이 충족되지 않으면 한 기능 안에서는 같은 구현자가 남은 작업을 차례로 맡는다.
기능마다 프롬프트 파일 `$REPO/.agents/runs/$ID-implementer.prompt.md`:
```
ROLE: implementer
작업 폴더: <WT 절대경로>  (이 폴더 밖은 수정 금지)
기능: <id>, 스펙: specs/<id>/spec.md
브랜치: impl/<id> (테스트 파일 수정 금지 — 훅이 막는다)
설계 점검(해당할 때만): <승인된 계약·이관·운영 조건, 실제 버전 근거와 관련 설계 절>
기준: <작업 HEAD, tests/<id> 해시, 관련 파일·설계 절·제약과 명령, 직전 결과>
구현 계획(있을 때만): <경로, 남은 작업, 각 작업의 수용 기준·관련 테스트·커밋 규칙>
사용할 포트(필요시): <port>
```
- IMPLEMENTER 엔진이 `claude` 이면: 각 기능을 `implementer` 서브에이전트에게 맡기는데, **한 묶음의 기능들을 한 번에(동시에) 호출**해서 병렬로 돌린다.
- 그 외 엔진이면: `delegate.sh implementer ...` 를 기능마다 백그라운드로 실행하고 모두 끝날 때까지 기다린다. 종료코드 처리는 `~/.aigongbang/DELEGATE.md` 4절을 따른다.

## 3. 지휘자 검증 (기능마다 직접)
- 실패·수정 재시도는 `~/.aigongbang/reference/debugging.md`를 따른다. 이전 가설과 변경 내용을 대조하고 재개해도 기존 횟수를 초기화하지 않는다.
- 커밋 금지 엔진의 작업은 incremental.md의 분리·검증 절차에 따라 지휘자가 커밋한다. 복수 작업이면 `ak steps '<id>' --check`를 실행해 누락·충돌 시 중단한다. 관련 테스트 기록만으로 전체 검증을 통과시키지 않는다.
```bash
source <(tr -d '\r' < "$REPO/.agents/project.conf")
git -C "$WT" diff --name-only "tests/$ID...impl/$ID" -- $TEST_GLOBS   # 비어 있어야 한다
```
- 테스트 파일 변경이 있으면 즉시 중단하고 사용자에게 보고한다.
- `bash ~/.aigongbang/bin/services.sh up` 후 worktree 에서 전체 테스트·lint 를 직접 실행해 통과를 확인한다.
- **품질 바닥 검사**: `(cd "$WT" && bash ~/.aigongbang/bin/floor-guard.sh --base "tests/$ID" --head "impl/$ID")`
  - 종료코드 1(위반: 검사 끄기 주석·빈 구현·테스트 건너뛰기·비밀값) → 리뷰로 넘기지 않고, 민감정보를 제거한 오류 근거를 프롬프트에 넣어 IMPLEMENTER 에게 "검사를 끄지 말고 원인을 고칠 것"으로 되돌린다 (리뷰 수정과 같은 방식, 최대 2회). 결과에 `CONSTRAINT_EXCEPTION_NEEDED:` 가 있으면 사용자에게 예외로 둘지 묻는다 (자리 비움 중이면 `autopilot.sh blocked`).
  - 종료코드 10(기준 파일이 바뀜) → 진행하되 리뷰어가 보도록 두고(리뷰 프롬프트에 자동으로 붙음), 사용자에게 한 줄로 알린다.
- **선택한 설계 조건**은 실제 구현·검증 결과와 대조한다. 변경 전 호출 방식과 실패 경계, 기존 데이터와 복구, 오류 기록의 비식별 처리와 상태 확인 등 해당 항목만 검증한다. 버전 의존 동작은 잠금 파일·설치본·해당 버전 공식 문서 근거를 확인한다. 근거가 부족하면 미확인으로 보고하고 핵심 계약이 불명확하면 진행을 보류한다. 실제 운영 데이터 변경·배포는 하지 않는다.
- **프로젝트 기준**: `(cd "$WT" && bash ~/.aigongbang/bin/constraints.sh check 검증)` — CONSTRAINTS.md 의 "숫자로 강제하는 기준" 중 `언제`가 "검증"인 명령. 실패하면 출력과 함께 IMPLEMENTER 에게 되돌린다.
- 커밋되지 않은 변경이 남아 있으면 정리해 커밋한다.
- 구현자가 "테스트/스펙 문제 제기"를 했다면 리뷰로 넘기지 말고 사용자에게 먼저 판단을 받는다.
- 구현자 결과가 `DESIGN_CHANGE_NEEDED` 로 시작하면 그 기능은 멈추고 `design-change` 스킬로 처리한다 (다른 기능은 계속 진행).
- 구현자의 "설계 메모" 중 설계 문서에 반영할 만한 결정(새 컴포넌트, 데이터 구조)이 있으면, 머지 후 `/design all` 때 반영하도록 메모해 두고 사용자에게 알린다.

## 4. 리뷰로 이어가기
웹 UI 변경이면 `~/.aigongbang/reference/frontend.md`에 따라 구현 worktree에서 `ak browser-test '<id>' --ui`를 실행하고 설계와 화면을 대조한다. on이면 UI 감지와 무관하게 요청을 처리한다. 실패는 수정 후 재검증하고 미검증은 사유와 범위를 보고한다. 추가 검증 생략·환경 부재로 필수 검사를 건너뛸 수 없다.

모든 검사를 통과하면 최종 커밋과 작업 폴더를 다시 확인하고 `ak checkpoint save '<id>' verified tests '0'`로 기록한다. 검증 후 변경 시 재검증한다. 검증을 통과한 기능만 WORKFLOW.md 설정에 따라 생략 여부를 판정하도록 `review` 스킬로 진행한다 (기능마다).

## 5. 보고
기능별로: 결과(통과/중단), 커밋 수, 리뷰 판정. 다음 행동(머지는 사용자가 `/finish <id>` 를 직접 입력, 수정 필요 등)을 제안한다.
