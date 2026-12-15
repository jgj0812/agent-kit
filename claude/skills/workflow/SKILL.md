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
