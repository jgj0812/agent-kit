---
name: workflow
description: 프로젝트의 독립 검토, 코드 정리, 구현과 병렬 작업, 설계 반론, 브라우저 검증, 문서와 PR 초안 작성 방식을 조회하거나 설정한다.
argument-hint: "[show [id] | preset full|balanced|lean [--once] | reset | 항목 값 [--once]]"
---

# 진행 방식

요청한 인자만 검증해 `ak workflow` 로 실행하고 결과를 보여 준다. 인자가 없으면 조회만 한다.
spec-review·design-review·review는 on/off/ask, simplify는 auto/off/ask, docs·github는 delegate/direct다.
browser-test는 auto/on/off이며 모든 프리셋에서 auto다. 필수 E2E와 품질 검사는 유지한다.
preset은 implementation과 팩을 보존하고 나머지 진행 항목을 덮어쓴다. reset은 프로젝트 설정과 대기 중인 일회 설정을 지운다. 이미 귀속된 설정은 유지한다.
프리셋 변경 추천은 ak recommend workflow의 근거를 따른다. 역할 배정과 승인 규칙은 그대로다.
작업 시작과 생략 절차는 WORKFLOW.md를 따른다. 조회·설정만으로 begin을 실행하지 않는다.

ak workflow implementation auto|direct|delegate [--once]. 팀 구성 때 AK_NEW_SOLO에 지휘 엔진을 기록한다. 신규 단독은 auto, 기존·혼합은 delegate가 기본이다. 프로젝트 지정값을 우선하며 프리셋 변경에도 보존한다. auto는 단독의 단일 기능·버그만 직접 구현하고 direct는 단독에서 순차 실행한다. quick은 그대로다.

ak workflow parallel off|auto [--once]. 기본 off. 계획 승인 전 독립 작업에만 "- 병렬: 계약 확정, 테스트 독립, 환경 격리" 한 줄과 쉼표로 나눈 정확한 파일 경로를 적는다. direct는 항상 순차, auto·delegate는 parallel auto일 때만 작업 병렬 위임이 가능하다. 선행 통합·파일 분리·공유 계약·포트와 데이터 격리·독립 테스트를 재확인하고 모호하면 동일 구현자가 순차 처리한다.

ak workflow challenge off|auto|on [--once]. 기본 off에서도 첫 검토에서 가정·실패 조건·대안·호환성·복구 가능성을 확인한다. 인증·권한, 데이터 이관, 기존 API 호환성, 핵심 아키텍처, 복구가 어려운 변경, 공통 계약 변경은 고위험이다. auto는 고위험만, on은 모든 설계에 독립 반론을 더한다. design-review off 또는 ask 거절이면 두 호출 모두 생략한다.

ak recommend [workflow|team|pack] 또는 ak workflow recommend로 조회한다. 기본 30일, 기능·버그를 나누고 AC 번호 수(2개 이하·3~5개·6개 이상)로 규모를 추정한다. 비교군별 완료 작업 5건부터 제안하며 명확한 기술 스택은 예외다. 표본 수와 한계를 함께 보여준다. 같은 조건에서 명시적으로 실행한 ak eval compare 결과는 .agents/runs/eval.json에 보관한 경우만 읽는다. 추천은 설정을 자동 변경하지 않는다.
