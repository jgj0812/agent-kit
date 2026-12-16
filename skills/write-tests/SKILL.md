---
name: write-tests
description: 사용자가 "테스트 만들어 줘", "테스트 먼저 써", "실패하는 테스트" 라고 할 때, 그리고 스펙이 승인된 뒤 쓴다. 승인된 스펙의 수용 기준을 실패하는 테스트(Red)로 만든다. 테스트 작성은 구현자와 다른 에이전트(agents.conf 의 TEST_WRITER)에게 맡기고 사용자 승인을 받는다.
argument-hint: "<기능 id>"
---

# /write-tests

대상 기능: $ARGUMENTS

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. 너는 지휘자다. 테스트를 직접 쓰지 않고 TEST_WRITER 에게 맡긴다.

## 0. 사전 확인 (메인 체크아웃, main 브랜치에서)
- `specs/<id>/spec.md` 의 `status` 가 `approved` 인지 확인. 아니면 멈추고 `/spec` 을 안내한다.
  예외: `type: bug` 인 스펙은 `draft` 에서 바로 진행한다 (`/bugfix` 는 버그 정의와 재현 테스트를 한 번에 승인받는다).
- `depends_on` 의 기능이 `done` 이 아니면 알린다 (진행 여부는 사용자에게 묻는다).
- 변수 준비:
  ```bash
  REPO="$(git rev-parse --show-toplevel)"; NAME="$(basename "$REPO")"; ID="<id>"
  WT="$REPO/../$NAME.worktrees/$ID"
  mkdir -p "$REPO/.agents/runs"
  ```

## 1. worktree 만들기
```bash
git worktree add -b "tests/$ID" "$WT" main
```
이미 있으면 재사용한다. 스택에 의존성 설치가 필요하면 worktree 안에서 설치 명령을 실행한다.

## 2. 작업 맡기기
프롬프트 파일 `$REPO/.agents/runs/$ID-test-writer.prompt.md` 를 만든다. 첫 줄은 반드시 `ROLE: test-writer`:
```
ROLE: test-writer
작업 폴더: <WT 절대경로>
스펙: specs/<id>/spec.md
프로젝트 지침: AGENTS.md (테스트 명령, 테스트 파일 규칙), .agents/project.conf (TEST_GLOBS)
작업이 끝나면 변경 사항을 커밋하지 말고 그대로 둘 것. 최종 메시지는 역할 지침의 형식을 따를 것.
```
호출:
```bash
bash ~/.agent-kit/bin/delegate.sh test-writer "$WT" "$REPO/.agents/runs/$ID-test-writer.prompt.md" "$REPO/.agents/runs/$ID-test-writer.out.md"
```
- 종료코드 처리는 `~/.agent-kit/DELEGATE.md` 4절을 따른다 (3 → `test-writer` 서브에이전트에게 같은 프롬프트 내용으로 맡김, 작업 폴더 명시).
- 결과에 `BLOCKED:` 가 있으면 내용을 사용자에게 전달하고 스펙 보완이 필요한지 묻는다.

## 3. 지휘자 검증 (직접 확인)
- 먼저 `bash ~/.agent-kit/bin/services.sh up` (의존 서비스가 설정된 프로젝트만 동작, 설정이 없으면 종료코드 3 으로 그냥 넘어감).
- worktree 에서 테스트 명령을 실행해 **새 테스트가 실패(Red)하는지** 확인한다. 서비스 접속 오류로 실패한 것은 Red 가 아니다 — 서비스를 고친 뒤 다시 확인한다. 이미 통과하는 테스트가 있으면 이유를 확인한다 (이미 구현됨? 테스트가 무의미함?).
- 모든 AC 가 최소 1개 테스트에 매핑됐는지 확인한다. 계약 변경은 구버전 호출·실패 응답, 이관은 비식별 표본의 변환·복구, 운영 진단은 실패 관찰과 민감정보 제외를 해당할 때만 대조한다.
- **품질 바닥 검사**: `git -C "$WT" add -A && (cd "$WT" && bash ~/.agent-kit/bin/floor-guard.sh --base main --staged)` — `.only`/`.skip`/`#[ignore]`, 검사 끄기 주석이 새 테스트에 있으면(종료코드 1) TEST_WRITER 에게 되돌린다.
- 테스트 외의 파일(스텁 제외)에 구현 로직이 들어가지 않았는지 `git -C "$WT" diff` 로 확인한다.
- 새 테스트 파일이 `TEST_GLOBS` 패턴에 걸리는지 확인한다 (안 걸리면 보호되지 않는다):
  ```bash
  source <(tr -d '\r' < "$REPO/.agents/project.conf")
  git -C "$WT" add -A && git -C "$WT" diff --cached --name-only -- $TEST_GLOBS
  ```
문제가 있으면 TEST_WRITER 에게 다시 맡기거나(같은 방식, 수정 지시 포함) 사용자에게 보고한다.

## 4. 커밋과 상태 갱신
```bash
git -C "$WT" add -A && git -C "$WT" commit -m "test($ID): failing tests for acceptance criteria"
```
메인 체크아웃의 `specs/<id>/spec.md` 를 `status: tests-draft` 로 바꾸고 커밋한다.

## 5. 승인 요청
사용자에게 보여줄 것: AC ↔ 테스트 매핑 표, 테스트 파일 목록(경로), 실패 결과 요약, 가정한 인터페이스, 제기된 모호점.
그리고 안내한다: "이 테스트를 정답 기준으로 삼아도 되면 **`/approve <id>`** 를 입력해 주세요. 고칠 점이 있으면 말씀해 주세요."

- **수정 요청** → TEST_WRITER 에게 수정 지시를 넘겨 반복.
- 승인 처리는 `/approve` 스킬이 한다.

**상태를 승인으로 바꾸는 것은 `/approve` 스킬만 한다.** 대화에서 "승인", "좋아"라고 답해도 상태를 바꾸지 말고 `/approve <id>` 입력을 요청한다 (git 훅이 사용자 입력 없이 만든 승인 커밋을 거부한다).
