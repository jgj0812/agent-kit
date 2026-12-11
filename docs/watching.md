# 진행 화면 보기 (Herdr · 로그 · 서브에이전트)

- [외부 엔진 진행 상황](#외부-엔진-진행-상황)
- [Herdr 와 같이 쓰기 (추천)](#herdr-와-같이-쓰기-추천)
- [칸 배치](#칸-배치-herdr_placement-기본-smart)
- [닫힌 칸 다시 보기 (`/runs`)](#닫힌-칸-다시-보기-runs)
- [Claude 서브에이전트 진행 보기](#claude-서브에이전트-진행-보기)
- [worktree 정리](#worktree-정리)

설정 이름과 기본값은 [`kit/reference/agents-conf.md`](../kit/reference/agents-conf.md) 의 "진행 화면" 표에 있습니다.

## 외부 엔진 진행 상황
- 외부 에이전트(Codex, agy)가 일하는 동안 지휘자가 약 2분마다 "Codex 설계 검토 중 · 4분 경과 · 명령 6개 실행 · 최근: …" 처럼 한 줄로 알려 줍니다 (Herdr 안이면 칸에서 직접 보이므로 생략).
- 직접 보고 싶으면 다른 PowerShell 창에서:
  ```powershell
  Get-Content .agents\runs\<id>-<역할>.out.md.log -Wait     # 실시간 기록
  bash ~/.agent-kit/bin/progress.sh                          # 요약
  ```
  Codex 는 생각 요약(🤔), 실행한 명령(▶), 중간 메시지(💬)가, agy 는 실행한 도구(▶), 도구 오류·거부(└ 오류), 응답 텍스트(💬)가 찍힙니다. agy 의 실시간 표시는 node 가 필요합니다 (`AGY_STREAM="off"` 로 끔).
- 시간 제한: Codex 20분, agy 30분(구현 60분). 넘으면 중단하고, 어디까지 했는지 보여 준 뒤 재시도·엔진 교체·건너뛰기를 묻습니다.
- 검토 역할(리뷰, 설계 검토)은 테스트·빌드를 다시 돌리지 않고 diff 와 관련 파일만 보며, Codex 추론 강도는 기본 `medium` 입니다 (`CODEX_EFFORT_<역할>` 로 변경).

## Herdr 와 같이 쓰기 (추천)
[Herdr](https://herdr.dev) 칸 안에서 `ak claude` 를 실행하면, 외부 에이전트가 **옆 칸에 자동으로 떠서** 실제 작업 화면이 그대로 보입니다.
1. Herdr 를 실행하고, 첫 칸에서 프로젝트 폴더로 이동해 `ak claude` 실행
2. Claude Code 에게 `bash ~/.agent-kit/bin/herdr-check.sh 실행해서 결과 보여줘` → 새 칸에 점검 메시지가 뜨면 준비 완료
3. 이후 설계 검토·테스트 작성·리뷰 때마다 새 칸이 열리고, 끝나면 "종료 — 이 패널은 닫아도 됩니다"가 표시됩니다
- Herdr 가 Claude Code 칸의 상태를 감지하므로 `/approve` 를 기다릴 때 사이드바에 "Needs you"로 표시됩니다.
- 칸을 못 열면(Herdr 밖, 점검 실패) 자동으로 백그라운드+로그 방식으로 동작합니다. 끄기: `USE_HERDR="off"`.
- 지휘자 Claude Code 를 다시 시작해도 외부 에이전트 작업은 계속됩니다. 결과는 `/resume` 이 이어받습니다.
- **Herdr App(데스크톱 앱)**: App 은 herdr-core(`hc`) 위에서 돌아가고 칸을 스크립트로 나눌 수 없어서, 대신 지휘자 터미널의 **자식 터미널**을 만듭니다. 왼쪽 사이드바 Agents 목록의 지휘자 항목 아래에 `<id>-<역할>-<시각>` 이름으로 나타납니다 (안 보이면 ▾ 로 펼치기).
  - `new-tab` 배치는 지휘자와 묶이지 않는 독립 터미널로 열립니다. 자식으로 열고 싶으면 `HC_PARENT="yes"`.
  - 자식 터미널이 완료 신호 없이 사라지면 20초 안에 감지해 실패로 알립니다. `hc` 를 못 찾으면 `HC_BIN` 에 경로를 넣으세요.

## 칸 배치 (`HERDR_PLACEMENT`, 기본 `smart`)
```
[탭: testtodo]                          [탭: agents]  ← 3번째 작업자부터, 2×2 격자
┌──────────────┬──────────────────┐     ┌──────────────┬──────────────┐
│  Claude      │ 1번 작업자        │     │ 3번          │ 4번          │
│  (지휘자)    ├──────────────────┤     ├──────────────┼──────────────┤
│              │ 2번 작업자        │     │ 5번          │ 6번          │
└──────────────┴──────────────────┘     └──────────────┴──────────────┘
```
- 첫 작업자는 지휘자 오른쪽, 다음은 그 아래에 엽니다. 키트 칸이 `HERDR_MAX_SPLITS`(기본 2)개 넘게 떠 있으면 나머지는 `agents` 탭에 **2×2 격자**로 모읍니다. 4칸이 다 차면 `agents 2` 탭을 새로 만들고, 닫힌 칸이 있으면 그 자리부터 채웁니다.
- **동시 실행 수** (`MAX_PARALLEL`, 기본 4): 외부 엔진이 이미 4개 돌고 있으면 다음 실행은 자리가 날 때까지 기다립니다 (사용량이 한꺼번에 차는 것도 막음). 지휘자 옆 2칸 + agents 탭 4칸 = 6칸까지가 한 화면 구성입니다.
- 격자 배치는 터미널용 Herdr(TUI) 기준입니다. Herdr App 은 같은 탭에 모으되 칸 배치는 App 이 정합니다.
- 칸 제목은 `002-list · 구현 · agy` 처럼 기능 · 역할 · 엔진입니다.
- 끝난 칸: 성공은 **5분** 뒤 닫힘(Enter 로 바로 닫기), 실패는 Enter 를 누를 때까지 열려 있습니다.
- 다른 방식: `split`(항상 지휘자 옆), `agents-tab`(항상 agents 탭), `new-tab`(실행마다 새 탭), `child`(App: 사이드바 자식). 미리 보기: `bash ~/.agent-kit/bin/herdr-check.sh --placement split`

## 닫힌 칸 다시 보기 (`/runs`)
칸에 나온 화면은 `.agents/runs/<이름>.out.md.screen` 에 그대로 남습니다 (같은 기능·역할의 이전 실행 3개까지 보관).
```
/runs                     → 최근 실행 목록
/runs 002-list 구현       → 그 화면 내용 (prev 1 = 그 전 실행)
/runs 002-list 구현 open  → Herdr 옆 칸에 다시 띄우기 (q 로 닫기)
```
명령줄: `bash ~/.agent-kit/bin/runs.sh list | show <id> [역할] | open <id> [역할]`

## Claude 서브에이전트 진행 보기
Claude 가 맡은 역할(서브에이전트)도 외부 엔진처럼 볼 수 있습니다.
- **Herdr 안**: 서브에이전트가 시작되면 옆 칸(또는 agents 탭)에 진행 화면이 뜹니다 — 실행한 명령, 읽고 고친 파일, 중간 메시지, 끝나면 마지막 보고. 5분 뒤 닫히고, 닫힌 뒤에도 `/runs` 로 다시 볼 수 있습니다.
- **상태줄**: `🧩 구현·리뷰 2개 12초 전` — 마지막 활동이 5분 넘게 없으면 노란색 ⚠.
- **다른 창에서**: `bash ~/.agent-kit/bin/runs.sh sub --follow` (가장 최근 것을 실시간으로), `runs.sh sub` (목록), `runs.sh sub implementer` (지금까지 기록).
- Claude Code 자체 기능도 있습니다: 입력창 아래 서브에이전트 패널, `/tasks` 에서 골라 Enter 로 대화 기록 보기.
- 설정: `SUBAGENT_WATCH`(kit / all / off), `SUBAGENT_PANES`(on / off). 훅(`SubagentStart`·`SubagentStop`)은 `ak claude` 가 싣는 키트 플러그인에 있어, `ak claude` 로 연 세션에서만 동작합니다 (1.25.0 까지는 프로젝트 `.claude/settings.json` 에 있었고, `/upgrade-project` 가 지웁니다).

## worktree 정리
`/finish` 가 머지 뒤 그 기능의 키트 칸을 닫고 worktree 를 지웁니다(빈 `<저장소>.worktrees` 폴더까지). 다른 프로그램이 파일을 잡고 있으면 무엇을 닫아야 하는지 알려 줍니다. 남은 폴더 치우기: `bash ~/.agent-kit/bin/wt-clean.sh --list` / `--stale --yes`
