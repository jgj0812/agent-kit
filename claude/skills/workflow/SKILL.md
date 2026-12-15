---
name: workflow
description: 프로젝트의 독립 검토, 코드 정리, 브라우저 검증, 문서와 PR 초안 작성 방식을 조회하거나 설정한다.
argument-hint: "[show | preset full|balanced|lean | reset | 항목 값 [--once]]"
---

# 진행 방식

요청한 인자만 검증해 `ak workflow` 로 실행하고 결과를 보여 준다. 인자가 없으면 조회만 한다.
spec-review·design-review·review는 on/off/ask, simplify는 auto/off/ask, docs·github는 delegate/direct다.
browser-test는 auto/on/off이며 모든 프리셋에서 auto다. 필수 E2E와 품질 검사는 유지한다.
preset은 진행 항목을 덮어쓰고 reset은 프로젝트 설정과 대기 중인 일회 설정을 지운다. 이미 귀속된 설정은 유지한다.
Codex solo에는 balanced를 추천하되 자동 적용하지 않는다. 역할 배정과 승인 규칙은 그대로다.
작업 시작과 생략 절차는 WORKFLOW.md를 따른다. 조회·설정만으로 begin을 실행하지 않는다.
