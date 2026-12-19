# 리뷰 뒤 정리 (`/review simplify <id>`, 지휘자 절차)

리뷰를 통과한 구현을 동작은 그대로 두고 정리한다 (TDD 의 Refactor 단계). `/review simplify <id>` 이거나, 리뷰 결과 처리에서 `simplify` 설정이 `auto`(또는 `ask` 에 사용자가 동의)일 때 따른다.
전역 규칙 `~/.aigongbang/WORKFLOW.md` 를 따른다. 원칙: `~/.aigongbang/roles/simplifier.md` (Addy Osmani agent-skills 의 code-simplification 기반).

## 0. 확인
- 기능 상태가 `review-passed` 또는 `documented` 이고 worktree(`../<저장소>.worktrees/<id>`, 브랜치 `impl/<id>`)가 있어야 한다. `in-review` 이하면 "리뷰를 통과한 뒤에 정리합니다" 라고 알리고 멈춘다.
- 정리 전 커밋을 기억한다: `BEFORE="$(git -C "$WT" rev-parse HEAD)"`

## 1. 맡기기
프롬프트 `$REPO/.agents/runs/$ID-simplifier.prompt.md`:
```
ROLE: simplifier
작업 폴더: <WT 절대경로>  (이 폴더 밖은 수정 금지)
기능: <id>, 브랜치: impl/<id> (테스트 파일 수정 금지 — 훅이 막는다)
정리 범위: git diff tests/<id>...impl/<id> 에 나온 파일만
처리할 리뷰 제안: <review.md 마지막 회차의 [정리] 항목 전부, 없으면 "없음 — 이번 변경 안에서 정리할 것만">
자세한 원칙과 언어별 예시: ~/.aigongbang/reference/agent-skills/code-simplification.md
```
```bash
bash ~/.aigongbang/bin/delegate.sh simplifier "$WT" "$REPO/.agents/runs/$ID-simplifier.prompt.md" "$REPO/.agents/runs/$ID-simplifier.out.md"
```
엔진이 `claude` 면(종료코드 3) `simplifier` 서브에이전트에게 같은 내용으로 맡긴다. 그 밖의 종료코드는 `~/.aigongbang/DELEGATE.md` 4절.
결과가 `BLOCKED:` 로 시작하면 2단계 검증을 하지 않는다. simplifier 가 이미 커밋한 것이 있으면 `git -C "$WT" revert --no-edit "$BEFORE"..HEAD` 로 되돌리고 이유를 알린다. 기능은 정리 전 상태로 그대로 진행할 수 있다.

## 2. 지휘자 검증 — 하나라도 실패하면 정리 전체를 되돌린다
1. `bash ~/.aigongbang/bin/services.sh up` 후 worktree 에서 전체 테스트·lint 통과
2. 테스트 파일 변경 없음 (`source <(tr -d '\r' < "$REPO/.agents/project.conf")` 후): `git -C "$WT" diff --name-only "$BEFORE" HEAD -- $TEST_GLOBS` 가 비어 있음
3. `(cd "$WT" && bash ~/.aigongbang/bin/floor-guard.sh --base "tests/$ID" --head "impl/$ID")` 종료코드 0 또는 10
4. `(cd "$WT" && bash ~/.aigongbang/bin/constraints.sh check 검증)` 통과
5. 범위 밖 파일을 건드리지 않음: `git -C "$WT" diff --name-only "$BEFORE" HEAD` 가 `tests/<id>...impl/<id>` 의 파일 목록 안에 있음

실패하면 `git -C "$WT" reset --hard "$BEFORE"` 가 아니라 `git -C "$WT" revert --no-edit "$BEFORE"..HEAD` 로 되돌리고(기록이 남게), 이유를 알린다. 기능은 정리 전 상태로 그대로 진행할 수 있다.

## 3. 재리뷰 (변경이 클 때만)
- 정리 diff(`git diff "$BEFORE" HEAD --stat`)가 150줄 이하면 재리뷰 없이 `review.md` 에 `## Round N — <날짜> — 정리 (재리뷰 생략, N줄)` 과 simplifier 결과를 덧붙인다.
- 그보다 크면 `review` 스킬로 한 회차 더 리뷰한다 (지적이 나오면 평소 리뷰와 같게 처리).

## 4. 보고
바꾼 것·하지 않은 제안·검증 결과를 요약한다. 상태가 `documented` 였고 정리로 사용자에게 보이는 동작이 바뀌지 않았으면 문서는 다시 쓰지 않는다.

## 웹 UI

화면 동작이나 스타일을 정리했다면 `~/.aigongbang/reference/frontend.md`의 시각 비교와 브라우저 검증을 다시 수행한다.
