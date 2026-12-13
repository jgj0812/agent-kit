---
name: checkpoint
description: "작업 중단 전후 커밋과 변경 파일 목록을 비교하거나 사용자가 요청한 복구 지점을 저장한다."
argument-hint: "[list|save|diff] [기능-id]"
---

# 복구 지점

1. 인자가 없으면 `ak checkpoint --json`으로 목록을 조회한다. 특정 기능은 `ak checkpoint list '003-search' --json`, 최신 기록과 현재 상태 비교는 `ak checkpoint diff '003-search' --json`을 쓴다.
2. 사용자가 저장을 요청한 경우에만 메인 체크아웃이나 해당 기능의 worktree에서 `ak checkpoint save '003-search' --json`을 실행한다. 저장·비교 대상이 불분명하면 ID를 확인한다.
3. 기록 시각, 브랜치, 커밋, 스펙 상태와 변경 목록을 요약한다. 위임 종료코드 0만으로 테스트 통과를 추정하지 않는다. 기록이 없으면 그대로 알린다.
4. 기능별 최근 30개만 보관하며 소스 원문은 저장하지 않는다. 같은 파일을 다시 편집한 경우 목록이 같을 수 있다. 파일을 덮어쓰거나 브랜치를 되돌리지 않는다.
