---
name: review
description: 사용자가 "리뷰해 줘", "코드 검토", "다시 리뷰", "다른 AI 한테 봐 달라고 해", "리팩터링해 줘" 라고 할 때 쓴다. 구현이 끝난 기능을 다른 에이전트(REVIEWER)에게 교차 리뷰시키고 수정이 필요하면 구현자에게 되돌린다. 통과 뒤 동작은 그대로 둔 정리는 `/review simplify <id>`.
argument-hint: "<기능 id> | simplify <기능 id>"
---

# /review

대상 기능: $ARGUMENTS — 첫 낱말이 `simplify` 이거나 사용자가 리뷰가 아니라 리팩터링·코드 정리를 요청했으면 아래 "정리" 절만 따른다 (대상은 그 기능 id).

전역 규칙 `~/.aigongbang/WORKFLOW.md` 를 따른다.

## 0. 검토 여부 (상태 변경 전)
기능·버그 모두 승인과 implement 3단계의 전체 검증을 확인한다. 미완료면 먼저 해당 단계로 돌아간다. `ak workflow show '<id>'`의 review를 적용한다.
- 사용자 명시 재검토(생략 뒤에도 가능), 이미 in-review, 미해결 CHANGES_REQUIRED 또는 중대 의심이 있으면 생략 금지. 이전 회차·수정 이력을 확인해 이어간다.
- off 또는 ask 거절이면 위임·정리 없이 worktree의 review.md에 `판정: SKIPPED`와 생략 사유·날짜·검증 결과·커밋을 덧붙여 커밋한다. 메인 spec을 `review-skipped`로 커밋하고 저널에도 사유를 남긴 뒤 바로 docs로 간다. PASS로 보고하지 않는다.
- 실행할 때만 아래 절차로 간다. 재검토 뒤에도 다시 검증하고 문서 상태를 확인한다.

## 1. 준비
```bash
REPO="$(git rev-parse --show-toplevel)"; NAME="$(basename "$REPO")"
WT="$REPO/../$NAME.worktrees/$ID"
git -C "$WT" diff main...HEAD --stat
```
메인 체크아웃의 spec 상태를 `in-review` 로 바꾸고 커밋.

## 2. 맡기기
프롬프트 파일 `$REPO/.agents/runs/$ID-reviewer.prompt.md`:
```
ROLE: reviewer
작업 폴더: <WT 절대경로>  (읽기 전용으로 검토할 것)
기능: <id>, 스펙: specs/<id>/spec.md
비교: git diff main...impl/<id>
테스트 기준 브랜치: tests/<id> (테스트 파일은 이 브랜치와 같아야 한다)
```
선택한 설계 점검이 있으면 승인된 계약과 구버전·이관·진단의 해당 절과 지휘자가 관찰한 검증 결과만 덧붙인다. 그다음 키트의 추가 점검(품질 바닥 검사 결과, CONSTRAINTS.md, 변경 종류에 맞는 보안·성능·접근성·테스트 체크리스트)을 프롬프트 끝에 붙인다:
```bash
(cd "$WT" && bash ~/.aigongbang/bin/review-lenses.sh --base main --head "impl/$ID") >> "$REPO/.agents/runs/$ID-reviewer.prompt.md"
(cd "$WT" && bash ~/.aigongbang/bin/review-lenses.sh --base main --head "impl/$ID" --list)   # 어떤 관점이 붙었는지 사용자에게 한 줄로 알린다
```
```bash
bash ~/.aigongbang/bin/delegate.sh reviewer "$WT" "$REPO/.agents/runs/$ID-reviewer.prompt.md" "$REPO/.agents/runs/$ID-reviewer.out.md"
```
- 종료코드 처리는 `~/.aigongbang/DELEGATE.md` 4절을 따른다 (3 → `reviewer` 서브에이전트, 5 → 리뷰어가 파일을 고친 것이므로 되돌리고 무효 처리).
- 리뷰어는 구현자와 다른 엔진이어야 한다. `agents.conf` 에서 IMPLEMENTER 와 REVIEWER 가 같으면 사용자에게 알린다.

## 3. 결과 처리
먼저 각 지적의 코드 위치·실행 근거, 위반 기준, 발생 조건, 영향, 기존 방어와 중복, 취향 여부, 재현 또는 논리적 증명을 대조한다. 영향도(Critical/High/Medium/Low/Info)와 확신도(Confirmed/Likely/Unverified)를 따로 기록한다.
- 구현자의 이의 제기를 받아 지휘자가 근거를 판정한다. 원 판정과 정정 사유, 오탐·중복·철회 및 최종 판정(회차 끝에 단독 줄로 `최종 판정: PASS|PASS_WITH_NOTES|CHANGES_REQUIRED` 중 하나)을 회차별로 남긴다. 확인된 결함과 명백한 위반만 반드시 수정한다. 나머지는 추가 확인·제안으로 분리하고 자동 수정하지 않는다.
- 중대한 미확인 위험은 in-review로 보류한다. 지휘자가 근거를 확인하기 전에는 수정·통과·문서 진행 금지. 자리 비움이면 blocked로 남긴다. 이전 필수 수정은 해결 또는 근거 있는 철회까지 유지한다. 아래 분기는 최종 판정 기준이다.
- 최종 판정 바로 앞에 `리뷰 통계: codex confirmed/test falsePositive/context` 형식의 단독 줄 하나를 남긴다. 실제 리뷰 엔진명(불명이면 unknown) 뒤에 지적별 최종 분류/원인을 공백으로 나열한다. 분류는 confirmed(확인된 결함), falsePositive(오탐), duplicate(중복), withdrawn(별도 철회) 중 하나, 원인은 context, requirement, compatibility, test, ui, other 중 하나다. 철회한 오탐은 falsePositive로만 센다. 신규 지적이 없으면 `리뷰 통계: codex none`처럼 쓴다. 재검토한 동일 지적·제안은 다시 세지 않는다. 생략·보류는 통계 줄을 쓰지 않는다. 회차 제목 날짜는 YYYY-MM-DD로 쓴다.
- 결과를 worktree 의 `specs/<id>/review.md` 에 **회차별로 덧붙여** 저장하고 커밋한다 (`## Round N — 날짜 — 판정` 제목 아래에 민감정보를 가린 리뷰 결과와 정정 내역). 이전 회차를 지우지 않는다 — `/retro` 가 회차별 지적을 교훈의 근거로 쓴다. (`review.md` 는 보호 브랜치에서도 허용된다)
- 판정별:
  - `PASS` / `PASS_WITH_NOTES` → 메인 체크아웃 spec 상태 `review-passed`. 제안 사항은 요약해서 보여준다.
    **정리(Refactor)**: 제안에 `[정리]` 항목이 있으면 해당 작업의 `simplify` 설정에 따라 — `auto` 면 바로 아래 "정리" 절, `ask` 면 "동작은 그대로 두고 정리할까요?" 를 묻고(자리 비움 중이면 묻지 않고 건너뛴 뒤 `autopilot.sh note <id> 진행 "정리 제안 N개 — /review simplify <id>"`), `off` 면 건너뛴다.
    그리고 사람 승인 없이 바로 `docs` 스킬로 이어가 매뉴얼과 CHANGELOG 를 갱신한다 (머지 여부는 그 뒤에 묻는다).
  - `CHANGES_REQUIRED` → `~/.aigongbang/reference/debugging.md`에 따라 기존 실패와 원인·가설을 비교하고 "반드시 수정" 항목은 `ak workflow run '<id>' fix` 로 기록하고 기존 구현 주체가 수정한다 (`implement` 스킬의 2~3단계와 같은 방식, 수정 항목을 프롬프트에 포함). 수정 중에도 메인 상태는 in-review를 유지하고 전체 검증 후 다시 리뷰.
    **최대 2회** 반복. 그래도 `CHANGES_REQUIRED` 면 멈추고, 쟁점을 정리해 사용자에게 판단을 요청한다.
- 리뷰어 지적이 스펙 자체의 문제라면(스펙이 틀렸거나 빠짐) 구현을 고치지 말고 사용자에게 스펙 수정 여부를 묻는다.
- 리뷰 결과에 **설계 이탈**이 있으면: 구현을 설계에 맞출지, 설계를 구현에 맞게 바꿀지 리뷰어 의견과 함께 사용자에게 묻는다.
  구현 수정 → `CHANGES_REQUIRED` 와 같이 구현자에게 되돌림. 설계 갱신 → `design-change` 스킬.

## 정리 (`simplify`) — 리뷰를 통과한 뒤
`~/.aigongbang/reference/simplify.md` 를 읽고 그 절차(상태 확인 → SIMPLIFIER 에게 맡기기 → 지휘자 검증, 실패하면 되돌림 → 변경이 크면 재리뷰 → 보고)를 따른다. 테스트 파일은 고치지 않고, 검증을 다시 통과해야만 받아들인다.

## 웹 UI

웹 UI는 `~/.aigongbang/reference/frontend.md` 기준으로 설계 차이와 최신 시나리오별 결과, 미검증 범위를 리뷰 자료에 포함한다. 로그 원문과 시연 데이터는 제외한다.
