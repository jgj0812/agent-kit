# translation 플레이북 — 게임·앱 문자열 번역

지휘자가 따르는 진행 절차다. 작업 하나 = 목표 언어 하나다 (여러 언어면 언어마다 작업을 따로 연다 — 동시에 진행해도 된다). 작업 폴더는 메인 체크아웃이다 (worktree 를 쓰지 않는다). 커밋은 지휘자가 한다.

단계: `draft → approved(사용자 승인) → glossary-draft → glossary-approved(사용자 승인) → translating → checked(기계 검사) → in-review(채점) → result-approved(사용자 승인) → done`

- 승인 훅이 순서를 지킨다: 앞으로는 한 단계씩만 갈 수 있고, `-approved` 단계는 사용자가 직접 입력한 `/ak:approve <id>` 토큰이 있어야 한다. 뒤로 되돌리는 것은 된다 (예: 검토 지적으로 `in-review → translating`).
- 잠금: `approved` 뒤에는 `specs/<id>/translation.json`, `glossary-approved` 뒤에는 `specs/<id>/glossary.csv` 를 바꾸는 커밋이 막힌다. 바꿔야 하면 상태를 그 승인 앞으로 되돌리는 커밋에서 함께 바꾸고, 다시 승인받는다.
- 역할 배정 확인: `bash ~/.aigongbang/bin/team.sh get translator` (terminologist·loc-reviewer 도 같다). 비어 있으면 번역 = 구현자 엔진, 용어 정리 = 테스트 작성자 엔진, 현지화 검토 = 리뷰어 엔진.
- 위임은 개발과 같은 `delegate.sh <역할> <작업 폴더> <프롬프트> <결과>` 와 종료코드 표(`DELEGATE.md` 4절)를 쓴다. 결과 파일 이름은 `.agents/runs/<id>-<역할>.out.md`.

## 1. 요청서 (draft)
1. 작업 id 를 정한다 (예: `012-ja`). 목표 언어가 id 에 드러나게.
2. `~/.aigongbang/reference/playbooks/translation/templates/spec.md` 를 `specs/<id>/spec.md` 로, `templates/translation.json` 을 `specs/<id>/translation.json` 으로 복사해 채운다.
   - `files`: 원문·번역 파일 쌍 (작업 폴더 기준 상대 경로, JSON 문자열 파일). 번역 파일이 아직 없으면 경로만 정한다.
   - 글자 수 제한이 있으면 `maxLength`(키별) · `maxLengthRatio`(원문 대비 비율). 없으면 비워 둔다.
3. 모르는 것(목표 언어, 어투, 인물 말투, 하지 말 것)은 사용자에게 묻는다. 지어내지 않는다.
4. `git add specs/<id> && git commit -m "brief(<id>): draft"` 후 요청서를 요약해 보여 주고 승인을 요청한다: "확인했으면 `/ak:approve <id>`".

## 2. 요청서 승인 (approved) — `/ak:approve` 스킬이 처리
`status: approved`, 커밋 `brief(<id>): approved`. 이 커밋부터 `translation.json` 이 잠긴다.

## 3. 용어 정리 (glossary-draft)
1. `status: glossary-draft` 로 바꾸고 terminologist 에게 맡긴다. 프롬프트: 작업 id, 요청서·설정 경로, 예전 용어집·기존 번역 파일 경로(있으면).
2. 결과 `specs/<id>/glossary.csv` 를 확인한다 (`glossary.csv` 외 변경은 `delegate.sh` 가 종료코드 6 으로 막는다). 커밋 `glossary(<id>): draft`.
3. 용어집을 표로 보여 주고 `확인 필요` 항목을 묻는다. 사용자가 고치라고 하면 고친 뒤 다시 보여 준다. 승인 요청: "`/ak:approve <id>`".

## 4. 용어집 승인 (glossary-approved) — `/ak:approve` 스킬이 처리
`status: glossary-approved`, 커밋 `glossary(<id>): approved`. 이 커밋부터 `glossary.csv` 가 잠긴다.

## 5. 번역 (translating) → 기계 검사 (checked)
1. `status: translating` 커밋 후 translator 에게 맡긴다.
2. 끝나면 기계 검사: `ak playbook run translation checked . '<id>'` (작업 폴더 = 메인 체크아웃).
3. 미달이면 미달 목록을 붙여 translator 에게 다시 맡긴다 (같은 단계, 최대 3회). 3회 뒤에도 미달이면 멈추고 목록을 사용자에게 보여 준다.
4. 통과하면 번역 파일과 `status: checked` 를 함께 커밋 `translate(<id>): <언어> 번역, 기계 검사 통과`. 번역 파일만 `git add` 한다 (`specs/` 의 잠긴 파일이 바뀌어 있으면 커밋이 막힌다 — 작업자가 고친 것이니 되돌린다).

## 6. 채점 (in-review)
1. `status: in-review` 커밋. 프롬프트 끝에 `ak playbook rubric translation in-review` 출력을 붙여 loc-reviewer 에게 맡긴다.
2. 결과를 `specs/<id>/review.md` 에 `## Round N` 으로 쌓고 `ak playbook verdict .agents/runs/<id>-loc-reviewer.out.md` 로 판정을 읽는다.
   - `CHANGES_REQUIRED`(1): 고칠 것을 translator 에게 넘겨 5단계로 (`status: translating`). 채점은 최대 3라운드.
   - 판정 없음(3): 결과를 받아들이지 않고 한 번 다시 맡긴다.
   - `PASS`·`PASS_WITH_NOTES`(0): 7단계로.
3. translator 와 loc-reviewer 가 같은 엔진이었으면 (`.agents/runs/<id>-<역할>.out.md.engine` 비교) "교차 검증 없음"을 결과 보고에 적는다.

## 7. 결과 승인 (result-approved) → 끝 (done)
1. 보고: 번역 문자열 수, 기계 검사 결과, 채점 판정·제안, 확인하지 못한 것, 번역 파일 경로. 승인 요청: "`/ak:approve <id>`".
2. `/ak:approve` 스킬이 `status: result-approved` 로 커밋한 뒤, 이어서 `status: done` 커밋 `translate(<id>): done`.
3. 다른 언어도 필요하면 새 작업 id 로 1단계부터 (같은 용어집을 쓰려면 원문 열을 같게 두고 번역 열만 새로 정리).
