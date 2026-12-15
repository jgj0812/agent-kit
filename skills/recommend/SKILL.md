---
name: recommend
description: "완료 기록과 기술 스택으로 진행 방식·팀·전문 팩 변경을 추천한다."
argument-hint: "[workflow|team|pack|역할] [--days 일수]"
---

ak recommend [workflow|team|pack] 또는 ak workflow recommend로 조회한다. 기본 30일, 기능·버그를 나누고 AC 번호 수(2개 이하·3~5개·6개 이상)로 규모를 추정한다. 비교군별 완료 작업 5건부터 제안하며 명확한 기술 스택은 예외다. 표본 수와 한계를 함께 보여준다. 같은 조건에서 명시적으로 실행한 ak eval compare 결과는 .agents/runs/eval.json에 보관한 경우만 읽는다. 추천은 설정을 자동 변경하지 않는다.

대상을 지정했다면 해당 인자를 넣어 ak recommend --json을 실행한다. 무인 실행이면 --unattended를 추가해 기록하고 사용자 확인까지 유지한다. 평가·추가 모델은 호출하지 않는다. 추천이 있으면 현재→추천, 근거·표본·한계를 보여주고 전체 적용·개별 적용·유지를 선택받는다. 프리셋은 각 항목 변화도 먼저 비교한다. 승인한 항목만 기존 workflow·team·pack 명령으로 하나씩 적용하고 조회로 대조한다. 충돌·추가 확인 시 보류한다. 명시적으로 거절한 항목마다 ak recommend --reject '<번호>'로 기록한다. 무응답은 거절로 간주하지 않는다. 승인 잠금과 필수 검사는 유지한다.
