# 설계안: 작업 유형(플레이북)으로 팀 편성 — 개발 밖의 일까지

> 상태: **6단계까지 구현 (1.77.0)** — 1단계 역할 지침 머리말(`kit/bin/role-meta.sh`·`role-meta.js`), 2단계 플레이북 형식·검사(`kit/bin/playbook.js`, `kit/reference/playbooks/dev/`)와 승인 훅 이름 규칙, 3단계 관문 실행(`ak playbook run`·`rubric`·`verdict`)과 범용 서브에이전트(`ak-worker`·`ak-worker-readonly`), 4단계 번역 플레이북(`kit/reference/playbooks/translation/`)·`/ak:task`·플레이북 역할 배정·승인 훅의 순서·잠금 검사, 5단계 기획서·보고서 플레이북(`planning/`·`report/`, 공용 문서 검사 `_lib/doc.js`)과 작업 폴더(`PROJECT_KIND="work"`), 6단계 즉석 편성(`custom/`, `kit/bin/custom-team.js`, `delegate.sh --task`). 처음 기준 버전 1.71.1.

## 1. 목표와 범위

**하려는 것**
- 사용자가 일을 주면 지휘자가 그 일에 맞는 **팀을 편성**(역할, 맡을 엔진, 단계, 검증 방법, 결과물)한다. 사용자가 승인하면 역할별로 나눠 맡기고, 서로 교차 검토한 뒤 결과물로 모은다.
- 지금의 개발 파이프라인은 **플레이북 중 하나(`dev`)** 가 된다. 기존 프로젝트와 사용 방법은 그대로다.
- 처음 더할 플레이북은 게임 번역(`translation`), 기획(`planning`), 보고서(`report`)다.

**하지 않는 것**
- 승인 잠금을 약하게 만드는 것. 사용자가 직접 입력한 `/ak:approve` 로만 단계를 넘긴다는 규칙은 모든 플레이북에 똑같이 적용된다. 에이전트가 쓴 플레이북도 이 규칙을 끌 수 없다 (7절).
- Git 없이 동작하는 것. 비개발 결과물도 Git 저장소에 두고, 승인·이력·되돌리기는 지금처럼 Git 으로 한다.
- 키트 밖 서비스(번역 메모리 서버, 사내 문서 시스템 등)와 직접 연동하는 것. 필요하면 MCP 팩으로 따로 다룬다.

## 2. 용어

| 말 | 뜻 |
|---|---|
| 플레이북 | 한 종류의 일을 하는 방법. 역할 목록, 단계, 단계별 검증, 결과물 형식을 담은 폴더 |
| 역할 | 일 하나를 맡는 자리 (예: 번역가, 용어 검수자). 지침 파일 하나와 성질(읽기 전용인지, 어디까지 쓸 수 있는지)을 가진다 |
| 단계 | 플레이북 안의 순서 한 칸. 상태값 하나와 연결된다 |
| 관문 | 단계를 넘어가기 전 확인. `check`(기계 검사), `rubric`(다른 엔진이 기준표로 채점), `human`(사용자 승인) 세 종류 |
| 잠금 파일 | 승인된 뒤에는 작업자가 바꾸면 안 되는 파일. 개발의 "승인된 테스트"가 여기 해당한다 (`TEST_GLOBS`) |

## 3. 지금 개발에 고정된 곳 (조사 결과)

| 고정된 것 | 위치 | 바꾸는 방향 |
|---|---|---|
| 역할 목록 | `kit/bin/team.sh:27` `ROLES=(test-writer implementer …)`, `is_role_key` 정규식 | 역할 정의에서 읽기 |
| 역할 이름 표시 | `kit/bin/delegate-herdr.sh:125` `role_label` | 역할 머리말의 `label` |
| 읽기 전용 역할 판정 | `kit/bin/delegate.sh:226` 이름이 `*reviewer`·`spec-reader`·`github` 인지 | 역할 머리말의 `readonly` |
| 쓰기 범위 검사 | `kit/bin/delegate.sh:323` `doc-writer` 만 `DOC_ALLOWED` | 역할 머리말의 `write_scope` |
| 의존 서비스 기동 | `kit/bin/delegate.sh:123` `test-writer`·`implementer` 만 | 역할 머리말의 `needs_services` |
| 역할별 기본 엔진·모델 | `delegate.sh` 의 `SIMPLIFIER`·`GITHUB`·`SPEC_READER` 분기 | 역할 머리말의 `default_engine`·`default_model` |
| Claude 서브에이전트 | `engines/claude/agents/<역할>.md` (역할마다 한 파일, 종료코드 3 으로 위임) | 새 역할은 범용 `worker` 서브에이전트 + 역할 지침 |
| 상태값과 순서 | `kit/bin/feature-state.js:7` `start` 표, `spec.md` 템플릿 머리말 | 플레이북의 `stages` |
| 승인 잠금 | `.githooks/pre-commit:96` `approved`·`tests-approved` 로 바뀌는 커밋 | 플레이북에서 `gate: human` 인 상태값 |
| 잠금 파일 | `.agents/project.conf` `TEST_GLOBS`, `kit/bin/implementation.js` | 플레이북의 `locked` (dev 는 `TEST_GLOBS` 그대로) |
| 종류 | `feature-state.js` `type` 은 `bug`·`feature` 만 | `playbook` 머리말 항목 추가 |
| 팩 목록 | `kit/bin/pack.js:6` 이름 고정 | 플레이북은 별도 목록 (팩과 같은 검증 방식 재사용) |

`delegate.sh` 의 위임 본체(엔진 실행, 대체, 시간 제한, 예산, Herdr 칸, 증거 가림)와 승인 토큰 검증(`approval-verify.js`)은 역할·단계와 상관없이 동작한다. 그대로 쓴다.

## 4. 플레이북 형식

```
kit/reference/playbooks/translation/   (예전 ak update 가 reference 아래만 복사하므로 여기에 둔다)
  playbook.json        # 역할·단계·관문·결과물
  PLAYBOOK.md          # 지휘자가 읽는 진행 안내
  roles/
    translator.md      # 역할 지침 (머리말에 성질)
    terminologist.md
    loc-reviewer.md
  checks/
    placeholders.js    # 기계 검사 (키트가 실행, 에이전트가 아님)
  rubrics/
    style.md           # 채점 기준표
  templates/
    brief.md           # 작업 요청서 틀 (dev 의 spec.md 에 해당)
```

### 4.1 역할 머리말

```markdown
---
role: translator
label: 번역
readonly: false
write_scope: ^locales/(?!en/)       # 이 밖을 바꾸면 종료코드 6 (지금 doc-writer 와 같은 처리)
needs_services: false
default_engine: agy
---
# ROLE: translator
...
```

기존 `kit/roles/*.md` 에도 같은 머리말을 붙인다. 그러면 3절 표의 이름 분기가 모두 머리말 읽기로 바뀐다.

### 4.2 playbook.json (번역 — 4단계에서 구현한 것)

```json
{
  "name": "translation",
  "version": "1.0.0",
  "applies": "게임·앱 문자열 번역과 현지화 (JSON 문자열 파일, 작업 하나 = 목표 언어 하나)",
  "minKitVersion": "1.75.0",
  "entry": "task",
  "roles": ["terminologist", "translator", "loc-reviewer"],
  "independent": [["translator", "loc-reviewer"]],
  "stages": [
    { "status": "draft",             "do": "conductor",     "out": "specs/<id>/spec.md, specs/<id>/translation.json" },
    { "status": "approved",          "gate": "human", "locks": ["specs/<id>/translation.json"] },
    { "status": "glossary-draft",    "do": "terminologist", "out": "specs/<id>/glossary.csv" },
    { "status": "glossary-approved", "gate": "human", "locks": ["specs/<id>/glossary.csv"] },
    { "status": "translating",       "do": "translator" },
    { "status": "checked",           "gate": "check", "run": ["checks/keys.js", "checks/placeholders.js", "checks/length.js", "checks/glossary.js"] },
    { "status": "in-review",         "do": "loc-reviewer", "gate": "rubric", "rubric": "rubrics/style.md" },
    { "status": "result-approved",   "gate": "human" },
    { "status": "done" }
  ],
  "deliverable": "translation.json 의 target 파일들"
}
```

- 요청서는 개발과 같은 `specs/<id>/spec.md` (머리말 `playbook: translation`). 원문·번역 파일 쌍과 글자 수 제한은 `specs/<id>/translation.json`, 용어집은 `specs/<id>/glossary.csv`.
- 역할 지침은 플레이북 폴더의 `roles/<역할>.md`. 키트 `roles/` 에 없으면 내장 플레이북 `roles/` 에서 찾는다 (`role-meta.sh` 의 `role_file_of`, `role-meta.js` 의 `fileOf`). 그래서 플레이북 역할 이름은 키트 역할·다른 플레이북 역할과 겹치면 안 된다 (`ak playbook check` 가 거부).
- 검사 스크립트는 작업 폴더에서 `AK_TASK_ID`(작업 id)를 받아 `specs/<id>/translation.json` 을 읽는다 (`ak playbook run translation checked . '<id>'`).

- `independent`: 같은 엔진이 맡으면 안 되는 역할 짝. 지금 `team.sh` 의 "테스트 작성자 ≠ 구현자" 규칙을 일반화한 것이다.
- `locks`: 이 관문을 지난 뒤 작업자가 바꾸면 커밋이 막힌다. dev 의 `tests-approved` + `TEST_GLOBS` 와 같은 구조다.
- `worktree`: 이 단계를 기능별 작업 폴더에서 할지. 문서 한 편처럼 충돌 걱정이 없으면 `false`.
- `step`: 진행 단계 번호 (`/ak:status plan` 표). `alt`: 다른 상태 대신 오는 상태 (예: `review-skipped` 는 `review-passed` 대신). `optional`: 건너뛸 수 있는 단계 (예: GitHub 연동의 `ready`·`pushed`). `gate: command` + `command`: 사용자만 입력하는 스킬로 넘어가는 단계 (dev 의 `done` = `/ak:finish`).

### 4.3 dev 플레이북

지금 흐름을 그대로 옮겨 적은 것이다 (`kit/reference/playbooks/dev/playbook.json`, `ak playbook show dev`). `draft → approved(human) → tests-draft → tests-approved(human, locks: TEST_GLOBS) → implementing → in-review(rubric: reviewer) → review-passed | review-skipped → documented → (ready → pushed) → done(command: /ak:finish)`, 그리고 `draft` 에서 `no-change` 로 닫기. 전체 테스트 실행은 지금처럼 구현 단계 안에서 지휘자가 한다. `spec.md` 에 `playbook:` 이 없으면 `dev` 로 본다. 그래서 기존 프로젝트는 아무것도 바뀌지 않는다.

## 5. 흐름

```
/ak:task 이 게임 대사 파일을 일본어로 옮겨 줘
  1. 지휘자가 일을 읽고 플레이북을 고른다
     - 맞는 것이 있으면 그것 (translation)
     - 애매하면 후보 2~3개를 보여 주고 묻는다
     - 없으면 즉석 편성안을 만든다 (8절)
  2. 편성안을 보여 준다: 역할 → 엔진·모델, 단계, 관문, 결과물, 예상 위임 횟수
  3. 요청서(brief.md)를 쓰고 되읽기 검사 → 사용자가 /ak:approve <id>
  4. 단계마다 역할에 위임 (delegate.sh <역할> …) → 관문 통과 → 다음 단계
     - human 관문마다 사용자가 /ak:approve <id>
  5. 결과물을 모아 보여 주고, 마지막 승인 뒤 /ak:finish <id>
```

- `/ak:spec` 은 지금처럼 dev 플레이북으로 바로 시작한다. `/ak:task` 는 플레이북을 고르는 입구다. 일반 대화로 "번역해 줘"라고 해도 `/ak:task` 가 불리게 스킬 설명을 쓴다.
- `/ak:status`·`/ak:resume`·`/ak:autopilot` 은 `playbook` 머리말을 보고 그 플레이북의 단계표로 다음 할 일을 계산한다.

## 6. 관문(검증) 세 종류

| 관문 | 누가 판정 | 통과 조건 | 쓰는 곳 |
|---|---|---|---|
| `check` | 키트가 검사 스크립트 실행 | 종료코드 0 | 테스트 통과, 자리표시자·태그·글자 수, 빠진 키, 깨진 링크, 문서 렌더링 |
| `rubric` | 작성자와 **다른 엔진**의 읽기 전용 역할 | 기준표 항목별 판정이 모두 통과, 또는 지적을 고친 뒤 다시 채점 | 번역 어투, 기획서 빈틈, 보고서 사실 확인 |
| `human` | 사용자 | 직접 입력한 `/ak:approve <id>` | 요청서·잠금 파일 확정, 최종 결과 |

- `check` 스크립트는 플레이북 폴더의 것만 키트가 실행한다. 작업자는 검사 스크립트를 바꿀 수 없다 (잠금 대상에 자동 포함).
- `rubric` 판정은 지금 리뷰의 `PASS / PASS_WITH_NOTES / CHANGES_REQUIRED` 형식을 그대로 쓴다. 채점 결과는 `specs/<id>/review.md` 에 남는다.
- 테스트로 확인할 수 없는 일(보고서 내용)은 `rubric` + `human` 으로만 검증한다. 이때 "기계로 확인하지 못한 범위"를 결과 보고에 반드시 적는다.

## 7. 승인 잠금 일반화 — 지켜야 할 것

바뀌는 것은 **어떤 상태값이 승인 대상인지**를 읽는 곳뿐이다.

- **이름 규칙 (2단계 구현)**: 사람 승인 관문의 상태값은 반드시 `approved` 이거나 `-approved` 로 끝난다 (`tests-approved`, `glossary-approved`, `result-approved`). 거꾸로 그런 이름은 반드시 사람 승인 관문이다. `ak playbook check` 가 두 방향을 모두 검사한다.
- `pre-commit` 은 **플레이북 파일을 읽지 않고** 이 이름만 보고 승인 토큰을 요구한다. 키트를 설치하지 않은 팀원 PC 에서도 같은 검사를 하기 위해서다. 그래서 에이전트가 플레이북을 고쳐 관문을 빼도 훅의 판단은 바뀌지 않는다. 토큰 형식·검증(`approval-verify.js`)은 그대로다.
- 진행이 시작된 작업(`draft` 를 지난 스펙)은 `playbook:` 을 바꿀 수 없다. 다른 플레이북으로 옮겨 관문을 피하지 못하게 하기 위해서다.
- 훅이 단계 순서를 모르는 플레이북의 스펙은 상태를 바꾸지 못하게 막는다 (모르는 흐름은 통과시키지 않음).
- **개발이 아닌 내장 플레이북 (4단계 구현)**: 훅에 단계 순서표(`pb_order`)와 잠금표(`pb_locks`)를 박아 둔다 (키트 자체 시험이 `playbook.json` 과 같은지 대조). 앞으로는 한 단계씩만 갈 수 있고(건너뛰기 거부), 뒤로는 자유롭다. 잠금 파일은 상태가 그 승인 단계 이상인 동안 바꿀 수 없고, 상태를 승인 앞으로 되돌리는 커밋에서만 함께 바꿀 수 있다 (그러면 다시 승인받아야 한다).
- 키트가 강제하는 **최소 규칙** (플레이북 검증에서 거부):
  - 작업자에게 맡기기 전에 `human` 관문이 하나 이상 있다.
  - 마지막 상태(`done`)는 사용자 전용 명령(`command`, dev 의 `/ak:finish`) 관문이거나, 바로 앞(건너뛸 수 있는 단계 제외)이 `human` 관문이다.
  - `rubric` 관문의 판정 역할은 `readonly: true` 이고, 결과물을 만든 역할과 `independent` 로 묶여 있다.
  - dev 플레이북의 `tests-approved` 잠금은 다른 플레이북이 덮어쓸 수 없다.
- push·merge 규칙(`/ak:push`·`/ak:merge` 직접 입력)과 gitleaks `--redact` 는 플레이북과 상관없이 그대로다.

## 8. 즉석 편성 (맞는 플레이북이 없을 때)

1. 지휘자가 `specs/<id>/playbook.json` 초안과 역할 지침을 쓴다. 역할은 가능한 한 기존 역할(내장 플레이북의 역할)을 재사용한다.
2. `ak playbook check <id>` 가 7절 최소 규칙과 형식을 검사한다. 통과하지 못하면 사용자에게 보여 주지 않는다.
3. 사용자는 편성안과 함께 승인한다 (첫 `human` 관문). 승인 뒤 이 파일은 잠긴다.
4. 일이 끝나면 회고(`/ak:retro`)에서 "플레이북으로 저장할까요?"를 묻는다. 저장하면 프로젝트 `.agents/playbooks/<이름>/` 에 둔다. 키트 내장으로 옮기는 것은 키트 개발자가 한다.

즉석 편성의 `check` 관문은 프로젝트 안 스크립트를 실행하게 된다. 그래서 첫 승인 화면에 실행할 스크립트 목록과 내용 요약을 반드시 보여 준다.

## 9. 역할 배정 (`/ak:team`)

- `agents.conf` 의 지금 변수(`TEST_WRITER=…`)는 dev 역할용으로 그대로 둔다.
- 다른 플레이북 역할도 같은 모양의 대문자 키로 적는다 (예: `TRANSLATOR=agy`, `LOC_REVIEWER=codex`). 4단계에서 처음 안(`ROLE_<플레이북>_<역할>`)을 바꿨다: 역할 이름을 키트 전체에서 겹치지 않게 했으므로 접두사가 필요 없고, `delegate.sh` 의 키 계산·`<엔진>_MODEL_<역할>`·Codex 추론 강도가 그대로 맞는다. 없으면 역할 머리말의 `default_engine` (번역 = `role:implementer`, 용어 정리 = `role:test-writer`, 현지화 검토 = `role:reviewer`), 그것도 없으면 `claude`.
  - 이름에 `KEY`·`SECRET`·`TOKEN` 이 들어가지 않게 한다 (Codex 가 지운다). 역할 이름 검사에서 거부한다.
- `team.sh` 는 개발 역할 + 내장 플레이북의 역할(`reference/playbooks/*/roles/`)을 알아본다 (`get`·`set`·`model`·`fallback`). 배정표에는 플레이북 역할을 직접 정했을 때만 보인다 (`show --all` 이면 늘). 플레이북의 `independent` 짝이 같은 엔진이면 확인 필요(종료코드 4)다 — 개발의 "리뷰어 = 구현자" 와 같은 무게. 프리셋·자동 배정(`team auto`)은 개발 역할만 다룬다.
- Claude 지휘자에서 claude 엔진이 맡는 새 역할은 범용 서브에이전트 `ak-worker` 로 처리한다 (3단계 구현). 지금처럼 역할마다 서브에이전트 파일을 늘리지 않는다. 읽기 전용 역할은 도구를 `Read, Glob, Grep` 으로 줄인 `ak-worker-readonly` 를 쓴다. 키트 서브에이전트는 전역 `~/.claude/agents` 에 설치되므로, 사용자 것과 겹치지 않게 `ak-` 를 붙였다. `delegate.sh` 가 종료코드 3 과 함께 `ROLE_FILE: <지침 경로>` 줄을 알려 주고, 지휘자는 그 줄을 프롬프트 첫 줄에 넣는다.

## 10. 저장 위치

- 작업 하나는 지금처럼 `specs/<id>/` 에 둔다. `spec.md` 머리말에 `playbook: translation` 한 줄이 더해진다. 플레이북마다 요청서 틀(`brief.md` 등)이 다를 수 있지만 머리말 항목(`id`·`status`·`playbook`·`depends_on`)은 같다. 그래서 `feature-state.js`·`plan`·`status` 가 한 방식으로 읽는다.
- 결과물은 플레이북의 `deliverable` 경로에 둔다.
- 코드가 없는 프로젝트를 위해 `/ak:new-project` 에 "개발이 아닌 작업 폴더" 선택지를 둔다. 테스트 명령·`TEST_GLOBS` 없이 만들고, 기본 플레이북을 고르게 한다.

## 11. 도입 순서

각 단계는 따로 출시하고, 단계마다 기존 자체 시험이 그대로 통과해야 한다.

| 단계 | 버전 | 내용 | 사용자에게 바뀌는 것 |
|---|---|---|---|
| 1 | 1.72.0 | 역할 머리말 도입. `delegate.sh`·`delegate-herdr.sh`·`team.sh` 의 이름 분기를 머리말 읽기로 교체 | 없음 |
| 2 | 1.73.0 | 플레이북 형식·검증(`ak playbook check`), dev 플레이북 작성. `feature-state.js` 가 단계 번호를 dev 플레이북에서 읽음. 승인 훅은 이름 규칙(7절)으로 승인 관문을 알아보고, 모르는 플레이북은 막음. 잠금(`implementation.js`)은 dev 의 `TEST_GLOBS` 그대로 두고 4단계에서 일반화 | 없음 (`[프로젝트]` 훅 갱신) |
| 3 | 1.74.0 | `check` 관문 실행기(`ak playbook run`: 플레이북 폴더 안 `.js` 만, 시간 제한·출력 가림), `rubric` 관문(`ak playbook rubric`·`verdict`, 리뷰 판정 형식 재사용), 범용 `ak-worker`·`ak-worker-readonly` 서브에이전트 | 없음 |
| 4 | 1.75.0 | `translation` 플레이북, `/ak:task` 스킬, `/ak:team` 의 플레이북 역할 배정, 승인 훅의 순서·잠금 검사, 진행 판정(`ak plan`·`resume`·`state`)의 플레이북 작업 처리 (구현) | 번역 작업 가능 (`[프로젝트]` 훅 갱신) |
| 5 | 1.76.0 | `planning`·`report` 플레이북 (조사 역할 `researcher` 를 함께 씀, 문서 검사는 `reference/playbooks/_lib/doc.js` 공용), `/ak:new-project` 의 작업 폴더(`reference/new-workspace.md`, `templates/workspace/AGENTS.md`, `PROJECT_KIND="work"` — 점검표·업그레이드가 개발용 항목을 다루지 않음) (구현) | 기획·보고서 작업 가능 (`[프로젝트]` 훅·project.conf) |
| 6 | 1.77.0 | 즉석 편성 (`custom` 플레이북 + 작업별 편성 파일 `team.json`·`roles/`), 회고에서 편성 저장(`.agents/teams/`) (구현) | 아무 일이나 편성 시도 (`[프로젝트]` 훅) |

1~3단계는 사용자에게 보이는 변화 없이 안쪽 구조만 바꾼다. 여기서 dev 흐름이 깨지지 않는 것을 확인한 뒤에 새 플레이북을 더한다.

### 자체 시험에 더할 것
- 1단계: 머리말이 없는 옛 역할 파일, `readonly` 역할이 파일을 바꿨을 때 종료코드 5, `write_scope` 밖 수정 때 종료코드 6.
- 2단계: `playbook` 이 없는 기존 스펙이 dev 로 동작, 관문 상태로 바꾸는 커밋이 토큰 없이 막힘, 승인 뒤 플레이북 파일 수정이 막힘, 최소 규칙을 어긴 플레이북 거부.
- 3단계: `check` 스크립트 실패 때 다음 단계로 못 감, `rubric` 판정 역할과 작성 역할이 같은 엔진이면 `/ak:team` 이 거부.
- 4단계 (구현): 번역 플레이북 형식 통과, 훅 순서표·잠금표 = `playbook.json`, 훅이 건너뛰기·토큰 없는 승인·잠긴 용어집 변경을 막음, 되돌리는 커밋에서는 허용, 기계 검사가 빠진 키·자리표시자·줄바꿈·글자 수·용어집을 잡음, 상태표·계획·이어 하기가 번역 작업을 읽음, 플레이북 역할 배정·짝 경고·위임(`ROLE_FILE`, 읽기 전용 샌드박스), 맡기기 전부터 바뀌어 있던 파일은 쓰기 범위 위반이 아님.

### 5단계에서 정한 것
- 역할은 다른 내장 플레이북의 것을 가져다 쓸 수 있다 (`report` 가 `planning` 의 `researcher` 를 씀). 지침 파일은 한 곳에만 두고, 이름이 겹치지 않게 하는 규칙(4단계)은 그대로다.
- 검사 스크립트는 플레이북 폴더 안에만 두되(7절), 내장 플레이북끼리 공용 모듈(`_lib/`)을 `require` 할 수 있다. `_lib` 은 이름 규칙에 맞지 않아 플레이북 목록에 나오지 않는다.
- 보고서의 "수치에는 인용" 검사는 단위가 붙은 숫자(%, 원, 명, 배 …)와 천 단위 쉼표 숫자만 본다. 날짜(2026-12-17)는 뺀다. 나머지 사실 확인은 채점(`fact-checker`) 몫이다.

### 6단계에서 정한 것 (8절을 이렇게 구현)
- 편성마다 새 플레이북을 만들지 않는다. 단계·관문은 고정된 내장 `custom` 플레이북(편성 짜기 → 승인 → 진행 → 기계 검사 → 결과 검토 → 결과 승인)이 정하고, 작업마다 바뀌는 것(누가·무엇을·어떤 순서로·어디에 쓰는지)만 `specs/<id>/team.json` 에 둔다. 그래서 승인 훅·순서·최소 규칙은 다른 플레이북과 똑같이 검사된다.
- 8절의 "프로젝트 안 스크립트 실행" 위험은 없앴다: 즉석 편성의 기계 검사는 키트 내장 검사를 **이름으로만** 고른다. 작업자·지휘자가 쓴 스크립트는 어떤 관문에서도 실행하지 않는다.
- 쓰기 범위는 편성의 `out` 으로 `delegate.sh` 가 강제한다 (Claude 서브에이전트로 맡긴 경우는 지휘자가 `git status` 로 확인). 요청서·편성 파일·키트 설정 폴더는 `out` 이 될 수 없다.
- 저장한 편성은 `.agents/teams/<이름>/` (플레이북이 아님). 다음 작업의 초안일 뿐 승인을 건너뛰게 하지 않는다. 프로젝트 플레이북(`.agents/playbooks/`)은 아직 만들지 않는다.

## 12. 위험과 대책

| 위험 | 대책 |
|---|---|
| 일반화하다 dev 흐름이 깨짐 | 1~3단계는 동작을 바꾸지 않는 이전만. 기존 자체 시험 전부 통과가 출시 조건 |
| 에이전트가 쓴 플레이북으로 승인 잠금 우회 | 7절 최소 규칙 검증, 승인 뒤 플레이북 잠금, 검사 스크립트 내용 사용자에게 공개 |
| 역할이 늘어 `/ak:team` 이 복잡해짐 | 켜진 플레이북의 역할만 보여 줌. 기본 엔진이 있으면 설정하지 않아도 동작 |
| `rubric` 채점이 관대해 품질 보장이 약함 | "기계로 확인하지 못한 범위"를 결과에 필수로 적음. 최종 `human` 관문 필수 |
| WORKFLOW.md 가 길어짐 (세션마다 실림) | 플레이북 안내는 `PLAYBOOK.md` 에 두고 해당 작업 때만 읽게 함. WORKFLOW.md 에는 한 단락만 |
| 엔진 4개 모두에서 동작 확인 필요 | 역할 지침은 지금처럼 프롬프트에 넣어 전달하므로 엔진 쪽 변경 없음. Codex 지휘자용 `ak playbook …` 예시는 작은따옴표 규칙을 지킴 |

## 13. 결정한 것

1. **입구: 새 스킬 `/ak:task`.** `/ak:spec` 은 지금처럼 dev 플레이북으로 바로 시작한다. `/ak:spec` 에는 설계 자동 호출·구현 계획·되읽기 검사처럼 개발 전용 절차가 많아서, 플레이북 고르기까지 넣으면 개발 요청마다 불필요한 판단이 끼어든다. `/ak:task` 는 고르는 일만 하고, 개발 일이면 `/ak:spec` 으로 넘긴다.
2. **즉석 편성(8절)은 6단계에.** 에이전트가 관문을 정하고 프로젝트 안 스크립트까지 실행하는 가장 위험한 기능이다. 내장 플레이북을 먼저 써 봐야 재사용할 역할과 최소 규칙이 충분한지 알 수 있다. 그 전까지 맞는 플레이북이 없으면 `/ak:task` 가 그렇다고 알리고 가장 가까운 플레이북이나 `/ak:quick` 을 권한다.
3. **worktree: 개발이 아닌 플레이북은 기본으로 끈다.** 동시에 할 일이 없는 보고서·기획서에는 번거롭기만 하다. 잠금 파일은 worktree 없이도 `pre-commit` 이 커밋마다 검사하므로 보호는 같다. 4단계에서 번역도 worktree 없이 가기로 바꿨다: 언어마다 작업을 따로 열면(작업 하나 = 목표 언어 하나) 번역 파일이 서로 겹치지 않아 메인 체크아웃에서 동시에 진행할 수 있다. 메인 체크아웃에 사용자가 고치던 파일이 있어도 쓰기 범위 검사(`delegate.sh` 종료코드 6)는 맡기기 전부터 바뀌어 있던 파일을 빼고 본다. `worktree: true` 는 형식에 남겨 두고 필요한 플레이북이 생기면 그때 쓴다.
5. **역할 키: 접두사 없는 대문자 (`TRANSLATOR`).** 9절 참고 (4단계에서 바꿈).
4. **첫 비개발 플레이북: 번역(`translation`).** 기계 검사가 많아 시험하기 가장 쉽다.
