---
name: adopt
description: 이미 있는 프로젝트에 에이전트 키트(AGENTS.md, specs/, 테스트 보호 훅)를 설치하고, 기존 스택·명령어·기능을 파악해 기록한다.
disable-model-invocation: true
---

# /adopt

전역 규칙 `~/.aigongbang/WORKFLOW.md` 를 따른다. 기존 코드는 이 단계에서 수정하지 않는다.

시작할 때 `bash ~/.aigongbang/bin/journal.sh _ adopt "시작"`, 6단계 보고를 마치면 `"완료"` 를 남긴다 (중단되면 `/resume` 이 이 짝으로 찾는다). 다시 부르면 이미 만든 파일은 덮어쓰지 않고 빠진 단계부터 한다.

## 1. 프로젝트 파악
- 언어, 프레임워크, 빌드 도구, 패키지 매니저, 폴더 구조를 파악한다.
- 설치/실행/빌드/테스트/lint 명령을 찾고(README, 패키지 설정, CI 설정 등) **실제로 실행해** 동작을 확인한다.
- 테스트가 없거나 테스트 명령이 없으면 그 사실을 기록하고, 테스트 프레임워크 도입을 제안한다(사용자 동의 후에만 설치).
- 이미 존재하는 기능을 목록으로 정리한다.

## 2. 키트 설치 (덮어쓰지 않기)
```bash
cp -rn ~/.aigongbang/templates/project/. .
```
- 기존 `AGENTS.md` 가 있었다면 템플릿 내용과 **병합**한다 (기존 내용 유지 + "프로젝트 정보" 섹션 추가).
- 기존 `CLAUDE.md` 가 있었다면 맨 아래에 `@AGENTS.md` 줄만 추가한다.
- 이미 다른 `core.hooksPath` 나 pre-commit 도구(husky, pre-commit 등)를 쓰고 있으면, 덮어쓰지 말고 기존 훅에서 `.githooks/pre-commit`·`.githooks/post-commit`·`.githooks/pre-push` 를 호출하도록 연결 방법을 제안한다.
- 기존 `.claude/settings.json` 이 있으면 템플릿의 `hooks.UserPromptExpansion`(승인 훅)도 병합한다. 승인 잠금은 이 훅이 있어야 동작한다.

## 3. 기록
- `AGENTS.md` 프로젝트 정보 채우기 (확인된 명령만).
- 긴 절차는 `docs/`에 두고 `AGENTS.md`에 작업별로 읽을 문서를 연결한다.
- `.agents/project.conf` 의 `TEST_GLOBS` 를 실제 테스트 파일 규칙에 맞게 조정.
- 이미 `.mcp.json`·`.codex/config.toml`·`.agents/mcp_config.json` 이 있으면 무엇이 연결돼 있는지 알리고 그대로 둔다. 운영 DB·쓰기 권한 서버가 보이면 위험을 알린다. Context7 이 빠진 엔진이 있으면 `/doctor mcp context7` 을 제안한다.
- 테스트가 DB 등 서비스를 쓰면(`docker-compose.yml`, 테스트 설정의 접속 주소, CI 설정의 services 로 확인) `SERVICES_UP`·`SERVICES_CHECK`·`SERVICES_NOTE` 를 채우고 `bash ~/.aigongbang/bin/services.sh up` 으로 확인한다.
- `specs/PRODUCT.md` 에 현재 기능 목록을 `status: done` 으로 정리하고, 사용자가 말한 다음 작업을 `draft` 로 추가.
- `.gitignore` 에 `.agents/runs/`, `.claude/settings.local.json` 추가.
- 권한: 기존 `.claude/settings.json` 이 있었다면 템플릿의 `allow`/`ask`/`deny` 규칙을 **병합**한다 (기존 규칙 유지, 중복 제거, 기존에 더 넓은 allow 가 있으면 사용자에게 알림).
  확인된 빌드·테스트 명령만 좁게 allow 에 추가하고, `.claude/settings.local.json` 에 worktree 폴더(`<저장소 상위>/<저장소이름>.worktrees`)를 `additionalDirectories` 로 넣는다. `npx *`·`python *`·`pwsh *` 처럼 임의 코드를 실행할 수 있는 넓은 규칙은 넣지 않는다.
- agy 에 배정된 역할이 있으면 agy 권한도 `~/.aigongbang/reference/agy-perms.md` 절차로 확인·추가한다.

## 4. Git
```bash
git config core.hooksPath .githooks   # 기존 훅 도구가 없을 때만
chmod +x .githooks/* .agents/hooks/*.sh
bash ~/.aigongbang/bin/upgrade-project.sh --init    # 키트 버전·기준점 기록
```
변경 사항을 사용자에게 보여주고 동의를 받은 뒤 `chore: adopt agent kit` 로 커밋한다.

**GitHub 연동**: 원격(origin)이 있으면 혼자(`solo`)·팀(`team`)·그대로(`off`, 기본)를 **AskUserQuestion** 으로 묻고 `/github mode <값>` 절차로 바꾼다. 팀이면 키트를 안 쓰는 팀원이 있어도 그 사람에게는 영향이 없다고 알린다.

## 4-1. 설계 문서 역추출
기존 코드를 읽고 `design` 스킬을 `init` 모드로 실행해 **현재 상태 그대로**의 `architecture.md` 와 (UI 가 있으면) 화면 목록·흐름도를 만든다.
화면별 상세 설계서와 와이어프레임은 처음엔 만들지 않고, 그 화면을 바꾸는 기능의 `/spec` 때 만든다.
코드에서 확인할 수 없는 부분은 추측하지 말고 `[확인 필요]` 로 표시한 뒤 사용자에게 묻는다.

## 5. 매뉴얼
기존 매뉴얼(README 사용법, docs 폴더, 위키 등)이 있으면 위치를 AGENTS.md "문서 규칙"에 적고, 그 구조를 존중한다 (`docs/manual/` 로 옮길지는 사용자에게 묻는다).
매뉴얼이 없으면 `/docs all` 로 현재 기능의 매뉴얼 초안을 만들 수 있다고 제안한다.
화면이 있는 앱이면 `/shots setup` 으로 매뉴얼 스크린샷 자동 캡처를 설정할 수 있다고 알린다 (시연 데이터가 없으면 실제 데이터가 찍히지 않게 먼저 마련해야 한다).

## 6. 보고
파악한 스택·명령어·테스트 현황, 위험 요소(테스트 부족 영역 등)를 요약하고, 다음 작업을 `/spec` 으로 시작할지 묻는다.
