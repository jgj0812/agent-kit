---
name: finish
description: 검증과 문서를 마친 기능을 main 에 머지하고, main 에서 전체 테스트를 확인한 뒤 worktree 와 브랜치를 정리한다.
argument-hint: "<기능 id>"
disable-model-invocation: true
---

# /finish

대상 기능: $ARGUMENTS

## 1. 확인 (메인 체크아웃, main 브랜치)
- spec 상태가 `documented` 인지 확인.
  - `review-passed` 또는 `review-skipped` 면 문서가 아직이므로 `docs` 스킬을 먼저 실행한다.
  - 그 밖의 상태나 미해결 수정 요구가 있으면 중단한다. 문서 완료 후 documented를 다시 확인한다.
- 메인 체크아웃에 커밋 안 된 변경이 없는지 확인.

## 1-1. 팀 모드(`GITHUB_FLOW=team`)일 때 — main 에 머지하지 않고 PR 준비만
`.agents/project.conf` 의 `GITHUB_FLOW` 가 `team` 이면 2~3단계(로컬 main 머지·worktree 삭제)를 **하지 않는다**:
1. 기능 worktree(`../<저장소>.worktrees/<id>`, `impl/<id>`)에 커밋 안 된 변경이 없는지 확인하고, 그 worktree 에서 전체 테스트·lint·빌드를 실행한다.
   - 실패 → 실패 내용을 보고하고 멈춘다.
2. 메인 체크아웃에서 `specs/<id>/spec.md` 상태를 `ready` 로 바꾸고 커밋한다 (`spec(<id>): ready for PR`).
3. worktree 와 `impl/<id>` 브랜치는 PR 머지 전까지 유지한다 (지우지 않는다).
4. 사용자에게 보고하고, PR 을 올리려면 **`/ak:push <id>`** (Codex 는 `$ak:push <id>`) 를 직접 입력하라고 안내한다. 여기서 끝낸다.

## 2. 시험 머지 → 전체 테스트 (off·solo 모드)
```bash
git switch main
git merge --no-ff --no-commit "impl/$ID"
```
- 충돌 시: 충돌 파일을 보여주고, 해결안을 제시한 뒤 사용자 동의를 받아 해결한다. 테스트 파일 충돌은 임의로 해결하지 않는다.
- 전체 테스트·lint·빌드를 실행한다.
  - 실패 → `git merge --abort` 하고 실패 내용을 보고한다. 원인이 다른 기능과의 상호작용이면 그 사실을 분명히 말한다.
  - 통과 → 계속.

## 3. 커밋과 정리
```bash
git commit -m "merge($ID): <기능 제목>"
```
- `specs/<id>/spec.md` 상태 `done`, `PRODUCT.md` 기능 목록 상태 갱신 후 커밋.
- 배포 대상은 버전·태그 확정 전에 `~/.agent-kit/reference/design/operations.md`의 출시 준비 항목을 점검한다. 미확인 사항과 복구 조건을 보고하고 출시 후 확인할 신호를 남긴다. 배포 권한을 추정하지 않는다.
- 버전을 붙여 배포할 시점이라고 사용자가 말하면, `CHANGELOG.md` 의 `[Unreleased]` 항목을 새 버전 제목(`## [x.y.z] - 날짜`)으로 옮기고 git 태그를 만든다. 버전 번호는 사용자에게 확인한다.
- **회고**: 정리하기 전에 `retro` 스킬을 이 기능 id 로 실행한다 (실행 기록·리뷰 회차가 지워지기 전에 신호를 모은다). 사용자가 "회고 건너뛰기"라고 하면 기능별 기록 한 줄만 남긴다.
- 정리:
  ```bash
  bash ~/.agent-kit/bin/wt-clean.sh "$ID"      # 이 기능의 키트 칸을 닫고 worktree 를 지운다 (재시도, 비면 <저장소>.worktrees 폴더도)
  git branch -d "impl/$ID" "tests/$ID"
  rm -f .agents/runs/$ID-*
  ```
  - 종료코드 4(커밋 안 된 변경): 무엇이 남았는지 보여 주고, 버려도 되는지 묻는다. 승낙하면 `wt-clean.sh "$ID" --force`.
  - 종료코드 1(폴더를 다 못 지움): Windows 에서 다른 프로그램(그 폴더를 연 에디터·탐색기·터미널, 개발 서버, rust-analyzer 등)이 파일을 쓰는 중이다. 출력의 안내를 전하고, 닫은 뒤 `wt-clean.sh "$ID"` 를 다시 실행하자고 한다. 브랜치 삭제와 기록 정리는 그대로 진행해도 된다.
  - 의존 서비스(`SERVICES_DOWN`)가 설정돼 있고 진행 중인 다른 기능이 없으면, 서비스를 내릴지 묻는다 (`bash ~/.agent-kit/bin/services.sh down`).

## 4. 보고
머지 결과와 남은 기능 목록(다음 P0/P1)을 보여주고, 다음 기능 `/spec` 또는 이미 준비된 기능의 `/implement` 를 제안한다.

기존 회고와 통계 수집 후 한 번만 ak recommend --json을 실행한다. 무인 실행이면 --unattended를 추가해 기록하고 사용자 확인까지 유지한다. 평가·추가 모델은 호출하지 않는다. 추천이 있으면 현재→추천, 근거·표본·한계를 보여주고 전체 적용·개별 적용·유지를 선택받는다. 프리셋은 각 항목 변화도 먼저 비교한다. 승인한 항목만 기존 workflow·team·pack 명령으로 하나씩 적용하고 조회로 대조한다. 충돌·추가 확인 시 보류한다. 명시적으로 거절한 항목마다 ak recommend --reject '<번호>'로 기록한다. 무응답은 거절로 간주하지 않는다. 승인 잠금과 필수 검사는 유지한다.
