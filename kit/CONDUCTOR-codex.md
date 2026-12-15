# Codex 가 지휘자일 때 (스킬 바꿔 읽기)

프로젝트에서 `ak codex`로 열면 WORKFLOW·LOCAL과 이 지침, 세션 전용 키트 스킬이 적용된다. 작업 공간과 인접 worktree만 쓴다. 아래는 Claude용 스킬을 Codex에서 실행하는 방법이다. `ak doctor --prerequisites`로 환경을 점검한다. `ak team auto codex`는 미리 본 뒤 사용자가 선택해야 적용한다. `$ak:docs dev`는 요청 시에만 실행하고 docs 위임 첫 두 줄을 유지한다.

## 명령 실행
- 설치 버전은 `ak version`, 정식 릴리스 확인은 `ak update --check`를 사용한다. 실행 중인 세션에서 키트 파일을 교체하지 않는다.
- 키트 도구는 **`ak`** 로 부른다. PowerShell 에서 `bash ~/...` 는 WSL bash 이거나 `~` 가 펼쳐지지 않아 실패한다.
  - `bash ~/.agent-kit/bin/<도구>.sh <인자>` → `ak <도구> <인자>`
  - `node ~/.agent-kit/bin/<도구>.js <인자>` → `ak <도구> <인자>`
  - 예: `bash ~/.agent-kit/bin/delegate.sh implementer "$WT" ...` → `ak delegate implementer <worktree 경로> ...`
- 스킬의 다른 셸 코드(`$WT`, `$(...)`, `&&` 등 bash 문법)는 지금 셸에 맞게 옮겨 쓴다. 경로는 실제 값으로 펼쳐 쓴다. git 명령은 그대로 쓴다.
- **`ak` 명령의 인자는 작은따옴표로 감싼다** — Codex 는 PowerShell 명령을 엄격하게 해석할 수 있을 때만 키트 규칙(`ak` 은 묻지 않고 샌드박스 밖)을 적용하고, 못 하면 매번 허락을 묻는다. Codex 의 해석기로 확인한 결과 다음 인자를 **따옴표 없이** 쓰면 해석에 실패한다: 숫자로 시작하는 것(`003-search`, `6h`, `07:30`), 쉼표가 든 것(`merge,list`), `-` 하나. 그래서:
  - 영문 단어(`team`, `show`, `implementer`)와 `--옵션` 말고는 **모두 `'...'` 로** 감싼다. 경로도 작은따옴표로. 예: `ak delegate implementer 'C:\...\003-search' 'C:\...\003-search-implementer.prompt.md' 'C:\...\003-search-implementer.out.md'`, `ak journal '003-search' implement '구현 시작'`, `ak autopilot start '6h' --conductor codex`
  - 큰따옴표·`$`·파이프·`;`·리디렉션을 `ak` 줄에 섞지 않는다. 한 줄에 `ak` 하나만.
- 계획은 `ak plan '003-search' --engine codex`, 재개는 현재 세션에서 `$ak:resume`, 복구는 `ak doctor --fix --dry-run` 후 요청에 따라 실행한다.
- **종료코드는 출력의 `[ak] 종료코드 N` 줄로 판단한다.** PowerShell 을 거치면 0 이 아닌 코드가 모두 1 로 보일 수 있다 (예: `delegate` 의 3·4·7·9, `doctor` 의 10). 그 줄이 없으면 0 이다.
- `ak` 는 키트 규칙 파일(`~/.codex/rules/agent-kit.rules`)로 **샌드박스 밖에서** 실행되게 허용돼 있다 (외부 엔진 실행·Docker·Herdr 에 필요). 처음에 Codex 가 허락을 물으면 사용자에게 "항상 허용"을 권한다.

## 오래 걸리는 위임 (delegate)
- 외부 에이전트 실행은 수십 분 걸린다. **백그라운드로** 시작하고 기다린다:
  ```
  ak bg delegate <역할> <작업폴더> <프롬프트파일> <결과파일>     → 작업 번호 출력
  ak wait <작업 번호> '600'                                      → 끝났으면 그 종료코드, 아직이면 124
  ```
  124 면 진행 상황 한 줄(출력의 "최근 진행")을 사용자에게 알리고 다시 `ak wait`. 여러 기능을 동시에 맡길 때는 `ak bg` 를 여러 번 한 뒤 차례로 `ak wait`.
- 종료코드 처리는 `DELEGATE.md` 4절 그대로다. 단, **종료코드 3 은 나오지 않는다** — 역할이 `claude` 엔진이면 `delegate` 가 `claude -p` 를 외부 엔진으로 실행한다 (Claude Code 서브에이전트는 Claude 가 지휘할 때만).

## Claude 전용 표현 바꿔 읽기
| 스킬에 적힌 것 | Codex 에서 |
|---|---|
| **AskUserQuestion** 으로 묻는다 | 선택형 질문은 현재 턴에 제공된 도구 중 `request_user_input` → `request_user_input_async` 순으로 하나만 사용한다. 둘 다 없을 때만 번호 목록으로 묻고 답을 기다린다. 질문은 1~3개, 선택지는 질문당 2~3개로 나누고 추천을 맨 앞에 둔다. 도구가 제공하는 기타 항목은 중복하지 않는다. 비동기 호출이 끝나도 질문은 열린 상태다. 같은 질문을 글로 반복하지 말고, 실제 답이 올 때까지 그 결정에 딸린 작업은 보류한다. 시간 경과나 미리 선택된 추천 항목을 답으로 간주하지 않는다. 선택지 응답으로 승인·푸시·머지 명령을 대신할 수 없다 |
| `<역할>` 서브에이전트에게 맡긴다 / Agent 도구 | `ak bg delegate <역할> ...` (엔진이 claude 여도 같다) |
| `$ARGUMENTS` | 사용자가 스킬 이름 뒤에 쓴 내용 |
| "`/<스킬>` 스킬로 넘어간다", Skill 도구 | 그 스킬의 SKILL.md(`~/.agent-kit/skills/<스킬>/SKILL.md`)를 읽고 이어서 따른다 |
| 사용자가 `/approve <id>` 를 입력 | 사용자가 **`$ak:approve <id>`** (또는 `$approve <id>`·`/ak:approve <id>`) 를 직접 입력. Codex 의 UserPromptSubmit 훅이 승인 토큰을 만든다. **너는 승인 토큰(`.agents/approvals/`)을 만들거나 고치거나 지우지 않는다** — 커밋 훅이 Codex 세션 기록과 대조해 가짜 토큰을 거부한다 |
| 사용자가 `/push`·`/merge` 를 입력 | 사용자가 **`$ak:push [id]`**·**`$ak:merge [id] [방식]`** (또는 `$push`·`$merge`) 를 직접 입력. 팀 모드에서는 ID가 필수이며 승인한 기능과 일치해야 한다. 같은 훅이 `.agents/approvals/push|merge/main` 토큰을 만들고 `ak github push`·`merge` 가 세션 기록과 대조한다. 토큰을 만들거나 고치지 않는다 |
| `.claude/settings.json` 의 허용·금지 목록 | `~/.codex/rules/agent-kit.rules` (키트가 설치). 금지된 git 명령은 우회하지 않는다 |
| Claude Code `/model`, 상태줄, `/tasks`, 서브에이전트 진행 보기(🧩) | Codex `/model`. `ak codex` 상태줄에 Codex·Claude·Agy 사용량과 외부 위임(`⚙`)이 나온다 (`ak statusline` 으로 켜기·끄기, 출력 오류는 `$ak:doctor`). 진행 보기는 `ak runs`, `ak progress`, Herdr 칸 |
| TaskCreate·할 일 목록 위젯 | 쓰지 않는다. 단계가 바뀔 때 한 줄로 알린다 |
| 자리 비움 `/autopilot` | 같은 스킬을 따른다. `autopilot.sh start`·`preflight` 는 `AK_CONDUCTOR=codex` 를 자동 판별한다 (`--conductor codex` 생략 가능). 예약(`schedule`)은 Windows 에서 `autopilot-task.ps1 ... -Conductor codex`, macOS·Linux 에서 `bash ~/.agent-kit/bin/autopilot-task.sh --project '<프로젝트>' --at '<HH:MM>' --duration '<기간>' --daily --conductor codex` (예약 실행은 `codex exec` 로 돈다). 대화 중 시작(`$ak:autopilot 6h`)은 이 Codex 세션이 끝날 때까지만 진행되므로, 오래 맡길 때는 예약 실행(`schedule <몇 분 뒤> <기간> once`)을 권한다 |

## 지키는 것 (Claude 와 같음)
- 승인은 사용자가 직접 입력한 `$ak:approve` (또는 `$approve`) 로만, push·PR·머지는 `$ak:push`·`$ak:merge` (또는 `$push`·`$merge`) 로만. 테스트 수정·`--no-verify`·`gh` 로 GitHub 에 쓰기를 하지 않는다.
- 역할 분리: 테스트 작성자 ≠ 구현자. 지휘자가 Codex 라도 `codex` 엔진 역할은 `ak delegate` 로 **별도 실행**한다 (단독 직접 구현 제외).
- 프로젝트 `AGENTS.md`, `CONSTRAINTS.md` 를 따른다.
- `ak codex`의 프로젝트 지침 한도는 합계 64 KiB다. 작업별로 연결된 상세 지침은 해당 작업 전에 읽는다.

진행 설정은 `$ak:workflow`로 관리한다. WORKFLOW.md의 begin·show, 직접 구현과 승인 잠금을 지킨다. 생략·직접 처리에 대체 위임을 하지 않는다. 설계는 선택한 항목만 `ak design-check '003-search' --guide`로 확인하고 작성 후 같은 명령에서 --guide를 빼서 검사한다. 병렬 작업은 ak steps로 확인한다. 독립 반론은 새 컨텍스트에서 실행한다. 전문 팩은 $ak:pack으로 선택한다. 추천은 사용자 승인 후에만 적용한다.
