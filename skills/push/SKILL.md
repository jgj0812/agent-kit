---
name: push
description: "사용자가 작업 결과를 GitHub 에 올리고 PR 을 만들 때 직접 입력하는 명령(solo: 로컬 main, team: 기능 id 별 브랜치 PR). 에이전트는 호출할 수 없다."
argument-hint: "[기능 id (team 모드 필수)]"
disable-model-invocation: true
---

# /push

사용자가 직접 입력했다: $ARGUMENTS

입력되는 순간 프로젝트 훅이 **push 토큰**(`.agents/approvals/push/main`, 30분)을 만들었다. 에이전트 셸의 `git push` 는 pre-push 훅이 이 토큰을 확인하고, 한 번 쓰면 지운다. 토큰을 만들거나 고치지 않는다.
절차의 자세한 내용: `~/.aigongbang/GITHUB.md` 6절.
```bash
G="bash $HOME/.aigongbang/bin/github.sh"
```

## 0. 확인
- `$G status` 로 모드를 본다. `off` 면 "GitHub 연동이 꺼져 있어요. `/ak:github` 로 켤 수 있어요." 하고 멈춘다.
- **solo 모드**: 메인 체크아웃(main 브랜치)이고 커밋 안 된 변경이 없어야 한다. 진행 중인 기능(worktree)은 올라가지 않는다 — 로컬 main 에 머지된 것만 올라간다고 알린다.
- **team 모드**: 인자로 **기능 id**(`<id>`)가 필요하다 (없으면 `$G status` 의 `ready` 기능·`impl/*` 브랜치 목록을 보여 주고 `/ak:push <id>` 입력을 안내). 기능 브랜치 `impl/<id>`(worktree 포함)에 커밋 안 된 변경이 없어야 한다.
- `$G ci-setup` → `AK_CI_SETUP=ask`(CI 가 없고 아직 안 정함)면 `~/.aigongbang/GITHUB.md` 8절대로 CI 를 만들지 묻는다. **만들기**면 CI 파일을 커밋한 뒤 이어 간다 (이번 PR 에 같이 올라가 바로 돈다). **CI 없이**·**나중에**면 그대로 이어 간다. `present`·`off` 면 묻지 않는다.

## 1. 올라갈 것 정리
- 배포 대상의 PR 초안에는 `~/.aigongbang/reference/design/operations.md`에 따른 사용자 영향, 출시 조건, 복구 및 출시 후 확인 방법을 포함한다. 기존 승인과 배포 권한은 유지한다.
- 초안을 만들기 전에 solo는 `$G token push`, team은 `$G token push <id>`로 승인을 확인한다. 실패하면 기존 초안을 보존하고 중단한다. agy에서 여러 키트 프로젝트가 열렸다면 대상 프로젝트 하나만 열고 사용자가 직접 명령을 다시 입력하도록 안내한다.
- solo: `$G plan` / team: `$G plan <id>` → `AK_PLAN=`:
- `nothing` → "올릴 것이 없어요." 끝.
- `ready`·`diverged` → 계속. `diverged` 면:
  - solo: "원격에 새 커밋이 있어 올리기 전에 merge 로 합치고 전체 테스트를 돌립니다"
  - team: `AK_PUSH_SYNC` 값을 본다 — `rebase` 면 "원격 최신 위로 rebase 후 테스트", `merge` 면 "원격을 merge 후 테스트", `blocked` 면 "이미 원격에 올라간 브랜치라 force push 없이 rebase 할 수 없어요 (선형 기록 강제 또는 `PUSH_SYNC=rebase`). 직접 처리하거나 새 브랜치로 올려야 합니다" 하고 멈춘다.

## 2. PR 초안
- 열린 키트 PR 이 있으면(`plan` 출력에 "이어서 올립니다") 초안 없이 3단계로 — 같은 PR 에 커밋이 더해진다.
- 없으면 해당 작업의 github 설정을 확인한다. direct이면 지휘자가 `~/.aigongbang/roles/github.md`의 pr-draft 기준으로 AK_PLAN_FILE에서 직접 초안을 쓰고 아래 역할 호출을 생략한다. 제목·본문에서 개인정보와 인증 정보를 제거한다. 확인과 push·merge 토큰, 실행 경로는 동일하다.
- 초안이 없고 delegate일 때만 github 역할에 초안을 맡긴다 (`AK_PLAN_FILE` 경로를 넘김: solo 는 `.agents/runs/github/plan.md`, team 은 `.agents/runs/github/plan-<id>.md`). 엔진: `bash ~/.aigongbang/bin/team.sh get github`.
  - `claude` → `github` 서브에이전트에 `작업: pr-draft` 와 `AK_PLAN_FILE` 경로만 넘긴다.
  - 그 외 → 프롬프트 파일 `.agents/runs/github/pr-draft.prompt.md` 에 `ROLE: github`, `작업: pr-draft`, `AK_PLAN_FILE` 을 적고 `bash ~/.aigongbang/bin/delegate.sh github <메인 체크아웃> .agents/runs/github/pr-draft.prompt.md .agents/runs/github/pr-draft.out.md`. 종료코드 처리는 `~/.aigongbang/DELEGATE.md` 4절.
- 결과의 제목·본문을 사용자에게 **그대로** 보여 주고 AskUserQuestion 으로 묻는다: **올리기** / **고치기** (무엇을 고칠지 받아 고친 뒤 다시 묻는다) / **취소**.
- 확인된 본문을 `.agents/runs/github/pr-body.md` 에 쓴다.

## 3. 올리기
토큰은 30분 동안만 유효하다. solo는 `$G token push`, team은 `$G token push <id>`로 확인한다. 만료되거나 대상이 다르면 사용자가 직접 해당 명령을 다시 입력하도록 안내하고 멈춘다. team에서는 `/ak:push <id>`로 승인한 기능에 한해 미추적 파일까지 확인하고 재시도마다 설정된 전체 테스트를 실행한다.
```bash
# solo:
$G push --title '<제목>' --body .agents/runs/github/pr-body.md
# team:
$G push <id> --title '<제목>' --body .agents/runs/github/pr-body.md
```
종료코드:
| 코드 | 뜻 | 할 일 |
|---|---|---|
| 0 | 올라감 (`AK_PR=<번호>`, `AK_PR_URL=`) | team 이면 메인 체크아웃에서 `specs/<id>/spec.md` 상태를 `pushed` 로 갱신·커밋 후 4단계 |
| 0 + `AK_PR=web` | gh 가 없어 브랜치만 올라감 | `AK_PR_URL` 주소와 제목, `pr-body.md` 본문을 보여 주고 "이 주소를 열어 GitHub 웹에서 PR 을 만들어 주세요 (이미 만들었으면 이번 커밋이 그 PR 에 더해졌어요)" 라고 안내. team 상태 갱신은 같다. 4단계는 `AK_CI=web` 으로 끝난다 |
| 5 | main/worktree 에 커밋 안 된 변경 | 보여 주고 멈춤 |
| 6 | 원격과 합치기·rebase 충돌 또는 `blocked`(이미 올라간 브랜치 rebase 불가) | 충돌 파일이나 차단 이유를 보여 주고 해결 방법 안내 → 해결 뒤 `/ak:push` 재입력 요청 |
| 7 | 맞춘 뒤 테스트 실패 | 실패를 보여 주고 `/ak:bugfix` 를 제안 |
| 8 | push·PR 실패 | 오류를 그대로 보여 줌 (권한·네트워크) |
| 9 | 토큰 없음·만료 | `/ak:push` 재입력 요청 |
| 4 | (push 에서는 나지 않음 — gh 가 없으면 `AK_PR=web` 으로 올림) | — |
| 3 | 연동 꺼짐, 원격에 main 이 없음(처음 한 번은 사용자가 직접 `git push -u origin main`), team 의 기능 브랜치 없음 | 출력의 안내를 그대로 보여 주고 멈춤 |

## 4. CI
- CI 없이 쓰기로 했으면(`AK_CI_SETUP=off`) 이 단계를 건너뛰고 PR URL 과 머지 안내만 전한다 (`$G ci` 도 `AK_CI=skipped` 를 바로 낸다).
- solo: `$G ci --wait 20` / team: `$G ci <id> --wait 20` → `AK_CI=`:
  - `pass`·`none`·`skipped` → solo 는 "PR #N 이 준비됐어요. 머지하려면 `/ak:merge` 를 입력해 주세요." / team 은 "PR #N 이 준비됐어요. 팀 리뷰 후 GitHub 에서 머지하거나 필요하면 `/ak:merge <id>` 를 입력해 주세요." + URL
  - `pending` → "CI 가 아직 진행 중이에요. 나중에 다시 확인하세요."
  - `web` → gh 가 없어 키트가 CI 를 볼 수 없다. "CI 결과와 머지는 GitHub 웹의 PR 화면에서 해 주세요. 머지한 뒤에는 다음 작업 때 동기화가 로컬 main 을 맞춰요." 라고 안내.
  - `fail` → github 역할에 `작업: ci` 와 `AK_CI_FILE` 을 넘겨 분석을 받고 보여 준다. 코드 문제면 `/ak:bugfix` 를 제안한다 — 고친 뒤 다시 `/ak:push` 하면 같은 PR 에 더해진다.
- 끝으로 저널: `bash ~/.aigongbang/bin/journal.sh - push "PR #<번호> <URL>"`.

## 하지 않는 것
- `gh pr create`·`gh pr merge`·`gh api` 를 직접 부르지 않는다 (막혀 있다). 올리기는 `github.sh push` 만.
- main 에 직접 push 하거나 강제 push 하지 않는다 (pre-push 훅이 거부).
- 자리 비움 중에는 쓰지 않는다 — 사용자가 직접 입력할 때만.
