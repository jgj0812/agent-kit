---
name: github
description: 이 프로젝트의 GitHub 연동 모드(off·solo·team)를 보여 주고 바꾸며, 원격 동기화와 설계 확인을 직접 실행한다. CI 가 없으면 만들지(또는 CI 없이 쓸지) 정한다 ("CI 만들어 줘", "CI 없이 할래"). 사용자가 "GitHub 연동 켜 줘", "팀 모드로", "원격 받아 와", "동료가 바꾼 거 설계랑 맞는지 봐 줘", "/github" 처럼 말할 때 사용한다. 올리기·머지는 사용자가 직접 입력하는 /push·/merge 로만 한다 (이 스킬은 하지 않음). "PR 리뷰 정리해 줘", "이슈 #12 읽어 줘" 처럼 GitHub 내용을 읽어 정리할 때도 쓴다.
---

# /github — GitHub 연동 모드와 동기화

인자: $ARGUMENTS

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. 동기화·설계 확인 절차는 `~/.agent-kit/GITHUB.md`.
```bash
G="bash $HOME/.agent-kit/bin/github.sh"
```
메인 체크아웃에서 실행한다 (worktree 안이면 스크립트가 메인 체크아웃을 찾는다).

## 인자 없이 (`/github`)
1. `$G status` 를 보여 준다 (모드, 원격, 로컬 main ↔ 원격 차이, 설계 확인 기준점, gh, CI, 열린 키트 PR).
2. 모드별로 무엇이 되는지 한 줄씩:
   - `off`: 지금처럼 로컬만. 원격을 보지 않는다.
   - `solo`·`team`: 작업 시작 전에 원격을 가져와 로컬 main 을 따라가고(fast-forward 만), 키트를 거치지 않은 코드 변경이 들어왔으면 설계 문서와 맞는지 확인한다.
   - `solo`: 여기에 더해 사용자가 `/ak:push` 를 입력하면 로컬 main 을 올려 PR 을 만들고, `/ak:merge` 로 머지한다.
   - `team`: `/ak:finish <id>` 가 로컬 main 에 머지하지 않고 `ready` 상태로 두며, `/ak:push <id>` 로 기능별 PR (`push/<id>`)을 올린다. 머지는 GitHub 리뷰어 또는 `/ak:merge <id>`.
3. 바꿀지 **AskUserQuestion** 으로 묻는다 (지금 모드 제외한 선택지 + "그대로").

## `/github mode <off|solo|team>` — 모드 바꾸기
1. 메인 체크아웃이 main 이고 `.agents/project.conf` 에 커밋 안 된 변경이 없는지 확인한다.
2. `$G mode <값>` — 종료코드 3(원격 없음)이면 이유를 전하고, GitHub 저장소를 만들어 origin 으로 연결하는 방법을 안내한다 (`gh repo create <이름> --private --source . --push` 는 **사용자가 직접** 실행하도록 — 원격 생성·push 는 키트가 하지 않는다).
3. 스크립트가 낸 안내(ℹ·⚠)를 그대로 전한다. 특히 **solo → team**: 로컬에 안 올린 커밋이 있으면 먼저 `/push` 로 올려 두기를 권한다.
4. 사용자 확인 후 커밋: `git add .agents/project.conf && git commit -m "chore: GitHub 연동 모드 <값>"` — 팀원도 같은 모드를 쓰게 된다고 알린다.
5. off 가 아닌 값으로 바꿨으면 바로 `$G sync` 를 한 번 실행해 결과를 `~/.agent-kit/GITHUB.md` 2절대로 전한다 (첫 실행은 설계 확인 기준점만 기록).
6. off 가 아닌 값으로 바꿨으면 `$G ci-setup` → `AK_CI_SETUP=ask` 면 `GITHUB.md` 8절대로 CI 를 만들지 묻는다.

## `/github ci-setup` — CI 만들기 / CI 없이 쓰기
`$G ci-setup` 결과를 보여 주고 `GITHUB.md` 8절대로 처리한다. `present` 여도 사용자가 원하면 "CI 없이"로 바꿀 수 있다 — 다만 `.github/workflows` 에 파일이 있으면 그 CI 는 GitHub 에서 계속 돌고 `/push` 도 결과를 확인한다고 알린다 (끄려면 파일을 지우는 것은 사용자가 정함).

## `/github sync` — 지금 동기화
`$G sync` 를 실행하고 `~/.agent-kit/GITHUB.md` 2~3절대로 처리한다.

## `/github check` — 설계 확인만 (fetch 없이)
`$G design-check` → `AK_DESIGN=check` 면 `GITHUB.md` 3절.

## `/github pr [번호|id]`·`/github issue <번호>`·`/github ci [id]` — 읽어서 정리
1. 자료 받기: `$G gather pr <번호|id>`(생략하면 열린 키트 PR) · `$G gather issue <번호>` · `$G ci [id]` (실패면 `AK_CI_FILE`).
2. github 역할에 맡긴다 (`~/.agent-kit/GITHUB.md` 7절): 엔진 `bash ~/.agent-kit/bin/team.sh get github` — `claude` 면 `github` 서브에이전트, 그 외는 `delegate.sh github <메인 체크아웃> <프롬프트> .agents/runs/github/<작업>.out.md`. 프롬프트에는 `작업: pr|issue|ci` 와 자료 파일 경로만.
3. 결과를 보여 준다. 코드 변경이 필요한 항목은 맞는 키트 작업(/spec·/bugfix·/quick·/design-change)을 제안한다. 답글·댓글은 사용자가 직접 올린다 (키트는 GitHub 에 쓰지 않음).

## 알릴 것
- 동기화는 로컬 main 을 fast-forward 할 때만 바꾸고, rebase·merge·push 는 하지 않는다. 올리기는 사용자가 입력한 `/push` 로만.
- 설계 확인 기준점은 이 PC 에만 기록된다 (`.git/agent-kit/`). 다른 PC 에서는 처음 동기화 때 새로 기록한다.
- 키트를 안 쓰는 팀원에게는 이 설정이 아무 영향이 없다 (그 사람의 git·에디터는 `project.conf` 를 읽지 않음).
