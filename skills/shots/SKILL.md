---
name: shots
description: 사용자가 "스크린샷 찍어 줘", "매뉴얼 그림 다시", "스크린샷 설정" 이라고 할 때 쓴다. 앱을 띄워 docs/manual/shots.yml 대로 매뉴얼 스크린샷을 찍는다 (웹·데스크톱·CLI·모바일).
argument-hint: "[setup | run [id,...] | missing | screens <화면id,...> | check | list]"
---

# /shots — 매뉴얼 스크린샷 자동 캡처

인자: $ARGUMENTS (없으면: 설정이 없으면 `setup`, 있으면 `missing`)

도구: `bash ~/.aigongbang/bin/shots.sh` (run / check / status / install). 형식: `docs/manual/shots.yml` 맨 위 주석. 설정: `.agents/project.conf` 의 `SHOT_*`.
기능 작업 중에는 `/docs` 가 이 과정을 알아서 부른다. 이 스킬은 처음 설정할 때와 직접 다시 찍을 때 쓴다.

## setup — 처음 설정 (사용자가 있는 대화에서만)
1. **먼저 읽는다 (묻지 않고)**: AGENTS.md 의 명령표, package.json scripts / Cargo.toml / pyproject.toml, `src-tauri/`·`electron`·`android/`·`ios/` 폴더, dev 서버 포트, 기존 seed·fixture 스크립트, docker compose(→ `SERVICES_*` 는 이미 있는지).
2. 앱 종류를 정하고 값을 제안한다 (한 번에 보여 주고 고칠 것만 묻는다):
   | 앱 | SHOT_DRIVER | SHOT_START | SHOT_URL |
   |---|---|---|---|
   | 웹 (Next·Vite·Django·Rails 등) | `web` | dev 서버 명령 | dev 주소 |
   | Tauri·Electron·Wails | `webview` | 프론트엔드 dev 서버만 (예: `npm run dev`, Tauri 창 말고) | 프론트 주소 |
   | CLI·TUI | `terminal` | 비움 | 비움 |
   | WPF·WinForms·Qt·Swing 등 | `window` | 앱 실행 명령 | 비움 (항목에 `window_title`) |
   | 안드로이드 / iOS | `android` / `ios` | 빌드·설치 명령 (에뮬레이터는 미리 켜 둠) | 비움 |
   앱이 여럿이면 `SHOT_APPS="이름 이름"` 과 `SHOT_<이름>_DRIVER` … 로 나눈다.
3. **시연 데이터** (`SHOT_SEED`): 매뉴얼에 실제 데이터·개인 정보가 찍히면 안 된다. 이미 있는 seed·fixture 를 쓰거나, 없으면 "시연 데이터를 넣는 스크립트를 만들까요?" 라고 묻는다 (만드는 것은 일반 기능 작업 → `/quick` 또는 스펙). 따로 DB 를 쓰게 할 수 있으면(환경변수로 데이터 폴더·DB 주소 지정) 그것을 권한다.
4. **webview 만**: 데스크톱 기능(파일 열기, Rust/Node 명령)은 브라우저에서 없다. `~/.aigongbang/reference/shots/mock-tauri.js`(또는 `mock-electron.js`)를 `docs/manual/shots-mock.js` 로 복사하고, 앱이 화면을 그릴 때 부르는 명령(코드에서 `invoke(` / `ipcRenderer.invoke(` 검색)에 시연용 응답을 채운다. `SHOT_MOCK="docs/manual/shots-mock.js"`.
5. **도구** (web·webview): `bash ~/.aigongbang/bin/shots.sh status` 에서 Playwright 가 없으면 설치할지 묻는다 → `bash ~/.aigongbang/bin/shots.sh install` (키트 캐시에 설치, 프로젝트 의존성은 건드리지 않음. Windows 는 설치된 Edge 를 쓰므로 브라우저를 받지 않는다). android 는 `adb`, ios 는 `xcrun` 이 있는지 확인만 한다.
6. `docs/manual/shots.yml` 이 없으면 템플릿(`~/.aigongbang/templates/project/docs/manual/shots.yml`)을 복사한다.
7. **시험 한 장**: 첫 화면 하나를 shots.yml 에 넣고 `shots.sh run --only <id>` → 그림을 Read 로 확인하고 안전할 때만 사용자에게 보여 준다. 모든 촬영에서 개인정보가 있거나 안전을 확인하지 못한 이미지는 문서 반영·커밋을 보류한다. 괜찮으면 project.conf·shots.yml·(mock)을 커밋: `chore: screenshot setup`.
8. 기존 매뉴얼에 `<!-- SCREENSHOT: ... -->` 표시가 있으면 "이 자리들을 자동 캡처로 바꿀까요?" 를 묻고, 예면 `/docs all` 에서 doc-writer 가 shots.yml 항목으로 바꾸게 한다.

## run / missing / screens
```bash
bash ~/.aigongbang/bin/shots.sh run                       # 전부
bash ~/.aigongbang/bin/shots.sh run --only merge,list     # id 로
bash ~/.aigongbang/bin/shots.sh run --screens S-03        # 화면설계서 화면 id 로 (그 화면이 바뀌었을 때)
bash ~/.aigongbang/bin/shots.sh run --missing             # 아직 파일이 없는 것만
bash ~/.aigongbang/bin/shots.sh run --app studio          # 앱 하나만
```
- 결과를 **직접 확인한다**: 새로 찍힌 그림 몇 장을 Read 로 열어 본다. 종료코드 10(확인 필요)인 그림은 전부 연다.
- 빈 화면 → `steps` 에 `wait: "<그 화면에 꼭 있는 글자>"` 를 추가하거나 `settle` 을 늘린다. 오류 화면 → 앱 로그 `.agents/runs/shots-<앱>-app.log`. 깨진 글자 → 페이지의 `<meta charset="utf-8">`.
- 메인 체크아웃에서 `run` 할 때는 시작에 `bash ~/.aigongbang/bin/journal.sh _ shots "시작 run"`, 커밋·머지 여부를 정하면 `"완료 run"` 을 남긴다. 남은 `docs/shots-*` 브랜치가 있고 지금 그 브랜치이거나 그림·shots.yml 미커밋 변경이 있으면 끊긴 작업이다: 새 브랜치를 만들지 않고 그 브랜치에서 이어 가며, 남은 그림은 지우지 않는다.
- 바뀐 그림은 메인 체크아웃이면 브랜치 `docs/shots-<날짜>` 에서 커밋하고 머지 여부를 묻는다. worktree 안이면 그 기능의 문서 커밋에 넣는다.

## check / list
- `check`: `shots.sh check` — 매뉴얼의 이미지 자리 ↔ shots.yml ↔ 실제 파일. 직접 넣은 그림은 `·` 로 표시만 한다.
- `list`: `shots.sh status` 와 shots.yml 의 id·화면·파일 목록을 표로.

## 지키는 것
- 실제 사용자 데이터로 찍지 않는다. SHOT_SEED 가 없고 앱이 실제 데이터 폴더를 쓰면 찍기 전에 사용자에게 확인한다 (자리 비움 중이면 찍지 않고 보고서에 남긴다).
- 비밀번호·토큰·이메일이 보이는 자리는 `mask`.
- 자리 비움(autopilot) 중에는 설치·설정 변경을 하지 않는다. 이미 설정된 프로젝트에서 찍기만 한다.
- 키트가 띄운 앱만 끈다 (이미 떠 있던 dev 서버는 그대로 둔다).

## 웹 UI

기능 확인은 `~/.aigongbang/reference/frontend.md`에 따라 `ak browser-test`로 실행한다. checks는 캡처하지 않는다. 기존 shots 항목에 expect를 붙이면 캡처와 검증에서 공유한다.
