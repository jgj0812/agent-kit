---
name: new-project
description: 빈 폴더에서 새 프로젝트를 시작한다. 요구사항 인터뷰 → 스택 후보 비교·선택 → 제품 개요 작성 → 스캐폴딩과 에이전트 키트 설치까지 진행한다.
argument-hint: "[만들고 싶은 앱 설명]"
disable-model-invocation: true
---

# /new-project

사용자가 만들고 싶은 것: $ARGUMENTS

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. 플랫폼·언어·프레임워크를 미리 가정하지 않는다.

## 0. 이어하기 확인 (항상 먼저)
- 폴더에 키트 파일(`AGENTS.md` 와 `.agents/`)이 이미 있으면 **이전 `/new-project` 가 중간에 멈춘 것**이다. 처음부터 다시 하지 않는다.
  1. git 저장소면 `bash ~/.agent-kit/bin/state.sh` 의 "초기 설정" 체크리스트를, 아니면 같은 항목을 직접 확인한다.
  2. `specs/PRODUCT.md` 의 "인터뷰 기록", `docs/design/decisions/ADR-001-*`(스택 결정), `.agents/journal.md` 를 읽어 이미 정해진 것을 복원한다. **이미 답한 질문은 다시 묻지 않는다.**
  3. "여기까지 되어 있어요: … / 남은 단계: …" 를 보여주고, 체크되지 않은 첫 단계부터 이어간다.
  4. 스캐폴딩이 중간에 멈춘 흔적(생성 도구가 만들다 만 파일)이 있으면 무엇이 있는지 보여주고, 지우고 다시 할지 이어서 할지 사용자에게 묻는다.
- 키트 파일 없이 소스 코드만 있으면 기존 프로젝트다. 멈추고 `/adopt` 를 쓰라고 안내한다.

## 1. 준비
- 아직 git 저장소가 아니면 `git init -b main` 한다 (커밋은 7단계에서).
- 키트 템플릿을 **먼저** 복사해 둔다. 인터뷰 내용을 바로 파일에 남기기 위해서다 (기존 파일은 덮어쓰지 않음):
  ```bash
  cp -rn ~/.agent-kit/templates/project/. .
  bash ~/.agent-kit/bin/journal.sh - new-project "시작: $ARGUMENTS"
  ```

## 1-1. 의도 확인 (먼저)
사용자의 설명으로 가설과 확신 수치를 매긴다. 누구를 위한 앱인지, 왜 만드는지, 무엇이 되면 성공인지, 가장 큰 제약이 무엇인지 중 모르는 게 있거나 확신이 약 70% 미만이면 `interview` 스킬 절차로 한 질문씩 확인한다 (최대 7개).
답은 받을 때마다 아래 인터뷰 기록에 남기고, 끝나면 `specs/PRODUCT.md` 의 `## 의도` 를 채운다. 아래 2단계에서 이미 답을 얻은 항목은 다시 묻지 않는다.
개인용 앱이면 특히 "다른 앱에 있으니까" 정한 기능인지, 실제로 쓸 장면이 있는 기능인지 구분한다.

## 2. 인터뷰 (질문은 한 번에 모아서, 선택지를 붙여서)
**답을 받을 때마다 즉시** `specs/PRODUCT.md` 의 "## 인터뷰 기록" 절에 `- 질문 → 답` 형식으로 추가한다. 중간에 멈춰도 다시 묻지 않게 하기 위해서다.
설명에서 이미 알 수 있는 것은 묻지 않는다. 필요한 것만 묻는다:
- 무엇을 하는 앱인가, 누가 쓰나 (본인용 / 지인 / 공개)
- 실행 환경과 배포 방식 (브라우저, Windows/macOS/Linux, Android/iOS, 서버, 터미널, 기기 등 — 복수 가능)
- 데이터 저장 위치, 오프라인 필요 여부, 로그인·동기화 필요 여부
- 선호하거나 배우고 싶은 언어, 피하고 싶은 기술
- 첫 버전에 꼭 있어야 하는 기능 3~5개 (의도 확인의 성공 기준에 비춰 우선순위를 제안한다)

## 3. 스택 제안
`~/.agent-kit/reference/stack-guide.md` 를 참고하되 거기에 묶이지 않는다.
후보 2~3개를 표로 비교한다: 장점, 단점, 테스트 용이성, 배포 난이도, 이 사용자 환경(Windows)에서의 주의점.
추천안을 하나 표시하고, 사용자가 고르게 한다. **사용자가 고르기 전에는 스캐폴딩하지 않는다.**
사용자가 고르면 **즉시** `docs/design/decisions/ADR-001-<스택>.md` 를 `status: accepted` 로 만들어 비교한 후보와 선택 이유를 기록하고, 저널에 남긴다:
`bash ~/.agent-kit/bin/journal.sh - new-project "스택 결정: <스택>"`

## 4. 제품 개요 작성
- `specs/PRODUCT.md` 를 인터뷰 내용으로 채운다. 기능 목록은 `001-xxx` 형식 id, 우선순위(P0/P1/P2)로 나눈다.
- 사용자에게 개요와 기능 목록을 보여주고 확인받는다 (수정 요청이 있으면 반영).

## 4-1. 초기 설계
스택이 정해지고 기능 목록이 확인되면 `design` 스킬을 `init` 모드로 실행한다:
- `architecture.md`: 시스템 구성도, 주요 컴포넌트(스캐폴딩할 폴더 구조와 대응), 데이터 모델 초안, 배포 구조.
- UI 가 있으면 `screens/README.md`: P0 기능 기준 화면 목록과 화면 흐름도 (화면별 상세 설계와 와이어프레임은 각 기능의 `/spec` 때 만든다).
- 스택 선택은 3단계에서 `ADR-001` 로 이미 기록했다. architecture.md 의 설계 결정 표에 연결한다.
사용자에게 보여주고 승인받는다. 이 설계가 스캐폴딩 구조의 기준이 된다.

## 5. 스캐폴딩
시작 전에 저널에 남긴다: `bash ~/.agent-kit/bin/journal.sh - new-project "스캐폴딩 시작: <사용한 명령>"` (중단 시 무엇을 하다 멈췄는지 알 수 있도록)
1. 선택한 스택의 **공식 생성 도구**로 현재 폴더에 프로젝트를 만든다. 가능한 한 비대화형 옵션을 쓴다. 공식 문서로 현재 권장 명령을 확인한다.
   생성 도구가 빈 폴더를 요구하면 임시 폴더에 만든 뒤 옮긴다.
2. 테스트 프레임워크를 설치·설정하고, **스모크 테스트 1개**(항상 통과하는 간단한 테스트)를 만들어 테스트 명령이 동작하는지 확인한다.
3. lint/format 도구가 스택의 표준이면 설정한다.
4. `.gitignore` 에 스택 기본 항목과 `.agents/runs/` 를 넣는다.
5. 매뉴얼 뼈대: `docs/manual/README.md` 와 `docs/manual/getting-started.md` 의 `{{...}}` 를 채운다 (설치·실행 방법은 선택한 배포 방식 기준). 인터뷰에서 매뉴얼 독자(본인/지인/일반 사용자)와 언어를 확인해 AGENTS.md 의 "문서 규칙"에 적는다.
   매뉴얼을 웹사이트로 만들고 싶다고 하면 MkDocs·VitePress·Docusaurus 같은 정적 사이트 도구를 제안하되, 기본은 Markdown 파일 그대로 둔다.

## 6. 프로젝트 정보 기록

긴 절차는 `docs/`에 두고 `AGENTS.md`에 작업별로 읽을 문서를 연결한다.
- `AGENTS.md` 의 `{{...}}` 자리를 모두 실제 값으로 채운다. (명령어는 실제로 실행해 확인한 것만 적는다.)
- `.agents/project.conf` 의 `TEST_GLOBS` 를 이 스택의 실제 테스트 파일 규칙에 맞게 좁힌다. 너무 넓으면 일반 파일까지 막히고, 너무 좁으면 테스트 보호가 안 된다.
- 품질 기준: "타입·lint 오류 0, 비밀값 검사 같은 기준을 지금 정할까요? (나중에 `/constraints` 로도 됩니다)" 를 묻고, 원하면 `constraints` 스킬 절차로 `CONSTRAINTS.md` 를 채운다. 원하지 않으면 템플릿의 바닥 규칙만 둔다.
- 테스트에 DB·캐시 같은 의존 서비스가 필요한 스택이면 `SERVICES_UP`·`SERVICES_CHECK`·`SERVICES_NOTE` 를 채운다 (보통 `docker compose up -d <서비스>`, 준비 확인 명령, 테스트용 접속 주소). Codex·agy 는 docker 를 쓸 수 없어서 키트가 맡기기 전에 이 명령으로 띄운다. 채운 뒤 `bash ~/.agent-kit/bin/services.sh up` 으로 한 번 확인한다.
- MCP: `bash ~/.agent-kit/bin/mcp.sh status` 에서 Context7 이 빠진 엔진이 있으면 `/mcp-setup context7` 을 제안한다. DB 를 쓰는 스택이면 "지휘자가 개발 DB 스키마를 직접 볼 수 있게 읽기 전용 DB MCP 를 붙일까요?" 를 한 번 묻는다 (`/mcp-setup project db`, 기본은 붙이지 않음).
- 사용자 매뉴얼에 화면 그림이 필요한 앱이면 `SHOT_DRIVER` 등 스크린샷 설정을 제안한다 (`/shots setup` 의 표). 앱이 아직 없으면 값만 적어 두고, 첫 화면이 생긴 뒤 `/shots setup` 으로 시험 한 장을 찍는다.
- `specs/_template/spec.md` 는 그대로 둔다.
- **권한 설정**
  - `.claude/settings.json` 의 `permissions.allow` 에 이 스택의 **확인된 명령만** 좁게 추가한다.
    예: `"Bash(npm test *)"`, `"Bash(cargo test *)"`, `"Bash(dotnet build *)"`, `"Bash(flutter test *)"`.
    `npx *`, `python *`, `pwsh *` 처럼 임의 코드를 실행할 수 있는 넓은 규칙은 넣지 않는다.
  - worktree 폴더 접근을 위해 `.claude/settings.local.json` 을 만든다 (컴퓨터마다 경로가 다르므로 git 에 올리지 않음):
    ```json
    { "permissions": { "additionalDirectories": ["<저장소 절대경로의 상위>/<저장소이름>.worktrees"] } }
    ```
    그 폴더가 없으면 만든다. `.gitignore` 에 `.claude/settings.local.json` 을 추가한다.
  - **agy 권한**: `bash ~/.agent-kit/bin/team.sh show` 에서 agy 에 배정된 역할이 있으면, agy 가 이 프로젝트의 명령을 실행할 수 있어야 한다 (권한이 없으면 agy 는 조용히 건너뛴다).
    ```bash
    node ~/.agent-kit/bin/agy-perms.js missing --project "$PWD" --why
    ```
    나온 규칙과 이유를 보여 주고 "agy 허용 목록(`~/.gemini/antigravity-cli/settings.json`, 모든 프로젝트 공통)에 추가할까요?" 라고 묻는다. 승낙하면 `node ~/.agent-kit/bin/agy-perms.js add --missing --project "$PWD"` (설정 파일은 자동 백업). 규칙은 명령표의 명령 + 뒤따르는 인자만 허용하는 좁은 형태다.
  - 설정을 바꾼 뒤에는 Claude Code 를 다시 시작해야 적용될 수 있다고 사용자에게 알린다.

## 7. Git 설정
```bash
git init -b main 2>/dev/null || true
git config core.hooksPath .githooks
chmod +x .githooks/* .agents/hooks/*.sh
bash ~/.agent-kit/bin/upgrade-project.sh --init    # 키트 버전·기준점(.agents/kit-version, kit-manifest) 기록
git add -A && git commit -m "chore: initial scaffold with agent kit"
```
- **GitHub 연동**: 기본은 `GITHUB_FLOW="off"`(로컬만). 원격(origin)이 이미 있으면 혼자(`solo`)·팀(`team`)·그대로(`off`)를 **AskUserQuestion** 으로 묻고 `/github mode <값>` 절차로 바꾼다. 원격이 없으면 "나중에 GitHub 에 올리면 `/github` 으로 켤 수 있다" 고 한 줄만 알린다 (원격 저장소를 키트가 만들지 않는다).

## 8. 검증
- 전체 테스트 명령 실행 → 통과 확인.
- 훅 확인: `impl/_hooktest` 브랜치에서 테스트 파일을 건드린 커밋이 거부되는지 확인 후 브랜치 삭제.
- 승인 잠금 확인: 사용자에게 이 프로젝트 폴더에서 `ak claude` 로 다시 시작한 뒤(새 설정·훅·worktree 폴더 적용) `/approve _check` 를 한 번 입력해 보라고 안내한다. `.agents/approvals/_check` 가 생기면 훅이 동작하는 것이다 (확인은 사용자가 탐색기나 터미널에서 직접 하고, 파일은 지워도 된다).
- agy 에 배정된 역할이 있으면 `bash ~/.agent-kit/bin/doctor.sh` 를 실행해 8번(실제 실행) 항목이 정상인지 확인한다. 실패하면 `/doctor` 의 조치를 따른다.
- 사용자에게 승인 방법을 알려 준다: "승인이 필요한 단계에서는 `/approve <id>` 를 직접 입력해야 합니다."

## 9. 마무리 보고
저널에 남긴다: `bash ~/.agent-kit/bin/journal.sh - new-project "완료"`
- 선택한 스택, 주요 명령어, 생성된 구조를 짧게 요약한다.
- 다음 단계를 제안한다: "P0 기능 `001-...` 부터 `/spec 001-...` 로 스펙을 작성할까요?"
  사용자가 동의하면 바로 `spec` 스킬로 진행한다.
