---
name: merge
description: 사용자가 /push 로 만든 PR 을 GitHub 에서 머지할 때 직접 입력하는 명령. 에이전트는 호출할 수 없다.
argument-hint: "[기능 id (team 필수)] [merge|squash|rebase]"
disable-model-invocation: true
---

# /merge

사용자가 직접 입력했다: $ARGUMENTS

입력되는 순간 프로젝트 훅이 **merge 토큰**(`.agents/approvals/merge/main`, 30분)을 만들었다. `github.sh merge` 가 이 토큰을 확인하고 한 번 쓰면 지운다. 토큰을 만들거나 고치지 않는다.
```bash
G="bash $HOME/.aigongbang/bin/github.sh"
```

## 0. 확인
- `$G status`: `off` 면 `/ak:github` 안내. "열린 키트 PR"·"올린 브랜치" 줄이 모두 없으면 "머지할 PR 이 없어요. 먼저 `/ak:push`" 하고 멈춘다.
- **team 모드**에서는 열린 PR이 하나여도 사용자가 직접 `/ak:merge <id>`로 승인한 기능만 머지한다. ID가 없으면 기능 목록을 보여 주고 다시 입력하도록 안내한다. 머지 전에 "팀 모드에서는 보통 리뷰어가 GitHub에서 머지합니다. 이 PR을 지금 머지할까요?"라고 한 번 확인한다.
- 머지 방식: 인자(`merge`·`squash`·`rebase`)가 있으면 그것, 없으면 `merge`(머지 커밋 — 로컬 main 과 기록이 그대로 이어진다). 저장소 설정이 그 방식을 막아 두었으면 "머지 실패" 오류(10)가 난다 → 사용자에게 방식을 묻고 `/ak:merge squash` 처럼 다시 입력해 달라고 한다.

머지가 배포를 유발하면 기존 승인 절차에 앞서 `~/.aigongbang/reference/design/operations.md`에 따라 영향·출시 조건·복구 가능 여부를 알린다. 머지 승인을 별도 배포 권한으로 확대하지 않는다.

## 1. 머지
```bash
# solo:
$G merge --method <방식>
# team:
$G merge <id> --method <방식>
```
| 코드 | 뜻 | 할 일 |
|---|---|---|
| 0 | 머지됨 (`AK_MERGE=done`), 로컬 main 도 맞춤 | 출력 그대로 + team 이면 `specs/<id>/spec.md` 상태를 `done` 으로 갱신·커밋, `retro` 실행 후 `wt-clean.sh <id>` 및 `git branch -d impl/<id> tests/<id>` 로 정리 |
| 9 | 토큰 없음·만료 | `/ak:merge` 재입력 요청 |
| 10 | PR 이 닫힘·CI 미통과·충돌·리뷰 승인 필요 | 이유를 보여 줌. CI 실패면 `$G ci` 로 로그를 받아 github 역할(`작업: ci`)에 분석을 맡기고 `/ak:bugfix` 제안. 충돌이면 `/ak:push` 로 합쳐 다시 올리기 |
| 4 | gh 없음·로그인 안 됨 (토큰은 쓰지 않음) | 안내 그대로: GitHub 웹의 PR 화면에서 머지하고, 머지한 뒤 `ak github sync` 로 로컬 main 을 맞춘다. gh 로 하려면 사용자가 직접 설치·`gh auth login` |
| 3 | 연동 꺼짐·키트 프로젝트 아님 | 안내 그대로 (`/ak:github` 로 켜기) |

- "⚠ 로컬 main 에 원격에 없는 변경이 있어 그대로 두었습니다" 가 나오면: PR 이후 로컬 main 에 커밋이 더 있다는 뜻 — 다음 `/push` 때 올라간다고 알린다.
- 저널: `bash ~/.aigongbang/bin/journal.sh - merge "PR #<번호> (<방식>)"`.

## 하지 않는 것
- `gh pr merge` 를 직접 부르지 않는다 (막혀 있다). 머지는 `github.sh merge` 만.
- 사용자가 `/merge` 를 입력하지 않았는데 머지하지 않는다. "머지해도 돼요" 같은 답은 머지 요청이 아니다 — `/merge` 입력을 안내한다.
