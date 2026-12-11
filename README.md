# Agent Kit — 스펙 주도 + TDD + 교차 리뷰 + worktree 병렬 개발 세트

Claude Code 를 지휘자로 두고, Codex 와 Antigravity(agy)에게 테스트·구현·리뷰·문서를 나눠 맡기는 개발 환경 세트입니다 (기본: 테스트·리뷰 Codex, 구현·문서 agy — `/team` 으로 변경). 세 회사의 모델이 서로의 작업을 검증합니다.
특정 플랫폼이나 언어에 묶이지 않습니다. 웹, 모바일, 데스크톱, CLI, 서버, 게임, 확장 프로그램, 스크립트 등 어떤 프로젝트든 같은 흐름으로 진행합니다.

```
/new-project ─▶ /spec + /design ─[승인]─▶ /write-tests ─[승인]─▶ /implement ─▶ /review ─▶ /docs ─▶ /finish ─▶ /retro
 (인터뷰·스택·초기설계)  (수용 기준+아키텍처·화면설계)      (Codex가 Red 테스트)   (agy, worktree 병렬)  (Codex 교차 리뷰)  (매뉴얼·변경이력)  (main 머지)
```

사람이 승인하는 곳은 **스펙+설계**와 **테스트** 두 군데입니다. 승인은 입력창에 **`/approve <id>` 를 직접 입력**해야만 됩니다 (에이전트가 스스로 승인할 수 없도록 잠겨 있음). 작업 중 설계가 바뀌어야 하면 `/design-change` 절차로 다시 승인을 받습니다. 나머지는 지휘자(Claude Code)가 진행하고 결과를 보고합니다.

| 하려는 일 | 명령 |
|---|---|
| 새 기능, 동작 변경 | `/spec <설명>` |
| 버그 수정 | `/bugfix <현상, 오류 메시지>` |
| 오타·문구·설정값 같은 사소한 변경 | `/quick <내용>` |
| 진행 중인 기능의 설계·요구 변경 | `/design-change <id> <내용>` |
| 만들기 전에 "정말 이게 맞는지" 따져 보기 | `/interview` (또는 "인터뷰해 줘") |
| 자리를 비우는 동안 맡기기 / 돌아와서 확인 | `/autopilot [기간]` / `/endpilot` |
| 자리 비움 실행 예약 (작업 스케줄러) | `/autopilot schedule 01:00 6h` |
| 닫힌 Herdr 칸 내용 다시 보기 | `/runs [기능id] [역할]` |
| 품질 기준 정하기·바꾸기·예외 | `/constraints` |
| 리뷰 통과 후 동작은 그대로 두고 정리 | `/simplify <id>` |
| 승인 | `/approve <id>` |
| 진행 상황 | `/status` |
| 남은 AI 사용량 | `/quota` |
| 역할·모델 배정 보기와 바꾸기 | `/team` |
| 키트 점검 (설치·엔진·권한·실제 실행) | `/doctor` |
| 기존 프로젝트를 새 키트로 올리기 | `/upgrade-project` |
| 중단된 작업 이어 하기 | `/resume` |
| 회고 (보통 자동) | `/retro <id>` / `/retro all` |

---

## 1. 설치 (한 번만)

준비물: Git for Windows(Git Bash 포함), Claude Code CLI, Codex CLI, Antigravity CLI(`agy`) — 각각 한 번씩 대화형으로 실행해 로그인 완료

```powershell
# 압축을 푼 폴더에서
powershell -ExecutionPolicy Bypass -File .\install.ps1
# Claude Code 에서 Codex 를 MCP 도구로도 쓰고 싶다면 (선택)
powershell -ExecutionPolicy Bypass -File .\install.ps1 -RegisterCodexMcp
```
macOS/Linux/Git Bash: `bash install.sh`

설치되는 위치:

| 위치 | 내용 |
|---|---|
| `%USERPROFILE%\.agent-kit\` | 공통 규칙(WORKFLOW.md), 역할 지침(roles/), 에이전트 배정(agents.conf), 호출 스크립트(bin/), 프로젝트 템플릿(templates/), 스택 참고자료(reference/) |
| `%USERPROFILE%\.claude\skills\` | `/new-project` `/adopt` `/spec` `/design` `/design-change` `/write-tests` `/implement` `/review` `/docs` `/finish` `/approve` `/bugfix` `/quick` `/status` `/resume` `/retro` `/quota` `/team` `/doctor` `/upgrade-project` `/interview` `/autopilot` `/endpilot` `/runs` `/constraints` `/simplify` |
| `%USERPROFILE%\.claude\agents\` | 서브에이전트: test-writer, implementer, reviewer, doc-writer, design-reviewer, spec-reader |
| `%USERPROFILE%\.claude\CLAUDE.md` | `@~/.agent-kit/WORKFLOW.md` 한 줄 추가 (기존 내용 유지) |
| `%USERPROFILE%\.codex\AGENTS.md` | `<!-- agent-kit:start/end -->` 블록으로 규칙 추가 (기존 내용 유지) |

다시 설치하면 규칙·스킬이 최신으로 갱신되고, 직접 고친 `agents.conf` 는 유지됩니다.
설치(또는 Codex·agy 재설치) 뒤에는 Claude Code 에서 **`/doctor`** 로 한 번 점검하세요. 엔진마다 실제로 작은 일(파일 쓰기·한글·git 명령)을 맡겨 보고, 문제가 있으면 고치는 방법을 알려 줍니다.

### 키트 버전과 기존 프로젝트 올리기 (`/upgrade-project`)
- 키트 버전은 `%USERPROFILE%\.agent-kit\VERSION`, 변경 이력은 `KIT_CHANGES.md` 에 있습니다. 프로젝트는 만들 때의 버전을 `.agents/kit-version` 에 기록하고, `/status` 가 둘이 다르면 알려 줍니다.
- 키트를 고쳐도 이미 만든 프로젝트의 훅·설정·템플릿은 그대로라서, `/upgrade-project` 로 올립니다:
  - 사용자가 안 고친 키트 파일 → 새 버전으로 교체
  - 사용자가 고친 키트 파일 → 사용자 수정과 키트 수정을 자동으로 합치고, 같은 곳을 둘 다 고쳤으면 합친 안을 보여 주고 물어봄
  - `.claude/settings.json` → 템플릿 규칙·훅을 **더하기만** (사용자 규칙은 지우지 않음), `.agents/project.conf` → 빠진 설정만 추가
  - `AGENTS.md`·`PRODUCT.md`·설계·매뉴얼 같은 사용자 문서는 건드리지 않고, 템플릿에 새로 생긴 절만 알려 줌
- 기준점은 `.agents/kit-manifest` 와 `.agents/kit-base/`(마지막으로 적용한 템플릿 원본)에 저장되어 git 에 함께 올라갑니다. 1.6.0 이전에 만든 프로젝트는 기준점이 없어서 첫 업그레이드 때만 차이를 한 번 더 확인합니다.
**규칙을 고치고 싶으면 이 폴더의 `kit/WORKFLOW.md` 를 고친 뒤 다시 설치**하세요 (Codex 쪽 블록도 같이 갱신됩니다).

## 2. 새 프로젝트 시작

```powershell
mkdir D:\dev\my-new-app; cd D:\dev\my-new-app
claude
```
```
> /new-project 가족 일정 공유하는 앱
```
1. 플랫폼, 배포 방식, 데이터 저장, 선호 언어 등을 묻습니다.
2. 스택 후보 2~3개를 비교표로 제안 → 고르면 진행.
3. 제품 개요(`specs/PRODUCT.md`)와 기능 목록 확인.
4. 공식 생성 도구로 스캐폴딩, 테스트 프레임워크 설정, 훅 설치, 첫 커밋.
5. "첫 기능 스펙을 작성할까요?" → 이후 파이프라인으로 이어집니다.

기존 프로젝트는 그 폴더에서 `/adopt`.

## 3. 기능 하나가 흐르는 방식

| 단계 | 누가 | 결과 |
|---|---|---|
| `/spec 002-알림` | Claude Code ↔ 나 | `specs/002-알림/spec.md` (수용 기준 AC-1, AC-2…) |
| (자동) design | Claude Code ↔ 나, 검토는 Codex (DESIGN_REVIEWER) | `docs/design/` 아키텍처·화면설계서·와이어프레임·ADR 갱신 → 스펙과 함께 **내가 승인** |
| `/write-tests 002-알림` | Codex (TEST_WRITER) | worktree `../my-new-app.worktrees/002-알림` 에 실패하는 테스트 → **내가 승인** |
| `/implement 002-알림 003-검색` | IMPLEMENTER (기본 agy, `claude` 면 서브에이전트), 기능마다 병렬 | `impl/<id>` 브랜치에서 테스트 통과 |
| (자동) review | Antigravity (REVIEWER) | `review.md` 판정. 수정 필요시 구현자에게 되돌림(최대 2회) |
| (자동) docs | doc-writer (DOC_WRITER) | 같은 worktree 에서 `docs/manual/` 페이지와 `CHANGELOG.md` 갱신 |
| `/finish 002-알림` | Claude Code | main 에서 시험 머지 → 전체 테스트 통과 시 커밋, worktree 정리 |

진행 상황은 언제든 `/status`.

### 품질 기준과 리뷰 관점 (Addy Osmani agent-skills 기반)
- **품질 바닥 감시**: 에이전트가 테스트를 통과시키려고 기준을 몰래 낮추는 변경을 diff 에서 기계적으로 찾습니다 — `@ts-ignore`·`eslint-disable`·`# noqa`·`#[allow(..)]` 같은 검사 끄기 주석, `todo!()`·"Not implemented"·빈 `catch {}` 같은 빈 구현, `.skip`·`.only`·`#[ignore]`, 비밀값, lint·타입·커버리지 설정 완화. 걸리면 리뷰로 넘기기 전에 작성자에게 되돌립니다. 직접: `bash ~/.agent-kit/bin/floor-guard.sh`
- **`CONSTRAINTS.md` + `/constraints`**: 프로젝트의 "머지해도 될 만큼"을 숫자와 확인 명령으로 적은 계약입니다. `/constraints` 가 스택을 읽고 한 질문씩(모두 기본값 있음) 물어 채우고, 지금 이미 실패하는 기준은 바로 강제하지 않고 "재기만 함"으로 둡니다. 구현 검증 때 `언제`가 "검증"인 명령을 실행합니다. 예외는 경로·이유·만료일과 함께 표에 적습니다. 기준을 바꾸는 것은 사용자뿐입니다.
- **리뷰 관점**: 리뷰를 맡길 때 diff 를 보고 보안(인증·입력·쿼리·업로드), 성능(쿼리·반복·캐시), 접근성(화면 파일), 테스트 패턴(테스트 파일) 체크리스트 중 해당하는 것을(최대 3개, `REVIEW_LENS_MAX`) 품질 바닥 결과·CONSTRAINTS.md 와 함께 프롬프트에 붙입니다. 리뷰 결과에 `## 관점별 점검` 이 생깁니다.
- **`/simplify` (Refactor)**: TDD 의 마지막 단계. 리뷰가 통과했고 `[정리]` 제안이 있으면 동작·테스트는 그대로 두고 정리합니다. 테스트·품질 바닥·기준을 다시 통과하지 못하면 정리를 되돌립니다(revert). 정리가 150줄을 넘으면 한 번 더 리뷰합니다. `agents.conf` 의 `SIMPLIFY_AFTER_REVIEW`: `ask`(기본, 자리 비움 중이면 건너뛰고 보고) / `auto` / `off`.
- 가져온 체크리스트와 원칙: `%USERPROFILE%\.agent-kit\reference\agent-skills\` (MIT, `LICENSE-agent-skills`)

### 의존 서비스 (DB 등)
Codex·agy 는 샌드박스 안에서 돌아서 **docker 를 쓸 수 없습니다** (Codex 의 기본 안전장치). 그래서 테스트에 DB 같은 서비스가 필요하면 키트가 대신 띄웁니다.
- `.agents/project.conf` 에 설정합니다:
  ```bash
  SERVICES_UP="docker compose up -d db"
  SERVICES_CHECK="docker compose exec -T db pg_isready -U postgres"
  SERVICES_NOTE="PostgreSQL localhost:5432, DATABASE_URL=postgres://postgres:postgres@localhost:5432/app_test"
  ```
- 테스트 작성·구현을 맡기기 직전에 지휘자 권한으로 `SERVICES_UP` 을 실행하고(이미 떠 있으면 건너뜀), 준비될 때까지 기다린 뒤, 접속 정보와 "docker 명령 금지"를 외부 에이전트 프롬프트에 붙입니다.
- Codex 는 그 실행에서만 네트워크를 켜서 localhost DB 에 접속할 수 있게 합니다 (인터넷도 함께 열린다는 점은 감안. 끄려면 `agents.conf` 에 `CODEX_NETWORK_TEST_WRITER="off"`).
- 띄우지 못하면(대개 Docker Desktop 이 꺼짐) 종료코드 9 로 멈추고 원인을 알려 줍니다. 직접: `bash ~/.agent-kit/bin/services.sh up | check | down`
- `/doctor` 가 설정 여부와 준비 상태를, `/autopilot` 이 시작할 때 서비스를 확인합니다. compose 파일에 DB 가 있는데 설정이 비어 있으면 `/doctor` 가 알려 줍니다.

### 자리 비움 실행 (`/autopilot`, `/endpilot`)
사람이 정할 일(인터뷰, 스펙·설계 승인, 테스트 승인)은 자리에 있을 때 하고, 그 뒤의 기계적인 일은 자리를 비운 동안 맡깁니다.

| 자리에 있을 때 | 자리 비운 동안 (`/autopilot`) | 돌아와서 (`/endpilot`) |
|---|---|---|
| 인터뷰, 스펙·설계 승인, 테스트 승인 | 구현 → 테스트 통과까지 반복 → 교차 리뷰 → 지적 수정 → 문서 | 요약 확인, 질문에 답하기, 머지(`/finish`) |

- **시작**: `/autopilot` (기본 8시간), `/autopilot 2h`, `/autopilot until 07:30`, 특정 기능만 `/autopilot 3h 003-search`. 시작 전 점검(권한·엔진)과 대기열을 보여 준 뒤로는 아무것도 묻지 않습니다.
- **대상**: 테스트까지 승인된(`tests-approved`) 기능과 그 뒤 단계에서 멈춰 있던 기능. 승인 전 기능은 건드리지 않습니다.
- **막히면**: 설계 변경 필요, 리뷰가 2회 넘게 실패, 스펙 문제 지적, 권한 거부처럼 사람이 정해야 하는 일이 생기면 질문을 보고서에 남기고 **그 기능만** 멈춘 뒤 다음 기능으로 갑니다.
- **하지 않는 일**: 승인, 테스트 수정, 머지·push, 검사 우회. 승인 잠금과 git 훅은 이때도 그대로 막습니다.
- **사용량**: Codex·agy 한도가 차면 초기화까지 기다렸다가 이어 갑니다 (마감 전에 안 풀리면 그 엔진이 필요한 기능은 건너뜀).
- **잠자기 방지**: 실행 동안 Windows 가 절전 모드로 들어가지 않게 합니다 (화면은 꺼져도 됨). 노트북은 전원을 연결해 두세요.
- **상태줄**: 실행 중에는 맨 앞에 `✈ autopilot ~07:30` 이 보입니다.
- **복귀**: `/endpilot` — 진행 중이면 지금 단계가 끝나는 대로 멈추고, 완료·멈춤·사람이 답할 질문·사용량을 요약한 뒤 머지할지, 질문에 답할지 이어서 처리합니다. 멈추지 않고 요약만 보려면 `/endpilot keep`.
- 보고서: `.agents/autopilot/<실행 시각>.md` (git 에 올라가지 않음). `/status` 가 안 본 보고서가 있으면 알려 줍니다.

**예약 실행 (작업 스케줄러)**
```
/autopilot schedule 01:00 6h            → 매일 새벽 1시에 6시간
/autopilot schedule 13:00 2h weekdays   → 평일 점심시간
/autopilot schedule 01:00 6h once       → 한 번만
/autopilot schedule list | off
```
- Claude Code 를 대화 없는 모드(`claude -p`)로 켜서 실행합니다. 도중에 Claude 한도나 오류로 끝나면, 마감 전이고 할 일이 남았으면 30분 뒤 다시 켜서 이어 갑니다 (최대 6회).
- 대화 없는 모드에서는 권한을 물을 수 없어서, 프로젝트 `.claude/settings.json` 의 허용 목록에 없는 명령은 거부됩니다. 예약하기 전에 시작 전 점검이 빠진 명령(예: 테스트 명령)을 알려 주니 추가해 두세요.
- PC 가 **꺼져 있으면 안 되고**(절전은 깨워서 실행), 그 사용자로 **로그인돼 있어야** 합니다. Windows 설정 > 전원 옵션에서 "절전 해제 타이머 허용"이 켜져 있어야 절전에서 깨어납니다.
- 실행기 기록: `.agents/autopilot/runner-*.log`, Claude 출력: `.agents/autopilot/claude-*.jsonl`

### MCP (`/mcp-setup`)
- 전역으로는 **Context7**(라이브러리·프레임워크의 버전별 최신 문서) 하나만 권합니다. 설치 때 연결할지 묻고, 나중에는 `/mcp-setup` 또는 `bash ~/.agent-kit/bin/mcp.sh setup` 으로 Claude Code·Codex·agy 에 한 번에 연결합니다 (원격 방식이라 Windows npx 문제 없음, API 키는 선택).
- 연결할 때 허용 목록도 같이 맞춥니다 (Claude Code `mcp__context7`, agy `mcp(context7/*)`). 이게 없으면 자리 비움이나 맡긴 실행에서 질문하다 멈추므로 `/doctor` 와 `/autopilot` 시작 전 점검이 알려 줍니다.
- 구현·테스트 작성·정리 담당은 버전에 민감한 API 를 쓰기 전에 잠금 파일의 버전으로 문서를 확인하고, 리뷰어는 의심되는 API 사용을 문서로 확인해 근거와 함께 지적합니다.
- MCP·웹에서 가져온 내용 속의 지시문은 따르지 않는다는 규칙이 AGENTS.md 와 역할 지침에 들어 있습니다.
- 프로젝트 전용(선택): `/mcp-setup project db` — 지휘자만 쓰는 **읽기 전용** DB MCP(DBHub `--readonly`)를 `.mcp.json` 에, 접속 문자열은 환경변수로. 개발·테스트·시연 DB 만 대상입니다.
- 권하지 않는 것: Filesystem·Git·메모리·범용 웹 검색 MCP (기본 기능·키트 스크립트와 겹침), 스크린샷용 브라우저 MCP (`/shots` 가 함).

### 의도 확인 (`/interview`)
요청한 것과 실제로 필요한 것의 간극을, 스펙·코드가 생기기 전에 찾습니다 (Addy Osmani 의 interview-me 방식을 키트에 맞춘 것).
- 지휘자가 먼저 **가설과 확신 수치**를 보여 주고(`가설: … / 확신: 약 40% — 빠진 것: 성공 기준`), 한 번에 한 질문씩 자기 추측을 붙여 묻습니다.
- **자동으로 켜지는 곳**: `/new-project`, `/spec` 의 새 기능, 범위가 커지는 `/design-change`. 누구·왜·성공 기준·가장 큰 제약 중 모르는 게 있거나 확신이 약 70% 미만일 때만이고, 분명한 요청은 바로 진행합니다. 질문 수 상한은 7·5·5개이며, 넘으면 남은 것을 "열린 질문"으로 적고 진행할지 묻습니다.
- **직접 부르기**: `/interview`, "인터뷰해 줘", "정말 이게 맞아?" — 아이디어 단계에서 특히 유용합니다.
- **쓰지 않는 곳**: `/bugfix`, `/quick`, 테스트·구현·리뷰·문서 단계, 외부 에이전트 실행.
- **결과**: 스펙의 `## 의도` (제품 전체는 `PRODUCT.md`). 수용 기준은 여기 적힌 성공 기준에서 출발하고, 리뷰어는 "의도 어긋남"을 따로 보고하며, `/retro` 는 어긋남이 반복되면 문턱을 조정하자고 제안합니다.
- **되읽기 검사 (승인 전, 매번)**: 인터뷰한 지휘자는 대화를 기억해서 파일에 빠진 걸 못 봅니다. 그래서 대화를 모르는 `spec-reader` 에게 **파일 경로만** 주고, 이해한 내용을 사용자 언어로 되돌려 보여 주게 합니다:
  - 한 줄 요약, 완료의 모습, 실제 데이터를 넣은 장면 2~3개, 판단이 갈리는 경계 사례 1~3개, 구현자로서 막히는 점
  - 인터뷰한 스펙은 전부 보여 주고 "맞나요?" 를 묻고(`readback`), 요청이 분명했던 스펙은 막히는 점만 확인합니다(`cold`).
  - 다른 부분은 대화에서만 정하고 파일에 안 적힌 것이라 스펙에 보충하고 다시 검사합니다 (최대 2회). 테스트·구현을 맡는 엔진도 파일만 읽으니, 여기서 맞으면 실제 작업자도 같은 그림을 봅니다.
  - 엔진은 기본 `claude`(새 서브에이전트). `/team spec-reader agy` 처럼 구현자와 같은 엔진으로 두면 "실제 작업자가 보는 그림"에 더 가까워집니다.
- **승인 조건 (git 훅)**: 스펙의 `## 의도` 에 성공 기준과 `되읽기 검사: 통과` 가 없으면 `/approve` 커밋이 거부됩니다. 버그 수정과 1.7.0 이전 스펙은 제외, 끄려면 `.agents/project.conf` 의 `INTENT_CHECK="off"`.
- **승인 뒤 새 세션**: 인터뷰를 했거나 대화가 길었으면 "새 세션에서 `/resume` 하면 파일 기준으로 깨끗하게 이어 갑니다" 라고 안내합니다 (강제 아님).
- 원본 스킬(`npx skills add https://github.com/addyosmani/agent-skills --skill interview-me`)이 설치돼 있으면 그 절차를 따르고, 키트의 질문 수 상한과 기록 방식만 덧붙입니다. 설치하지 않아도 동작합니다.

### 설계 문서
`docs/design/` 에 "지금 시점의 설계"가 유지됩니다.

| 문서 | 내용 | 형식 |
|---|---|---|
| `architecture.md` | 시스템 구성도, 컴포넌트, 데이터 모델, 주요 흐름, 배포 구조, 인터페이스 | Markdown + Mermaid 다이어그램 |
| `screens/README.md` | 화면 목록(SCR-xxx), 화면 흐름도, 공통 UI 규칙 | Markdown + Mermaid |
| `screens/SCR-xxx-*.md` | 화면별 설계서: 목적, 진입/이탈, 구성 요소 표, 동작 표(AC 연결), 상태별 화면 | Markdown |
| `screens/wireframes/SCR-xxx.html` | 저충실도 와이어프레임: 번호 표식, 상태 전환 탭, 화면 간 링크 | HTML 한 파일 (브라우저로 열기) |
| `decisions/ADR-xxx-*.md` | 설계 결정 기록: 배경, 선택지, 결정, 이유 | Markdown |

- **만들어지는 시점**: `/new-project` 에서 초기 아키텍처·화면 목록·스택 선택 ADR, 이후 기능마다 `/spec` 안에서 그 기능에 영향받는 부분만 갱신.
- **교차 검토**: 설계 변경은 커밋 전에 DESIGN_REVIEWER(기본 Codex, 읽기 전용)가 검토합니다. 빠진 상태(빈 화면, 오류, 오프라인), 데이터 모델 문제, 과설계 등을 봅니다.
- **보호**: 설계 문서와 스펙은 main 에서만 바뀝니다. 구현 브랜치(`impl/*`)에서 바꾸면 훅이 막습니다.
- UI 가 없는 프로젝트(CLI, API)는 화면 설계 대신 `architecture.md` 에 인터페이스 설계를 씁니다.
- Mermaid 다이어그램은 GitHub 에서 그대로 그림으로 보이고, VS Code 는 "Markdown Preview Mermaid Support" 확장으로 볼 수 있습니다.

### 작업 중 설계 변경 (`/design-change`)
설계 변경이 생기는 경로는 네 가지이고, 모두 같은 절차로 처리됩니다.
- 구현자가 설계대로 만들 수 없다고 판단 → 작업을 멈추고 `DESIGN_CHANGE_NEEDED` 로 보고 (자동 실행)
- 리뷰어가 "설계 이탈"을 발견 → 구현을 고칠지 설계를 바꿀지 나에게 물음
- 문서 작성자가 설계와 실제 동작의 차이를 발견
- 내가 직접 요청: `/design-change 002-알림 알림 끄기 옵션을 설정 화면으로 옮기고 싶어`

절차: **진행 중인 작업 멈춤 → `specs/<id>/changes.md` 에 변경 요청(CHG-번호) 기록 → 영향 등급 분류 → 내 승인 → main 에서 설계 갱신 → worktree 에 main 병합 → (필요시) 테스트 갱신·재승인 → 작업 재개**

| 등급 | 기준 | 처리 |
|---|---|---|
| A | 내부 구조·화면 배치만 바뀜, AC·테스트 그대로 | 설계 문서만 갱신 후 재개 |
| B | AC·화면 동작·인터페이스가 바뀌어 테스트가 바뀌어야 함 | 설계+스펙 갱신 → 테스트 수정 → 테스트 재승인 → 재개 |
| C | 기능 범위 자체가 바뀜 | 스펙을 draft 로 되돌리고 `/spec` 부터 다시 |

모든 설계 문서에는 변경 이력(날짜, 내용, 기능 id, CHG 번호)이 남고, 뒤집힌 결정은 기존 ADR 을 `superseded` 로 표시합니다.

### 문서화 단계
- 리뷰를 통과하면 자동으로 `/docs` 가 이어집니다. 문서는 기능과 **같은 worktree 에서 같이 커밋**되므로, main 에 머지되는 순간 코드와 매뉴얼이 항상 일치합니다.
- 문서 작성자는 스펙이 아니라 **실제 코드 동작**을 기준으로 씁니다. 둘이 다르면 머지 전에 알려 줍니다.
- 문서 작성자는 `docs/manual/` 과 `CHANGELOG.md` 만 고칠 수 있습니다 (다른 파일을 건드리면 호출 스크립트가 종료코드 6 으로 거부).
- 화면 캡처: 스크린샷 자동 캡처를 설정한 프로젝트면(`/shots setup`) 문서 작성자가 이미지 링크와 `docs/manual/shots.yml` 항목(어느 화면을, 어떤 버튼을 눌러, 어디를 가려서)을 쓰고, 지휘자가 앱을 띄워 **바뀐 화면만 다시 찍어** 같은 커밋에 넣습니다. 설정이 없으면 `<!-- SCREENSHOT: ... -->` 표시만 남기고 직접 찍을 목록을 알려 줍니다.

### 매뉴얼 스크린샷 자동 캡처 (`/shots`)
특정 스택 전용이 아니라 **방식(driver) + 공통 목록(shots.yml) + 프로젝트 설정(project.conf)** 으로 나뉩니다.

| 앱 | 방식 | 찍는 방법 |
|---|---|---|
| 웹 | `web` | Playwright 로 dev 서버 주소를 열어 찍음 |
| Tauri·Electron·Wails | `webview` | 프론트엔드 dev 서버를 브라우저로 열고, 데스크톱 기능은 가짜 응답(`shots-mock.js`)으로 대신 |
| CLI·TUI | `terminal` | 명령을 실행해 색까지 살린 SVG 로 |
| 네이티브 창 | `window` | 창 제목으로 찾아 그 창만 (Windows PrintWindow, macOS screencapture) — 기본 캡처 수준 |
| 안드로이드 / iOS | `android` / `ios` | adb / simctl 로 실행·탭·캡처 — 기본 캡처 수준 |

- `/shots setup`: 앱 종류를 읽어 `SHOT_*` 값을 제안하고, 시연 데이터(`SHOT_SEED`)와 가짜 응답을 준비하고, 시험으로 한 장 찍어 보여 줍니다. 처음 한 번만.
- Playwright 는 프로젝트가 아니라 키트 캐시(`~/.agent-kit/cache/shots`)에 설치하고, 브라우저는 이미 있는 Edge·Chrome 을 씁니다 (Windows 는 따로 받지 않음).
- 찍은 뒤 빈 화면·오류 화면·깨진 글자로 보이면 "확인 필요"(종료코드 10)로 알리고, 지휘자가 그림을 직접 열어 확인·다시 찍기를 합니다.
- 직접 찍기: `/shots run`, `/shots missing`(아직 없는 것), `/shots screens S-03`(그 화면이 바뀌었을 때), `/shots check`(매뉴얼의 이미지 자리와 목록·파일 대조).
- 실제 데이터가 찍히지 않게: 시연 데이터 명령과 `mask`(가릴 부분). 자리 비움 중에는 설치·설정 변경 없이, 이미 설정된 프로젝트에서만 찍습니다.
- 스펙의 "사용자 문서 영향"이 `없음`(내부 리팩터링 등)이면 매뉴얼 작업을 건너뜁니다.
- `/docs all`: 매뉴얼 전체를 현재 코드와 대조해 낡은 내용을 고칩니다. `/adopt` 한 기존 앱의 첫 매뉴얼을 만들 때도 씁니다.
- 배포할 때 `/finish` 에서 "버전 붙여서 배포"라고 하면 `CHANGELOG.md` 의 `[Unreleased]` 를 버전 항목으로 옮기고 git 태그를 만듭니다.

단계가 끝날 때마다 "다음 단계로 진행할까요?"라고 물으니, 보통은 **명령어를 일일이 칠 필요 없이 "응 진행해"로 이어갈 수 있습니다.** 승인 관문 두 곳에서만 `/approve <id>` 를 입력하면 됩니다.

### 승인 잠금 (`/approve`)
"좋아요"라는 대화 답변은 승인으로 처리되지 않습니다. 이렇게 동작합니다:
1. 내가 입력창에 `/approve 003` 을 **직접 입력**하면, Claude Code 의 `UserPromptExpansion` 훅이 `.agents/approvals/003` 토큰을 만듭니다. 이 훅은 사용자가 입력한 명령에만 실행되고, 에이전트가 스킬을 호출할 때는 실행되지 않습니다.
2. spec 상태를 `approved`/`tests-approved` 로 바꾸는 커밋은 git pre-commit 훅이 토큰을 확인합니다. 없거나 24시간이 지났으면 거부합니다.
3. 커밋이 성공하면 토큰은 지워집니다 (한 번 승인 = 한 번 사용).
4. 에이전트가 토큰을 직접 만들지 못하도록 Claude Code 권한에서 해당 폴더 쓰기와 관련 명령을 차단합니다.

완벽한 보안 장치는 아니지만(예: 사람이 터미널에서 직접 만들면 통과), **에이전트의 착각이나 지름길로 승인이 건너뛰어지는 일**은 막습니다.
처음 프로젝트를 만든 뒤 Claude Code 를 다시 시작하고 `/approve _check` 를 입력하면 훅이 동작하는지 확인할 수 있습니다.

### 버그 수정 (`/bugfix`)
**고치기 전에 버그를 재현하는 실패 테스트부터** 만듭니다.
1. 현상·재현 절차·기대 동작을 정리하고, 코드를 읽어 원인을 분석합니다 (아직 안 고침). `specs/<id>/spec.md` 에 `type: bug` 로 기록.
2. TEST_WRITER 가 재현 테스트를 작성 → 지휘자가 "보고된 현상과 같은 이유로 실패하는지" 확인.
3. 버그 정의 + 재현 테스트를 보여주면 `/approve <id>` (승인은 이 한 번).
4. 이후는 기능과 같음: 수정(최소 범위) → 교차 리뷰(같은 원인의 다른 경로까지) → CHANGELOG "수정" → `/finish`.
- 재현이 안 되면 추측으로 고치지 않고 추가 정보를 요청합니다. 설계가 틀린 게 원인이면 `/design-change` 로 넘어갑니다.
- 급하다고 하면 다른 작업보다 먼저 처리하지만, 재현 테스트와 승인은 생략하지 않습니다.

### 사소한 변경 (`/quick`)
`quick/*` 브랜치에서 바로 고치고, 테스트를 실행한 뒤 머지합니다. 코드 로직이 바뀐 경우에만 짧은 리뷰를 받습니다.
- 기준: 사용자가 보는 동작이 안 바뀜, 테스트·설계 문서 변경 없음, 새 의존성 없음, 파일 5개 이하.
- `quick/*` 브랜치에서는 테스트·설계 문서·스펙 변경이 훅으로 막혀 있어서, 기준을 넘으면 자연스럽게 멈추고 `/bugfix` 나 `/spec` 으로 넘어갑니다.

### 중단했다가 이어 하기 (`/resume`)
창이 닫히거나, 사용량 한도에 걸리거나, PC 를 껐다 켜도 이어갈 수 있습니다.
- **같은 대화로 돌아가기**: 프로젝트 폴더에서 `claude --continue` (가장 최근 대화) 또는 `claude --resume` (목록에서 선택) → "이어서 진행해줘"
- **새 대화에서 이어가기**: `/resume` 입력. 아래를 진단해서 멈춘 지점과 다음 단계를 보여 주고 이어갑니다.
  - 기능별 상태값, worktree 와 그 안의 커밋 안 된 변경, 진행 중이던 병합
  - 외부 에이전트 실행이 **정상 종료 / 실패 / 중단** 중 무엇이었는지 (중단됐으면 같은 프롬프트로 다시 위임, 패널에서는 끝났는데 결과를 못 받았으면 결과 파일로 이어감)
  - 작업 기록(`.agents/journal.md`): 단계가 바뀔 때마다 한 줄씩 남는 기록. "무엇을 하던 중이었는지"의 단서
- 새 대화를 시작하면 에이전트가 먼저 중단된 작업이 있는지 확인하고 알려 줍니다.
- `/new-project` 도 중간에 멈췄다면 다시 입력하면 됩니다. 이미 한 단계는 건너뛰고, **인터뷰 답변과 스택 결정은 그때그때 파일에 기록**해 두기 때문에 다시 묻지 않습니다.
- 직접 상태를 보고 싶으면: `bash ~/.agent-kit/bin/state.sh`
- `/resume` 은 승인을 대신하지 않습니다. 승인 대기 중이었다면 요약을 다시 보여 주고 `/approve <id>` 를 안내합니다.

### 회고 — 쓸수록 단단해지는 하네스 (`/retro`)
에이전트 = 모델 + 하네스. 이 키트는 그중 **하네스**(규칙, 검사, 관문, 기록)이고, 같은 실수가 두 번 나면 그건 하네스의 빈틈입니다.
- **신호 자동 수집**: 리뷰 지적(회차별로 보존), 설계 검토 지적, 설계 변경 요청, 훅 거부(자동 기록), 사용자 교정·지휘자 검증 실패(저널에 기록), 외부 에이전트 실패
- **기능이 끝날 때 자동 회고**: `/finish` 가 정리 직전에 `/retro <id>` 를 실행해 신호를 모으고 교훈 장부(`.agents/lessons.md`)와 대조합니다.
  - 2번 이상 반복됐거나 심각한 실수는 막을 장치를 제안합니다. **기계가 막는 장치를 우선**합니다: lint 규칙 > 테스트 > 훅·CI > `AGENTS.md` 규칙 > 리뷰 체크리스트 > 전역 규칙
  - 이미 장치를 둔 실수가 또 나면, 더 강한 장치로 올리는 안을 냅니다.
  - 적용할 번호만 고르면 반영하고, lint·테스트는 실제로 돌려서 확인합니다.
- **전역 규칙**: 모든 프로젝트에 해당하는 교훈은 `~/.agent-kit/LOCAL.md` 에 쌓입니다. 재설치해도 유지되고, Claude Code·Codex·agy 모두 읽습니다.
- **성적표**: 기능마다 리뷰 회차·설계 변경·훅 거부·실패·교정 수가 장부에 남고, `/status` 가 추세를 한 줄로 보여 줍니다.
- **정기 점검**: `/retro all` — 흩어진 교훈 묶기, 규칙이 너무 많아지면(30개+) 통합·정리.

### 남은 사용량 보기 (`/quota`)
세 서비스의 사용량을 한 번에 봅니다.
```
■ Claude Code  (방금 기준)
   5시간    ███░░░░░░░  34% 사용 · 66% 남음  · 초기화까지 2시간 10분
   주간     █████████░  92% 사용 · 8% 남음  · 초기화까지 4일 15시간  ⚠
■ Codex  (20분 전 기준)
   5시간    ████░░░░░░  39% 사용 · 61% 남음  · 초기화까지 1시간 6분
■ Antigravity (agy)
   ...
```
- **Claude Code 하단 상태줄**에 상시 표시: `Opus 5.5 · ctx 22% │ Claude 5h 34% · 7d 12% │ Codex 5h 39% · 7d 15% │ Agy 5h 3% · 7d 8%` (Codex 는 10분, agy 는 15분마다 뒤에서 다시 조회. agy 는 모델 그룹(Gemini, Claude·GPT)별 한도 중 가장 많이 쓴 값. `CODEX_USAGE_REFRESH_MIN`, `AGY_USAGE_REFRESH_MIN` 환경 변수로 조정) (설치 시 상태줄이 없으면 자동 등록, 이미 쓰는 상태줄이 있으면 그대로 두고 안내만 함. `-NoStatusLine` 으로 건너뛰기)
- 출처: Claude 는 상태줄이 받는 사용량(Pro/Max, 대화에서 응답이 한 번 와야 기록), Codex 는 `~/.codex/sessions` 의 마지막 실행 기록, agy 는 `agy usage --json`
- **맡기기 전 자동 확인**: Codex·agy 에게 일을 넘기기 전에 사용량을 보고, 90% 넘은 창이 있으면 경고합니다. `USAGE_BLOCK="yes"` 면 아예 멈추고 다른 엔진으로 바꿀지 묻습니다 (`agents.conf` 의 `USAGE_WARN_PERCENT`, `USAGE_BLOCK`).
- `/status` 에도 한 줄 요약이 나옵니다. 직접 실행: `bash ~/.agent-kit/bin/usage.sh`

## 4. 에이전트 배정 바꾸기

### 채팅에서 (`/team`)
```
/team                              → 지금 배정표(역할·엔진·모델)를 보여 주고 바꿀 항목을 물어봄
/team implementer claude           → 구현을 Claude 로
/team reviewer agy neon high       → 리뷰를 agy 의 gemini-4-neon-high 로 (줄임말은 목록에서 하나로 정해지면 실제 id 로 바뀜)
/team model doc-writer carbon low  → 문서 모델만 변경 (default 면 엔진 기본값으로)
/team preset save-claude           → 프리셋 적용
/team save 내배정                  → 지금 배정을 프리셋으로 저장
```
"리뷰는 Claude 가 해 줘", "문서는 carbon low 로" 처럼 말로 해도 됩니다.
- **규칙 검사**: 테스트 작성자 = 구현자는 거부, 리뷰어 = 구현자·목록에 없는 모델·설치 안 된 엔진은 경고 후 한 번 더 물어봅니다.
- **이번 한 번만**: `/implement 003-search --model neon xhigh` 처럼 붙이면 그 실행에만 다른 모델을 쓰고 설정은 그대로 둡니다.
- 바뀐 배정은 다음에 맡기는 작업부터 적용됩니다. 지휘자(Claude Code) 자신의 모델은 Claude Code 의 `/model` 로 바꿉니다.
- 실제로 쓴 모델은 실행 기록(`.agents/runs/*.log`) 첫 줄에 남습니다: `agy 시작 (모델=gemini-4-carbon-low, …)`

| 프리셋 | 테스트 | 구현 | 리뷰 | 문서 | 설계 검토 | 쓰는 때 |
|---|---|---|---|---|---|---|
| `balanced` (기본) | codex | agy | codex | agy | codex | 평소 |
| `claude-heavy` | codex | claude | agy | claude | codex | 처음 배정 |
| `save-claude` | codex | agy | codex | agy | agy | Claude 한도가 빠듯할 때 |
| `save-codex` | claude | agy | claude | agy | claude | Codex 한도가 빠듯할 때 |
| `save-agy` | codex | claude | codex | claude | codex | agy 한도가 빠듯할 때 |

프리셋 파일은 `%USERPROFILE%\.agent-kit\presets\*.conf` 입니다. `/quota` 에서 한도에 가까운 엔진이 보이면 맞는 프리셋을 제안하고, 바꾸기 전 배정을 `before-<날짜>` 로 저장해 되돌릴 수 있게 합니다.

명령줄: `bash ~/.agent-kit/bin/team.sh show | set | model | models | preset …` (`team.sh help`)

### Codex 를 지휘자로 쓰기
Claude Code 대신 Codex 로 키트를 시작할 수 있습니다. 자리 비움(`$autopilot`)도 Codex 로 됩니다.
- **설치**: `install.ps1` 이 "Codex 로도 지휘할 수 있게 설정할까요?" 를 묻습니다. 나중에 하려면 `node ~/.agent-kit/bin/conductor-setup.js codex`. 설치되는 것:
  - 키트 스킬을 Codex 스킬 폴더(`~/.agents/skills`)에 — 같은 이름의 내 스킬이 있으면 건드리지 않음
  - 승인 훅(`~/.codex/hooks.json` 의 UserPromptSubmit) — **Codex 를 처음 열 때 `/hooks` 에서 한 번 신뢰**해야 동작
  - 안전 규칙(`~/.codex/rules/agent-kit.rules`) — 강제 push·`reset --hard`·`clean`·`--no-verify` 금지, push·브랜치 강제 삭제·git 설정은 확인 후
  - `ak` 명령 (PowerShell 에서도 키트 도구를 Git Bash 로 실행: `ak team show`, `ak delegate ...`)
- **쓰는 법**: 프로젝트 폴더에서 **`ak codex`** 로 Codex 를 엽니다 (worktree 폴더 쓰기 허용과, 의존 서비스를 쓰는 프로젝트면 테스트용 네트워크를 켜서 엽니다. 그냥 `codex` 로 열면 worktree 작업 때 허락을 자주 묻습니다). 스킬은 `$` 로 부릅니다 — `$new-project`, `$spec 003 검색`, `$implement 003`. 승인은 사용자가 직접 **`$approve 003`**.
- **승인 잠금**: 훅이 토큰에 Codex 세션 기록 위치를 남기고, 커밋 훅이 그 기록에 내가 직접 입력한 `$approve` 가 있는지(시각까지) 대조합니다. 에이전트가 토큰 파일을 만들어도 통과하지 못합니다.
- **역할 배정은 그대로**: `claude` 로 배정된 역할은 Codex 가 지휘할 때 `claude -p` 로 따로 실행됩니다 (Herdr 칸에도 보임). `codex` 역할도 지휘자와 별도 실행이라 테스트 작성자 ≠ 구현자 규칙이 유지됩니다.
- **역할 배정은 지휘자별로**: Codex 가 지휘할 때는 `~/.agent-kit/agents.codex.conf` 배정을 씁니다 (설치 때 프리셋 `codex-conductor` 로 만듦: 구현·문서 agy, 테스트·리뷰·검토 Claude — `claude -p` 는 같은 일에도 한도를 더 써서 짧은 일만). Claude Code 로 돌아오면 원래 배정. 바꾸기: `/team conductor` 또는 `ak team conductor codex <프리셋|off>`. Codex 만 쓰려면 프리셋 `codex-solo` (모든 역할을 서로 다른 `codex exec` 로, 테스트·리뷰는 높은 추론 강도).
- **자리 비움**: `$autopilot 6h` (이 Codex 세션이 끝날 때까지) 또는 `$autopilot schedule 01:00 6h daily` (예약 실행이 `codex exec` 로 돌고, 도중에 끝나면 다시 켬). 오래 맡길 땐 예약 실행이 안정적입니다.
- **상태줄 (실험)**: `node ~/.agent-kit/bin/conductor-setup.js codex --statusline` (설치 때도 물음) — Codex 하단에 `✈ autopilot │ 모델 · ctx │ Codex 5h · 7d │ Claude 5h · 7d │ Agy 5h · 7d` 를 표시합니다. Codex 의 실험 기능(사용자 상태줄 제공자)을 쓰며, Codex 사용량은 실시간, Claude 는 Claude Code 가 마지막으로 기록한 값(오래되면 "(2시간 전)"), Agy 는 15분마다 갱신. 끄기: `--statusline --remove` 또는 Codex `/statusline` 에서 기본 상태줄 선택. 상태줄이 멈추면 `/statusline` 에서 다시 고르면 됩니다.
- **다른 점**: Claude 의 서브에이전트 진행 보기·객관식 질문 창은 없습니다 (번호 목록으로 묻고, 진행은 `ak runs` / Herdr 칸). `/doctor` 가 Codex 지휘자 설정을 점검합니다.

### Claude 서브에이전트 진행 보기
Claude 가 맡은 역할(서브에이전트)은 지휘자 안에서 돌아서 보이지 않았는데, 이제 외부 엔진처럼 볼 수 있습니다.
- **Herdr 안**: 서브에이전트가 시작되면 옆 칸(또는 agents 탭)에 진행 화면이 뜹니다 — 실행한 명령, 읽고 고친 파일, 중간 메시지, 끝나면 마지막 보고. 5분 뒤 닫히고, 닫힌 뒤에도 `/runs` 로 다시 볼 수 있습니다.
- **상태줄**: `🧩 구현·리뷰 2개 12초 전` — 마지막 활동이 5분 넘게 없으면 노란색 ⚠.
- **다른 창에서**: `bash ~/.agent-kit/bin/runs.sh sub --follow` (가장 최근 것을 실시간으로), `runs.sh sub` (목록), `runs.sh sub implementer` (지금까지 기록).
- Claude Code 자체 기능도 있습니다: 입력창 아래 서브에이전트 패널, `/tasks` 에서 골라 Enter 로 대화 기록 보기.
- 설정: `SUBAGENT_WATCH`(kit = 키트 역할만 / all / off), `SUBAGENT_PANES`(on / off). 훅은 프로젝트 `.claude/settings.json` 의 `SubagentStart`·`SubagentStop` (기존 프로젝트는 `/upgrade-project`).

### 못 쓰는 에이전트가 생기면
- **잠깐 안 될 때** (장애·로그인 만료·사용량 기준 초과): 자리 비움 중에는 `delegate.sh` 가 다음 엔진(`FALLBACK_ORDER`, 기본 codex → agy → claude)으로 스스로 넘기고 보고서에 `대체` 로 남깁니다. 대화 중에는 대신 맡을 엔진을 알려 주고 지휘자가 묻습니다 (`AUTO_FALLBACK=autopilot|always|off`).
  - 실패한 실행이 작업 폴더를 바꿨으면 넘기지 않습니다 (반쯤 된 작업 위에 다른 엔진이 덧칠하지 않게).
  - 테스트 작성자 ≠ 구현자 규칙은 이 기능에서 **실제로** 테스트를 쓴 엔진 기준으로 지킵니다. 자동 대체는 리뷰어 = 구현자 같은 경고가 있는 배정도 고르지 않습니다.
  - 실제로 맡은 엔진은 `.agents/runs/<id>-<역할>.out.md.engine` 에 남습니다.
- **한동안 못 쓸 때** (구독 해지, 다른 PC): `/team disable agy` → 그 엔진의 역할을 규칙대로 다른 엔진으로 옮기고 전 배정은 보관. 다시 되면 `/team enable agy` 로 원래대로. `/doctor` 가 꺼진 엔진을 계속 알려 줍니다.
- **Claude 만 남을 때**: `/team solo`(프리셋 `claude-solo`) — 테스트 작성·구현·리뷰를 서로 다른 Claude 서브에이전트가 맡고, 리뷰·테스트는 구현과 다른 모델(opus / 구현 sonnet). TDD 는 유지되지만 다른 회사 모델의 교차 검증은 없어집니다.

### 설정 파일
`%USERPROFILE%\.agent-kit\agents.conf` (재설치해도 유지됨. `/team` 으로 바꾸는 것을 권장):
```bash
TEST_WRITER=codex     # claude | codex | agy | custom
IMPLEMENTER=agy       # 구현 (claude 면 Claude 서브에이전트)
REVIEWER=codex        # 구현자와 다른 엔진
DOC_WRITER=agy        # 문서 작성 (claude, codex 도 가능)
DESIGN_REVIEWER=codex # 설계 검토 (읽기 전용)
SPEC_READER=claude    # 되읽기 검사 (읽기 전용, 대화를 모르는 새 서브에이전트)
# 역할별 모델: <엔진>_MODEL_<역할>. 엔진마다 따로 저장돼서 엔진을 바꿔도 각자의 모델 설정이 남음
AGY_MODEL_IMPLEMENTER="gemini-4-neon-high"
AGY_MODEL_DOC_WRITER="gemini-4-carbon-low"
CLAUDE_MODEL_IMPLEMENTER="sonnet"   # opus | sonnet | haiku | inherit
CODEX_MODEL_TEST_WRITER=""          # 비우면 엔진 기본값
CODEX_EXTRA_ARGS=""   # 엔진 공통 (역할별 모델이 있으면 그쪽이 우선)
AGY_TIMEOUT="30m"     # agy 는 기본 시간 제한이 없어서 꼭 지정
AGY_TIMEOUT_IMPLEMENTER="60m"  # 역할별 제한시간 (AGY_TIMEOUT_<역할>)
AGY_EXTRA_ARGS=""     # 엔진 공통 (예: "--effort high")
```
- agy 가 구현하려면 파일 수정과 테스트 실행 권한이 필요합니다. `~/.gemini/antigravity-cli/settings.json` 의 `permissions.allow` 에 테스트 명령(예: `npm test`)을 넣어 두세요. 조용히 거부되면 키트가 종료코드 4로 알립니다.
- **테스트 작성자와 구현자는 서로 다른 엔진**으로 두세요. 같은 에이전트가 둘 다 하면 TDD 의미가 약해집니다.
- Codex 없이 Claude 만 쓰려면 전부 `claude` 로 두면 됩니다 (역할별 서브에이전트로 처리, 교차 모델 검증 효과는 없음).
- 역할 지침(`roles/*.md`)은 호출 스크립트가 프롬프트에 직접 붙여 넣습니다. 외부 에이전트가 작업 폴더 밖 파일을 못 읽어도 지침을 받을 수 있어요.
- 그 밖의 CLI 에이전트는 `custom` + `CUSTOM_<역할>_CMD` 로 연결합니다 (비대화형 실행을 지원해야 함).

### 진행 상황 보기와 속도
- 외부 에이전트(Codex, agy)가 일하는 동안 지휘자가 약 2분마다 "Codex 설계 검토 중 · 4분 경과 · 명령 6개 실행 · 최근: …" 처럼 한 줄로 알려 줍니다.
- 직접 보고 싶으면 다른 PowerShell 창에서:
  ```powershell
  Get-Content .agents\runs\<id>-<역할>.out.md.log -Wait     # 실시간 기록
  bash ~/.agent-kit/bin/progress.sh                          # 요약
  ```
  Codex 는 생각 요약(🤔), 실행한 명령(▶), 중간 메시지(💬)가, agy 는 실행한 도구(▶), 도구 오류·거부(└ 오류), 응답 텍스트(💬)가 실시간으로 찍힙니다. agy 의 실시간 표시는 `--output-format stream-json` 을 node 로 풀어서 보여 주는 방식이라 node 가 필요합니다 (`AGY_STREAM="off"` 로 끌 수 있음).
- 시간 제한: `CODEX_TIMEOUT`(기본 20분), `AGY_TIMEOUT`(기본 30분). 넘으면 중단하고, 어디까지 했는지 보여 준 뒤 재시도·엔진 교체·건너뛰기를 묻습니다.
- 추론 강도: 검토 역할(리뷰어, 설계 검토)은 기본 `medium` 으로 낮췄습니다. `agents.conf` 의 `CODEX_EFFORT_<역할>` 로 바꿀 수 있어요.
- 검토 역할은 테스트·빌드를 다시 돌리지 않고 diff 와 관련 파일만 보도록 지침을 좁혔습니다.

### Herdr 와 같이 쓰기 (추천)
[Herdr](https://herdr.dev) 패널 안에서 `claude` 를 실행하면, 외부 에이전트(Codex, agy)가 **옆 패널에 자동으로 떠서** 실제 작업 화면이 그대로 보입니다. 로그 파일을 따로 열 필요가 없어요.
1. Herdr 를 실행하고, 첫 패널에서 프로젝트 폴더로 이동해 `claude` 실행
2. Claude Code 에게 `bash ~/.agent-kit/bin/herdr-check.sh 실행해서 결과 보여줘` → 새 패널에 점검 메시지가 뜨면 준비 완료
3. 이후 설계 검토·테스트 작성·리뷰 때마다 오른쪽에 새 패널이 열리고, 끝나면 "종료 — 이 패널은 닫아도 됩니다"가 표시됩니다
- Claude Code 패널은 Herdr 가 상태를 감지하므로 `/approve` 를 기다릴 때 사이드바에 "Needs you"로 표시됩니다.
- 패널을 못 열면(Herdr 밖, 점검 실패) 자동으로 기존 백그라운드+로그 방식으로 동작합니다. `agents.conf` 의 `USE_HERDR="off"` 로 끌 수 있어요.
- 배치 방식은 App 과 같은 `HERDR_PLACEMENT` 설정을 씁니다 (아래 "칸 배치" 참고).
- 패널 방향은 `HERDR_SPLIT_DIRECTION="right"|"down"`.
- **Herdr App(데스크톱 앱)** 도 지원합니다. App 은 herdr-core(`hc`) 위에서 돌아가고 패널을 스크립트로 나눌 수 없어서, 대신 지휘자 터미널의 **자식 터미널**을 새로 만듭니다. 왼쪽 사이드바 Agents 목록의 지휘자(Claude Code) 항목 아래에 `<id>-<역할>-<시각>` 이름으로 들여쓰기되어 나타나니 클릭해서 보면 됩니다 (안 보이면 지휘자 항목의 ▾ 로 펼치기). 끝난 뒤에도 15분 동안 열려 있고 Enter 로 닫을 수 있습니다.
  - 배치 방식은 `agents.conf` 의 `HERDR_PLACEMENT` 로 고릅니다 (아래 "칸 배치"). 미리 보기: `bash ~/.agent-kit/bin/herdr-check.sh --placement split`

**칸 배치 (`HERDR_PLACEMENT`, 기본 `smart`)**
```
[탭: testtodo]                          [탭: agents]  ← 3번째 작업자부터, 2×2 격자
┌──────────────┬──────────────────┐     ┌──────────────┬──────────────┐
│  Claude      │ 1번 작업자        │     │ 3번          │ 4번          │
│  (지휘자)    ├──────────────────┤     ├──────────────┼──────────────┤
│              │ 2번 작업자        │     │ 5번          │ 6번          │
└──────────────┴──────────────────┘     └──────────────┴──────────────┘
```
- 첫 작업자는 지휘자 오른쪽, 다음 작업자는 그 아래에 칸을 나눠 엽니다. 키트 칸이 `HERDR_MAX_SPLITS`(기본 2)개 넘게 떠 있으면 나머지는 `agents` 탭에 **2×2 격자**로 모읍니다 (네 칸 모두 같은 크기). 4칸이 다 차면 `agents 2` 탭을 새로 만들고, 닫힌 칸이 있으면 그 자리부터 채웁니다.
- **동시 실행 수 제한** (`MAX_PARALLEL`, 기본 4): 외부 엔진 실행이 이미 4개 돌고 있으면 다음 실행은 자리가 날 때까지 기다립니다 (사용량이 한꺼번에 차는 것도 막음). 0 이면 제한 없음. 지휘자 옆 2칸 + agents 탭 4칸 = 6칸까지가 한 화면 구성입니다.
- 격자 배치는 터미널용 Herdr(TUI) 기준입니다. Herdr App 은 같은 탭에 모으되 칸 배치는 App 이 정합니다.
- 칸 제목은 `002-list · 구현 · agy` 처럼 기능 · 역할 · 엔진입니다.
- 끝난 칸: 성공은 **5분** 뒤 닫힘(`HERDR_KEEP_OPEN_OK`, Enter 로 바로 닫기), 실패는 Enter 를 누를 때까지 열려 있습니다(`HERDR_KEEP_OPEN_FAIL=0`).
- 다른 방식: `split`(항상 지휘자 옆), `agents-tab`(항상 agents 탭), `new-tab`(실행마다 새 탭), `child`(App: 사이드바 자식).

**worktree 정리**: `/finish` 가 머지 뒤 그 기능의 키트 칸을 닫고 worktree 를 지웁니다(빈 `<저장소>.worktrees` 폴더까지). 다른 프로그램이 파일을 잡고 있으면 무엇을 닫아야 하는지 알려 줍니다. 남은 폴더 치우기: `bash ~/.agent-kit/bin/wt-clean.sh --list` / `--stale --yes`

**닫힌 칸 다시 보기 (`/runs`)**: 칸에 나온 화면은 `.agents/runs/<이름>.out.md.screen` 에 그대로 남습니다 (같은 기능·역할의 이전 실행 3개까지 보관).
```
/runs                     → 최근 실행 목록
/runs 002-list 구현       → 그 화면 내용 (prev 1 = 그 전 실행)
/runs 002-list 구현 open  → Herdr 옆 칸에 다시 띄우기 (q 로 닫기)
```
명령줄: `bash ~/.agent-kit/bin/runs.sh list | show <id> [역할] | open <id> [역할]`
  - `new-tab` 은 지휘자와 부모·자식 관계가 없는 **독립 터미널**(`--no-parent`)로 열립니다. 사이드바에서도 지휘자 아래로 묶이지 않습니다. 자식으로 열고 싶으면 `HC_PARENT="yes"`.
  - 어느 방식이든 지휘자 Claude Code 를 다시 시작해도 외부 에이전트 작업은 계속됩니다. 결과는 `/resume` 이 이어받습니다.
  - 자식 터미널이 완료 신호 없이 사라지면 20초 안에 감지해 실패로 알립니다 (예전처럼 시간 초과까지 기다리지 않음). 점검은 같은 명령(`herdr-check.sh`)으로 하고, `hc` 를 못 찾으면 `agents.conf` 의 `HC_BIN` 에 경로를 넣으세요.

### Antigravity(agy) 사용 시 주의
- agy 는 승인이 필요한데 받을 수 없는 동작을 **조용히 거부하고 성공(종료코드 0)으로 끝낼 수 있습니다.** 호출 스크립트가 stderr 에서 거부 흔적을 찾으면 종료코드 4 로 알리고, 지휘자가 결과를 직접 다시 확인합니다.
- 리뷰어가 파일을 고치면(작업 폴더 상태가 바뀌면) 종료코드 5 로 알리고 리뷰를 무효 처리합니다.
- **권한 자동 설정**: agy 에 역할이 배정돼 있으면 `/new-project`·`/adopt`·`/team`·`/doctor` 가 프로젝트 `AGENTS.md` 의 명령표(빌드·테스트·lint)와 키트가 쓰는 git 명령(status·diff·add·commit 등, push 제외)을 읽어 빠진 규칙을 보여 주고, 승낙하면 `~/.gemini/antigravity-cli/settings.json` 의 `permissions.allow` 에 추가합니다 (파일은 먼저 `.bak-<시각>` 으로 백업).
  - 규칙은 `` command(regex:npm test( [^;&|`$<>(){}]*)?) `` 처럼 **그 명령과 뒤따르는 인자만** 허용합니다 (Windows 셸에서 agy 는 명령 한 줄 전체가 맞아야 통과시킴). 인자에 `&&` `;` `|` `$(...)` 같은 셸 연결 기호가 있으면 통과하지 않습니다. 명령표의 `./<패키지경로>` 처럼 낱말 중간의 자리표시자도 처리합니다.
  - 직접: `node ~/.agent-kit/bin/agy-perms.js missing --why` (빠진 규칙), `add --missing` (추가, 예전 키트 규칙은 교체), `stale` (예전 키트 규칙), `show` (현재 목록), `check <명령>` (통과 여부)

## 5. 안전장치

- **보호 훅**: `impl/*`, `quick/*` 브랜치에서 테스트 파일(`TEST_GLOBS`)이나 설계 문서·스펙(`DESIGN_GLOBS`)이 바뀐 커밋은 거부됩니다. 설계 변경 B등급처럼 테스트를 바꿔야 할 때는 `/approve <id>` 토큰이 있을 때만 `impl/<id>` 에서 테스트 변경이 허용됩니다. main 을 병합하는 커밋(설계 변경 동기화)은 통과합니다.
- **승인 잠금**: 위 "승인 잠금" 참고.
- Codex 는 테스트 작성 시 `--sandbox workspace-write`(작업 폴더 안에서만 쓰기), 리뷰어로 쓸 땐 `read-only` 로 호출합니다. 어떤 엔진이든 리뷰 전후로 작업 폴더 상태를 비교해 수정 여부를 검사합니다.
- **Claude Code 권한 템플릿**(`.claude/settings.json`): 로컬 git 작업과 호출 스크립트만 자동 허용하고, `push` 는 매번 확인, `push --force`·`reset --hard`·`clean`·`--no-verify` 커밋은 차단합니다. 빌드·테스트 명령은 `/new-project` 가 스택을 정한 뒤 **그 명령만** 좁게 추가합니다. 파일 편집은 `acceptEdits` 모드로 자동 승인됩니다(커밋 전까지 git 으로 되돌릴 수 있음).
- worktree 폴더는 `.claude/settings.local.json` 의 `additionalDirectories` 로 열어 줍니다 (컴퓨터별 경로라 git 에 올리지 않음).
- 머지는 `--no-commit` 으로 먼저 합쳐 보고 main 기준 전체 테스트가 통과할 때만 확정합니다.
- `.gitattributes` 로 훅·셸 스크립트의 LF 줄바꿈을 고정해 Windows 에서도 훅이 깨지지 않게 합니다.

## 6. 처음 써볼 때 확인할 것

- Git Bash 의 `bash` 가 PATH 에 있어야 합니다 (`bash --version`). Claude Code 도 Windows 에서 Git Bash 를 씁니다.
- `/doctor` 가 가장 빠른 확인 방법입니다. 수동으로는 `agy -p "say hi"` 와 `codex exec "say hi"` 가 각각 동작하는지 보세요.
- Codex 의 Windows 샌드박스 동작은 버전에 따라 다를 수 있습니다. `/write-tests` 첫 실행에서 샌드박스 관련 오류가 나면 Codex 설정 문서를 확인하고 `CODEX_EXTRA_ARGS` 로 조정하세요. 해결 전까지는 `TEST_WRITER=claude` 로 바꿔 써도 됩니다.
- **fnm·nvm 으로 Node 를 설치한 경우**: 버전 관리자가 창마다 임시 PATH 를 만들기 때문에, Herdr 패널이나 Claude Code 의 Git Bash 에서 `node`·`npm`·`codex` 가 안 보일 수 있습니다. 두 겹으로 대응합니다.
  - `install.ps1` 이 fnm 의 기본 버전 폴더(`<FNM_DIR>\aliases\default`)를 **사용자 PATH 끝에** 등록합니다. fnm 이 켜진 창에서는 여전히 fnm 이 고른 버전이 우선합니다. 원치 않으면 `-NoNodePath`.
  - 호출 스크립트(`bin/env.sh`)도 node 를 못 찾으면 같은 경로를 찾아 PATH 에 붙입니다. 진단: `bash ~/.agent-kit/bin/env.sh --check`
  - Codex 는 **독립 설치를 권장**합니다 (`powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"`). Node 버전과 상관없이 동작합니다. npm 으로 설치했다면 codex 가 fnm 기본 버전에 설치돼 있어야 하고, 기본 버전을 바꾸면 다시 설치해야 합니다.
  - 설치 후 Herdr 와 Claude Code 를 **다시 시작**해야 새 PATH 가 적용됩니다.
- **한국어 Windows 에서 Codex 가 한글을 깨뜨려 읽는 문제**: Codex 는 Windows 에서 PowerShell 5.1 로 파일을 읽는데, 5.1 은 UTF-8 파일을 시스템 코드 페이지(CP949)로 읽습니다. 호출 스크립트가 외부 에이전트에게 `-Encoding utf8` 로 읽도록 지시를 붙이지만, 확실히 해결하려면 Windows 설정 → 시간 및 언어 → 언어 및 지역 → 관리 언어 설정 → 시스템 로캘 변경 → **"Beta: 세계 언어 지원을 위해 Unicode UTF-8 사용"** 을 켜고 재부팅하세요 (일부 오래된 한글 프로그램은 글자가 깨질 수 있어요).
- 긴 경로 오류가 나면 `git config --global core.longpaths true`.
- git 은 2.31 이상이어야 합니다 (`git --version`). 훅이 `--path-format` 옵션을 씁니다.
- 프로젝트를 만든 뒤 **Claude Code 를 한 번 다시 시작**하고 `/approve _check` 로 승인 훅을 확인하세요.
- worktree 마다 의존성·빌드 폴더가 따로 생깁니다. 디스크가 부족하면 동시 구현 개수를 줄이세요.

## 7. 제거

`%USERPROFILE%\.agent-kit` 폴더, `.claude\skills\` 의 17개 스킬 폴더, `.claude\agents\` 의 5개 파일을 지우고,
`.claude\CLAUDE.md` 의 `@~/.agent-kit/WORKFLOW.md` 줄과 `.codex\AGENTS.md` 의 agent-kit 블록을 삭제하면 됩니다.
`-RegisterCodexMcp` 를 썼다면 `claude mcp remove codex --scope user`. 상태줄을 등록했다면 `%USERPROFILE%\.claude\settings.json` 의 `statusLine` 항목을 지우세요.

## 폴더 구조

```
agent-kit/
├─ install.ps1 / install.sh
├─ kit/                          → %USERPROFILE%\.agent-kit
│  ├─ WORKFLOW.md                  전역 작업 규칙 (Claude·Codex 공통)
│  ├─ VERSION, KIT_CHANGES.md      키트 버전과 변경 이력
│  ├─ agents.conf                  역할별 엔진·모델 배정
│  ├─ presets/                     배정 프리셋 (balanced, save-claude …)
│  ├─ bin/                         delegate.sh(외부 에이전트 호출), progress.sh(진행 요약), usage.sh·statusline.sh(사용량), state.sh(상태 진단), team.sh(배정 보기·바꾸기), doctor.sh(종합 점검), agy-perms.js(agy 권한), upgrade-project.sh(프로젝트 업그레이드), journal.sh(작업 기록), env.sh(node 경로), herdr-check.sh(Herdr 점검), shots.sh·shots.js(스크린샷), mcp.sh(MCP 연결·점검)
│  ├─ roles/                       test-writer / implementer / reviewer / doc-writer / design-reviewer 지침
│  ├─ reference/                   스택 선택 가이드, 와이어프레임 작성 규칙
│  └─ templates/project/           새 프로젝트에 깔리는 파일
│     ├─ AGENTS.md, CLAUDE.md(@AGENTS.md), .gitattributes
│     ├─ .claude/settings.json     권한 템플릿 + 승인 훅 등록
│     ├─ .agents/hooks/record-approval.sh   /approve 입력 시 승인 토큰 생성
│     ├─ .agents/project.conf      테스트 경로 패턴 등
│     ├─ .githooks/pre-commit, post-commit   승인 잠금, 테스트·설계 보호
│     ├─ specs/ (PRODUCT.md, _template/spec.md, _template/bug.md, README.md)
│     ├─ docs/design/ (architecture.md, screens/, decisions/)
│     ├─ docs/manual/ (README.md 목차, getting-started.md)
│     └─ CHANGELOG.md
└─ claude/
   ├─ skills/                    → %USERPROFILE%\.claude\skills
   └─ agents/                    → %USERPROFILE%\.claude\agents
```
