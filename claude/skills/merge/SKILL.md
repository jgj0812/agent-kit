---
name: merge
description: 사용자가 /push 로 만든 PR 을 GitHub 에서 머지할 때 직접 입력하는 명령. 에이전트는 호출할 수 없다.
argument-hint: "[merge|squash|rebase]"
disable-model-invocation: true
---

# /merge

사용자가 직접 입력했다: $ARGUMENTS

입력되는 순간 프로젝트 훅이 **merge 토큰**(`.agents/approvals/merge/main`, 30분)을 만들었다. `github.sh merge` 가 이 토큰을 확인하고 한 번 쓰면 지운다. 토큰을 만들거나 고치지 않는다.
```bash
G="bash $HOME/.agent-kit/bin/github.sh"
```

## 0. 확인
- `$G status`: `off` 면 `/github` 안내, `team` 이면 "팀 모드의 /merge 는 다음 버전에서 됩니다 (GitHub 에서 직접 머지해 주세요)" 하고 멈춘다. "열린 키트 PR" 줄이 없으면 "머지할 PR 이 없어요. 먼저 `/push`" 하고 멈춘다.
- 머지 방식: 인자(`merge`·`squash`·`rebase`)가 있으면 그것, 없으면 `merge`(머지 커밋 — 로컬 main 과 기록이 그대로 이어진다). 저장소 설정이 그 방식을 막아 두었으면 "머지 실패" 오류(10)가 난다 → 사용자에게 방식을 묻고 `/merge squash` 처럼 다시 입력해 달라고 한다.

## 1. 머지
```bash
$G merge --method <방식>
```
| 코드 | 뜻 | 할 일 |
|---|---|---|
| 0 | 머지됨 (`AK_MERGE=done`), 로컬 main 도 맞춤 | 출력 그대로 + "다음 작업 전 동기화는 자동으로 돼요" |
| 9 | 토큰 없음·만료 | `/merge` 재입력 요청 |
| 10 | PR 이 닫힘·CI 미통과·충돌 | 이유를 보여 줌. CI 실패면 `$G ci` 로 로그를 받아 github 역할(`작업: ci`)에 분석을 맡기고 `/bugfix` 제안. 충돌이면 `/push` 로 합쳐 다시 올리기 |
| 4 | gh 없음·로그인 안 됨 | 안내 그대로 |

- "⚠ 로컬 main 에 원격에 없는 변경이 있어 그대로 두었습니다" 가 나오면: PR 이후 로컬 main 에 커밋이 더 있다는 뜻 — 다음 `/push` 때 올라간다고 알린다.
- 저널: `bash ~/.agent-kit/bin/journal.sh - merge "PR #<번호> (<방식>)"`.

## 하지 않는 것
- `gh pr merge` 를 직접 부르지 않는다 (막혀 있다). 머지는 `github.sh merge` 만.
- 사용자가 `/merge` 를 입력하지 않았는데 머지하지 않는다. "머지해도 돼요" 같은 답은 머지 요청이 아니다 — `/merge` 입력을 안내한다.
