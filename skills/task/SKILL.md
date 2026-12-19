---
name: task
description: 사용자가 "이 게임 번역해 줘", "앱 기획서 써 줘", "이 자료로 보고서 만들어 줘", "팀으로 나눠서 해 줘" 라고 할 때 쓴다. 개발이 아닌 일(번역·기획서·보고서, 맞는 유형이 없으면 즉석 편성)을 역할별로 나눠 맡기고 승인 관문을 거쳐 결과를 낸다. 작업 id 를 주면 이어 한다.
argument-hint: "[작업 id | 하고 싶은 일]"
---

# /task — 작업 유형(플레이북)으로 일 나눠 하기

요청: $ARGUMENTS

전역 규칙 `~/.aigongbang/WORKFLOW.md` 의 위임·승인 원칙을 따른다. 개발(기능·버그)은 이 스킬이 아니라 `/spec`·`/bugfix` 다.

## 1. 이어 하기인지 확인
- 인자가 `specs/<id>/spec.md` 가 있는 작업 id 이고 머리말에 `playbook:` 이 있으면 이어 하기다. `ak resume '<id>'` 로 지금 상태와 다음 할 일을 읽고, `~/.aigongbang/reference/playbooks/<플레이북>/PLAYBOOK.md` 의 해당 절부터 따른다.
- 다음 할 일이 사람 승인이면 승인 요청 문구만 보여 주고 멈춘다 ("확인했으면 `/ak:approve <id>` 를 직접 입력해 주세요", Codex 는 `$ak:approve <id>`). 에이전트는 `-approved` 상태를 만들 수 없다.
- 사용자가 말로 불렀고 작업 id 가 없으면 새 작업으로 2절부터 한다.

## 2. 작업 유형 고르기
1. `ak playbook list` 로 내장 작업 유형을 본다. 요청에 맞는 것을 고른다:
   - 게임·앱 문자열 번역·현지화 → `translation`
   - 프로그램·서비스·기능을 어떻게 만들지 정하는 기획서 → `planning`
   - 자료를 모아 사실을 정리하는 업무·조사 보고서 → `report`
   - 기획인지 보고서인지 애매하면 사용자에게 묻는다 (기획 = 앞으로 할 일을 정함, 보고서 = 이미 있는 사실을 정리함).
   - 프로그램 기능 만들기·버그 고치기 → 이 스킬이 아니다. `/spec` 또는 `/bugfix` 를 안내하고 멈춘다.
   - 맞는 유형이 없으면 `custom`(즉석 편성): 이 일에 맞는 역할·순서·확인 방법을 지휘자가 짜고 사용자가 편성째 승인한다. 내장 유형과 비슷하면 먼저 그 유형을 권한다. `ak playbook teams` 에 저장된 편성이 있으면 초안으로 쓸지 묻는다.
2. 고른 유형을 `ak playbook check <유형>` 으로 확인한다 (실패하면 멈추고 출력 그대로 보고 — `ak update` 안내).
3. 키트 프로젝트인지 본다: `.agents/` 와 `specs/` 가 없으면 멈추고 안내한다 — 빈 폴더면 `/ak:new-project` 로 "작업 폴더"를 만들고, 이미 코드가 있는 저장소(번역할 게임 등)면 `/ak:adopt` (둘 다 사용자가 직접 입력).

## 3. 팀 보여 주기 (`custom` 은 건너뛰고 4절 — 팀은 PLAYBOOK.md 1절에서 짜서 보여 준다)
- `ak playbook show <유형>` 의 역할마다 `bash ~/.aigongbang/bin/team.sh get <역할>` 로 엔진을 읽어 표로 보여 준다: 역할 · 하는 일 · 엔진 · 사람 승인 지점.
- `bash ~/.aigongbang/bin/team.sh check` 경고(같은 엔진이 만들고 검토함)가 있으면 함께 보여 주고, 바꾸려면 `/team` 이라고 한 줄 안내한다. 사용자가 그대로 하자고 하면 그대로 간다.

## 4. 시작
`~/.aigongbang/reference/playbooks/<유형>/PLAYBOOK.md` 를 읽고 1절(요청서)부터 따른다. 절차에 적힌 것만 한다:
- 모르는 것은 묻는다. 목표 언어·대상 파일 같은 핵심을 추측으로 채우지 않는다.
- 역할 위임은 `bash ~/.aigongbang/bin/delegate.sh <역할> <작업 폴더> <프롬프트 파일> <결과 파일>` (`custom` 은 맨 앞에 `--task '<id>'`) 과 `~/.aigongbang/DELEGATE.md` 의 종료코드 표를 따른다. 종료코드 3 이면 안내대로 `ak-worker`(읽기 전용 역할은 `ak-worker-readonly`) 서브에이전트에 맡긴다.
- 기계 검사는 `ak playbook run <유형> <상태> . '<id>'`, 채점 기준표는 `ak playbook rubric <유형> <상태>`, 판정은 `ak playbook verdict <결과 파일>`.
- 승인 단계마다 멈춘다. 다음 단계는 사용자가 `/ak:approve <id>` 를 입력한 뒤에만.

## 5. 보고
단계를 마칠 때마다 짧게: 무엇을 했는지, 기계 검사·채점 결과, 다음 할 일(사용자 입력이 필요하면 "(직접 입력)" 표시).
