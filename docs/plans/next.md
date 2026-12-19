# 다음 작업 인계 — 다른 에이전트가 이어받을 때 먼저 읽기

> 마지막 정리: 2026-12-20, AI공방(AIgongbang) **1.110.1** 소스와 Android·Windows 앱 **0.1.1** 연결 확인 표시 수정. GitHub 저장소와 로컬 origin은 [jgj0812/aigongbang](https://github.com/jgj0812/aigongbang)으로 변경 완료. Windows 키트 1.110.0 설치·이전 완료. 현재 공개 릴리스는 1.108.0.
> 개발 규칙은 [`CLAUDE.md`](../../CLAUDE.md) (Codex 도 같음). 이 문서와 다르면 CLAUDE.md 가 먼저다.

## 0. 새 에이전트가 이어 할 작업

- **현재 소스 1.110.1, 설치 키트 1.110.0**. Windows 사용자 PATH와 ak which·version 확인 완료. 이전 경로는 새 폴더를 가리키는 정션이다.
  - **1.110.1 / 앱 0.1.1** 이전 후 기기 연결과 앱 업데이트 후 ‘연결 확인’ 정상 표시를 사용자가 확인했다. 앱의 연결 확인은 WebView 쿠키가 없는 별도 HTTP 요청이므로 서버 응답과 버전만 표시하고 짝짓기는 실제 연결 화면에서 판단한다. Rust 4개 및 모의 화면 시험 통과. rules·serve 651개 통과, 기존 Codex 환경 제한으로 4개 실패. 키트 재설치 불필요.
  - **1.110.0** 제품 이름·저장소·기본 설치 폴더 변경. 명령·스킬·AGENT_KIT_HOME과 배포 ZIP 형식은 유지. 설치 스크립트가 기존 폴더를 옮기고 예전 위치를 연결한다. 구버전에서 ak update만 하면 반대 방향으로 연결한다. [이전 절차](../setup.md#기존-설치-이전) 참고. 이전 주소로 릴리스 조회·체크섬 다운로드와 새 주소로 ZIP 다운로드 확인. 기존 GitHub 저장소 이름은 리디렉션을 위해 재사용하지 않는다.
  - **1.110.0 시험** 전체 2,069개 통과. 기존 CLI 시험 4개는 CODEX_SANDBOX_NETWORK_DISABLED 감지로 거부됨. 임시 Windows 홈에서 이전 후 정션, 설정·세션 보존, ak which 확인. PowerShell 5.1·7 PATH 시험과 Android 서명 설정의 신구 경로 호환 시험 통과. Windows 실제 설치에서 서버·칸 종료 후 이전 성공. 설정 파일 5개 내용과 state·cache·state/serve·서명 키 식별자 유지 확인. macOS/Linux 이전·푸시 후 CI는 미확인.
  - **1.109.0** macOS LaunchAgent와 Linux systemd 사용자 서비스 등록·해제·상태 조회 구현. `kit/bin/serve-app/autostart.js`, [사용 안내](../remote.md#로그인-자동-시작). Windows에서 임시 홈과 모의 systemctl로 등록·해제·오류 복구 검증. `rules serve` 647개 통과, 기존 일반 터미널 CLI 시험 4개는 CODEX_SANDBOX_NETWORK_DISABLED 감지로 실패. 이후 dc21857 커밋과 푸시 완료, GitHub Actions에서 Ubuntu 1,878개와 Windows 점검 통과. 실제 macOS·Linux 로그인은 미확인.
  - **1.108.0** [정식 릴리스](https://github.com/jgj0812/aigongbang/releases/tag/v1.108.0) 공개 완료. [태그 CI](https://github.com/jgj0812/aigongbang/actions/runs/50506361194) Ubuntu 자체 시험 1,877개와 Windows 환경 점검 통과. 키트 ZIP·AI공방 0.1.0 Android ARM64 APK·Windows x64 설치 파일과 체크섬 2개 첨부, 재다운로드 검증 완료. 사용자가 두 앱 실기기 확인 및 정식 공개 완료. [다음 배포 절차](../releases.md) 참고.
  - `1.107.0 ~ 1.107.4` (`5caa471`): 채팅 오래된 기록 더 보기(`chat.js` 바이트 오프셋 커서, `server.js` `?before=`, 웹/앱 `이전 대화 더 보기` + 스크롤 유지), 터미널 스크롤바 튀김 수정(`scrollOnUserInput: false`), 새로고침 시 스냅샷 SGR 마우스 모드(`\x1b[?1006h`) 복원(`screen.js`), 마우스 추적 TUI에서 xterm 6.0 잔상 스크롤바(`.xterm-scrollable-element > .scrollbar`) 숨김(`app.js`, `style.css`).
  - `1.105.1 ~ 1.106.0` (`ed72a11`): 작업자 기록 URL 인코딩 `%3A` ID 조회 404 수정(`server.js`), 터미널 `Ctrl+] Ctrl+r` 단축키(`keys.js`), 지난 작업자 기록 삭제(터미널 `x`→`y`, 앱 `삭제` 버튼, 메모리·`.agents/runs` 파일 모두 지원).
  - `1.103.2 ~ 1.105.0` (`f315d47`): `ak 키트`/`일반` 뱃지, 작업자 칸 유지(`WORKER_KEEP_MS=0`) 및 지난 작업자 기록 보기, 작업 공간당 키트 지휘자 1개 제한(앱 `409`·`+ 새 칸` 비활성화, 터미널 기존 지휘자 안내/연결).
  - 1.107.4 검증 상태: `no-window-check.js` 통과, Chrome 헤드리스 `serve-web-check.js` 통과, `bash tests/selftest.sh serve` **613개 모두 통과 (실패 0개)**.
- **이전 완료·확인·커밋 항목**:
  - **AI공방 Android 앱** (`9542e4a`, `38f6ccd`): 릴리스 APK 경량화(308MB → **7.08 MB**, LTO·strip·R8 `@JavascriptInterface` 보호, `~/.agent-kit/android-release.keystore` 자동 서명), 작업 완료(`working` → `done`) 알림 실기기 확인 완료.
  - **AI공방 Windows 데스크톱 앱** (`f651bbe`): 릴리스 빌드 완료(`aigongbang.exe` **4.30 MB**, NSIS `AI공방_0.1.0_x64-setup.exe` **1.67 MB**), 상단 메뉴(`서버 선택 Ctrl+Shift+L`, `새로고침 F5`, `끝내기 Ctrl+Q`), Rust 단위 테스트 3/3 통과, 실행 확인 완료.
  - **키트 `1.100.1 ~ 1.103.1`** (`61177c2`, `5f0aca0`, `38f6ccd`, `491cb51`): Claude 다중 질문·체크박스 복수 선택·`Type something else` 직접 입력 카드, 백그라운드 복귀 갱신, `AskUserQuestion` 말풍선·진행 요약(`· summary`), 터미널 터치 스크롤, 채팅 마크다운·표 렌더링, 스킬 팝업·빠른 채우기 칩, 서버 재시작 시 작업 상태 유지, Android `▶︎` 기호 치환, 집 PC Windows Toast 알림 + 원격 PC/브라우저 알림 토글, 채팅창 `작업 중` 표시기, PC `Enter` 전송 모두 실기기·PC 확인 완료.
- **다음 작업 후보**:
  1. **1.110.1과 앱 0.1.1** — GitHub Actions 결과 확인 후 사용자 요청 시 릴리스 준비.
  2. **1.109.0 확인**: macOS·Linux에서 `agb serve autostart on` → 재로그인 후 `agb serve status` → `agb serve autostart off` 후 기존 서버 유지와 다음 로그인 때 자동 시작 해제 확인.
  3. **앱에서 일반 에이전트(`plain`) 열기** (보류 중 — 현재 보안 정책상 앱은 키트 지휘자만, 일반 엔진·셸은 PC 터미널 전용).
  4. **쓰면서 확인 항목 (구현·설치 완료)**: Copilot 권한 카드(`1.98.2`), Codex 재부팅 후 훅 신뢰 유지(`1.96.3`), Tailscale 재개 시 웹 푸시(`1.93.0`).
  5. **기타 장기 후보**: Herdr 대체 큰 계획([session-host.md](session-host.md)).

Windows 시험 환경은 PowerShell, Git Bash `C:\Program Files\Git\usr\bin\bash.exe`, 사용자 폴더의 `.aigongbang\cache\serve` 및 `.aigongbang\cache\shots`에 설치된 시험 준비물이다. Chrome 화면 시험은 `node tests/serve-web-check.js "$env:USERPROFILE\.aigongbang\cache\serve" "$env:USERPROFILE\.aigongbang\cache\shots" 'C:\Program Files\Google\Chrome\Application\chrome.exe'`로 실행한다.

설치·커밋·푸시는 사용자 요청을 기다린다. 키트 자체 소스의 개발 규칙과 보안 경계는 아래 2·3절 및 `CLAUDE.md`를 따른다.

## 1. 지금 어디까지 왔나

- **AI공방(`agb`)** = 대문. `agb serve` 서버가 집 PC 에서 모든 엔진 세션(칸)을 쥐고, PC 터미널(작업 공간 화면)·폰·다른 PC 브라우저(웹앱)가 같은 세션을 본다. 사용법: [`docs/remote.md`](../remote.md).
- 작업 공간 화면 계획 [workspace.md](workspace.md) 1-A~1-C 완료 (1.88.0~1.90.1).
- **휴대폰 알림 (1.93.0)**: 사용자가 Web Push 방식 선택. Tailscale HTTPS에서 기기별로 켜기·끄기, `blocked` 진입 시 한 번 전송, 해당 칸을 보고 있는 기기는 제외. 알림을 누르면 해당 칸을 연다. `web-push` 3.6.7 (MPL-2.0) 준비물 추가. 실제 휴대폰 수신은 설치 후 확인해야 한다.
- **폰·웹 작업 공간 (1.94.0)**: 사용자 선택은 상태 확인·질문/승인 응답, 작업 공간별 카드 + 칸 목록, 터미널 한 칸 전체 화면. 사람이 필요한 작업 공간부터 표시하고, 뒤로 가면 목록으로 돌아온다. 카드의 `+ 새 칸`은 키트 지휘자 열기. 기기 설정에서 알림 관리.
- **웹 채팅 모드 (1.96.0)**: 직접 열린 Claude·Codex 칸에서 같은 세션을 채팅/터미널로 바꿔 본다. `chat.js`가 해당 대화의 JSONL 최근 기록에서 사용자·에이전트 메시지와 도구 상태를 읽는다. 실제 기록은 Codex `event_msg`의 새 `item_completed`와 이전 메시지 형식, Claude `user`/`assistant` 텍스트·도구 블록. 화면에서 보낼 때 현재 대화 기록 번호·상태를 검사하고 해당 터미널에 넣는다. 권한·질문은 터미널에서 사람이 직접 선택한다. Codex 시작 훅 신뢰 확인은 사용자가 한다.
- **Antigravity 질문·승인 카드 (1.100.0)**: `agy`의 명령 권한 확인(`Requesting permission for:` / `Run this command?` / `↑/↓ Navigate · tab Amend`)과 선택형 질문을 채팅 카드에 연결했다. 안내 줄 아래 기본·커스텀 상태줄이 있어도 명령·선택지를 정확히 읽는다. 설치·사용자 동작 확인 완료.
- **Antigravity 웹 채팅 모드 (1.99.0)**: 직접 열린 Antigravity(`agy`) 칸에서도 채팅/터미널 전환, 사용자 메시지·Antigravity 답변·도구 실행/결과 상태 표시, 자동 갱신, 메시지 전송을 지원한다. `--conversation`·`--resume`으로 명시된 번호나 `agy-approve-hook.js`(`PreInvocation`, 서브에이전트 제외)가 보고한 번호로만 `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl`을 읽는다. `thinking`·`SYSTEM_MESSAGE`·도구 출력 원문은 제외한다. 설치·사용자 동작 확인 완료.
- **Copilot 웹 채팅 모드·질문/승인 카드 (1.98.0~1.98.2)**: 직접 열린 Copilot 칸에서도 채팅/터미널 전환, 사용자 메시지·Copilot 답변·도구 실행/결과 상태 표시, 자동 갱신, 메시지 전송을 지원한다. `--session-id`·`--resume`으로 명시된 번호나 `copilot-approve-hook.js`(`userPromptSubmitted`)가 보고한 번호로만 `~/.copilot/session-state/<id>/events.jsonl`을 읽고 `session.start` 또는 `workspace.yaml`의 `cwd` 일치 여부를 검증한다. 서브에이전트 내부 이벤트(`parentToolCallId`)와 도구 원문은 제외한다. 실제 폰에서 채팅 기록·도구 활동 표시 확인 완료, 권한 카드는 다음 권한 창에서 확인 예정.
- **질문·승인 카드 (1.97.0)**: 사용자 선택은 실제 질문과 선택지 표시, 선택 후 별도 확인. Claude·Codex의 엔진 사람 필요 신호와 현재 화면의 번호 선택·선택 표시·확인 안내를 함께 확인한다. 선택 이동과 제출을 따로 처리하고 현재 화면을 재확인한다. 복수 선택·자유 입력·복잡한 화면은 터미널에서 응답한다.
- **작업 상태 보완 (1.95.0)**: Codex·Copilot의 시작 폴더 신뢰 화면, Codex 로그인 화면은 OSC가 없어도 현재 화면의 확인 문구·선택 안내가 함께 보이면 `blocked`로 표시한다. 자료는 Codex의 [공식 소스](https://github.com/openai/codex/blob/main/codex-rs/tui/src/onboarding/trust_directory.rs)와 실기기 CLI 화면. 실제 엔진 작업 신호가 우선이며 첫 작업 뒤에는 화면 추정을 하지 않는다. 셸은 엔진이 자기 이름을 알렸을 때 적용. 서버 재연결로 되살린 화면은 푸시를 중복 전송하지 않는다.
- **작업 상태 "작업 중·사람 필요·끝냄"** 이 네 엔진 모두 칸 제목·왼쪽 목록·폰·웹 목록에 보임 (1.90~1.92):
  | 엔진 | 상태를 어떻게 받나 | 비고 |
  |---|---|---|
  | Claude | 상태 훅 (`kit/bin/serve-hooks.js` → `serve-state.js` → `POST /local/self/state`) | 키트 지휘자(`conductor-launch.js`)·키트 없는 `agb claude`(`agb __exec`, `--settings` 파일) 공용. 셸 칸에서 손으로 친 `claude` 는 상태 없음 |
  | Codex | 엔진이 스스로 내는 OSC 7501 (`state=…:app=codex[:kind=…][:id=…]`) | 훅 불필요. `id=` 는 시작 대화상자 — 끝나면 그 전 상태로 |
  | agy | 스스로 OSC 7501, 단 **터미널이 답할 때만** → 칸 환경에 `AGY_CLI_OSC7501=on` (`sessions.js`) | `app=antigravity` 로 옴 → `agy` 로 읽음 |
  | Copilot | 스스로 OSC 7501 (1.0.128 에서 확인, 실행 파일이 압축돼 문자열 검색으로는 안 보임) | 폴더 신뢰 창에는 blocked 를 안 냄 → 1.95.0 화면 보완 |
  - OSC 7501 해석: `kit/bin/serve-app/sessions.js` 의 `parseAgent` — 같은 엔진의 다음 알림은 `from`(키트 지휘자 표시)을 이어받는다. `ak codex|agy|copilot` 은 AI공방 칸에서 띄울 때 `serve-state.js idle --from kit --app <엔진>` 으로 "지휘자" 를 먼저 남긴다 (`kit/bin/ak`).

## 2. 사용자와 맞춘 작업 방식

- 한 번에 한 버전. 흐름: 구현 → 문법 검사·자체 시험 → **결과를 한국어로 보고하고 "설치할까요?"** → 사용자가 "설치해줘" → 사용자가 직접 써 보고 "잘 되네 커밋해줘" → 커밋 → "푸시해줘" 일 때만 푸시. 설치·커밋·푸시는 사용자가 말할 때만.
- 사용자에게 보이는 글은 쉬운 한국어. 보고에는 "바뀐 것 / 직접 확인해 주실 것(번호 목록) / 확인하지 못한 것" 을 나눠 적는다. 확인 못 한 것은 숨기지 않는다.
- 큰 방향 결정은 먼저 묻는다 (선택지 2~4개, 추천 표시). 폰 화면처럼 사용자가 "따로 고민" 하자고 한 것은 인터뷰부터.
- 시험 숫자: 전체 `bash tests/selftest.sh` 약 7분 (1.92.0 기준 1910개 통과). 묶음만 `bash tests/selftest.sh session serve`. `node tests/serve-check.js kit "$(ls -d ~/.aigongbang/cache/serve)"`, `node tests/mux-check.js …` 도 같은 방식. `node tests/no-window-check.js kit/bin kit/bin/serve-app`.
- 1.93.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 261개 통과, 실제 `web-push`로 VAPID 서명·암호화 요청 생성 확인. 전체 자체 시험은 1897개 통과, 4개 실패 (Codex의 `CODEX_SANDBOX_NETWORK_DISABLED` 때문에 일반 사용자 터미널을 가정한 기존 CLI 시험이 거부됨. 실제 서버의 거부 규칙은 그대로). 휴대폰 실제 수신은 확인 전.
- 1.94.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 262개 통과. `tests/serve-web-check.js`를 Chrome 헤드리스에서 실행하여 작업 공간 묶기·실시간 정렬·세션 진입/복귀·세션별 답변 입력·새 칸 시작·알림 설정·320/390/1000px 화면 확인. 전체 자체 시험 1899개 통과, 4개 실패 (1.93.0과 같은 Codex CLI 환경 제한). 실제 휴대폰 확인 전.
- 1.95.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 281개 통과. 임시 환경 실제 CLI에서 Codex 로그인·Copilot 폴더 신뢰가 `blocked`로 감지됨 (종료 시 Windows `node-pty`의 AttachConsole 오류 발생). Codex 폴더 신뢰는 공식 소스·가짜 화면으로 확인. 전체 자체 시험 1918개 통과, 4개 실패 (기존 Codex CLI 환경 제한). 실제 사용자 서버에서 확인할 것.
- 1.96.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 306개 통과, 실제 로컬 Claude·Codex JSONL에서 메시지 유형과 개수 확인 (내용 출력 없음), Codex CLI의 훅 설정 인자 구문 검사 통과. `tests/serve-web-check.js` Chrome 헤드리스에서 채팅/터미널 전환·메시지 전송·실시간 갱신·도구 활동 묶기·사람 필요 전환 검증 통과. 전체 자체 시험 1948개 통과, 4개 실패 (기존 Codex CLI 환경 제한). 실제 엔진에 메시지를 보내는 사용자 확인은 설치 후 진행.
- 1.96.1 시험: 문법·창 숨김 검사 통과, `serve-check.js` 310개 통과. 임시 서버에서 미연결 Codex 칸 전송, 실제 입력 훅 스크립트의 대화 번호 연결과 기록 조회 확인. Chrome 화면 시험에서 기록 연결 전 메시지 전송 통과. 전체 자체 시험 1952개 통과, 4개 실패 (이전과 같은 Codex CLI 환경 제한). 실제 사용자 칸은 설치 후 확인.
- 1.96.2 시험: 변경 파일 문법·창 숨김 검사 통과, `serve-check.js` 310개 통과, Chrome 화면에서 새 안내 문구와 메시지 전송 확인. 관련 자체 시험 `serve` 531개 통과, 4개 실패 (기존 Codex CLI 환경 제한).
- 1.96.3 시험: 변경 파일 문법·창 숨김 검사 통과, `serve-check.js` 311개 통과 (Node 실행 경로가 바뀌어도 동일한 시작 훅 정의 확인). `session serve` 759개 통과, 4개 실패 (기존 Codex CLI 환경 제한). 실제 재부팅 뒤 훅 신뢰 유지 여부는 설치 후 확인.
- 1.96.4 시험: 문법·창 숨김 검사 통과, `serve-check.js` 314개 통과 (임시 HTTP 서버에서 세션 1개만 보일 때부터 3개 확인 완료까지 기다림). 관련 `serve` 535개 통과, 4개 실패 (기존 Codex CLI 환경 제한).
- 1.96.5 시험: 문법·창 숨김 검사 통과, `mux-check.js` 129개 통과 (두벌식 자모·Win32·kitty 단축키, 일반 한글 입력, 작업 공간 선택·스크롤·셸 확인). 관련 `serve` 541개 통과, 4개 실패 (기존 Codex CLI 환경 제한). 실제 IME 입력은 설치 후 사용자 확인.
- 1.96.6 시험: 문법·창 숨김 검사 통과, `mux-check.js` 135개 통과 (Ctrl+글자, Win32 Uc 없는 키, 일반 Ctrl 입력 보존, 작업 공간 선택). 관련 `serve` 547개 통과, 4개 실패 (기존 Codex CLI 환경 제한). 실제 Windows IME에서 Ctrl을 누른 단축키는 설치 후 사용자 확인.
- 1.97.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 335개 통과 (Claude·Codex 화면 형식, 실제 headless 화면 읽기, 선택 이동·확인·취소, 오래된 화면·중복 입력·짝짓기 없는 요청 거부). Chrome 화면 시험에서 카드 표시·선택·확인·취소 통과. 전체 자체 시험 1987개 통과, 4개 실패 (기존 Codex CLI 환경 제한). 최종 권한 내용 누락 검사 보완 뒤 관련 `serve` 재시험 568개 통과, 동일한 4개 실패. 실제 엔진 화면은 설치 후 사용자 확인. 참고한 화면 형식: [Codex 승인 화면](https://github.com/openai/codex/blob/main/codex-rs/tui/src/bottom_pane/approval_overlay.rs), [Codex 질문 화면](https://github.com/openai/codex/blob/main/codex-rs/tui/src/bottom_pane/request_user_input/mod.rs), [Claude 화면 기록](https://tuicommander.com/docs/architecture/agents/claude-code.html).
- 1.98.0 시험: 문법(`bash -n`·`node --check`)·창 숨김(`no-window-check.js`) 검사 통과, `serve-check.js` 통과(Copilot `events.jsonl` 파싱·`workspace.yaml` 검증·서브에이전트 제외·`--continue` 입력 훅 연결·HTTP 전송/상태 제한·Copilot 권한/질문 카드 파싱), Chrome 헤드리스 화면 시험(`serve-web-check.js`)에서 Copilot 채팅 전환·도구 묶기·전송·권한 카드 선택/확인 통과, `selftest.sh serve` 묶음 **580개 모두 통과(실패 0개)**. 1.98.1~1.98.2 보강 뒤 **582개 모두 통과**.
- 1.99.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 통과(Antigravity `transcript.jsonl` 파싱·`thinking`/`SYSTEM_MESSAGE`/원문 제외·`PreInvocation` 훅 연결·서브에이전트 무시·추정 번호 거부·재시작 시 이전 번호 초기화), Chrome 헤드리스 화면 시험(`serve-web-check.js`)에서 Antigravity 채팅 전환·도구 묶기·전송 통과, `selftest.sh serve` 묶음 **587개 모두 통과(실패 0개)**. 설치·사용자 동작 확인 완료.
- 1.100.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 통과(Antigravity 명령 권한·상태줄·단일 질문·내용 없는 승인 거부), Chrome 헤드리스 화면 시험(`serve-web-check.js`)에서 Antigravity 권한 카드 표시·선택·확인 통과, `selftest.sh serve` 묶음 **589개 모두 통과(실패 0개)**. 설치·사용자 동작 확인 완료.
- 설치: `pwsh -NoProfile -NonInteractive -ExecutionPolicy Bypass -File install.ps1 </dev/null`. 서버 코드가 바뀌면 사용자에게 `agb serve stop` → `agb serve` → `agb` 로 다시 열어 달라고 안내 (열린 칸은 이어짐).

## 3. 하지 말 것 (보안 — 깨면 안 됨)

- 승인 잠금(`/ak:approve`)·push·merge 는 사람이 직접 친 것만. 에이전트가 토큰을 만들 길을 만들지 않는다.
- 에이전트는 `agb`·`agb serve`·`agb attach`·`ak serve` 를 쓰지 못한다 (금지 규칙 + 프로그램이 거부). 시험은 `Mux`·임시 서버로 직접 돌린다. 이 거부를 우회하지 않는다. `agb serve status` 도 에이전트는 부르지 않고, `~/.aigongbang/state/serve (이전 경로 ~/.agent-kit/state/serve 포함)` 의 열쇠 파일을 읽지 않는다.
- **기기 짝짓기는 사람이 "y" 를 쳐야 한다.** 자동으로 "y" 를 넣는 시험 장치를 만들지 않는다 (예전에 막혔다).
- 작업자 열쇠(`AK_SERVE_SPAWN`)로 되는 일은 자기 작업자 띄우기·보기·자기 상태 알리기뿐. 다른 칸에 입력을 넣는 길을 만들지 않는다.
- 셸·키트 없는 칸은 이 PC 터미널(`/local`)에서만 만든다. 웹 `/api` 는 키트 지휘자만, 웹에서 셸·plain 다시 시작은 403.
- 세션 접속은 집 PC + 사용자 VPN. 휴대폰 알림만 사용자가 선택한 브라우저 푸시 서비스를 거친다 (내용 암호화). 환경변수 이름에 `TOKEN`·`KEY`·`SECRET` 을 넣지 않는다 (Codex 가 지움). 터미널 환경을 디스크에 쓰지 않는다.
- 엔진을 시험으로 띄울 때: 빈 임시 폴더에서, 신뢰 창은 "이번 세션만" 이나 거절로. 엔진 설정에 남은 것(예: agy `~/.gemini/antigravity-cli/settings.json` 의 `trustedWorkspaces`)은 그 줄만 지워 원래대로. 모델 요청은 꼭 필요할 때만 (사용자 사용량).

## 4. 다음 작업 후보 (추천 순서)

### 1) 작은 다듬기 — 1.95.0 작업 상태 감지와 1.96.6 한글 단축키 사용자 동작 확인 완료
- 1.96.5 두벌식 한글 입력 상태에서 Ctrl+] 단축키, 작업 공간 선택·스크롤·셸 닫기 확인 지원. 일반 입력은 그대로 엔진에 보낸다. 실제 Windows 한글 IME에서 설치 후 사용자 확인.
- 1.96.6 Windows IME가 한글 조합을 처리하면 자모가 전달되지 않는 문제의 보완으로 Ctrl+] 다음 Ctrl+단축키를 지원. 사용자 동작 확인 완료.
- 1.96.4 서버 시작 목록: 모든 이전 세션 확인이 끝날 때까지 상태 출력·작업 공간 선택·서버 종료가 기다린다. 화면에 세 세션이 모두 보이는 것은 사용자 확인 완료, 수정된 시작 목록은 설치 후 확인.
- Codex·Copilot 폴더 신뢰 창 및 Codex 로그인 감지. 사용자 동작 확인 완료.
- 칸이 없는 최근 작업 공간을 목록에 남기기 — 사용자가 "지금처럼 두자" 고 했으니 다시 묻기 전엔 하지 않는다.

### 2) 웹 채팅 모드 — 1.97.0 질문·승인 카드 설치·사용자 동작 확인 완료
- 1.96.1에서 기존 Codex 칸 메시지 전송 및 전송 뒤 대화 기록 표시 사용자 확인 완료. 1.96.2에서 안내 문구를 "메시지를 보내면 대화 기록을 표시합니다."로 변경. Claude·Codex의 최근 대화 표시·자동 갱신, 사람 필요 상태에서 터미널 응답도 확인. Codex 훅은 신뢰 창에서 사람이 직접 허용한다.
- 1.96.3에서 Codex 시작 훅의 실행 명령을 고정. 사용자가 변경된 훅을 한 번 신뢰한 뒤 재부팅하여 같은 훅에 신뢰를 다시 요구하는지 확인.
- 1.97.0 질문·승인 카드 사용자 동작 확인 완료 (확인한 엔진·상황의 세부는 미기록). 복잡한 화면은 터미널 전환.
- 1.98.0~1.98.2 Copilot 채팅·질문/승인 카드 설치 완료 (채팅 기록 확인, 권한 카드는 다음 권한 창에서 확인 예정).
- 1.99.0 Antigravity 채팅 모드 설치·사용자 동작 확인 완료. 이제 네 엔진 모두 웹 채팅 모드 지원.
- Android·Windows 앱과 오래된 기록 더 보기는 배포 완료. 셸·작업자 채팅은 이후 검토한다.

### 보류: 폰 알림 — 1.93.0 구현 완료, Tailscale 재개 시 휴대폰에서 확인
- 키트 설치 완료. 사용자 터미널에서 최신 준비물 받기 (`agb serve --setup` → `agb serve stop` → `agb serve`). Tailscale HTTPS로 연결한 폰에서 알림 켜기. iPhone은 홈 화면 웹앱으로 열기.
- 다른 칸이 사람을 기다릴 때 알림 한 번, 눌러서 칸 열기, 보고 있는 칸에서는 알림 없음, 숨기거나 앱을 닫으면 수신, 기기별 끄기와 연결 해제 확인.
- 파일: `push.js` (VAPID·전송·중복 방지), `server.js` (기기 인증·화면 표시), `auth.js` (구독 저장), `web/app.js`·`web/sw.js`, `docs/remote.md`, 시험 `tests/serve-check.js`.

### 보류: 폰 화면 실기기 확인 — 1.94.0 구현 완료, 사용자 동작 확인
- 사용자 인터뷰 결과대로 상태 확인에 집중한 작업 공간 카드와 한 칸 전체 화면을 구현했다. 셸·키트 없는 칸은 볼 수 있고 PC에서 만든다. 기존 알림 링크로 해당 칸을 직접 연다.
- 실제 폰에서 카드 순서, 상태 변경, 뒤로 가기, 새 칸 만들기를 확인할 것. 1.93.0 알림은 사용자가 Tailscale을 사용할 때 시험한다.

### 그 밖에 미뤄 둔 것
- Herdr 대체 큰 계획([session-host.md](session-host.md)).

### 배포 방향
- 사용자 결정에 따라 AI공방을 agent-kit에서 분리해 단독 배포하는 작업은 이번 계획에서 제외한다.

## 5. 코드 지도 (대문)

| 파일 | 하는 일 |
|---|---|
| `kit/bin/agb` | `agb` 명령 (serve·attach·엔진 띄우기·`__exec`) |
| `kit/bin/serve.js`, `serve-app/daemon.js` | 서버 시작·지킴이 |
| `serve-app/server.js` | HTTP·WebSocket (`/api` 웹, `/local` 이 PC 터미널, `/local/self/state` 상태 알림) |
| `serve-app/sessions.js` | 세션(칸)·환경·OSC 제목/상태 읽기(`parseAgent`)·`PROTOCOL` |
| `serve-app/startup-state.js`, `screen.js` | 현재 터미널 화면에서 시작 대기 상태 보충 |
| `serve-app/chat.js`, `conv.js` | 채팅 기록 읽기·대화 번호 찾기 |
| `serve-app/prompt.js`, `sessions.js` | 현재 화면에서 질문·승인 선택지 읽기, 선택 이동·확인 입력 |
| `serve-app/mux.js` | 터미널 작업 공간 화면 (칸 나누기·왼쪽 목록·키) |
| `kit/bin/serve-attach.js` | 터미널에서 서버에 붙기 (`agb`, `agb attach`, `ak claude`) |
| `serve-app/auth.js`, `tailscale.js` | 기기 짝짓기·출처 검사·HTTPS |
| `serve-app/push.js`, `web/sw.js` | Web Push 알림 보내기·받기 |
| `serve-app/web/` | 폰·브라우저 웹앱 |
| `kit/bin/serve-hooks.js`, `serve-state.js` | Claude 상태 훅·상태 알리기 |
