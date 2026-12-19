---
name: workflow
description: 사용자가 "리뷰 빼고 빠르게", "꼼꼼하게 진행해", "프론트엔드 팩 켜 줘", "설정 추천해 줘" 라고 할 때 쓴다. 진행 방식을 보거나 바꾸고, 전문 팩(pack)을 켜고 끄며, 기록으로 설정을 추천(recommend)한다.
argument-hint: "[show [id] | preset full|balanced|lean [--once] | reset | 항목 값 [--once] | pack ... | recommend [workflow|team|pack|역할] [--days 일수]]"
---

# /workflow — 진행 방식·전문 팩·설정 추천

인자: $ARGUMENTS — 첫 낱말이 `pack` 이면 "전문 팩", `recommend` 면 "설정 추천", 그 밖은 "진행 방식" 절을 따른다. 인자 없이 말로 불렸으면 사용자가 팩 켜기·끄기를 요청하면 pack, 설정 추천을 요청하면 recommend 다.

## 진행 방식
요청한 인자만 검증해 `ak workflow` 로 실행하고 결과를 보여 준다. 인자가 없으면 조회만 한다.
spec-review·design-review·review는 on/off/ask, simplify는 auto/off/ask, docs·github는 delegate/direct다.
browser-test는 auto/on/off이며 모든 프리셋에서 auto다. 필수 E2E와 품질 검사는 유지한다.
preset은 implementation과 팩을 보존하고 나머지 진행 항목을 덮어쓴다. reset은 프로젝트 설정과 대기 중인 일회 설정을 지운다. 이미 귀속된 설정은 유지한다.
프리셋 변경 추천은 아래 "설정 추천" 의 근거를 따른다. 역할 배정과 승인 규칙은 그대로다.
작업 시작과 생략 절차는 WORKFLOW.md를 따른다. 조회·설정만으로 begin을 실행하지 않는다.

- **구현 주체** `ak workflow implementation auto|direct|delegate [--once]`: 팀 구성 때 AK_NEW_SOLO에 지휘 엔진을 기록한다. 신규 단독은 auto, 기존·혼합은 delegate가 기본이다. 프로젝트 지정값을 우선하며 프리셋 변경에도 보존한다. auto는 단독의 단일 기능·버그만 직접 구현하고 direct는 단독에서 순차 실행한다. quick은 그대로다.

- **작업 병렬** `ak workflow parallel off|auto [--once]`: 기본 `off`. 계획 승인 전 독립 작업에만 "- 병렬: 계약 확정, 테스트 독립, 환경 격리" 한 줄과 쉼표로 나눈 정확한 파일 경로를 적는다. direct는 항상 순차, auto·delegate는 parallel auto일 때만 작업 병렬 위임이 가능하다. 선행 통합·파일 분리·공유 계약·포트와 데이터 격리·독립 테스트를 재확인하고 모호하면 동일 구현자가 순차 처리한다.

- **설계 독립 반론** `ak workflow challenge off|auto|on [--once]`: 기본 `off`. `auto` 는 고위험 설계만, `on` 은 모든 설계에 독립 반론 검토를 더한다. 고위험 기준과 실행 절차는 `design` 스킬 3절.

## 전문 팩 (`pack`)
확인은 `ak pack list`·`ak pack status`·`ak pack info documents`, 켜고 끄기는 `ak pack enable frontend browser`·`ak pack disable documents` (`all` 은 전체, `reset` 은 초기화). 메인 `.agents/project.conf` 의 `AK_PACKS="frontend,browser"` 를 모든 worktree에서 공유하며 기본은 비어 있다. 외부 팩 설치와 자동 업데이트는 지원하지 않는다.

`ak pack list` 와 `ak pack status` 를 보여 주고 필요한 팩과 도구를 설명한다. 사용자가 고른 변경만 실행하고 `ak pack status` 로 다시 대조한다. 팀·워크플로우 설정은 건드리지 않는다.

활성 팩을 사용할 때는 `ak pack info documents`로 역할을 확인하고 `ak pack guide documents conductor`처럼 필요한 지침만 읽는다.

## 설정 추천 (`recommend`)
`ak recommend [workflow|team|pack]` 또는 `ak workflow recommend` 로 조회한다. 기본 30일, 기능·버그를 나누고 AC 번호 수(2개 이하·3~5개·6개 이상)로 규모를 추정한다. 비교군별 완료 작업 5건부터 제안하며 명확한 기술 스택은 예외다. 표본 수와 한계를 함께 보여준다. 같은 조건에서 명시적으로 실행한 `ak eval compare` 결과는 `.agents/runs/eval.json` 에 보관한 경우만 읽는다. 추천은 설정을 자동 변경하지 않는다.

실행·보여 주기·적용·거절 기록은 `~/.aigongbang/reference/recommend.md` 절차를 따른다 (대상을 지정했으면 그 인자를 넣는다).
