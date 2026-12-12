---
name: status
description: 프로젝트의 기능별 파이프라인 진행 상황(스펙 상태, worktree, 브랜치)을 표로 보여주고 다음 할 일을 제안한다.
---

# /status

1. `bash ~/.agent-kit/bin/state.sh` 로 저장소·기능·외부 실행·저널 상태를 한 번에 읽는다.
2. 필요하면 `specs/*/spec.md` 의 frontmatter(depends_on, parallel_safe)를 추가로 본다.
3. 표로 보여준다: id | 제목 | 상태 | worktree 유무 | 보류 사유 | 다음 행동.
4. 상태와 실제 git 상태가 어긋나거나 의존성 순환·선행 기능 대기가 있으면 보류 사유와 해결 순서를 함께 표시한다.
4-1. `state.sh` 에 확인하지 않은 자리 비움 보고서가 있으면 `/endpilot` 으로 확인하자고 안내한다.
5. `.agents/lessons.md` 의 "기능별 기록" 최근 5줄로 **하네스 성적표**를 한 줄 요약한다 (예: "최근 5개 기능: 리뷰 평균 1.4회, 설계 변경 2건, 교정 0건 — 개선 중"). `candidate` 교훈이 3개 이상 쌓였으면 `/retro all` 을 제안한다.
6. `bash ~/.agent-kit/bin/usage.sh` 로 남은 사용량을 한 줄씩 요약한다 (예: "사용량: Claude 5h 34%·7d 12% / Codex 5h 39%·7d 15% / agy 62% 남음"). 90% 이상인 창이 있으면 ⚠ 와 함께 `/quota` 를 제안한다. 프로젝트 위임 통계가 필요하면 `/stats` 로 안내한다.
6-0. state.sh 의 "키트 버전" 줄을 그대로 보여 준다. 프로젝트 버전이 낡았거나 기록이 없으면 `/upgrade-project` 를 제안한다.
6-1. `bash ~/.agent-kit/bin/team.sh show` 로 역할 배정을 한 줄로 요약한다 (예: "배정: 테스트 codex · 구현 agy(neon-high) · 리뷰 codex · 문서 agy(carbon-low)"). 규칙 경고가 있으면 함께 보여 주고 `/team` 을 제안한다.
7. 중단된 흔적(외부 실행 중단, 병합 진행 중, 미커밋 변경이 남은 worktree)이 있으면 `/resume` 을 제안한다.
8. 지금 할 수 있는 다음 행동을 1~3개 제안한다 (실행 전 단계·역할·병렬 묶음을 미리 보려면 `/plan` 안내, 예: "`002` `003` 은 tests-approved 이고 병렬 안전 → `/implement 002 003`").
