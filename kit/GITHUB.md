# GitHub 연동 — 작업 전 동기화와 설계 확인

프로젝트 `.agents/project.conf` 의 `GITHUB_FLOW` 가 `solo`·`team` 일 때만 해당한다 (`off` 면 스크립트가 아무것도 하지 않는다). 모드 보기·바꾸기는 `/github`.

## 1. 언제
main 에서 새로 갈라지는 작업을 시작하기 전: `/spec`, `/bugfix`, `/quick`, `/design-change`, `/resume`. 진행 중인 기능 브랜치(`impl/*`)는 건드리지 않는다.

```bash
ak github sync        # = bash ~/.agent-kit/bin/github.sh sync
```

## 2. 결과 읽기 (`AK_SYNC=…`, `AK_DESIGN=…` 줄)
**AK_SYNC** — 어느 값이든 작업은 계속할 수 있다. 사람용 줄을 한 줄로 전한다.
| 값 | 뜻 | 할 일 |
|---|---|---|
| `off` | 연동 꺼짐 | 아무것도 알리지 않는다 |
| `uptodate`·`ff` | 최신 / 원격 새 커밋을 반영함 | `ff` 면 몇 개 반영했는지 한 줄 |
| `ahead` | 로컬에만 안 올린 커밋 | 한 줄 알림 (team 이면 올려 두기를 권함) |
| `diverged` | 로컬·원격 갈라짐, 합치지 않음 | 알리고 그대로 진행. 합치기(merge·rebase)는 사용자가 원할 때만, 사용자 결정대로 |
| `dirty`·`elsewhere` | 메인 체크아웃 변경과 겹침 / main 이 다른 곳에 체크아웃 | 알리고 그대로 진행 |
| `offline`·`no-remote`·`no-remote-branch` | 원격에 못 닿음 / 원격 없음 / 원격 main 없음 | 한 줄 경고, 로컬 기준으로 진행 |

**AK_DESIGN**
| 값 | 할 일 |
|---|---|
| `off`·`none`·`baseline`·`reset` | 없음 (`reset` 은 한 줄 경고) |
| `check` | 3절 |

## 3. 설계 확인 2단계 (`AK_DESIGN=check`)
`AK_DESIGN_FILE`(`.agents/runs/external-changes.md`)에 키트를 거치지 않은 코드 커밋 목록이 있다. DESIGN_REVIEWER 에게 대조를 맡긴다 (지휘자가 직접 diff 를 읽지 않는다 — 사용량 절약).

프롬프트 `.agents/runs/external-design-reviewer.prompt.md`:
```
ROLE: design-reviewer
작업 폴더: <메인 체크아웃 절대경로>
대상: external
변경 목록: .agents/runs/external-changes.md
```
```bash
bash ~/.agent-kit/bin/delegate.sh design-reviewer "$REPO" "$REPO/.agents/runs/external-design-reviewer.prompt.md" "$REPO/.agents/runs/external-design-reviewer.out.md"
```
종료코드는 `~/.agent-kit/DELEGATE.md` 4절. 판정에 따라:
- `OK` → `ak github design-check --ack` (기준점 이동), 한 줄 알림.
- `OK_WITH_NOTES` → 고려할 점을 보여 주고 `--ack`.
- `REVISE` → "설계 문서와 다름: <문서·절> (커밋 …)" 을 보여 주고 **AskUserQuestion**: ① `/design-change` 로 설계 문서를 맞추기 ② 이번엔 넘어가기(`--ack`) ③ 나중에 (기준점 그대로 — 다음 동기화 때 다시 나옴). 원래 하려던 작업은 사용자가 고른 뒤 이어 간다. 설계 문서를 지휘자가 바로 고치지 않는다.
- 저널: `journal.sh - github "설계 확인: <판정> …"`

## 4. 자리 비움 중
동기화는 그대로 한다. `diverged`·`dirty` 와 설계 확인 `REVISE` 는 **멈추지 않고** 저널에 남기고(`--ack` 하지 않음) 원래 작업을 계속한다. `/endpilot` 이 저널에서 모아 보여 준다.

## 5. 주의
- 키트 밖 변경에서 **내 커밋(작성자 이메일 = git user.email)은 뺀다**. 내가 다른 PC 에서 키트 없이 고친 것도 빠진다.
- 동기화는 로컬 main 을 fast-forward 할 때만 바꾼다. rebase·merge·reset·push 를 하지 않는다.
- Codex 지휘 세션은 샌드박스 네트워크가 막혀 있으면 `offline` 이 나온다. 그때는 로컬 기준으로 진행하고 알리기만 한다.
- push·PR·머지는 아직 없다 (다음 버전 `/push`·`/merge` — 사용자가 직접 입력할 때만).
