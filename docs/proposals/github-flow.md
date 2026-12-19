# 설계안: GitHub 연동 (`/push`·`/merge`, github 역할) — 1.25.1 ~ 1.27.0 예정 (15절)

> 상태: **1.25.1·1.26.0·1.27.0·1.38.0 구현 완료** (team 모드 기능별 `/ak:push <id>`·`/ak:merge <id>`·`PUSH_SYNC` 포함). 사용자 문서는 `kit/GITHUB.md`·`docs/workflow.md`·`docs/engines.md` 참고.

## 1. 목표와 범위

**하려는 것**
- 키트로 만든 기능을 사용자가 원할 때 GitHub 에 올리고(PR), CI 를 확인하고, 머지까지 이어 준다.
- GitHub 관련 읽기 일(CI 실패 분석, 이슈·PR 읽기, PR 설명·릴리스 노트 초안)을 맡는 **github 역할**을 둔다. Copilot 이 있으면 기본으로 맡기되, 없어도 동작한다.
- 작업 전에 원격 변경을 가져와, 키트를 거치지 않은 변경이 설계 문서와 어긋나는지 미리 알린다.
- 혼자(solo)와 팀(team) 프로젝트를 모두 지원하고, 중간에 바꿀 수 있다.

**하지 않는 것**
- 자동 push·자동 머지. push·머지는 **사용자가 직접 입력한 `/push`·`/merge`** 로만 한다.
- 에이전트(github 역할 포함)가 GitHub 에 직접 쓰는 것 (댓글·라벨·PR 생성·머지). 쓰기는 지휘자가 사용자 확인 후에만.
- force push, 원격 브랜치 삭제, 저장소 설정 변경.
- main 에 PR 없이 바로 push (나중에 필요하면 추가).

## 2. 모드

프로젝트 설정 `.agents/project.conf` (커밋됨 — 팀원 모두 같은 모드):

```bash
# GitHub 연동: off(지금처럼 로컬만) | solo(혼자) | team(팀)
GITHUB_FLOW="off"
# /push 가 만드는 브랜치 접두사 (solo: <접두사><날짜>, team: <접두사><기능 id>)
PUSH_BRANCH_PREFIX="push/"
# /push 때 브랜치를 최신 main 에 맞추는 방식: auto(저장소 설정을 읽어 정함, 3.3절) | merge | rebase
PUSH_SYNC="auto"
```

| | off | solo | team |
|---|---|---|---|
| `/finish` | 로컬 main 에 머지 (지금과 같음) | 로컬 main 에 머지 | **"올릴 준비 됨" 표시만**, 로컬 main 은 원격을 따라감 |
| 작업 전 동기화 | 없음 | fetch + fast-forward | fetch + fast-forward |
| `/push` | 쓸 수 없음 | 쌓인 것을 **PR 하나**로 | **기능별 PR** |
| 머지 | — | `/merge` | 리뷰어가 GitHub 에서 (키트는 `/merge` 를 권하지 않음, 쓰면 경고) |
| github 역할 | 파이프라인 밖 요청만 | + CI 확인 | + CI 확인, PR 리뷰 코멘트 정리 |

- 기본값은 `off` — 기존 프로젝트는 아무것도 바뀌지 않는다. `/new-project`·`/adopt` 에서 원격(origin)이 GitHub 이면 모드를 묻는다. `/upgrade-project` 는 설정 줄만 더하고(`off`), 원격이 GitHub 이면 켤지 한 번 묻는다.

## 3. 동기화

### 3.1 작업 시작 전
대상: main 에서 새로 갈라지는 작업 — `/spec`, `/bugfix`, `/quick`, `/design-change`, 그리고 `/resume`.

1. `git fetch origin` (항상 안전, 자동)
2. 로컬 main 갱신: `git merge --ff-only origin/<MAIN_BRANCH>` — **fast-forward 일 때만**.
   - 갈라져 있으면(solo 에서 아직 안 올린 로컬 머지가 있고 원격에도 새 커밋) 합치지 않고 알린다: "로컬에 안 올린 것 N개, 원격에 새 커밋 M개 — `/push` 로 먼저 올리거나 그대로 진행". 자동 rebase·merge 는 하지 않는다.
   - 로컬 main 에 커밋 안 된 변경이 있으면 건드리지 않고 알린다.
3. 설계 문서 확인 (4절)

- **진행 중인 기능 브랜치(`impl/*`)는 건드리지 않는다.** 구현 도중 바닥이 바뀌면 테스트·리뷰 결과가 의미를 잃는다. 맞추는 건 `/push` 때 한 번.
- 네트워크 실패: 경고만 하고 로컬 기준으로 진행.

### 3.2 `/push` 할 때
1. `git fetch origin`
2. 올릴 브랜치를 최신 `origin/main` 에 맞춘다 (방식은 3.3). 충돌이 나면 멈추고 충돌 파일을 보고 — 고치기는 `/bugfix` 흐름 또는 사용자.
3. 맞춘 상태에서 **전체 테스트를 다시 실행** (프로젝트 `AGENTS.md` 의 test 명령). 실패하면 멈추고 보고.

### 3.3 맞추는 방식 (`PUSH_SYNC`)
- **merge**: `origin/main` 을 브랜치에 merge. 커밋 id 가 그대로, 충돌은 한 번에. 기록에 합친 커밋이 남는다.
- **rebase**: 브랜치 커밋을 `origin/main` 끝으로 옮겨 다시 쌓음. 기록이 한 줄로 깔끔, 대신 커밋 id 가 바뀌고 충돌을 커밋마다 풀 수 있다. **이미 올라간 브랜치는 rebase 하지 않는다** (force push 가 필요해지는데 키트는 force push 를 하지 않음).
- **auto (기본)**: github 역할이 저장소 설정을 읽어(`gh api repos/{owner}/{repo}` — 허용된 머지 방식, 브랜치 보호의 선형 기록 강제) 정한다.

| 상황 | 처음 올릴 때 (원격에 브랜치 없음) | PR 이 열린 뒤 다시 맞출 때 |
|---|---|---|
| main 에 **선형 기록 강제** | rebase | force push 가 필요 → **멈추고 사용자에게** (사용자가 직접 하거나, 새 브랜치·새 PR 로) |
| team (강제 없음) | rebase — 리뷰어에게 내 변경만 깔끔하게 보임 | merge — force push 없이, squash 머지면 main 결과는 어차피 한 줄 |
| solo (강제 없음) | merge | merge |
| 설정을 못 읽음 (네트워크·권한) | merge | merge |

- `merge`·`rebase` 로 직접 적으면 auto 판정 없이 그 방식 (팀 관례가 정해져 있을 때). 단 rebase 라도 "이미 올라간 브랜치는 rebase 하지 않는다" 는 그대로 — 그때는 멈추고 묻는다.
- 구현 전 확인: 승인 확인(pre-commit·토큰)이 **커밋 id 에 기대지 않는지**. 기댄다면 rebase 뒤 승인 대조가 깨진다 → 기대는 곳을 spec 상태값 기준으로 바꾸거나, rebase 는 승인 커밋 이후 커밋에만.

## 4. 설계 문서 확인 (작업 전)

- **기준점**: 마지막으로 확인한 커밋을 `.git/agent-kit/design-checked` 에 기록 (사람·PC 마다 다르므로 커밋하지 않음). 처음이면 지금 커밋을 기준으로 삼고 확인은 건너뜀.
- **내 커밋은 뺀다** (1.26 구현): 작성자 이메일이 이 저장소의 `git user.email` 과 같으면 내 커밋으로 본다. 처음엔 "동기화 전 로컬 main 에 있던 커밋"으로 뺐는데, 그러면 확인 전인 남의 커밋이 다음 동기화에서 사라져 이메일 방식으로 바꿈.
- **1단계 (가벼움, 스크립트)**: 기준점 이후 `origin/main` 에 들어온 커밋 중 **키트를 거치지 않은 것**을 고른다 — 코드 파일은 바뀌었는데 같은 커밋(또는 같은 PR)에 `specs/`·`docs/design/` 변경이 없는 것. 없으면 끝 (대부분 여기서 끝나 비용이 거의 없다).
- **2단계 (있을 때만)**: 그 변경 목록과 diff 요약을 DESIGN_REVIEWER 에게 맡겨 `docs/design/architecture.md`(데이터 모델·API·흐름)·`screens/` 와 어긋나는지 판정 (지휘자 사용량을 아끼려고 위임).
- **결과**: 어긋남이 있으면 "설계 문서와 다름: ○○ (커밋 abc123, 작성자)" 를 보여 주고 `/design-change` 를 제안. 설계 문서를 자동으로 고치지 않는다. 사용자가 "괜찮음" 하면 기준점만 옮긴다.
- 판정 결과는 저널에 남긴다 (`journal.sh - 동기화 "…"`).

## 5. `/push`

### 5.1 흐름
1. 사용자가 **`/push`** (solo) 또는 **`/push 002`**·`/push 002 003` (team) 을 입력 → 훅이 **push 토큰**을 만든다 (7절).
2. 3.2 동기화 (fetch → 맞추기 → 테스트).
3. 올릴 내용 정리 (지휘자, 스크립트):
   - solo: 마지막 push 이후 로컬 main 에 쌓인 것 — 기능(spec id)·버그 수정·커밋 수
   - team: 지정한 기능의 브랜치와 커밋
4. **github 역할이 PR 초안**을 파일로 쓴다: `.git/agent-kit/pr/<브랜치>.md` (제목, 본문 — 기능별 요약·수용 기준·리뷰 판정·CHANGELOG 항목, 테스트 결과). 스펙·리뷰·CHANGELOG 에서 가져오고, 지어내지 않는다.
5. **확인**: 지휘자가 올라갈 것과 초안을 보여 주고 선택지 — **올리기 / 고치기 / 취소**.
   - 고치기: 사용자가 말로 요청 → 초안 수정 → 다시 5.
   - 취소: 토큰을 지운다.
6. 올리기: 지휘자가 `ak push <브랜치>` 실행 → `git push -u origin <브랜치>` (pre-push 훅이 토큰 확인) → `gh pr create --title … --body-file …`.
   - solo 브랜치: `push/2026-12-11` (같은 날 두 번이면 `-2`), team 브랜치: `push/002-알림`.
7. **CI 확인**: github 역할이 `gh pr checks` 로 기다렸다가 결과 보고. 실패하면 로그(`gh run view --log-failed`)를 분석해 원인·고칠 곳을 보고 → 고칠지는 사용자가 정한다 (`/bugfix`). 고친 뒤 다시 올리기도 `/push`.
8. 저널·상태: 올린 기능은 `pushed` (team) 로 기록, PR 번호를 `spec.md` 에 남긴다.

### 5.2 재push
- 같은 PR 에 다시 올리는 것도 **매번 `/push`** (토큰 한 번에 push 한 번). 사용자가 보지 않은 커밋이 올라가지 않게.

## 6. `/merge`

1. 사용자가 **`/merge`** (solo: 열린 키트 PR) 또는 `/merge 002` 입력 → 토큰.
2. 키트가 확인 (`ak merge`): PR 이 열려 있음, **CI 모두 통과**, 키트 리뷰 판정 PASS, 머지 충돌 없음. 하나라도 아니면 거부하고 이유를 보여 준다.
3. 확인 선택지 (머지 방식: GitHub 저장소 설정의 기본값 / squash / merge) → `gh pr merge <번호> --<방식>`.
4. 로컬 main 을 `origin/main` 으로 fast-forward, 올렸던 브랜치·worktree 정리, 상태 `done`, (아직 안 했으면) `/retro`.
- team 모드에서 `/merge` 를 쓰면 "팀에서는 보통 리뷰어가 GitHub 에서 머지합니다" 경고 후 확인. GitHub 브랜치 보호(리뷰 승인 필요)가 있으면 `gh` 가 거부하고, 키트는 그 결과를 그대로 알린다.
- 머지는 GitHub 서버에서 일어나 로컬 훅이 막을 수 없다 → 7.3 의 권한 규칙으로 막고, **GitHub 브랜치 보호를 켜 두기를 권한다** (`/doctor` 가 꺼져 있으면 알림).

## 7. 승인 토큰과 강제 방법

`/approve` 와 같은 원칙: **사용자가 직접 입력했을 때만 토큰이 생기고, 에이전트는 만들 수 없다.**

### 7.1 토큰 만들기
- Claude Code: `UserPromptExpansion` 훅 (`record-approval.sh` 와 같은 방식, matcher `^(agent-kit:)?(push|merge)$`) → `.agents/approvals/push-<대상>` / `merge-<대상>`.
- Codex·agy: 지금 `$approve`·`/approve` 처럼 세션 기록의 사용자 입력과 대조 (`codex-approve-hook.js`·`agy-approve-hook.js` 확장).
- 토큰 내용: 대상(브랜치 또는 기능 id), 만든 시각. **30분 지나면 무효**, 한 번 쓰면 지움.
- `.agents/approvals/**` 는 지금처럼 에이전트 편집 금지 (settings.json deny).

### 7.2 push 강제: `.githooks/pre-push` (새 파일, [프로젝트])
- 에이전트 셸에서 실행된 push 면(`CLAUDECODE`·Codex·`ANTIGRAVITY_AGENT` 등 — 지휘자 판별에 쓰는 것과 같은 변수) 유효한 `push-<대상>` 토큰이 있어야 통과, 통과하면 토큰을 지운다.
- **사람이 터미널에서 직접 `git push` 하면 막지 않는다** (사용자 자신의 push 까지 막을 이유가 없음).
- 키트를 안 쓰는 팀원: `core.hooksPath` 가 로컬 설정이라 훅 자체가 꺼져 있음 → 영향 없음.
- force push 는 토큰이 있어도 거부 (지금 settings.json deny 에 더해 훅에서도).

### 7.3 머지 강제
- 머지는 `ak merge` 로만 (7.1 토큰·6절 조건 확인 후 `gh pr merge` 실행).
- 에이전트가 직접 부르는 `gh pr merge`, `gh api …/merge`, `gh pr create`, `gh issue comment` 등 GitHub 쓰기 명령은 **전역 안전 규칙(금지 명령)** 과 프로젝트 settings.json deny 로 막는다. `ak push`·`ak merge` 안에서 부르는 것만 통과.
- 한계: 권한 규칙은 명령 모양으로 막는 것이라 완벽하지 않다 → GitHub 브랜치 보호를 함께 권한다.

## 8. github 역할

- 역할 이름 `github` (`GITHUB_ROLE` — 다른 역할처럼 `/team github copilot` 으로 배정, 모델·대체 순서 동일).
- **기본 배정**: copilot 이 설치돼 있으면 copilot, 아니면 claude (서브에이전트 `github-worker`).
- 지침: `kit/roles/github.md`. 하는 일: CI 상태·실패 로그 분석, 이슈·PR·리뷰 코멘트 읽고 요약·할 일 목록, PR 설명·릴리스 노트 초안 (파일로만). 결과는 짧은 요약 + 긴 본문으로 나눠 쓴다 (지휘자는 요약만 읽음).
- **읽기만**: 엔진별 허용 명령

| 엔진 | GitHub 읽기 | 막는 것 |
|---|---|---|
| copilot | GitHub MCP **읽기 도구만** + `gh` 읽기 명령 (`copilot-args.js` 에 github 역할 허용 목록) | GitHub MCP 쓰기 도구, `gh` 쓰기 명령, push |
| claude | `gh` 읽기 명령 (서브에이전트 도구 제한) | 같음 |
| codex | `gh` 읽기 명령 — **샌드박스에서 네트워크가 되는지 확인 필요** (9절) | 같음 |
| agy | `gh` 읽기 명령 (`agy-perms.js` 에 github 역할 규칙) | 같음 |

- `gh` 읽기 명령 목록 (허용): `gh pr view|list|checks|diff`, `gh run view|list|watch`, `gh issue view|list`, `gh release view|list`, `gh api` 는 **GET 만** (`-X GET` 이 없거나 `--method` 가 GET 이 아니면 거부 — 구현 때 판정 방법 확정).
- 파이프라인 밖 요청: "CI 왜 깨졌어?", "이슈 42 정리해 줘", `/spec #42` (이슈를 읽어 스펙 초안의 재료로), "릴리스 노트 써 줘" (게시는 확인 후 지휘자).

## 9. 아직 정하지 못한 것 / 확인할 것

1. ~~`/push` 때 브랜치를 맞추는 방식~~ → **정함**: `PUSH_SYNC="auto"` (3.3). 남은 확인: 승인 확인이 커밋 id 에 기대는지.
2. **Codex 샌드박스 네트워크**: `workspace-write`·`read-only` 에서 `gh` 가 GitHub 에 닿는지 `openai/codex` 소스(`codex-rs/`)에서 확인. 안 되면 github 역할에 codex 배정을 거부 (`team.sh` 규칙 위반 3).
3. **Copilot GitHub MCP 읽기 도구만 켜는 방법**: `--allow-tool`/`--deny-tool` 로 도구 단위 허용이 되는지 Copilot CLI 문서에서 확인. 안 되면 MCP 는 끄고 `gh` 읽기 명령만.
4. **`gh api` GET 판정**: 명령 모양 규칙으로 충분한지, 감싸는 스크립트(`ak gh-read`)가 필요한지.
5. **solo 에서 main 바로 push (PR 없이)**: 이번에는 넣지 않음. 요청이 있으면 `GITHUB_FLOW="solo-direct"` 로.

## 10. 모드 전환 (`/github mode <off|solo|team>`)

- 새 스킬 `/github` (모드 보기·바꾸기, 상태: 열린 키트 PR·CI·올릴 준비 된 기능).
- **solo → team**: 로컬 main 에 안 올린 것이 있으면 선택지 — 먼저 한 번에 올리기(추천, `/push` 안내) / 그대로 두기. 진행 중 기능은 영향 없음.
- **team → solo**: "올릴 준비 됨" 기능은 로컬 main 에 머지할지 묻는다. 열린 PR 은 그대로 (GitHub 에서 또는 `/merge`).
- **→ off**: 열린 PR·안 올린 것이 있으면 알리고 확인.
- 바꾼 설정은 커밋 (`project.conf`) — 팀원도 같은 모드.

## 11. 키트를 안 쓰는 팀원 (모든 모드, 특히 team)

| 문제 | 고침 |
|---|---|
| `.claude/settings.json` 의 `node ~/.aigongbang/bin/subagent-hook.js` 훅이 키트 없는 PC 에서 매번 오류 | 훅 명령을 "키트가 있을 때만" 으로 (없으면 조용히 성공) — **solo·off 에도 해당, 먼저 고칠 것** |
| `acceptEdits` 기본 모드·키트용 허용 목록이 팀원에게도 적용 | 공유 파일엔 안전 규칙(deny·ask)만, 키트용 허용·모드는 `ak claude` 가 세션에만 싣는 쪽으로 (가능한지 확인 — 안 되면 `settings.local.json`) |
| `AGENTS.md` 의 "ak 로 다시 열라" 안내가 키트 없는 팀원의 AI 에게도 보임 | "키트를 쓰는 사람만" 구역으로 분리, 키트 없는 AI 는 프로젝트 정보(빌드·테스트 명령)만 쓰도록 문구 정리 |
| 키트를 거치지 않은 변경으로 설계 문서가 낡음 | 4절 (작업 전 설계 확인) |

## 12. 자리 비움 (autopilot)

- 작업 전 동기화(fetch + fast-forward)는 한다. 갈라짐·설계 불일치는 **멈추지 않고 기록**, `/endpilot` 에서 보여 준다.
- `/push`·`/merge` 는 사용자가 입력해야 하므로 자리 비움 중에는 일어나지 않는다. 끝난 기능은 "올릴 준비 됨" 으로 `/endpilot` 목록에.
- 이미 열린 PR 의 CI 실패 분석은 자리 비움 중에도 github 역할이 할 수 있다 (보고만, 재push 는 돌아와서 `/push`).

## 13. 바뀌는 파일 (예상)

**키트**
- 새: `kit/bin/github.sh` (동기화·올릴 내용 정리·`ak push`·`ak merge`·설계 확인 1단계), `kit/roles/github.md`, `claude/skills/push/`, `claude/skills/merge/`, `claude/skills/github/`, `claude/agents/github-worker.md`
- 고침: `ak` (push·merge·github 하위 명령), `team.sh` (github 역할·기본 배정·codex 규칙), `delegate.sh`·`copilot-args.js`·`agy-perms.js` (github 역할 권한), 승인 훅 JS (push·merge 토큰), 전역 안전 규칙 (gh 쓰기 금지), `conductor-launch.js` (필요하면), 스킬 `spec`·`bugfix`·`quick`·`design-change`·`resume`·`finish`·`autopilot`·`endpilot`·`new-project`·`adopt`·`upgrade-project`·`doctor`·`team`, `WORKFLOW.md`(짧게: `/push`·`/merge` 는 사용자 입력만), `CONDUCTOR-codex.md`·`CONDUCTOR-agy.md`, `DELEGATE.md`
- 문서: `README.md`, `docs/workflow.md`, `docs/engines.md`, `docs/autopilot.md`, `kit/reference/agents-conf.md`, `CLAUDE.md`(규칙: "자동 push·머지 금지 → 사용자가 직접 입력한 `/push`·`/merge` 로만")

**[프로젝트]** (`kit/templates/project/`)
- `.agents/project.conf`: `GITHUB_FLOW`, `PUSH_BRANCH_PREFIX`, `PUSH_SYNC`
- `.githooks/pre-push` (새)
- `.claude/settings.json`: push·merge 토큰 훅, `gh` 쓰기 deny, subagent 훅 "키트 있을 때만"
- `AGENTS.md`: 키트 전용 구역 분리

## 14. 자체 시험 (`tests/selftest.sh`, 새 묶음 `github`)

가짜 `gh` 와 로컬 bare 저장소를 origin 으로:
- 토큰 없이 에이전트 셸의 `git push` → pre-push 가 거부 / 사람 셸(에이전트 변수 없음) → 통과
- 토큰으로 한 번 push 후 같은 토큰 재사용 → 거부, 30분 지난 토큰 → 거부, 다른 브랜치 토큰 → 거부
- 에이전트가 쓴 토큰 파일 (훅이 아닌 경로) → Codex·agy 대조에서 거부
- force push → 토큰 있어도 거부
- `ak merge`: CI 실패·리뷰 PASS 아님·토큰 없음 → 거부
- 작업 전 동기화: fast-forward 됨 / 갈라지면 합치지 않고 알림 / 네트워크 실패면 경고 후 진행
- 설계 확인 1단계: 키트 밖 커밋만 골라냄, 없으면 위임 안 함
- github 역할: copilot·agy 허용 목록에 `gh` 쓰기 명령이 없음, codex 배정 규칙
- 모드 off 이면 `/push`·동기화가 아무것도 안 함
- `PUSH_SYNC=auto`: 가짜 `gh api` 가 선형 기록 강제를 돌려주면 처음 push 는 rebase, 열린 PR 은 멈춤 / team 은 처음 rebase·다음 merge / solo 는 merge / 설정을 못 읽으면 merge
- 이미 올라간 브랜치는 `PUSH_SYNC=rebase` 여도 rebase 하지 않고 멈춤
- settings.json subagent 훅: 키트 없는 HOME 에서 0 으로 끝남

## 15. 진행 순서 (나눠서)

| 버전 | 내용 | 비고 |
|---|---|---|
| **1.25.1** ✅ | subagent 훅 "키트가 있을 때만" (11절 첫 줄) | GitHub 기능과 무관한 버그 고침. [프로젝트] settings.json |
| **1.26.0** ✅ | `GITHUB_FLOW`, 작업 전 동기화(3.1), 설계 확인(4절), `/github` 스킬(모드 보기·바꾸기·전환) | push·머지 없이 읽기·동기화만. `PUSH_BRANCH_PREFIX`·`PUSH_SYNC` 는 쓰는 곳이 생기는 1.27 에 넣음 |
| **1.27.0** ✅ | github 역할(8절), push·merge 토큰과 pre-push 훅(7절), **solo 모드** `/push`·`/merge`(5·6절), `gh` 쓰기 금지 규칙, `PUSH_BRANCH_PREFIX` | 바뀐 점 아래 |
| **1.38.0** ✅ | team 모드 `/ak:finish`(ready)·`/ak:push <id>`·`/ak:ci <id>`·`/ak:merge <id>`·`PUSH_SYNC=auto|merge|rebase`·기능별 PR 관리 | `impl/<id>` → `push/<id>` 기능별 PR, force push 없이 안전 동기화 |

1.27.0 에서 설계안과 달라진 점:
- **github 역할은 GitHub 에 직접 닿지 않는다.** 지휘자가 `ak github gather|plan|ci` 로 정해진 `gh` 읽기 명령만 써서 `.agents/runs/github/` 에 자료를 받고, 역할은 그 파일만 읽어 초안·분석을 글로 낸다 (읽기 전용). 엔진마다 다른 네트워크·인증·`gh` 권한 문제가 없어지고, Copilot 의 GitHub MCP 도 쓰지 않는다.
- push·merge 토큰은 대상이 늘 main 이다 (`/merge squash` 의 낱말은 옵션). 30분, 한 번 쓰면 지움.
- team 모드를 미룬 이유: 지금 키트는 스펙·상태 커밋을 로컬 main 에 바로 쌓는다. 팀 저장소가 squash·rebase 머지를 쓰면 그 뒤 로컬 main 이 원격과 갈라져, 기능별 PR 을 만들 때마다 정리가 필요해진다. team 모드에서는 스펙·설계 작업도 브랜치에서 하도록 흐름을 바꿔야 해서 (사용자 결정 필요) 따로 한다.

- 버전마다 자체 시험(14절) 중 해당 항목을 함께 더한다.
