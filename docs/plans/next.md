# 다음 작업 인계 — 다른 에이전트가 이어받을 때 먼저 읽기

> 마지막 정리: 2026-12-19, 키트 **1.94.0** (폰·웹 작업 공간 화면 구현·키트 설치·사용자 동작 확인 완료. 1.93.0과 1.94.0을 함께 커밋하며, 알림 실기기 시험은 Tailscale 사용 시 진행). 이 문서는 대화 없이도 다음 작업을 시작할 수 있게 지금 상태·사용자와 맞춘 작업 방식·다음 후보를 모은다.
> 개발 규칙은 [`CLAUDE.md`](../../CLAUDE.md) (Codex 도 같음). 이 문서와 다르면 CLAUDE.md 가 먼저다.

## 1. 지금 어디까지 왔나

- **AI공방(`agb`)** = 대문. `agb serve` 서버가 집 PC 에서 모든 엔진 세션(칸)을 쥐고, PC 터미널(작업 공간 화면)·폰·다른 PC 브라우저(웹앱)가 같은 세션을 본다. 사용법: [`docs/remote.md`](../remote.md).
- 작업 공간 화면 계획 [workspace.md](workspace.md) 1-A~1-C 완료 (1.88.0~1.90.1).
- **휴대폰 알림 (1.93.0)**: 사용자가 Web Push 방식 선택. Tailscale HTTPS에서 기기별로 켜기·끄기, `blocked` 진입 시 한 번 전송, 해당 칸을 보고 있는 기기는 제외. 알림을 누르면 해당 칸을 연다. `web-push` 3.6.7 (MPL-2.0) 준비물 추가. 실제 휴대폰 수신은 설치 후 확인해야 한다.
- **폰·웹 작업 공간 (1.94.0)**: 사용자 선택은 상태 확인·질문/승인 응답, 작업 공간별 카드 + 칸 목록, 터미널 한 칸 전체 화면. 사람이 필요한 작업 공간부터 표시하고, 뒤로 가면 목록으로 돌아온다. 카드의 `+ 새 칸`은 키트 지휘자 열기. 기기 설정에서 알림 관리.
- **작업 상태 "작업 중·사람 필요·끝냄"** 이 네 엔진 모두 칸 제목·왼쪽 목록·폰·웹 목록에 보임 (1.90~1.92):
  | 엔진 | 상태를 어떻게 받나 | 비고 |
  |---|---|---|
  | Claude | 상태 훅 (`kit/bin/serve-hooks.js` → `serve-state.js` → `POST /local/self/state`) | 키트 지휘자(`conductor-launch.js`)·키트 없는 `agb claude`(`agb __exec`, `--settings` 파일) 공용. 셸 칸에서 손으로 친 `claude` 는 상태 없음 |
  | Codex | 엔진이 스스로 내는 OSC 7501 (`state=…:app=codex[:kind=…][:id=…]`) | 훅 불필요. `id=` 는 시작 대화상자 — 끝나면 그 전 상태로 |
  | agy | 스스로 OSC 7501, 단 **터미널이 답할 때만** → 칸 환경에 `AGY_CLI_OSC7501=on` (`sessions.js`) | `app=antigravity` 로 옴 → `agy` 로 읽음 |
  | Copilot | 스스로 OSC 7501 (1.0.128 에서 확인, 실행 파일이 압축돼 문자열 검색으로는 안 보임) | 폴더 신뢰 창에는 blocked 를 안 냄 |
  - OSC 7501 해석: `kit/bin/serve-app/sessions.js` 의 `parseAgent` — 같은 엔진의 다음 알림은 `from`(키트 지휘자 표시)을 이어받는다. `ak codex|agy|copilot` 은 AI공방 칸에서 띄울 때 `serve-state.js idle --from kit --app <엔진>` 으로 "지휘자" 를 먼저 남긴다 (`kit/bin/ak`).

## 2. 사용자와 맞춘 작업 방식

- 한 번에 한 버전. 흐름: 구현 → 문법 검사·자체 시험 → **결과를 한국어로 보고하고 "설치할까요?"** → 사용자가 "설치해줘" → 사용자가 직접 써 보고 "잘 되네 커밋해줘" → 커밋 → "푸시해줘" 일 때만 푸시. 설치·커밋·푸시는 사용자가 말할 때만.
- 사용자에게 보이는 글은 쉬운 한국어. 보고에는 "바뀐 것 / 직접 확인해 주실 것(번호 목록) / 확인하지 못한 것" 을 나눠 적는다. 확인 못 한 것은 숨기지 않는다.
- 큰 방향 결정은 먼저 묻는다 (선택지 2~4개, 추천 표시). 폰 화면처럼 사용자가 "따로 고민" 하자고 한 것은 인터뷰부터.
- 시험 숫자: 전체 `bash tests/selftest.sh` 약 7분 (1.92.0 기준 1910개 통과). 묶음만 `bash tests/selftest.sh session serve`. `node tests/serve-check.js kit "$(ls -d ~/.agent-kit/cache/serve)"`, `node tests/mux-check.js …` 도 같은 방식. `node tests/no-window-check.js kit/bin kit/bin/serve-app`.
- 1.93.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 261개 통과, 실제 `web-push`로 VAPID 서명·암호화 요청 생성 확인. 전체 자체 시험은 1897개 통과, 4개 실패 (Codex의 `CODEX_SANDBOX_NETWORK_DISABLED` 때문에 일반 사용자 터미널을 가정한 기존 CLI 시험이 거부됨. 실제 서버의 거부 규칙은 그대로). 휴대폰 실제 수신은 확인 전.
- 1.94.0 시험: 문법·창 숨김 검사 통과, `serve-check.js` 262개 통과. `tests/serve-web-check.js`를 Chrome 헤드리스에서 실행하여 작업 공간 묶기·실시간 정렬·세션 진입/복귀·세션별 답변 입력·새 칸 시작·알림 설정·320/390/1000px 화면 확인. 전체 자체 시험 1899개 통과, 4개 실패 (1.93.0과 같은 Codex CLI 환경 제한). 실제 휴대폰 확인 전.
- 설치: `pwsh -NoProfile -NonInteractive -ExecutionPolicy Bypass -File install.ps1 </dev/null`. 서버 코드가 바뀌면 사용자에게 `agb serve stop` → `agb serve` → `agb` 로 다시 열어 달라고 안내 (열린 칸은 이어짐).

## 3. 하지 말 것 (보안 — 깨면 안 됨)

- 승인 잠금(`/ak:approve`)·push·merge 는 사람이 직접 친 것만. 에이전트가 토큰을 만들 길을 만들지 않는다.
- 에이전트는 `agb`·`agb serve`·`agb attach`·`ak serve` 를 쓰지 못한다 (금지 규칙 + 프로그램이 거부). 시험은 `Mux`·임시 서버로 직접 돌린다. 이 거부를 우회하지 않는다. `agb serve status` 도 에이전트는 부르지 않고, `~/.agent-kit/state/serve` 의 열쇠 파일을 읽지 않는다.
- **기기 짝짓기는 사람이 "y" 를 쳐야 한다.** 자동으로 "y" 를 넣는 시험 장치를 만들지 않는다 (예전에 막혔다).
- 작업자 열쇠(`AK_SERVE_SPAWN`)로 되는 일은 자기 작업자 띄우기·보기·자기 상태 알리기뿐. 다른 칸에 입력을 넣는 길을 만들지 않는다.
- 셸·키트 없는 칸은 이 PC 터미널(`/local`)에서만 만든다. 웹 `/api` 는 키트 지휘자만, 웹에서 셸·plain 다시 시작은 403.
- 세션 접속은 집 PC + 사용자 VPN. 휴대폰 알림만 사용자가 선택한 브라우저 푸시 서비스를 거친다 (내용 암호화). 환경변수 이름에 `TOKEN`·`KEY`·`SECRET` 을 넣지 않는다 (Codex 가 지움). 터미널 환경을 디스크에 쓰지 않는다.
- 엔진을 시험으로 띄울 때: 빈 임시 폴더에서, 신뢰 창은 "이번 세션만" 이나 거절로. 엔진 설정에 남은 것(예: agy `~/.gemini/antigravity-cli/settings.json` 의 `trustedWorkspaces`)은 그 줄만 지워 원래대로. 모델 요청은 꼭 필요할 때만 (사용자 사용량).

## 4. 다음 작업 후보 (추천 순서)

### 1) 폰 알림 — 1.93.0 구현 완료, 휴대폰에서 확인할 것
- 키트 설치 완료. 사용자 터미널에서 최신 준비물 받기 (`agb serve --setup` → `agb serve stop` → `agb serve`). Tailscale HTTPS로 연결한 폰에서 알림 켜기. iPhone은 홈 화면 웹앱으로 열기.
- 다른 칸이 사람을 기다릴 때 알림 한 번, 눌러서 칸 열기, 보고 있는 칸에서는 알림 없음, 숨기거나 앱을 닫으면 수신, 기기별 끄기와 연결 해제 확인.
- 파일: `push.js` (VAPID·전송·중복 방지), `server.js` (기기 인증·화면 표시), `auth.js` (구독 저장), `web/app.js`·`web/sw.js`, `docs/remote.md`, 시험 `tests/serve-check.js`.

### 2) 폰 화면을 작업 공간 단위로 — 1.94.0 구현 완료, 사용자 동작 확인
- 사용자 인터뷰 결과대로 상태 확인에 집중한 작업 공간 카드와 한 칸 전체 화면을 구현했다. 셸·키트 없는 칸은 볼 수 있고 PC에서 만든다. 기존 알림 링크로 해당 칸을 직접 연다.
- 실제 폰에서 카드 순서, 상태 변경, 뒤로 가기, 새 칸 만들기를 확인할 것. 1.93.0 알림은 사용자가 Tailscale을 사용할 때 시험한다.

### 3) 작은 다듬기
- 엔진이 상태를 안 내는 대기 화면 (Codex·Copilot 폴더 신뢰 창) 은 "쉼" 으로 보임.
- 칸이 없는 최근 작업 공간을 목록에 남기기 — 사용자가 "지금처럼 두자" 고 했으니 다시 묻기 전엔 하지 않는다.

### 그 밖에 미뤄 둔 것
- GitHub 릴리스 정리, macOS·Linux 로그인 자동 시작(launchd·systemd)과 자체 시험(GitHub Actions), 대문(AI공방) 따로 배포, 키트 이름 바꾸기, Herdr 대체 큰 계획([session-host.md](session-host.md)).

## 5. 코드 지도 (대문)

| 파일 | 하는 일 |
|---|---|
| `kit/bin/agb` | `agb` 명령 (serve·attach·엔진 띄우기·`__exec`) |
| `kit/bin/serve.js`, `serve-app/daemon.js` | 서버 시작·지킴이 |
| `serve-app/server.js` | HTTP·WebSocket (`/api` 웹, `/local` 이 PC 터미널, `/local/self/state` 상태 알림) |
| `serve-app/sessions.js` | 세션(칸)·환경·OSC 제목/상태 읽기(`parseAgent`)·`PROTOCOL` |
| `serve-app/mux.js` | 터미널 작업 공간 화면 (칸 나누기·왼쪽 목록·키) |
| `kit/bin/serve-attach.js` | 터미널에서 서버에 붙기 (`agb`, `agb attach`, `ak claude`) |
| `serve-app/auth.js`, `tailscale.js` | 기기 짝짓기·출처 검사·HTTPS |
| `serve-app/push.js`, `web/sw.js` | Web Push 알림 보내기·받기 |
| `serve-app/web/` | 폰·브라우저 웹앱 |
| `kit/bin/serve-hooks.js`, `serve-state.js` | Claude 상태 훅·상태 알리기 |
