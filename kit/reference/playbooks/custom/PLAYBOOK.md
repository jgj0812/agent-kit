# custom 플레이북 — 즉석 편성

맞는 작업 유형(`ak playbook list`)이 없을 때 쓴다. 지휘자가 이 일에 맞는 **편성**(누가·무엇을·어떤 순서로·무엇으로 확인)을 짜고, 사용자가 편성째 승인한 뒤 그대로 진행한다. 작업 폴더는 메인 체크아웃이다 (worktree 를 쓰지 않는다). 커밋은 지휘자가 한다.

단계: `draft(편성 짜기) → approved(사용자 승인) → working(편성대로 맡김) → checked(기계 검사) → in-review(결과 검토) → result-approved(사용자 승인) → done`

- 승인 훅이 순서를 지킨다. `approved` 뒤에는 `specs/<id>/team.json`, `specs/<id>/roles/` 아래 전부, `specs/<id>/document.json` 을 바꾸는 커밋이 막힌다. 편성을 바꾸려면 `status: draft` 로 되돌리는 커밋에서 함께 바꾸고 다시 승인받는다.
- 기계 검사는 **키트 내장 검사만 이름으로** 고른다 (`structure`·`links`·`citations`, `document.json` 필요). 작업자·지휘자가 쓴 스크립트는 실행하지 않는다. 고를 검사가 없으면 비워 두고 채점과 사람 확인으로 끝낸다.
- 개발 역할(`implementer`·`test-writer`·`reviewer` 등)은 쓰지 않는다. 코드를 고치는 일이면 `/ak:spec` 이다.

## 1. 편성 짜기 (draft)
1. 작업 id 를 정한다 (영문, 예: `040-launch-copy`). 저장된 편성이 있으면 (`ak playbook teams`) 맞는 것을 초안으로 쓴다: `.agents/teams/<이름>/` 의 파일을 `specs/<id>/` 로 복사하고 `specs/<id>/` 경로를 맞춘다.
2. `~/.aigongbang/reference/playbooks/custom/templates/spec.md` 를 `specs/<id>/spec.md` 로 복사해 요청을 적는다. 결과물·독자·모양을 모르면 묻는다. 지어내지 않는다.
3. `specs/<id>/team.json` 을 쓴다 (`templates/team.json` 참고):
   - `goal`: 한 줄 목표. `steps`: 단계마다 `role`·`task`·`out`(만들 파일, `/` 로 끝나면 그 폴더 아래 전부)·`after`(먼저 끝나야 할 단계 번호). 10단계까지.
   - 역할은 **내장 역할을 먼저** 고른다 (`ak playbook roles` — 조사 `researcher`, 문서 `planner`·`report-writer`, 번역 `translator` 등). 맞는 것이 없을 때만 `specs/<id>/roles/<역할>.md` 를 쓴다: 머리말 `role`·`label`·`default_engine: role:implementer`(읽기 전용이면 `readonly: true`, `role:reviewer`), 본문은 입력·할 일·하지 말 것·최종 메시지 형식. 키트 역할과 같은 이름은 안 된다.
   - 읽기 전용 역할은 `out` 을 비운다. 결과물 검토는 따로 넣지 않아도 `in-review` 단계에서 `task-reviewer` 가 한다.
   - `checks`: 결과가 Markdown 문서 하나면 `["structure"]` (+ `links`, 출처가 있으면 `citations`)와 `specs/<id>/document.json`. 아니면 `[]`.
   - `rubric`: 이 작업만의 채점 기준 (예: "문구마다 30자 이하"). 확인할 수 있는 문장으로.
4. `ak playbook team '<id>'` 로 검사한다. 문제가 있으면 고친다 — **통과하지 못한 편성은 사용자에게 보여 주지 않는다.**
5. 통과하면 출력의 표를 spec.md "편성" 절에 붙이고 `git add specs/<id> && git commit -m "team(<id>): 편성안"`.
6. 승인 화면: 편성 표, 역할마다 `bash ~/.aigongbang/bin/team.sh get <역할>` 로 읽은 엔진(이 작업의 역할은 지침 머리말의 `default_engine` 이 가리키는 엔진), **이 작업에서 새로 쓴 역할 지침 전문**, 기계 검사 목록, 채점 기준. 결과물을 만드는 역할과 `task-reviewer` 가 같은 엔진이면 "교차 검증 없음" 을 적는다. 승인 요청: "이 편성으로 진행합니다. 확인했으면 `/ak:approve <id>` (직접 입력)".

## 2. 편성 승인 (approved) — `/ak:approve` 스킬이 처리
이 커밋부터 편성이 잠긴다.

## 3. 편성대로 맡기기 (working)
1. `status: working` 커밋.
2. `steps` 를 차례로 (같은 `after` 를 기다리는 단계끼리는 동시에) 맡긴다: `bash ~/.aigongbang/bin/delegate.sh --task '<id>' <역할> . <프롬프트> .agents/runs/<id>-<역할>.out.md`.
   - 프롬프트: 그 단계의 `task`, 결과물 위치 `out`, 요청서, 앞 단계 결과물 경로.
   - `--task` 가 편성을 다시 검사하고, 그 역할의 쓰기 범위를 편성의 `out` 으로 정한다. 범위 밖을 바꾸면 종료코드 6 — 바뀐 파일을 되돌리고 다시 맡긴다.
   - 종료코드 3 이면 안내대로 `ak-worker`(읽기 전용은 `ak-worker-readonly`) 에 `ROLE_FILE:` 줄과 함께 맡긴다. 서브에이전트에는 쓰기 범위 검사가 없으므로, 돌아온 뒤 `git status` 로 `out` 밖 변경이 없는지 지휘자가 확인한다.
3. 단계마다 결과물을 커밋 `work(<id>): <역할> — <한 줄>`. 결과가 모자라면 그 단계를 다시 맡긴다 (최대 3회). 편성 자체가 틀렸으면 멈추고 사용자에게 말한다 (draft 로 되돌려 다시 승인).

## 4. 기계 검사 (checked)
`ak playbook run custom checked . '<id>'`. 미달이면 해당 단계 역할에게 미달 목록을 붙여 다시 맡긴다 (최대 3회). 통과하면 `status: checked` 커밋.

## 5. 결과 검토 (in-review)
1. `status: in-review` 커밋. 프롬프트에 요청서·`team.json`·결과물 경로·단계별 결과 메시지와 `ak playbook rubric custom in-review '<id>'` 출력(공통 기준 + 이 작업의 기준)을 붙여 `task-reviewer` 에게 맡긴다 (`--task '<id>'`).
2. 결과를 `specs/<id>/review.md` 에 `## Round N` 으로 쌓고 `ak playbook verdict .agents/runs/<id>-task-reviewer.out.md` 로 판정을 읽는다.
   - `CHANGES_REQUIRED`(1): 고칠 것을 해당 단계 역할에게 넘겨 3단계로 (`status: working`). 최대 3라운드.
   - 판정 없음(3): 한 번 다시 맡긴다. `PASS`·`PASS_WITH_NOTES`(0): 6단계로.

## 6. 결과 승인 (result-approved) → 끝 (done)
보고: 결과물 경로, 단계별로 누가 무엇을 했는지(엔진), 기계 검사 결과, 검토 판정, **확인하지 못한 것**. 승인 요청: "`/ak:approve <id>`". 스킬이 `result-approved` 커밋 뒤 `status: done` 커밋 `team(<id>): done`.

## 7. 편성 저장 (선택)
끝나면 한 번만 묻는다: "이 편성을 다음에도 쓸까요? 저장하면 `.agents/teams/<이름>/` 에 남고, 다음 즉석 편성의 초안이 됩니다 (그때도 다시 승인받습니다)". 사용자가 이름을 주면 `ak playbook save-team '<id>' '<이름>'` 후 커밋 `chore: 편성 '<이름>' 저장`. 키트 내장 작업 유형으로 옮기는 것은 키트 개발자가 한다.
