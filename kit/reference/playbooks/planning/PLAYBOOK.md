# planning 플레이북 — 기획서

지휘자가 따르는 진행 절차다. 작업 하나 = 기획서 하나. 작업 폴더는 메인 체크아웃이다 (worktree 를 쓰지 않는다). 커밋은 지휘자가 한다.

단계: `draft → approved(사용자 승인) → researching → outline-draft → outline-approved(사용자 승인) → drafting → checked(기계 검사) → in-review(채점) → result-approved(사용자 승인) → done`

- 승인 훅이 순서를 지킨다: 앞으로는 한 단계씩만, `-approved` 단계는 사용자가 직접 입력한 `/ak:approve <id>` 토큰이 있어야 한다. 뒤로 되돌리는 것은 된다 (예: 검토 지적으로 `in-review → drafting`).
- 잠금: `approved` 뒤 `specs/<id>/document.json`, `outline-approved` 뒤 `specs/<id>/research.md`·`specs/<id>/outline.md` 를 바꾸는 커밋이 막힌다. 바꿔야 하면 상태를 그 승인 앞으로 되돌리는 커밋에서 함께 바꾸고 다시 승인받는다.
- 역할 배정 확인: `bash ~/.aigongbang/bin/team.sh get planner` (researcher·plan-reviewer 도 같다). 비어 있으면 기획 = 구현자, 조사 = 테스트 작성자, 기획 검토 = 리뷰어 엔진.
- 위임은 `delegate.sh <역할> <작업 폴더> <프롬프트> <결과>` 와 종료코드 표(`DELEGATE.md` 4절). 결과 파일은 `.agents/runs/<id>-<역할>.out.md`.

## 1. 요청서 (draft)
1. 작업 id 를 정한다 (영문, 예: `021-habit-app-plan`).
2. `~/.aigongbang/reference/playbooks/planning/templates/spec.md` 를 `specs/<id>/spec.md` 로, `templates/document.json` 을 `specs/<id>/document.json` 으로 복사해 채운다.
   - `output`: 결과 문서 경로 (작업 폴더 기준, `.md`). `sections`: 꼭 있어야 하는 제목 — 사용자와 정한다. `sources`: 사용자가 준 자료.
3. 목적·독자·조사 질문·제약을 모르면 묻는다 (한 번에 모아서). 지어내지 않는다.
4. `git add specs/<id> && git commit -m "brief(<id>): draft"` 후 요약해 보여 주고 승인을 요청한다: "확인했으면 `/ak:approve <id>`".

## 2. 요청서 승인 (approved) — `/ak:approve` 스킬이 처리

## 3. 조사 (researching)
1. `status: researching` 커밋 후 researcher 에게 맡긴다. 프롬프트: 작업 id, 요청서·설정 경로, 자료 위치.
2. 결과 `specs/<id>/research.md` 를 확인한다 (그 밖의 변경은 `delegate.sh` 가 종료코드 6 으로 막는다). `[출처 없음 — 기억]` 이 많으면 사용자에게 자료를 더 달라고 한다. 커밋 `research(<id>): 조사 정리`.

## 4. 목차 (outline-draft)
1. `status: outline-draft` 커밋 후 planner 에게 "목차 단계" 로 맡긴다.
2. `specs/<id>/outline.md` 를 커밋하고 목차와 `## 결정이 필요한 것` 을 사용자에게 보여 준다. 결정은 사용자에게 묻고, 답을 `outline.md` 에 적는다 (지휘자가 고쳐도 된다 — 아직 잠기지 않았다). 승인 요청: "`/ak:approve <id>`".

## 5. 목차 승인 (outline-approved) — `/ak:approve` 스킬이 처리
이 커밋부터 조사·목차가 잠긴다.

## 6. 본문 (drafting) → 기계 검사 (checked)
1. `status: drafting` 커밋 후 planner 에게 "본문 단계" 로 맡긴다.
2. 기계 검사: `ak playbook run planning checked . '<id>'` (필수 제목·남은 자리표시·글자 수·링크).
3. 미달이면 미달 목록을 붙여 다시 맡긴다 (최대 3회). 그래도 미달이면 멈추고 보여 준다.
4. 통과하면 결과 문서와 `status: checked` 를 함께 커밋 `plan(<id>): 본문, 기계 검사 통과`.

## 7. 채점 (in-review)
1. `status: in-review` 커밋. 프롬프트 끝에 `ak playbook rubric planning in-review` 출력을 붙여 plan-reviewer 에게 맡긴다.
2. 결과를 `specs/<id>/review.md` 에 `## Round N` 으로 쌓고 `ak playbook verdict .agents/runs/<id>-plan-reviewer.out.md` 로 판정을 읽는다.
   - `CHANGES_REQUIRED`(1): 고칠 것을 planner 에게 넘겨 6단계로 (`status: drafting`). 최대 3라운드.
   - 판정 없음(3): 한 번 다시 맡긴다. `PASS`·`PASS_WITH_NOTES`(0): 8단계로.
3. planner 와 plan-reviewer 가 같은 엔진이었으면 (`.agents/runs/<id>-<역할>.out.md.engine`) "교차 검증 없음"을 보고에 적는다.

## 8. 결과 승인 (result-approved) → 끝 (done)
보고: 결과 문서 경로, 제목 수·분량, 기계 검사 결과, 채점 판정·제안, **기계로 확인하지 못한 범위**(내용의 타당성은 채점과 사용자 판단뿐), 남은 결정. 승인 요청: "`/ak:approve <id>`". 스킬이 `result-approved` 커밋 뒤 `status: done` 커밋 `plan(<id>): done`.
