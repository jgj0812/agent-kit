---
name: workflow
description: 프로젝트의 독립 검토, 코드 정리, 브라우저 검증, 문서와 PR 초안 작성 방식을 조회하거나 설정한다.
argument-hint: "[show | preset full|balanced|lean | reset | 항목 값 [--once]]"
---

# 진행 방식

요청한 인자만 검증해 `ak workflow` 로 실행하고 결과를 보여 준다. 인자가 없으면 조회만 한다.
spec-review·design-review·review는 on/off/ask, simplify는 auto/off/ask, docs·github는 delegate/direct다.
browser-test는 auto/on/off이며 모든 프리셋에서 auto다. 필수 E2E와 품질 검사는 유지한다.
preset은 구현 방식을 보존하며 나머지 항목을 덮어쓰고 reset은 프로젝트 설정과 대기 중인 일회 설정을 지운다. 이미 귀속된 설정은 유지한다.
Codex solo에는 balanced를 추천하되 자동 적용하지 않는다. 역할 배정과 승인 규칙은 그대로다.
작업 시작과 생략 절차는 WORKFLOW.md를 따른다. 조회·설정만으로 begin을 실행하지 않는다.

ak workflow implementation auto|direct|delegate [--once]. 팀 구성 때 AK_NEW_SOLO에 지휘 엔진을 기록한다. 신규 단독은 auto, 기존·혼합은 delegate가 기본이다. 프로젝트 지정값을 우선하며 프리셋 변경에도 보존한다. auto는 단독의 단일 기능·버그만 직접 구현하고 direct는 단독에서 순차 실행한다. quick은 그대로다.

ak workflow parallel off|auto [--once]. 기본 off. 계획 승인 전 독립 작업에만 "- 병렬: 계약 확정, 테스트 독립, 환경 격리" 한 줄과 쉼표로 나눈 정확한 파일 경로를 적는다. direct는 항상 순차, auto·delegate는 parallel auto일 때만 작업 병렬 위임이 가능하다. 선행 통합·파일 분리·공유 계약·포트와 데이터 격리·독립 테스트를 재확인하고 모호하면 동일 구현자가 순차 처리한다.
구현 2단계에서 delegate로 결정되면 ak steps '<id>' parallel start로 순서상 최대 세 작업 폴더를 만들고 각각 출력된 impl 브랜치와 폴더만 사용하도록 지정한다. 기능 간 동시 실행까지 합쳐 기존 한도를 지킨다. 작업별 관련 테스트와 AK-Step·AK-Test를 담은 커밋 하나를 확인하고 ak steps '<id>' parallel ready T1로 기록한다. 실패하면 fail T1, 남은 변경 확인 후 해당 작업만 retry T1. 재개 시 ak steps '<id>'로 중복 호출을 피한다. 통과한 순서가 아닌 계획 순으로 integrate T1을 실행한다. 범위 이탈·충돌·기록 불일치는 보류한다. 다음 묶음도 조건을 확인하고 전체 통합 후 기능 단위 검증과 리뷰만 진행한다.

ak workflow challenge off|auto|on [--once]. 기본 off에서도 첫 검토에서 가정·실패 조건·대안·호환성·복구 가능성을 확인한다. 인증·권한, 데이터 이관, 기존 API 호환성, 핵심 아키텍처, 복구가 어려운 변경, 공통 계약 변경은 고위험이다. auto는 고위험만, on은 모든 설계에 독립 반론을 더한다. design-review off 또는 ask 거절이면 두 호출 모두 생략한다.
