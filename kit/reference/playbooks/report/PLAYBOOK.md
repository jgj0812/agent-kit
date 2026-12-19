# report 플레이북 — 보고서

지휘자가 따르는 진행 절차다. 작업 하나 = 보고서 하나. 작업 폴더는 메인 체크아웃이다 (worktree 를 쓰지 않는다). 커밋은 지휘자가 한다.

단계: `draft → approved(사용자 승인) → researching → sources-approved(사용자 승인) → writing → checked(기계 검사) → in-review(사실 확인) → result-approved(사용자 승인) → done`

- 승인 훅이 순서를 지킨다: 앞으로는 한 단계씩만, `-approved` 단계는 사용자가 직접 입력한 `/ak:approve <id>` 토큰이 있어야 한다. 뒤로 되돌리는 것은 된다.
- 잠금: `approved` 뒤 `specs/<id>/document.json`, `sources-approved` 뒤 `specs/<id>/research.md` 를 바꾸는 커밋이 막힌다. 바꿔야 하면 상태를 그 승인 앞으로 되돌리는 커밋에서 함께 바꾸고 다시 승인받는다.
- 역할 배정 확인: `bash ~/.aigongbang/bin/team.sh get report-writer` (researcher·fact-checker 도 같다). 비어 있으면 보고서 = 구현자, 조사 = 테스트 작성자, 사실 확인 = 리뷰어 엔진. 사실 확인은 보고서·조사와 다른 엔진이 좋다 (`/team` 이 같으면 확인을 묻는다).
- 위임은 `delegate.sh <역할> <작업 폴더> <프롬프트> <결과>` 와 종료코드 표(`DELEGATE.md` 4절). 결과 파일은 `.agents/runs/<id>-<역할>.out.md`.

## 1. 요청서 (draft)
1. 작업 id 를 정한다 (영문, 예: `030-q3-sales-report`).
2. `~/.aigongbang/reference/playbooks/report/templates/spec.md` 를 `specs/<id>/spec.md` 로, `templates/document.json` 을 `specs/<id>/document.json` 으로 복사해 채운다. 자료 파일은 작업 폴더 안(예: `자료/`)에 두게 하고 `sources` 에 적는다.
3. 독자·다룰 질문·분량을 모르면 묻는다. 지어내지 않는다.
4. `git add specs/<id> && git commit -m "brief(<id>): draft"` 후 요약해 보여 주고 승인을 요청한다: "확인했으면 `/ak:approve <id>`".

## 2. 요청서 승인 (approved) — `/ak:approve` 스킬이 처리

## 3. 자료 정리 (researching)
1. `status: researching` 커밋 후 researcher 에게 맡긴다.
2. `specs/<id>/research.md` 를 커밋 `research(<id>): 자료 정리` 하고, 질문별 사실·출처·찾지 못한 것을 보여 준다. 승인 요청: "이 사실들로 보고서를 씁니다. 확인했으면 `/ak:approve <id>`". 사용자가 빠진 자료를 주면 3단계를 다시 한다.

## 4. 자료 승인 (sources-approved) — `/ak:approve` 스킬이 처리
이 커밋부터 `research.md` 가 잠긴다. 보고서의 사실은 여기에 있는 것뿐이다.

## 5. 본문 (writing) → 기계 검사 (checked)
1. `status: writing` 커밋 후 report-writer 에게 맡긴다.
2. 기계 검사: `ak playbook run report checked . '<id>'` (필수 제목·남은 자리표시·글자 수·링크·인용 번호 짝·수치 문단의 인용).
3. 미달이면 미달 목록을 붙여 다시 맡긴다 (최대 3회). 그래도 미달이면 멈추고 보여 준다.
4. 통과하면 결과 문서와 `status: checked` 를 함께 커밋 `report(<id>): 본문, 기계 검사 통과`.

## 6. 사실 확인 (in-review)
1. `status: in-review` 커밋. 프롬프트 끝에 `ak playbook rubric report in-review` 출력을 붙여 fact-checker 에게 맡긴다.
2. 결과를 `specs/<id>/review.md` 에 `## Round N` 으로 쌓고 `ak playbook verdict .agents/runs/<id>-fact-checker.out.md` 로 판정을 읽는다.
   - `CHANGES_REQUIRED`(1): 고칠 것을 report-writer 에게 넘겨 5단계로 (`status: writing`). 최대 3라운드. 지적이 "조사에 없는 사실"이면 자료부터 다시 (`status: researching`, 다시 승인).
   - 판정 없음(3): 한 번 다시 맡긴다. `PASS`·`PASS_WITH_NOTES`(0): 7단계로.
3. 같은 엔진이 쓰고 확인했으면 (`.agents/runs/<id>-<역할>.out.md.engine`) "교차 검증 없음"을 보고에 적는다.

## 7. 결과 승인 (result-approved) → 끝 (done)
보고: 결과 문서 경로, 분량, 출처 수, 기계 검사 결과, 사실 확인 판정, **확인하지 못한 출처와 범위**. 승인 요청: "`/ak:approve <id>`". 스킬이 `result-approved` 커밋 뒤 `status: done` 커밋 `report(<id>): done`.
