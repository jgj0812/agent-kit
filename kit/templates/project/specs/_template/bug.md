---
id: {{ID}}
type: bug
title: {{TITLE}}
status: draft          # draft → tests-draft → tests-approved → implementing → (in-review → review-passed | review-skipped) → documented → done · 검토 결과 바꿀 것 없음: draft → no-change
severity: medium       # critical(데이터 손실·사용 불가) / high / medium / low
depends_on: []
parallel_safe: true
updated: {{DATE}}
---

# [버그] {{TITLE}}

## 현상
- 실제 결과:
- 근거 (민감정보를 가린 오류·로그·코드 위치):

## 재현 절차
1. 
2. 
- 재현 환경: <!-- OS, 앱 버전/커밋, 데이터 조건 -->
- 재현 빈도: 항상 / 가끔(조건) 

## 기대 동작

## 원인 분석
<!-- 코드 위치와 원인 추정. 확실하지 않으면 "추정"이라고 쓴다 -->

## 수용 기준 (Acceptance Criteria)
- **AC-1**: 재현 절차를 따라도 현상이 일어나지 않고, 기대 동작대로 된다.
- **AC-2**: <!-- 같은 원인으로 생길 수 있는 인접 케이스 -->

## 수정 범위
- 고칠 곳: 
- 건드리지 않을 곳: 

## 설계 반영
<!-- 대부분 "해당 없음". 설계 문서가 틀렸거나 바뀌어야 하면 이 버그는 /design-change 또는 /spec 으로 다룬다 -->
- 해당 없음

## 사용자 문서 영향
- 매뉴얼: <!-- 문제 해결 항목 추가·수정이 필요하면 적는다. 없으면 "없음" -->
- CHANGELOG 분류: 수정

## 수정 검증
- 회귀 테스트와 전체 검증 결과 (수정 후 보고서에 기록):

## 변경 이력
- {{DATE}}: 보고
