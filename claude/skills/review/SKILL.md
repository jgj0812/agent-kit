---
name: review
description: 구현이 끝난 기능을 다른 에이전트(agents.conf 의 REVIEWER)에게 교차 리뷰시키고, 필요한 수정이 있으면 구현자에게 되돌린다.
argument-hint: "<기능 id>"
---

# /review

대상 기능: $ARGUMENTS

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다.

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
그다음 키트의 추가 점검(품질 바닥 검사 결과, CONSTRAINTS.md, 변경 종류에 맞는 보안·성능·접근성·테스트 체크리스트)을 프롬프트 끝에 붙인다:
```bash
(cd "$WT" && bash ~/.agent-kit/bin/review-lenses.sh --base main --head "impl/$ID") >> "$REPO/.agents/runs/$ID-reviewer.prompt.md"
(cd "$WT" && bash ~/.agent-kit/bin/review-lenses.sh --base main --head "impl/$ID" --list)   # 어떤 관점이 붙었는지 사용자에게 한 줄로 알린다
```
```bash
bash ~/.agent-kit/bin/delegate.sh reviewer "$WT" "$REPO/.agents/runs/$ID-reviewer.prompt.md" "$REPO/.agents/runs/$ID-reviewer.out.md"
```
- 종료코드 처리는 `~/.agent-kit/DELEGATE.md` 4절을 따른다 (3 → `reviewer` 서브에이전트, 5 → 리뷰어가 파일을 고친 것이므로 되돌리고 무효 처리).
- 리뷰어는 구현자와 다른 엔진이어야 한다. `agents.conf` 에서 IMPLEMENTER 와 REVIEWER 가 같으면 사용자에게 알린다.

## 3. 결과 처리
- 결과를 worktree 의 `specs/<id>/review.md` 에 **회차별로 덧붙여** 저장하고 커밋한다 (`## Round N — 날짜 — 판정` 제목 아래에 리뷰어 결과 전체). 이전 회차를 지우지 않는다 — `/retro` 가 회차별 지적을 교훈의 근거로 쓴다. (`review.md` 는 보호 브랜치에서도 허용된다)
- 판정별:
  - `PASS` / `PASS_WITH_NOTES` → 메인 체크아웃 spec 상태 `review-passed`. 제안 사항은 요약해서 보여준다.
    **정리(Refactor)**: 제안에 `[정리]` 항목이 있으면 `agents.conf` 의 `SIMPLIFY_AFTER_REVIEW`(없으면 `ask`)에 따라 — `auto` 면 바로 `simplify` 스킬, `ask` 면 "동작은 그대로 두고 정리할까요?" 를 묻고(자리 비움 중이면 묻지 않고 건너뛴 뒤 `autopilot.sh note <id> 진행 "정리 제안 N개 — /simplify <id>"`), `off` 면 건너뛴다.
    그리고 사람 승인 없이 바로 `docs` 스킬로 이어가 매뉴얼과 CHANGELOG 를 갱신한다 (머지 여부는 그 뒤에 묻는다).
  - `CHANGES_REQUIRED` → "반드시 수정" 항목을 IMPLEMENTER 에게 넘겨 수정시킨다 (`implement` 스킬의 2~3단계와 같은 방식, 수정 항목을 프롬프트에 포함). 수정 후 다시 리뷰.
    **최대 2회** 반복. 그래도 `CHANGES_REQUIRED` 면 멈추고, 쟁점을 정리해 사용자에게 판단을 요청한다.
- 리뷰어 지적이 스펙 자체의 문제라면(스펙이 틀렸거나 빠짐) 구현을 고치지 말고 사용자에게 스펙 수정 여부를 묻는다.
- 리뷰 결과에 **설계 이탈**이 있으면: 구현을 설계에 맞출지, 설계를 구현에 맞게 바꿀지 리뷰어 의견과 함께 사용자에게 묻는다.
  구현 수정 → `CHANGES_REQUIRED` 와 같이 구현자에게 되돌림. 설계 갱신 → `design-change` 스킬.
