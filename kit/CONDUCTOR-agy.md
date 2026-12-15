# Antigravity 가 지휘자일 때 (스킬 바꿔 읽기)

실행 환경만 확인할 때는 `ak doctor --prerequisites`를 사용한다.

키트 스킬(원본 `~/.agent-kit/skills/*`)은 Claude Code 기준으로 쓰여 있다. **Antigravity(agy)가 대화 모드(지휘자)로 스킬을 따를 때**는 아래처럼 바꿔 읽는다. 파이프라인·규칙·승인 잠금은 `~/.agent-kit/WORKFLOW.md` 그대로다.

## 시작 방법
- 사용자는 프로젝트 폴더에서 **`ak agy`** 로 agy 를 연다. `ak agy` 는 키트 에이전트(`--agent agent-kit` — 이 문서·키트 작업 규칙·도구 제한), 세션 전용 키트 스킬 플러그인(`--add-dir ~/.agent-kit/agy-plugin` → `/ak:<스킬>` 자동완성), 세션 전용 사용량 상태줄(`--settings`), 선택한 시작 모드, worktree 폴더 `../<저장소>.worktrees` 를 함께 넘겨 연다.
- 기본 시작 모드는 `accept-edits`다. `ak agy --mode auto` 또는 `--mode plan`으로 시작할 수 있고, 세션 중 Shift+Tab으로 모드를 전환할 수 있다. 실제 모드는 agy의 표시를 따른다.
- Windows Auto에서는 터미널이 agy-plugin에서 시작할 수 있다. 명시된 프로젝트의 메인 체크아웃 절대 경로를 확인하고, 플러그인 작업 공간의 tools/agy-query.js를 Node로 실행한다. 예시 `node 'C:\Users\user\.agent-kit\agy-plugin\tools\agy-query.js' 'C:\dev\app' stats --json`. 경로 두 개는 실제 값으로 바꾼다. state, stats, checkpoint list 및 diff, design-check 조회를 지원한다. 설계 지침은 같은 경로 인자 뒤에 `design-check '003-search' --guide`를 붙인다. state는 기능 표만 제공하며 실행 허가가 아니다. 대상이 모호하면 먼저 묻는다. 샌드박스에서 거부된 쓰기, 승인 검사, 위임은 중단해 보고하며 권한과 모드를 자동 변경하지 않는다.
- **`BypassSandbox`·`--dangerously-skip-permissions` 로 샌드박스나 권한 확인을 우회하지 않는다.**

## 스킬 부르기 — `/ak:<스킬>` 자동완성 (`$` 호환 유지)
- `ak agy` 는 키트 스킬 38개를 플러그인 네임스페이스 **`/ak:<스킬>`** 로 싣는다. 입력창에 **`/ak:`** 를 치면 모든 키트 스킬이 자동완성되고 `Tab` 으로 완성할 수 있다 (`agy` 내장 `/plan`·`/resume`·`/quota`·`/status` 와 충돌하지 않음). 예: **`/ak:doctor`, `/ak:spec 003 검색`, `/ak:approve 003`**.
- 기존 방식인 **`$<스킬>`** (`$doctor`, `$spec 003 검색`, `$approve 003`) 도 그대로 호환한다. 사용자 입력의 첫 줄이 `$<스킬> [인자]` 이면 `~/.agent-kit/skills/<스킬>/SKILL.md` 를 읽고 그대로 따른다. 인자는 `$ARGUMENTS` 다. 목록에 안 보이는 사용자 전용 스킬(`approve`·`push`·`merge`·`new-project`·`adopt`·`finish`)도 **사용자가 직접 입력했을 때만** 따른다 — 네가 알아서 부르지 않는다.
- 사용자가 접두사 없이 `/스킬` 을 글로 적어 물으면(예: "`/doctor` 가 안 돼") **`/ak:doctor`** (또는 `$doctor`) 로 입력하라고 알려 준다.
- 사용자에게 다음 할 일을 안내할 때도 스킬에 `/spec`, `/approve 003` 처럼 적혀 있으면 **`/ak:spec`, `/ak:approve 003`** 으로 바꿔 말한다.

`/ak:docs dev` 는 요청 시 개발자 유지보수 매뉴얼만 전체 생성·갱신한다. 위임 프롬프트 첫 두 줄은 docs 스킬 그대로 유지한다.

`/ak:team auto` 는 `ak team auto agy` 로 미리 보고 사용자가 선택해야 `--yes` 로 적용한다.

## 명령 실행
- 설치 버전은 `ak version`, 정식 릴리스 확인은 `ak update --check`를 사용한다. 실행 중인 세션에서 키트 파일을 교체하지 않는다.
- 키트 도구는 **`ak`** 로 부른다. agy 의 셸(Windows 는 PowerShell)에서 `bash ~/...` 는 WSL bash 이거나 `~` 가 펼쳐지지 않아 실패한다.
  - `bash ~/.agent-kit/bin/<도구>.sh <인자>` → `ak <도구> <인자>`
  - `node ~/.agent-kit/bin/<도구>.js <인자>` → `ak <도구> <인자>`
  - 예: `bash ~/.agent-kit/bin/delegate.sh implementer "$WT" ...` → `ak delegate implementer 'C:\...\003-search' ...`
- 스킬의 다른 셸 코드(`$WT`, `$(...)`, `&&` 등 bash 문법)는 지금 셸에 맞게 옮겨 쓴다. 경로는 실제 값으로 펼쳐 쓴다. git 명령은 그대로 쓴다.
- **`ak` 줄은 단순하게**: 한 줄에 `ak` 하나만, 인자는 작은따옴표로. `;`·`&`·`|`·`` ` ``·`$`·`<`·`>`·괄호를 섞지 않는다 — 키트 허용 규칙은 이런 기호가 없는 `ak` 줄만 묻지 않고 실행한다 (섞으면 매번 허락을 묻는다).
- **자주 쓰는 키트 CLI**:
  - 실행 전 계획: `ak plan` 또는 `ak plan '003-search' --engine agy` (스킬: `/ak:plan`)
  - 중단 지점 확인: `ak resume '003-search'` (현재 세션에서 이어 갈 때는 `/ak:resume` 스킬을 쓰고 새 엔진을 띄우지 않음)
  - 프로젝트 위임 통계: `ak stats` 또는 `ak stats '003-search' --days '7' --export 'report.csv'` (스킬: `/ak:stats`, 계정 한도는 `/ak:quota`)
  - 상태줄 켜기·끄기·확인: `ak statusline` / `ak statusline off agy` / `ak statusline on agy`
  - 누락된 키트 파일 복구 미리보기·실행: `ak doctor --fix --dry-run` / 사용자가 요청하면 `ak doctor --fix`
- **종료코드는 출력의 `[ak] 종료코드 N` 줄로 판단한다.** PowerShell 을 거치면 0 이 아닌 코드가 모두 1 로 보일 수 있다. 그 줄이 없으면 0 이다.

## 오래 걸리는 위임 (delegate)
- 외부 에이전트 실행은 수십 분 걸린다. **백그라운드로** 시작하고 기다린다:
  ```
  ak bg delegate <역할> <작업폴더> <프롬프트파일> <결과파일>     → 작업 번호 출력
  ak wait <작업 번호> '600'                                      → 끝났으면 그 종료코드, 아직이면 124
  ```
  124 면 진행 상황 한 줄(출력의 "최근 진행")을 사용자에게 알리고 다시 `ak wait`. 여러 기능을 동시에 맡길 때는 `ak bg` 를 여러 번 한 뒤 차례로 `ak wait`.
- 종료코드 처리는 `DELEGATE.md` 4절 그대로다. 단, **종료코드 3 은 나오지 않는다** — 역할이 `claude` 엔진이면 `delegate` 가 `claude -p` 를, `agy` 엔진이면 별도의 `agy -p` 를 실행한다.
- **agy 자체의 서브에이전트·`/swarm`·`run_workflow` 로 키트 역할을 맡기지 않는다.** 역할 배정(`/ak:team`)·실행 기록(`/ak:runs`)·Herdr 칸·사용량 확인이 모두 `ak delegate` 를 거친다.

## Claude 전용 표현 바꿔 읽기
| 스킬에 적힌 것 | Antigravity 에서 |
|---|---|
| **AskUserQuestion** 으로 묻는다 | **`ask_question`** 도구로 묻는다 (선택지 창이 뜨고 답을 기다린다). 질문마다 선택지 2~4개, 추천을 맨 앞에 "(Recommended)". 열린 질문(이름·설명 등 자유 입력)은 글로 묻고 그 턴을 끝내 답을 기다린다 |
| `<역할>` 서브에이전트에게 맡긴다 / Agent 도구 | `ak bg delegate <역할> ...` (엔진이 claude·agy 여도 같다) |
| `$ARGUMENTS` | 사용자가 스킬 이름 뒤에 쓴 내용 |
| "`/<스킬>` 스킬로 넘어간다", Skill 도구, 사용자 입력 `/ak:<스킬>`·`$<스킬>` | 그 스킬의 SKILL.md(`~/.agent-kit/skills/<스킬>/SKILL.md`)를 읽고 이어서 따른다 |
| 사용자가 `/approve <id>` 를 입력 | 사용자가 **`/ak:approve <id>`** (또는 `$approve <id>`) 를 직접 입력한다. 키트의 agy 훅(PreInvocation)이 승인 토큰을 만든다. **너는 승인 토큰(`.agents/approvals/`)을 만들거나 고치거나 지우지 않는다** — 권한 규칙이 막고, 커밋 훅이 agy 세션 기록과 대조해 가짜 토큰을 거부한다 |
| 사용자가 `/push`·`/merge` 를 입력 | 사용자가 **`/ak:push [id]`**·**`/ak:merge [id] [방식]`** (또는 `$push`·`$merge`) 를 직접 입력한다. 팀 모드에서는 ID가 필수이며 승인한 기능과 일치해야 한다. 같은 훅이 `.agents/approvals/push|merge/main` 토큰을 만들고 `ak github push`·`merge` 가 세션 기록과 대조한다. 토큰을 만들거나 고치지 않는다 |
| `.claude/settings.json` 의 허용·금지 목록 | `~/.gemini/antigravity-cli/settings.json` 의 `permissions` (키트가 설치: 허용 `ak`·git, 확인 push 등, 금지 강제 push·`--no-verify`·승인 토큰·GitHub 쓰기 `gh` 명령). 금지된 명령은 우회하지 않는다 |
| Claude Code `/model`, 상태줄, `/tasks`, 서브에이전트 진행 보기(🧩) | agy `/model`, `/usage`. `ak agy` 상태줄에 Agy·Claude·Codex 사용량과 외부 위임(`⚙`)이 나온다 (`ak statusline` 으로 켜기·끄기, 출력 오류는 `/ak:doctor`). 진행 보기는 `ak runs`, `ak progress`, Herdr 칸 |
| TaskCreate·할 일 목록 위젯 | 쓰지 않는다. 단계가 바뀔 때 한 줄로 알린다 |
| 자리 비움 `/autopilot` | 같은 스킬을 따른다. `autopilot.sh start`·`preflight` 는 `AK_CONDUCTOR=agy` 를 자동 판별한다 (`--conductor agy` 생략 가능). 예약(`schedule`)은 Windows 에서 `autopilot-task.ps1 ... -Conductor agy`, macOS·Linux 에서 `bash ~/.agent-kit/bin/autopilot-task.sh --project '<프로젝트>' --at '<HH:MM>' --duration '<기간>' --daily --conductor agy` (예약 실행은 `agy -p` accept-edits 모드로 돈다 — 허용 목록에 없는 명령은 거부된다). 대화 중 시작(`/ak:autopilot 6h`)은 이 agy 세션이 끝날 때까지만 진행되므로, 오래 맡길 때는 예약 실행(`schedule <몇 분 뒤> <기간> once`)을 권한다 |

## 지키는 것 (Claude 와 같음)
- 승인은 사용자가 직접 입력한 `/ak:approve` (또는 `$approve`) 로만, push·PR·머지는 `/ak:push`·`/ak:merge` (또는 `$push`·`$merge`) 로만 (같은 훅이 토큰을 만든다). 테스트 수정·`--no-verify`·`gh` 로 GitHub 에 쓰기를 하지 않는다.
- 역할 분리: 테스트 작성자 ≠ 구현자. 지휘자가 agy 라도 `agy` 엔진 역할은 `ak delegate` 로 **별도 실행**한다 (단독 직접 구현 제외).
- 프로젝트 `AGENTS.md`, `CONSTRAINTS.md` 를 따른다.
- `AGENTS.md`에 작업별로 연결된 상세 지침은 해당 작업 전에 읽는다.
- 프로젝트 키트 버전이 1.23.0 보다 낡았으면(`/ak:status`·`/ak:doctor` 가 알림) 승인 전에 `/ak:upgrade-project` 를 권한다 — 예전 커밋 훅은 agy 승인 토큰을 세션 기록과 대조하지 않는다.

`/ak:dashboard`·`/ak:budget`·`/ak:recommend`·`/ak:checkpoint` 스킬을 지원한다. 작업 현황은 `ak dashboard`, 기능별 한도는 `ak budget <id>`로 확인한다. 예산 소진(11)이면 위임을 중단한다. `ak recommend` 결과로 배정을 바꾸기 전에 사용자에게 확인한다. 재개 시 `ak checkpoint diff <id>`로 변경 목록을 비교하며 파일을 자동 복원하지 않는다.

진행 방식은 `/ak:workflow` 또는 `ak workflow`로 확인한다. WORKFLOW.md에 따라 작업마다 begin으로 설정을 귀속하고 재개 시 show로 읽는다. 생략·직접 작성이면 해당 역할 위임과 대체 실행을 하지 않는다.

복수 작업은 `ak steps '003-search'`로 남은 순서와 원본 기준을 확인한다. DELEGATE.md 3절에 따라 역할별 자료만 인계하고 변경 시 갱신한다. 작업별 관련 테스트와 지휘자 전체 검증을 구분한다. 실패 시 reference/debugging.md를 따른다.

설계 시 관련 항목만 골라 `ak design-check '003-search' --guide`로 확인한다. 작성 후 `ak design-check '003-search'`로 누락을 확인하고 실제 계약·구버전 영향·실패 대응을 대조한다. 독립 설계 검토를 생략하면 작성자가 직접 확인한다. 문서의 사용 조건은 독자 질문으로 검증한다.

웹 UI 변경 시 `~/.agent-kit/reference/frontend.md`에 따라 설계와 구현 화면을 대조하고 구현 폴더에서 `ak browser-test '<id>' --ui`를 실행한다. 미검증 사유를 보고하고 필수 E2E·품질 검사를 유지한다.

`ak eval`은 기본 미리보기다. 실제 모델 평가는 비용을 알리고 사용자가 명시적으로 요청한 경우에만 `--run --model 이름`으로 실행한다. 리뷰 분류와 회고 근거로 개선을 제안하되 프리셋·배정을 자동 변경하지 않는다. 배포 대상은 `~/.agent-kit/reference/design/operations.md`의 출시 준비를 점검하고 기존 push·merge 승인과 배포 권한을 유지한다.

## 구현과 전문 지침
- 구현·수정 전 implement 2단계에서 주체와 잠금을 확인한다. 단독 직접 구현은 기능 worktree에서만 한다. 병렬 실행은 reference/incremental.md의 조건과 통합 순서를 지킨다.
- 설계 검토를 실행할 때만 design 스킬의 challenge 판정을 적용한다. 첫 검토 결론은 독립 반론에 전달하지 않는다.
- `ak pack status`로 활성 팩을 확인한다. 해당 작업에 필요한 경우만 `ak pack guide documents conductor`처럼 역할별 지침을 읽고 관련 부분을 전달한다. 도구가 없으면 필요성과 미검증 범위를 알리고 임의 설치하지 않는다.
- 회고에서 `ak recommend`로 근거를 확인한다. 무인 실행은 `--unattended`로 기록하고 사용자 승인 전에는 설정을 유지한다.
