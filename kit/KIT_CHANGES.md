# agent-kit 변경 이력

`/upgrade-project` 가 프로젝트를 올릴 때 이 목록에서 해당 구간을 보여 준다. 형식: `## <버전> (<날짜>)`, 프로젝트 파일에 영향이 있는 항목은 `[프로젝트]` 표시.

## 1.92.0 (2026-12-19)
- **agy·Copilot 도 작업 상태**: 이제 네 엔진 모두 AI공방 칸 제목·왼쪽 목록·폰·웹 목록에 "작업 중·사람 필요·끝냄" 이 보입니다.
  - agy: 스스로 내는 상태 알림(OSC 7501)을 AI공방 칸에서 켭니다 (`AGY_CLI_OSC7501=on`, 직접 정해 두면 그대로). 셸 칸에서 친 agy 도 보입니다.
  - Copilot: 스스로 내는 상태 알림(OSC 7501)을 그대로 읽습니다 (훅·설정 넣지 않음). 셸 칸에서 친 copilot 도 보입니다.
  - 셸 칸에서 `ak agy`·`ak copilot` 을 치면 "셸 → agy 지휘자"·"셸 → copilot 지휘자".

## 1.91.0 (2026-12-18)
- **Codex 도 작업 상태**: AI공방 칸의 Codex(키트 지휘자·키트 없는 `agb codex`·셸 칸에서 친 `codex`)도 "작업 중·사람 필요(권한 확인·질문)·끝냄" 이 칸 제목·왼쪽 목록·폰·웹 목록에 보입니다. Codex 가 터미널로 직접 알리는 상태(OSC 7501)를 읽으므로 훅·설정은 넣지 않습니다. 셸 칸에서 `ak codex` 를 치면 "셸 → codex 지휘자" (키트 지휘자 표시가 Codex 알림에 지워지지 않게). 시작 때 신뢰 묻기 화면도 "사람 필요" 로 보이고, 끝나면 그 전 상태로 돌아갑니다.

## 1.90.1 (2026-12-18)
- AI공방 칸의 Claude 가 **띄우자마자** 상태를 알립니다 ("쉼"). 셸 칸에서 `ak claude` 를 치면 아무것도 시키기 전부터 칸 제목이 "셸 → claude 지휘자" 입니다 (예전: 처음 시킬 때부터).

## 1.90.0 (2026-12-18)
- **키트 없는 `agb claude` 도 작업 상태**: AI공방 칸으로 띄운 키트 없는 Claude 에도 "작업 중·사람 필요·끝냄" 훅만 더해 칸 제목·왼쪽 목록·폰·웹 목록에 보입니다 (키트 규칙·스킬은 넣지 않음, 직접 `--settings` 를 주면 안 더함). 훅은 대문 기능으로 한곳(`serve-hooks.js`)에 모아 키트 지휘자와 같이 씁니다.
- **셸 칸에서 띄운 claude 표시**: 셸 칸에서 `ak claude` 를 치면 칸 제목이 "셸 → claude 지휘자", `agb claude` 처럼 훅이 있는 claude 는 "셸 → claude" 로 바뀌고 상태가 보입니다. claude 를 끝내면 다시 "셸" (끝낼 때 표시를 지움). 웹 목록도 "셸 → Claude Code".
- `docs/remote.md` 를 AI공방 사용법 중심으로 다시 정리 (명령 표 → 처음 한 번 → 작업 공간 화면 → 창 떼기·다시 붙기 → 폰).

## 1.89.0 (2026-12-18)
- **AI공방 작업 공간 화면**: `agb`·`agb claude`·`ak claude`·`agb attach` 가 작업 공간(프로젝트) 하나의 칸들 — 키트 지휘자·키트 없는 엔진·셸·작업자 — 을 한 창에 보여 줍니다.
  - 왼쪽 **작업 공간 목록** (둘 이상·창 100칸 이상이면 저절로, `Ctrl+] b` 펴기·접기): 이름·칸 수·가장 급한 상태(사람·작업·끝냄), 다른 터미널 창에 떠 있으면 "창". 클릭·`Ctrl+] w`·`Ctrl+] (` `)` 로 바꾸기. 다른 작업 공간이 사람을 기다리면 맨 아래 줄에 알림.
  - `Ctrl+] c` = 이 작업 공간 폴더에서 **셸 칸** (셸에서 `exit` = 칸 닫기). 도는 셸 `Ctrl+] x` 는 "끝낼까요? y" 를 묻습니다.
  - 창은 `Ctrl+] d` 로만 뗍니다 — 엔진이 끝나도 칸에 "끝남" 이 남고 `Ctrl+] x` 로 닫습니다. (예전: 지휘자가 끝나면 창도 끝)
  - `agb` 만 치면 이 폴더의 작업 공간 화면. 칸이 없으면 빈 작업 공간 (1.88 은 셸 칸을 바로 열었음).
  - **한 작업 공간 = 터미널 창 하나**: 그 작업 공간이 다른 터미널 창에 떠 있으면 `agb claude`·`ak claude` 의 새 칸은 그 창에 생기고, 이 터미널은 알리고 끝납니다.
- 서버 통신 버전 5 — 키트를 설치한 뒤 `agb serve stop` 한 번 (열린 세션은 이어짐). 예전 서버면 `agb` 는 안내하고, `ak claude` 는 이 터미널에서 바로 실행합니다.

## 1.88.2 (2026-12-18)
- `agb attach`·`agb` 가 **다른 터미널 창에 떠 있는 세션을 가로채지 않습니다**: 창을 닫았거나 뗀 세션에만 붙고, 떠 있으면 "이미 다른 터미널 창에 떠 있습니다 — 그 창에서 보세요" 로 알립니다. 고르기 목록에도 창이 없는 세션만 나옵니다. 폰·웹으로 보고 있는 것은 상관없습니다 (서버가 세션마다 이 PC 터미널 창 수를 셉니다).

## 1.88.1 (2026-12-18)
- `agb claude` 처럼 같은 폴더에서 같은 명령이 이미 다른 창에서 돌고 있으면, 그 칸으로 옮겨 가지 않고 **열지 않습니다** ("이미 다른 창에서 돌고 있어 새로 열지 않았습니다" + 그 창을 닫았을 때 쓸 `agb attach <id>` 안내).

## 1.88.0 (2026-12-18)
- **AI공방에서 엔진 띄우기**: `agb claude`(·`codex`·`agy`·`copilot`) = 지금 폴더에서 엔진을 **키트 없이** 칸으로, `agb ak claude` = 키트 지휘자 칸으로, `agb` = 지금 폴더의 작업 공간 열기(칸이 없으면 셸 칸, 마지막 작업 공간이 남아 있으면 고르기). 같은 폴더에서 같은 명령이 이미 돌면 새로 열지 않고 그 칸으로 갑니다. `agb ak status` 처럼 키트 명령도 넘깁니다.
- 칸마다 **작업 공간**(프로젝트 뿌리 — worktree 도 메인으로)과 **실행 종류**(키트 지휘자·키트 없는 엔진·셸)를 기억합니다. 칸 제목에 `지휘자`·`엔진(키트 없음)`·`셸`, 웹 목록에 `(키트 없음)`·`셸` 표시.
- 셸 칸은 OS 기본 셸 (macOS·Linux 로그인 셸, Windows `pwsh`→`powershell`), `agents.conf` 의 `SERVE_SHELL` 로 `cmd`·`bash` 등.
- 셸·키트 없는 엔진 칸은 이 PC 터미널에서만 엽니다 — 폰·웹에서는 만들 수도, 다시 시작할 수도 없습니다. 서버 통신 버전 4 (예전 서버면 `agb` 가 "agb serve stop 뒤 다시" 로 안내).
- 왼쪽 작업 공간 목록·`Ctrl+] c` 셸 칸은 다음 버전 (docs/plans/workspace.md 1-B).

## 1.87.0 (2026-12-18)
- **AI공방(`agb`)** — `ak serve`·`ak attach`·칸 나누기 화면·웹앱을 묶은 "대문"에 이름이 생겼습니다. 이제 `agb serve …`(서버·기기·자동 시작), `agb attach`, `agb update`(지금은 `ak update` 와 같음), `agb version`. 예전 `ak serve`·`ak attach` 도 당분간 그대로 되고 새 이름을 알려 줍니다. 웹앱·홈 화면 이름과 칸 화면 맨 아래 줄도 "AI공방". 짝지은 기기·자동 시작·설정(`SERVE_*`)은 그대로 이어집니다.
- `agb claude` 처럼 작업 공간 화면에서 엔진을 띄우는 동작은 다음 버전에서 (지금은 `ak claude` 로 안내).
- [프로젝트] `.claude/settings.json` 금지 목록에 `agb` 를 더했습니다 (`Bash(agb *)`·`Bash(*agb.cmd*)` 등) — 에이전트가 대문을 열거나 세션을 띄우지 못하게. Codex·agy·Copilot 지휘자 규칙에도 같이 들어갔습니다. `/ak:upgrade-project` 로 받으세요 (안 받아도 `agb serve`·`agb attach` 는 프로그램이 에이전트 안에서 스스로 거부합니다).

## 1.86.0 (2026-12-18)
- 칸 나누기 화면에서 **끌어서 복사**: 칸 안에서 그냥 끌면 그 칸 글자만 골라져(반전) 놓을 때 클립보드로 복사됩니다. 옆 칸 글자·세로줄이 섞이지 않고 한글이 잘리지 않습니다. 칸 끝을 넘어 끌면 스크롤하며 이어 고릅니다. 지금까지는 Shift+끌기(터미널 자체 선택)만 돼서 옆 칸까지 같이 골라졌습니다.
- **오른쪽 클릭 = 붙여넣기**: 마우스 아래 칸에 클립보드 글을 넣습니다.
- 칸의 프로그램이 마우스를 직접 쓰면 예전처럼 그 프로그램으로 넘기고, 그때 고르기는 Shift+끌기. 원격 접속(SSH)에서는 복사를 터미널 신호(OSC 52)로 하고 오른쪽 클릭 붙여넣기는 안내만.

## 1.85.0 (2026-12-18)
- `/ak:docs dev <고칠 내용>` — 개발자 유지보수 매뉴얼을 **일부만** 고칩니다 (예: `/ak:docs dev api.md 로그인 응답 예시를 지금 코드에 맞게 고쳐 줘`). 지금까지는 `dev` 뒤에 글을 써도 매뉴얼 전체를 다시 조사했고 요청 내용은 문서 담당에게 전해지지 않았습니다. 이제 요청 원문과 고칠 문서를 넘겨 그 부분만 고치고, 고친 부분만 코드와 대조합니다. 그 밖의 낡은 내용은 고치지 않고 알려만 줍니다. `/ak:docs dev` 만 치면 예전처럼 전체 생성·갱신.

## 1.84.0 (2026-12-18)
- `ak serve` 아래 **Claude 지휘자의 작업 상태**를 보여 줍니다: 권한 확인·질문 답·알림을 기다리면 "사람 필요", 일하는 중이면 "작업 중", 답을 마치면 "끝냄" — 칸 나누기 화면의 지휘자 칸 제목과 폰·웹 목록에. Claude 훅(`UserPromptSubmit`·`PermissionRequest`·`Notification`·`PreToolUse`/`PostToolUse`·`Stop`, 모두 뒤에서 돎)을 `ak serve` 아래 세션에만 겁니다. Codex·agy·Copilot 지휘자는 아직.
- 칸 나누기 화면에서 **마우스**: 휠 = 마우스 아래 칸 스크롤, 클릭 = 칸 고르기. 글자를 끌어서 고르려면 Shift+끌기. 끄기: `SERVE_MUX_MOUSE="off"`.

## 1.83.0 (2026-12-18)
- 터미널의 `ak claude`·`ak attach` 가 **칸 나누기 화면**으로 뜹니다 (Herdr 처럼). 위임하면 작업자 칸이 저절로 열리고(넓으면 오른쪽, 좁으면 아래), 칸마다 번호·제목·작업 상태가 보입니다.
  - `Ctrl+]` 다음 키: 방향키(hjkl) 칸 이동 · Tab · 1-9 칸 고르기 · z 크게 보기 · x 끝난 칸 닫기/도는 칸 숨기기 · [ 스크롤 · d 창 떼기 · ? 도움말.
  - **바뀐 것**: 창 떼기가 `Ctrl+]` 에서 `Ctrl+]` `d` 로 바뀌었습니다. 예전 한 칸 창은 `SERVE_MUX="off"`.
  - `ak serve --setup` 으로 1.81 준비물(`@xterm/headless`)을 받은 뒤에 켜집니다. 그 전에는 예전 한 칸 창.
  - 고른 칸이 켠 키 방식(Win32 키 입력·kitty 키보드)을 바깥 터미널에 맞춰 Shift+Enter 같은 키가 그대로 갑니다. 마우스는 아직 안 됩니다.
- `ak serve`: 통신 버전 3 (세션 정보에 키 방식, 배치를 바꾼 창이 크기를 가져가는 `take`). Windows 가 보내는 실행 파일 경로 창 제목(`C:\…\bash.exe`)은 무시합니다.

## 1.82.0 (2026-12-18)
- `ak serve` 아래에서 연 지휘자(`ak claude` 등을 서버로 띄운 경우·폰·웹에서 연 세션)가 위임하면, 외부 에이전트가 **서버의 작업자 세션**으로 뜹니다 (Herdr 칸 대신). 폰·웹 목록에 지휘자 아래 들여써서 보이고, 작업 상태가 바로 보이며, `ak attach <id>` 로 PC 터미널에서도 봅니다. 서버를 다시 켜도 작업자는 계속 돕니다.
  - 고르는 순서: `ak serve` 지휘자면 작업자 세션 → Herdr 안이면 Herdr 칸 → 아니면 백그라운드. 끄기: `USE_SERVE="off"`.
  - 끝난 작업자는 "Enter 로 닫기" 없이 바로 끝나고, 목록에 "끝남"으로 30분 남았다가 정리됩니다. 재부팅 뒤 다시 열지 않습니다.
  - 보안: 지휘자 세션마다 **작업자 띄우기 전용 열쇠**(`AK_SERVE_SPAWN`)를 줍니다. 이 열쇠로는 자기 아래 작업자 띄우기·그 상태 보기만 되고, 어떤 세션에도 글을 넣거나 화면을 읽거나 끌 수 없습니다. 작업자에게는 열쇠를 주지 않고, 서버는 해시만 기록합니다. 지휘자 하나에 작업자는 동시에 8개까지.

## 1.81.0 (2026-12-18)
- `ak serve` 서버 정리 (폰 앱·채팅 모드·칸 나누기 화면의 바탕, `docs/plans/session-host.md` 1-1):
  - 서버가 세션마다 화면 상태를 들고 있어, 웹·터미널로 붙으면 지난 출력을 처음부터 다시 받는 대신 지금 화면 한 장(스크롤 기록 포함)을 받습니다.
  - 웹앱 목록이 저절로 바뀝니다 (이벤트 통로). 창 제목과 작업 상태(작업 중·사람 필요·끝냄·실패)가 바로 보입니다.
  - 세션에 종류(지휘자·작업자)와 부모를 둡니다 (작업자를 띄우는 것은 다음 버전). 통신 방식에 버전 번호(2).
- 준비물이 늘었습니다 (`@xterm/headless`·`@xterm/addon-serialize`·`@xterm/addon-unicode11`, 모두 MIT). 업데이트 뒤 `ak serve --setup` → `ak serve stop` → `ak serve` 하면 켜집니다. 그 전에도 서버는 예전 방식으로 그대로 뜹니다. `--setup` 은 이제 바뀐 것만 받아 열린 세션을 건드리지 않습니다.

## 1.80.1 (2026-12-18)
- Windows: `ak codex` 안에서 Codex 자체 업데이트가 "tar: Cannot connect to C: resolve failed" 로 실패하던 것을 고침. Git Bash 에서 뜬 엔진이 PowerShell 로 `tar` 를 부르면 Git 의 GNU tar 가 잡혀 `C:\` 경로를 원격 주소로 읽었다 → 키트가 엔진을 띄울 때 Windows `tar` 를 부르는 `tar.cmd`(`~/.agent-kit/bin/winshim`)를 PATH 맨 앞에 둔다. Git Bash 안의 `tar` 는 그대로.

## 1.80.0 (2026-12-18)
- `ak serve` 를 다시 켜도 세션이 이어집니다: 세션마다 작은 지킴이 프로세스가 엔진 터미널을 쥐고 있어, `ak serve stop`·키트 업데이트·서버 오류로 서버가 꺼져도 엔진은 계속 돌고 서버가 다시 뜨면 그대로 다시 붙습니다 (지난 화면 포함). `ak serve stop` 은 이제 서버만 끕니다. 세션까지 끝내려면 `ak serve stop --all`.
- 재부팅 뒤에는 돌고 있던 세션을 같은 대화로 다시 엽니다 (Claude `--resume`, Codex `codex resume`, agy `--conversation`, Copilot `--session-id`). 이를 위해 `ak serve` 아래에서 뜬 Claude·Copilot 지휘자는 시작할 때 `--session-id` 를 받습니다. 웹앱 목록에 "이어 엶"·"터미널" 표시.
- 이 버전으로 처음 올릴 때 한 번은, 예전 서버에 열려 있던 세션이 `ak serve stop` 과 함께 끝납니다 (예전 서버는 지킴이 없이 세션을 쥐고 있음).

## 1.79.5 (2026-12-18)
- 고침 (코드 검토): `ak serve revoke` 가 돌고 있는 서버에 먹지 않고 나중에 기기가 되살아나던 것 → 서버에서 바로 끊습니다. 이상한 웹소켓 요청·쿠키 하나로 서버(와 모든 세션)가 죽거나 모든 요청이 실패하던 것. `SERVE_BIND` 를 쓰면 `ak serve`·`ak claude` 가 서버에 못 붙던 것. 로그인 때 자동으로 뜬 서버에서 폰으로 연 세션이 fnm 의 node·claude 를 못 찾던 것. 엔진이 종료코드 90 으로 끝나면 지휘자가 한 번 더 뜨던 것, 엔진이 끝날 때 가끔 "연결이 끊겼습니다" 로 끝나던 것. 웹앱의 세션 목록·짝짓기 화면에 터미널 키 버튼이 같이 보이던 것.
- Herdr 칸 안에서 친 `ak claude` 등은 예전처럼 그 칸에서 바로 실행합니다 (위임 칸이 Herdr 에서 다시 나뉨).
- [프로젝트] `.claude/settings.json` 금지 목록의 `Bash(*serve.js*)`·`Bash(*state/serve*)` 가 프로젝트의 `serve.js`·`src/state/server.ts` 같은 파일 명령까지 막던 것을 키트 경로(`.agent-kit/bin/serve*`·`.agent-kit/state/serve*`, 역슬래시 경로 포함)로 좁혔습니다. agy·Copilot 규칙도 같이.

## 1.79.4 (2026-12-18)
- `ak serve` 준비물을 설치하지 않은 PC 에서 `ak claude` 등을 칠 때마다 나오던 "이어 보기 준비물이 없어 바로 시작합니다" 안내를 하루 한 번만 보여 줍니다. 아예 끄려면 `SERVE_ATTACH="off"`.

## 1.79.3 (2026-12-18)
- 고침: fnm 으로 Node 를 쓰면 `ak serve autostart on` 이 터미널 창마다 잠깐 생기는 node 경로(`fnm_multishells`)를 적어, 재부팅 뒤 자동 시작이 실패할 수 있던 것. fnm 기본 버전 경로를 적습니다. 이미 켰다면 `ak serve autostart on` 을 한 번 더 하세요.

## 1.79.2 (2026-12-18)
- 고침: `ak claude` 를 `ak serve` 아래에서 띄운 터미널에서 `Ctrl+]` 가 여전히 안 먹던 것. Claude Code 가 켜는 kitty 키보드 방식에서는 `Ctrl+]` 가 다른 모양으로 와서 못 알아봤습니다. 창을 뗄 때 그 방식도 끕니다. 진단용 `AK_ATTACH_DEBUG=1`(받은 키 처음 30개를 임시 폴더 `ak-attach-keys.log` 에) 추가.

## 1.79.1 (2026-12-18)
- 고침: `ak claude` 등을 `ak serve` 아래에서 띄운 터미널에서 `Ctrl+]`(창만 떼기)가 먹지 않던 것. Windows 터미널이 키를 Win32 키 입력 모양으로 보내는 경우도 알아듣고, 창을 떼거나 엔진이 끝날 때 그 입력 모드를 꺼서 셸에 이상한 글자가 찍히지 않게 했습니다.

## 1.79.0 (2026-12-18)
- 터미널에서 하던 지휘자 작업을 폰·다른 창에서 이어 하기 (Herdr 처럼): 터미널에서 친 `ak claude`·`ak codex`·`ak agy`·`ak copilot` 이 `ak serve` 아래에서 뜹니다. 창을 닫아도 세션이 남고, 폰 웹앱 목록에 보이며, `ak attach` 로 다시 붙습니다. `Ctrl+]` 로 창만 떼기. 예전 방식: `SERVE_ATTACH="off"`.
- `ak serve` 가 뒤에서 도는 서버가 됐습니다: `ak serve` 창은 주소 안내와 기기 연결 허락만 하고, 닫아도 서버는 계속. `ak serve status`·`ak serve stop`·`ak serve autostart on|off`(Windows 로그인 때 자동 시작) 추가. `SERVE_HTTPS="on"` 설정 추가.
- [프로젝트] `.claude/settings.json` 금지 목록에 `ak attach`·`serve-attach`·`ak serve` 열쇠 폴더(`~/.agent-kit/state/serve`) 읽기를 더했습니다. Codex·agy·Copilot 금지 규칙도 같이.

## 1.78.0 (2026-12-17)
- 기능: **`ak serve`** — 폰·다른 PC 브라우저에서 집 PC 의 지휘자 세션을 보고·치고·승인합니다 (`ak claude`·`ak codex`·`ak agy`·`ak copilot` 모두). 중계 서버 없이 같은 와이파이나 내 VPN(WireGuard·Tailscale)으로 붙습니다. 쓰는 법: `docs/remote.md`.
  - 웹앱에서 엔진과 프로젝트 폴더를 골라 세션을 시작합니다. 여러 기기가 같은 세션을 함께 보고, 터미널 크기는 마지막으로 입력한 기기에 맞춥니다. 폰에는 Esc·Tab·Ctrl·화살표·`/ak:approve`·글 입력(한글용) 버튼 줄이 있고, 홈 화면에 추가할 수 있습니다.
  - 기기 연결은 `ak serve` 터미널에서 사람이 코드를 보고 `y` 를 쳐야만 됩니다. 기기 토큰은 해시만 저장하고, 사설·루프백 주소와 같은 출처의 요청만 받습니다. `ak serve devices`·`ak serve revoke <이름>`.
  - `ak serve --https`: Tailscale 이 있으면 `https://<PC>.<tailnet>.ts.net` 으로 엽니다 (끝내면 공유도 멈춤).
  - 처음 실행 때 준비물(node-pty·ws·xterm, 모두 MIT)을 `~/.agent-kit/cache/serve` 에 설치할지 묻습니다. 설정: `SERVE_PORT`·`SERVE_BIND`·`SERVE_HOSTS`.
  - 에이전트 세션 안에서는 열리지 않고, Codex·agy·Copilot 지휘자 금지 규칙에도 `ak serve` 를 더했습니다 (Codex·agy 는 `conductor-setup.js` 를 다시 실행하거나 재설치하면 적용).
- [프로젝트] `.claude/settings.json` 의 금지 목록에 `ak serve`·`serve.js` 실행을 더합니다 (에이전트가 원격 조종 서버를 열지 못하게).

## 1.77.0 (2026-12-17)
- 기능: **즉석 편성**(`custom`). 번역·기획서·보고서에 맞지 않는 일은 `/ak:task` 가 그 일에 맞는 팀을 짭니다 — 단계마다 역할·할 일·만들 파일을 적은 편성(`specs/<id>/team.json`)과, 필요하면 그 작업 전용 역할 지침(`specs/<id>/roles/`). 사용자가 편성째 승인하면 그대로 나눠 맡기고, 결과 검토(`task-reviewer`)와 결과 승인으로 끝냅니다. 플레이북 6단계입니다 (설계안: `docs/proposals/playbooks.md`).
  - `ak playbook team '<id>'`: 편성 검사와 승인 화면용 표. 개발 역할, 키트·git 설정 폴더나 요청서·편성 파일에 쓰는 단계, 지침 없는 역할, 키트 역할과 같은 이름을 거부합니다.
  - 기계 검사는 키트 내장 검사(`structure`·`links`·`citations`)를 이름으로만 고릅니다. 작업 중에 쓴 스크립트는 실행하지 않습니다.
  - `delegate.sh --task '<id>'`: 승인 전이거나 편성에 없는 역할은 맡기지 않고, 역할마다 편성의 결과물 경로만 쓸 수 있게 합니다 (밖을 바꾸면 종료코드 6).
  - 끝나면 편성을 `.agents/teams/<이름>/` 에 저장할 수 있습니다 (`ak playbook save-team`·`teams`, `/ak:retro` 도 묻습니다). 다음 비슷한 일의 초안이 되고, 그때도 다시 승인받습니다.
- [프로젝트] 승인 훅(`.githooks/pre-commit`)이 즉석 편성 작업의 단계를 알고, 승인 뒤 `team.json`·`roles/` 아래 전부·`document.json` 변경을 막습니다 (잠금 경로가 `/` 로 끝나면 그 폴더 아래 전부).

## 1.76.0 (2026-12-17)
- 기능: 작업 유형 **기획서**(`planning`)와 **보고서**(`report`)를 더했습니다. `/ak:task 습관 기록 앱 기획서 써 줘`, `/ak:task 이 자료로 3분기 보고서 만들어 줘` 처럼 시작합니다. 플레이북 5단계입니다 (설계안: `docs/proposals/playbooks.md`).
  - 기획서: 요청서 → 조사 → 목차 → 사용자 승인 → 본문 → 기계 검사 → 기획 검토(목적·범위·빈틈·실현 가능성) → 결과 승인.
  - 보고서: 요청서 → 자료 정리 → 사용자 승인(이 사실들로만 씀) → 본문 → 기계 검사 → 사실 확인(인용한 내용이 출처와 맞는지) → 결과 승인.
  - 기계 검사: 필수 제목, 남은 자리표시(`TODO`·`(작성 예정)` 등), 글자 수, 링크·자료 파일. 보고서는 인용 `[n]` ↔ 출처 목록, 수치가 든 문단의 인용도.
  - 역할: 조사(`researcher`, 두 유형이 함께 씀), 기획(`planner`), 기획 검토(`plan-reviewer`), 보고서(`report-writer`), 사실 확인(`fact-checker`). `/ak:team` 으로 배정합니다.
- 기능: `/ak:new-project` 에서 개발이 아닌 일을 고르면 **작업 폴더**를 만듭니다. 스택·테스트·매뉴얼·설계 문서 없이 키트 파일과 승인 훅만 두고, 일은 `/ak:task` 로 합니다 (`.agents/project.conf` 의 `PROJECT_KIND="work"`). `ak state` 의 초기 설정 점검표도 작업 폴더에 맞게 보입니다.
- [프로젝트] 승인 훅(`.githooks/pre-commit`)이 기획서·보고서 작업의 단계와 잠금(`document.json`, 승인된 조사·목차)을 압니다. `.agents/project.conf` 에 `PROJECT_KIND="dev"` 가 더해집니다 (값이 `dev` 면 지금과 같음). `/ak:upgrade-project` 가 처리하고, 작업 폴더에는 개발용 문서를 다시 만들지 않습니다.

## 1.75.0 (2026-12-17)
- 기능: 개발이 아닌 일을 맡기는 `/ak:task` 와 첫 작업 유형 **번역**(`translation`)을 더했습니다. "이 게임 문자열을 일본어로 번역해 줘" 처럼 말하면 요청서 → 용어집 → 번역 → 기계 검사 → 채점 → 결과 승인 순서로, 역할마다 다른 엔진에 나눠 맡깁니다. 작업 하나가 목표 언어 하나이고 worktree 없이 진행합니다. 플레이북 4단계입니다 (설계안: `docs/proposals/playbooks.md`).
  - 역할: 용어 정리(`terminologist`, `specs/<id>/glossary.csv` 만 씀), 번역(`translator`), 현지화 검토(`loc-reviewer`, 읽기 전용 채점).
  - 기계 검사(`ak playbook run translation checked . '<id>'`): 빠진·남는 키, 자리표시자(`{name}`·`%s`·태그), 줄바꿈 수, 글자 수(`maxLength`·`maxLengthRatio`), 용어집 번역어.
  - 승인은 개발과 같은 `/ak:approve <id>` (직접 입력). 진행 중인 번역 작업은 `ak resume`·`ak plan`·`ak state` 에 함께 나옵니다. 자리 비움 구현 대기열에는 들어가지 않습니다.
- 기능: `/ak:team` 이 플레이북 역할도 배정합니다 (`team.sh set translator agy`, 설정 키 `TRANSLATOR`·`TERMINOLOGIST`·`LOC_REVIEWER`). 비워 두면 번역 = 구현자, 용어 정리 = 테스트 작성자, 현지화 검토 = 리뷰어와 같은 엔진입니다. 번역과 현지화 검토가 같은 엔진이면 확인을 묻습니다. 배정표에는 직접 정했을 때만 보입니다 (`team.sh show --all`).
- 기능: `ak playbook next <플레이북> <상태>`(다음 할 일), `ak playbook roles`·`pairs`. 검사 스크립트가 작업 id 를 받습니다 (`ak playbook run … [작업 폴더] [작업 id]`).
- 고침: `delegate.sh` 의 쓰기 범위 검사(종료코드 6)가 맡기기 전부터 바뀌어 있던 파일은 빼고 봅니다. 메인 체크아웃에서 일하는 역할이 사용자가 고치던 파일 때문에 걸리지 않습니다.
- [프로젝트] 승인 훅(`.githooks/pre-commit`)이 번역 작업의 단계를 압니다. `/ak:upgrade-project` 가 교체합니다.
  - `playbook: translation` 작업은 단계를 한 단계씩만 넘길 수 있고(뒤로는 자유), `-approved` 단계는 `/ak:approve` 토큰이 필요합니다.
  - 요청서 승인 뒤 `specs/<id>/translation.json`, 용어집 승인 뒤 `specs/<id>/glossary.csv` 를 바꾸는 커밋을 막습니다. 고쳐야 하면 상태를 그 승인 앞으로 되돌리는 커밋에서 함께 고치고 다시 승인받습니다.
  - 개발 작업의 검사는 그대로입니다.

## 1.74.0 (2026-12-17)
- 기능: 플레이북 단계의 관문을 실행하는 도구를 더했습니다. 지금 개발 흐름은 그대로이고, 번역·기획·보고서 플레이북이 쓸 준비입니다. 플레이북 3단계입니다 (설계안: `docs/proposals/playbooks.md`).
  - `ak playbook run <플레이북> <단계> [작업 폴더]`: 기계 검사 관문. 플레이북 폴더 안의 `.js` 검사 스크립트만 작업 폴더에서 실행합니다(작업자가 고칠 수 있는 프로젝트 파일은 실행하지 않음). 검사마다 시간 제한(`AK_CHECK_TIMEOUT`, 기본 120초)이 있고 출력의 인증값은 가립니다. 하나라도 미달이면 종료코드 1.
  - `ak playbook rubric <플레이북> <단계>`: 채점 관문의 기준표와 판정 형식. `ak playbook verdict <결과 파일>`: 판정 읽기 (`PASS`·`PASS_WITH_NOTES` 0, `CHANGES_REQUIRED` 1, 없거나 섞이면 3). 판정 형식은 리뷰와 같습니다.
  - `ak playbook check` 가 검사 스크립트·기준표가 플레이북 폴더 밖을 가리키면 거부합니다.
- 기능: 전용 서브에이전트가 없는 역할을 Claude 가 맡을 때 쓰는 범용 서브에이전트 `ak-worker`·`ak-worker-readonly` 를 더했습니다. `delegate.sh` 가 종료코드 3 과 함께 쓸 서브에이전트와 역할 지침 경로(`ROLE_FILE:`)를 알려 줍니다. 지금의 개발 역할은 전처럼 같은 이름의 서브에이전트를 씁니다.

## 1.73.0 (2026-12-17)
- 기능: 작업 유형(플레이북) 형식과 검사기 `ak playbook list|show|check` 를 더했습니다. 지금의 개발 흐름을 `dev` 플레이북(`reference/playbooks/dev/`)으로 옮겨 적었고, 진행 판정(`ak plan`·`ak resume` 등)이 단계 번호를 여기서 읽습니다. 쓰는 방법과 흐름은 그대로입니다. 플레이북 2단계입니다 (설계안: `docs/proposals/playbooks.md`).
  - 검사기는 형식과 최소 규칙을 봅니다: 작업자에게 맡기기 전 사람 승인, 끝나기 전 사람 확인(또는 `/ak:finish` 같은 사용자 전용 명령), 채점 역할은 읽기 전용이고 결과물을 만든 역할과 다른 엔진, 사람 승인 단계의 이름은 `approved`·`-approved`.
- [프로젝트] 승인 훅(`.githooks/pre-commit`)이 바뀝니다. `/ak:upgrade-project` 가 교체합니다.
  - 승인이 필요한 상태를 `approved`·`tests-approved` 두 이름 대신 "`approved` 이거나 `-approved` 로 끝나는 이름"으로 알아봅니다. 지금 개발 흐름에서는 같은 두 상태라 달라지는 것이 없습니다. 훅은 플레이북 파일을 읽지 않으므로 키트를 설치하지 않은 팀원 PC 에서도 같은 검사를 합니다.
  - `spec.md` 에 `playbook:` 을 적을 수 있습니다 (없으면 `dev`). 진행이 시작된 작업은 플레이북을 바꿀 수 없고, 훅이 모르는 플레이북의 작업은 상태를 바꾸지 못하게 막습니다.

## 1.72.0 (2026-12-17)
- 기능(안쪽 구조): 역할 지침(`roles/<역할>.md`) 맨 위에 역할의 성질을 적는 머리말을 두었습니다. 사용하는 방법과 동작은 그대로입니다. 개발 밖의 일(번역·기획·보고서)까지 팀을 짜서 맡기는 작업 유형(플레이북)의 1단계입니다 (설계안: `docs/proposals/playbooks.md`).
  - 머리말 항목: `label`(화면 이름), `readonly`(작업 폴더 수정 금지), `write_scope`(고칠 수 있는 경로), `needs_services`(의존 서비스 기동), `runs_commands`(Copilot 에 빌드·테스트 명령 허용), `light`(가벼운 역할: 기본 추론 low, Claude 는 sonnet), `long_running`(agy·copilot 기본 제한시간 60m), `default_engine`(배정이 비었을 때의 엔진).
  - 위임(`delegate.sh`)·Copilot 권한·진행 화면·상태줄·서브에이전트 표시가 역할 이름 대신 이 머리말을 읽습니다. 그래서 지침 파일 하나만 더하면 새 역할을 맡길 수 있습니다.
  - 작업자에게 보내는 프롬프트에는 머리말을 빼고 본문만 붙입니다. 머리말이 없는 지침은 예전 규칙(이름이 `reviewer` 로 끝나면 읽기 전용)을 따릅니다.

## 1.71.1 (2026-12-17)
- 고침: 이미 문서를 쓴 기능에 `/ak:docs <id>`(Codex `$ak:docs <id>`)를 다시 하면 무엇을 해야 하는지 안내합니다. 지금까지는 사전 확인에서 멈추기만 했습니다.
  - `documented`: 문서 커밋을 보여 주고 `/finish <id>` 로 머지하라고 안내합니다. 머지 전에 고칠 곳을 말하면 worktree 에서 `docs/manual/`·`CHANGELOG.md` 만 고쳐 커밋합니다.
  - `ready`·`pushed`·`done`: 이미 PR·머지 단계라 `/docs all` 로 매뉴얼 전체를 맞추라고 안내합니다. 상태는 바꾸지 않습니다.

## 1.71.0 (2026-12-17)
- 기능: `/ak:docs dev`(Codex `$ak:docs dev`)의 기본 형식을 강화했습니다. 프로젝트별 설정 없이 웹 앱의 화면과 팝업마다 부르는 API, 고칠 코드, 고친 뒤 확인할 것을 찾을 수 있습니다.
  - 첫 페이지: 분석 날짜, 기준 커밋, 프로젝트 개요, 처음 읽는 순서, 작업별 목차. 나머지 문서는 프로젝트에 해당하는 것만 쓰고, 기존 문서의 경로·목차·운영 메모는 그대로 둡니다.
  - 화면: 화면명·URL, `앱 API | 백엔드 API | 동작과 호출 조건 | 호출 코드` 표, 관리 흐름(조작 → 고칠 코드 → 기대 결과), 수정 후 확인.
  - 팝업: 앱 팝업·중첩 팝업·변경을 승인하는 브라우저 확인창마다 제목을 두고 `API 목록`·`관리 흐름`·`수정 후 확인` 을 둡니다. API 를 부르지 않으면 그렇다고 적습니다.
  - API 레퍼런스: 화면과 따로 서버 라우트·외부 연결을 모두 조사합니다. 부르는 곳을 못 찾으면 `사용처 확인 필요` 로 표시합니다.
  - 화면이 없는 프로젝트는 화면·팝업 절 없이 기능·명령 중심으로 씁니다.
  - 검증: 작성 지침(`reference/maintenance.md`)의 **완료 점검표**를 문서 담당자와 지휘자가 같이 씁니다. 직접 작성·위임·서브에이전트 대체 모두 같습니다. 지휘자는 링크·앵커·줄 번호, 코드의 화면·팝업·확인창 목록, API 표와 호출 코드, 서버 라우트 누락을 대조합니다.

## 1.70.0 (2026-12-17)
- 기능: 조사해 보니 근거를 들어 바꿀 것이 없을 때 끝내는 출구를 만들었습니다. 지금까지는 `/spec` 이 "변경 필요 없음" 으로 결론 내려도 승인(`/ak:approve`)을 요청했고, 그만두면 스펙·설계 초안이 커밋 안 된 채 남았습니다.
  - `/spec`·`/bugfix`: 승인 대신 결론과 근거(코드 위치·확인 결과)를 보여 주고 고르게 합니다 — **아무것도 남기지 않기**(초안과 `PRODUCT.md` 변경을 모두 되돌림) 또는 **스펙만 보관하기**(새 스펙은 `status: no-change` 와 결론·근거를 커밋, 기존 스펙은 상태를 두고 `changes.md` 에 `변경 안 함` 기록, 설계 문서는 되돌림). 절차는 `reference/no-change.md`.
  - `/design-change`: 바꾸지 않기로 하면 그 CHG 결정을 `변경 안 함` 으로 채워 `changes.md` 만 커밋합니다 (빈 결정이 남아 계속 승인 대기로 보이던 문제).
  - `/quick`: 바꿀 것이 없으면 만든 `quick/` 브랜치를 지우고 끝냅니다.
  - `no-change` 는 끝난 기능으로 다룹니다: `ak resume`·`ak plan`·대시보드·자동 작업 대기열에서 빠지고, 이 기능에 기대는 `depends_on` 을 막지 않습니다. 다시 고치려면 `/spec <id>` 로 `draft` 부터 시작합니다.
  - [프로젝트] `.githooks/pre-commit`: `draft` 일 때만 `no-change` 로 닫을 수 있고, `no-change` 에서 스펙 승인 없이 `tests-draft` 로 넘어가는 커밋을 거부합니다.
  - [프로젝트] `specs/_template/spec.md`·`bug.md`: 상태 설명 주석에 `draft → no-change` 를 더했습니다.

## 1.69.15 (2026-12-17)
- 고침: `ak codex`·`ak agy`·`ak copilot` 등으로 열 때 팀 추천 메뉴가 거의 매번 다시 떴습니다. 최근 1시간 사용량·인증 기록과 배정까지 통째로 비교해서, 값이 조금만 흔들려도 "달라졌다" 로 봤기 때문입니다.
  - 한 번 고르면(적용·직접 설정·유지) 다음 경우에만 다시 묻습니다: 엔진 설치·삭제·사용 중지가 바뀜, 역할에 배정된 엔진의 5시간·주간 한도(Copilot 은 월간)가 `USAGE_WARN_PERCENT`(기본 90%) 이상.
  - 한도로 물은 뒤에는 그 한도 창이 초기화될 때까지 다시 묻지 않습니다.
  - 배정된 엔진에 최근 인증 실패가 있으면 메뉴 대신 로그인 방법을 한 줄로 알려 줍니다.
  - `직접 설정` 에 들어갔다가 취소해도 유지로 기록해 다음에 또 묻지 않습니다. 이전 기록은 설치 여부만 이어받아 업그레이드 뒤 한 번 더 묻지 않습니다.

## 1.69.14 (2026-12-17)
- 고침: Windows 에서 터미널 창이 주기적으로 잠깐 떴다 닫혔습니다. `agy` 는 실행될 때마다 자체 업데이트 점검기를 띄우는데, 이 점검기가 창을 숨기지 않고 `agy --version` 을 실행하기 때문입니다. 상태줄이 몇 분마다 백그라운드에서 `agy usage` 로 사용량을 받을 때 이 창이 떴습니다.
  - 키트가 화면 없이 `agy` 를 부르는 곳(사용량 조회, 위임 실행, `/ak:team` 의 모델 목록)은 `AGY_CLI_DISABLE_AUTO_UPDATE=true` 로 업데이트 점검을 끕니다.
  - 직접 여는 `ak agy` 지휘자 세션은 그대로라서 `agy` 업데이트는 평소처럼 받습니다.
- 개발: 자체 시험이 설치된 진짜 `agy` 를 실행해 창을 띄우던 문제를 고쳤습니다 (진짜 `agy` 폴더를 PATH 에서 뺌). 위 세 곳이 업데이트 점검을 끄는지 확인하는 항목을 더했습니다.

## 1.69.13 (2026-12-17)
- 고침: 여러 절을 가진 스킬이 첫 인자 낱말(`end`·`mcp`·`runs` 등)로만 절을 골라, 스킬 설명의 예시 말로 불리면(인자 없음) 엉뚱한 절로 갔습니다. 특히 `/ak:autopilot` 은 "돌아왔어" 로 불리면 복귀 대신 8시간 자리 비움을 새로 시작할 수 있었습니다.
  - `/ak:autopilot`·`/ak:resume`·`/ak:docs`·`/ak:doctor`·`/ak:status`·`/ak:workflow` 가 말의 뜻으로도 절을 고릅니다 ("돌아왔어" → 복귀, "복구 지점 저장해" → 복구 지점, "개발자 문서 만들어" → dev, "MCP 연결" → mcp, "리뷰 로그 보여 줘" → runs, "설정 추천해 줘" → recommend).
  - `/ak:autopilot` 은 예약 실행이 아니고 기간도, 자리를 비운다는 말도 없으면 시작하지 않고 먼저 묻습니다.
- 개발: 스킬 검사가 인자 낱말로만 절을 고르는 줄(말로 불릴 때의 기준 없음)을 찾아 실패시킵니다.

## 1.69.12 (2026-12-17)
- 고침: `/ak:simplify` 를 `/ak:review` 로 합칠 때(1.69.0) 설명 속 예시 말이 "정리해 줘" 하나만 남아, 요약·목록 정리를 부탁해도 코드를 고치는 정리 단계가 불릴 수 있었고 "리팩터링해 줘"·"코드 검토" 로는 스킬이 불리지 않았습니다. 예시 말을 "리뷰해 줘", "코드 검토", "다시 리뷰", "다른 AI 한테 봐 달라고 해", "리팩터링해 줘" 로 바꾸고, 인자 없이 리팩터링·코드 정리를 요청받으면 정리 절을 따르게 했습니다.

## 1.69.11 (2026-12-16)
- 지침 정리 (동작은 같음). `ak agy`·`ak copilot` 세션에 늘 실리는 `CONDUCTOR-agy.md`·`CONDUCTOR-copilot.md` 의 "자주 쓰는 키트 CLI" 목록(`ak plan`·`ak resume`·`ak stats`·`ak doctor --fix` 예시)을 뺐습니다 (세션마다 약 420자). 같은 내용은 `/ak:status plan`·`/ak:resume`·`/ak:quota stats`·`/ak:doctor` 와 `WORKFLOW.md` 에 있습니다. agy 의 상태줄 켜기·끄기(`ak statusline off agy`) 한 줄은 남겼습니다.

## 1.69.10 (2026-12-16)
- 고침: 정리 담당(simplifier)에게 "막히면 멈추고 `BLOCKED: <이유>` 로 보고" 약속이 없어, 정리 전부터 테스트가 실패하거나 테스트를 돌릴 수 없을 때 어떻게 할지 정해져 있지 않았습니다. 역할 지침·Claude 서브에이전트에 이 약속을 넣고(커밋하지 않은 변경은 되돌림), `/ak:review simplify` 는 `BLOCKED` 결과를 받으면 검증 없이 정리 커밋을 되돌리고 기능을 정리 전 상태로 이어 갑니다.

## 1.69.9 (2026-12-16)
- 지침 정리 (동작은 같음). `ak codex`·`ak agy`·`ak copilot` 세션에 `WORKFLOW.md` 와 함께 실리는 `CONDUCTOR-*.md` 에서 같은 세션에 이미 있는 줄을 뺐습니다 (세션마다 약 200~330자): `ak version`·`ak update --check` 안내, `/ak:docs dev` 설명, "진행 설정은 `/ak:workflow`…", `ak doctor --prerequisites` (`/ak:doctor` 에 있음). "대화 모드(지휘자)" 표현도 "지휘자" 로 맞췄습니다.

## 1.69.8 (2026-12-16)
- 지침 정리 (동작은 같음). `WORKFLOW.md` "진행 방식" 절의 문장을 다듬었습니다 (약 60자). 규칙은 모두 그대로이고, `ak:workflow` 로 설정을 본다는 안내 한 문장만 뺐습니다 (`/ak:workflow` 스킬 설명에 있음).

## 1.69.7 (2026-12-16)
- [프로젝트] `AGENTS.md` 4번째 줄(키트 규칙이 실리는 세션 안내)에 빠져 있던 `ak copilot` 을 넣었습니다. 키트가 쓴 줄을 그대로 둔 프로젝트는 `/ak:upgrade-project` 가 이 줄만 새 문구로 바꿉니다 (사용자가 고친 줄이나 더한 내용은 건드리지 않음).

## 1.69.6 (2026-12-16)
- 고침: 작업자 약속(역할 밖 일 하지 않기, 사용자에게 묻지 않기, 막히면 `BLOCKED: <이유>` 로 보고)이 `WORKFLOW.md` 의 "역할 모드" 줄에만 있었는데, 이 파일은 지휘자 세션에만 실려 외부 작업자(Codex·agy·Copilot·`claude -p`)에게는 닿지 않았습니다. 이 약속을 `delegate.sh` 가 만드는 작업자 프롬프트 머리말로 옮겨 모든 외부 작업자가 받게 했고, `WORKFLOW.md` 에서는 그 줄을 지웠습니다.
  - 지휘자 쪽: 결과에 `BLOCKED:` 가 있으면 받아들이지 않고 사용자에게 전해 정합니다 (자리 비움 중이면 질문으로 남기고 그 기능만 멈춤). `DELEGATE.md` 에 적었습니다.

## 1.69.5 (2026-12-16)
- 지침 정리 (동작은 같음). `WORKFLOW.md` 머리말의 상태줄·설치 점검 문장을 "`/ak:doctor` 가 맡는다" 한 줄로, "품질 바닥과 기준" 절은 규칙만 남기고 검사 스크립트 위치·종료코드 설명을 뺐습니다 (각 스킬의 검증 단계에 있음). 약 400자 줄었습니다. 기준을 낮추지 않는다는 규칙과 기준·예외는 사용자만 바꾼다는 규칙은 그대로입니다.

## 1.69.4 (2026-12-16)
- 지침 정리 (동작은 같음). `WORKFLOW.md` 의 "기술 스택"·"의도 확인" 절을 줄였습니다 (약 400자). 스택 후보 비교 방법은 `/ak:new-project`, 스펙 되읽기 검사·승인 조건과 승인 뒤 새 세션 권유는 `/ak:spec`·`/ak:approve` 에 있습니다. 언제 인터뷰를 하고 하지 않는지, 스택을 정할 때 사용자가 고른다는 규칙은 그대로입니다.

## 1.69.3 (2026-12-16)
- 지침 정리 (동작은 같음). `ak` 세션마다 늘 실리는 `WORKFLOW.md` 에서 스킬·참고 파일에 이미 있는 내용을 덜어 약 1,500자(14%) 줄였습니다.
  - 뺀 것: 끝의 스킬 안내 문단(상황별 스킬 지도에 있음), "웹 화면 검증"(`reference/frontend.md`·각 스킬), "평가와 출시 준비"(finish·push·merge), "구현과 전문 지침"(implement·workflow·design), 설계 문서 작성법(design).
  - 다른 곳에 없던 규칙은 남겼습니다: 구현·수정은 implement 2단계를 거친다는 것과 직접 구현도 기능 worktree 에서만 한다는 것, 실제 `ak eval` 평가는 사용자가 요청할 때만, UI 없는 프로젝트의 인터페이스 설계.

## 1.69.2 (2026-12-16)
- 스킬 지침 정리 (동작은 같음). `/ak:status runs` 의 실행 기록 보기 절차를 `reference/runs.md` 로 옮겨, 현황·다음 할 일을 볼 때마다 실리던 분량을 줄였습니다 (`/ak:status` 본문 약 850자 감소).

## 1.69.1 (2026-12-16)
- 고침: `/ak:resume` 이 사용자만 부를 수 있는 `/ak:new-project`·`/ak:finish` 의 본문 절차를 따르라고 했는데, 에이전트는 그 본문을 불러올 수 없어 절차를 추측해야 했습니다. 두 절차를 참고 파일로 옮겨 양쪽이 함께 읽습니다.
  - 멈춘 초기 설정 이어 하기 → `reference/setup-resume.md`. `/ak:resume` 은 된 것·남은 단계를 보여 주고, 이어 하려면 `/ak:new-project`(기존 프로젝트면 `/ak:adopt`)를 직접 입력하라고 안내합니다 (사용자 전용 명령이라 대신 진행하지 않음).
  - 끝난 기능의 worktree·브랜치 정리 → `reference/worktree-cleanup.md` (`/ak:finish` 와 `/ak:resume` 이 함께 씀).
  - `/ak:adopt` 의 권한 설정도 `/ak:new-project` 를 가리키지 않고 스스로 다 적었습니다.
- 개발: 스킬 검사가 사용자 전용 스킬의 "N단계·N절" 을 다른 스킬이 가리키면 실패합니다.

## 1.69.0 (2026-12-16)
- `/ak:simplify` 를 `/ak:review simplify <id>` 로 합쳤습니다 (스킬 29개 → 28개). 하는 일은 같습니다: 리뷰를 통과한 구현을 동작·테스트는 그대로 두고 정리하고, 검증을 다시 통과하지 못하면 되돌립니다. Codex 지휘자는 `$ak:review simplify <id>`. "정리해 줘" 라고 말해도 됩니다.
  - 리뷰 직후 자동 정리 설정(`simplify`: `ask`·`auto`·`off`)과 정리 담당 역할(`SIMPLIFIER`)은 그대로입니다.
  - Claude Code 에 기본으로 있는 `/simplify` 와 이름이 겹치던 것도 없어집니다.
- 정리 절차는 `reference/simplify.md` 로 옮겨, `/ak:review` 를 부를 때 실리는 분량은 거의 늘지 않습니다.

## 1.68.0 (2026-12-16)
- `/ak:endpilot` 을 `/ak:autopilot end` 로 합쳤습니다 (스킬 30개 → 29개). 하는 일은 같습니다: 돌아와서 `/ak:autopilot end` (진행 중이면 멈추고 보고서 요약), 멈추지 않고 요약만 `/ak:autopilot end keep`. Codex 지휘자는 `$ak:autopilot end`. "돌아왔어" 라고 말해도 됩니다.
- 복귀 절차는 `reference/autopilot-end.md` 로 옮겨, 자리 비움 실행 때 `/ak:autopilot` 을 부를 때 실리는 분량은 거의 늘지 않습니다.
- [프로젝트] `.agents/project.conf` 의 `SERVICES_DOWN` 설명 주석에서 `/endpilot` 을 `/autopilot end` 로 바꿨습니다 (주석만, 설정값은 그대로).

## 1.67.0 (2026-12-16)
- `/ak:mcp-setup` 을 `/ak:doctor mcp` 로 합쳤습니다 (스킬 31개 → 30개). 하는 일은 같습니다: `/ak:doctor mcp` (연결 상태), `/ak:doctor mcp context7`, `/ak:doctor mcp project db`, `/ak:doctor mcp remove <이름>`. Codex 지휘자는 `$ak:doctor mcp`. 터미널 명령 `mcp.sh` 는 그대로입니다.
- 절차는 `reference/mcp.md` 로 옮겨 `/ak:doctor` 를 부를 때 늘 실리는 분량은 거의 늘지 않습니다. 연결·해제는 사용자가 있는 대화에서만 한다는 규칙은 `/ak:doctor` 에 그대로 있습니다.

## 1.66.4 (2026-12-16)
- 스킬 지침 정리 (동작은 같음). 경우에 따라서만 쓰는 긴 설명을 참고 파일로 옮겨, 스킬을 부를 때 실리는 분량을 줄였습니다.
  - `/ak:team` 의 "알릴 것" 중 경우별 설명(Copilot 으로 바꿨을 때, 엔진 끄기·켜기, Claude 만 남았을 때, 단독 구성, 지휘자별 배정) → `reference/team-notes.md`. 늘 알리는 짧은 항목은 스킬에 남겼습니다.
  - `/ak:autopilot schedule` 의 운영체제별 예약 명령(Windows 작업 스케줄러, macOS·Linux) → `reference/autopilot-schedule.md`. 등록 전 점검과 "요청했을 때만 등록" 규칙은 스킬에 그대로 있습니다.

## 1.66.3 (2026-12-16)
- 스킬 지침 정리 (동작은 같음). `/ak:implement`·`/ak:design`·`/ak:workflow`·`/ak:review` 에서 문장 속에 그냥 섞여 있던 `ak workflow …`·`ak pack …`·`ak recommend …` 명령을 코드 표기로 바꾸고, 붙어 있던 문장을 항목별로 나눴습니다.
- `/ak:workflow` 와 `/ak:design` 에 똑같이 있던 설계 독립 반론(`challenge`) 설명은 실제로 쓰는 `/ak:design` 에만 두고, `/ak:workflow` 에는 설정값의 뜻만 남겼습니다.

## 1.66.2 (2026-12-16)
- 스킬 지침 정리 (동작은 같음). `/ak:spec`·`/ak:bugfix`·`/ak:quick`·`/ak:design-change`·`/ak:resume`·`/ak:autopilot` 마다 길게 반복되던 원격 동기화 설명을 `ak github sync` (`GITHUB.md`) 한 줄로 줄였습니다. 연동이 꺼졌을 때·결과별 처리·자리 비움 중 처리는 `GITHUB.md` 한 곳에 있습니다. 스킬마다 다른 부분(버그가 이미 고쳐졌을 수 있음, 설계 확인에서 넘어오면 건너뜀)은 남겼습니다.

## 1.66.1 (2026-12-16)
- 스킬 지침 정리 (동작은 같음). 자주 쓰지 않는 긴 절차를 참고 파일로 옮겨, 그 스킬을 부를 때 실리는 분량을 줄였습니다.
  - `/ak:docs dev` 절차 → `reference/docs-dev.md` (`/ak:docs` 본문 약 2,400자 줄어듦). 문서 작성자에게 넘기는 지침 `reference/maintenance.md` 와는 따로 둡니다.
  - agy 권한 확인·추가 절차 → `reference/agy-perms.md`. `/ak:new-project`·`/ak:adopt`·`/ak:team`·`/ak:doctor` 에 따로 적혀 있던 것을 한 곳으로 모았습니다.
- 개발: 스킬 검사(`tests/skills.js`)가 스킬이 가리키는 `reference/*.md` 의 명령·옵션·경로도 확인합니다.

## 1.66.0 (2026-12-16)
- `/ak:runs` 를 `/ak:status runs` 로 합쳤습니다 (스킬 32개 → 31개). 하는 일은 같습니다: `/ak:status runs` (최근 실행 목록), `/ak:status runs 002-list 구현`, `… open`, `… prev 1`, `/ak:status runs sub` (Claude 서브에이전트). Codex 지휘자는 `$ak:status runs`. 터미널 명령 `runs.sh` 는 그대로입니다.
- `/ak:status` 의 "상황별 스킬 지도" 에 빠져 있던 스킬을 모두 넣었습니다: interview·design·design-change·docs all/dev·shots·github·retro·resume checkpoint·constraints·mcp-setup·upgrade-project. "무슨 스킬 써야 돼?" 라고 물으면 모든 스킬 중에서 골라 줍니다.

## 1.65.1 (2026-12-16)
- 스킬 지침 정리 (동작은 같음). 스킬 끝에 따로 붙어 있던 문단을 알맞은 절 안으로 옮겼습니다 (autopilot·resume·quota·team·retro).
- 여러 스킬에 똑같이 복사돼 있던 문장을 한 곳으로 모았습니다.
  - 설정 추천(`ak recommend`) 확인·적용 절차: `/ak:workflow`·`/ak:finish`·`/ak:retro` 세 곳에 있던 것을 `reference/recommend.md` 하나로 모으고, 각 스킬은 그 파일을 가리킵니다.
  - "구현·수정은 implement 2~3단계 주체·검증, 직접 구현도 테스트·리뷰와 분리, 재시도 한도 유지": bugfix·review·resume 세 곳에 있던 것을 `WORKFLOW.md` 한 줄로 모았습니다.

## 1.65.0 (2026-12-16)
- `/ak:push` 가 GitHub CLI(`gh`) 없이도 됩니다. `gh` 가 없거나 로그인돼 있지 않으면 브랜치만 올리고, GitHub 웹에서 PR 을 만들 주소(제목 채움)와 본문을 알려 줍니다. 다음 `/ak:push` 는 같은 브랜치에 더해집니다.
- `gh` 가 없으면 CI 결과 확인과 머지는 GitHub 웹에서 합니다. `/ak:merge` 는 웹에서 머지하라고 안내하고 승인 기록은 쓰지 않습니다. 웹에서 머지한 뒤 동기화(`ak github sync`)가 로컬 main 을 맞추고 기록을 정리합니다.
- `gh` 를 설치하고 `gh auth login` 하면 예전처럼 키트가 PR 만들기·CI 확인·머지를 합니다. `ak github status` 의 `gh:` 줄에서 어느 쪽인지 볼 수 있습니다.

## 1.64.0 (2026-12-16)
- 작업이 중간에 끊겨도 이어 하기 쉬워졌습니다. 예전에는 기능(스펙) 단계만 찾았는데, 이제 `ak resume`·`ak state`·`/ak:resume` 이 기능 밖에서 끊긴 작업도 찾아 다시 입력할 명령을 알려 줍니다.
  - 개발자 매뉴얼(`/ak:docs dev`)·매뉴얼 전체 점검(`/ak:docs all`)·그림 찍기(`/ak:shots`)의 남은 브랜치와 문서, 남은 `quick/…` 브랜치
  - main 의 커밋 안 된 변경(설계 문서·프로젝트 도입 등)과 작업 기록의 마지막 줄
  - 작업 기록에 `시작` 만 있고 `완료` 가 없는 단계 (`/ak:upgrade-project`, `/ak:new-project`, `/ak:design init·all`, `/ak:adopt`, `/ak:docs`, `/ak:shots`)
  - 끝나지 않은 채 멈춘 위임 (GitHub 정리 `.agents/runs/github/` 포함 — `ak state` 의 실행 목록에도 나옵니다)
- `/ak:docs dev`·`/ak:docs all`·`/ak:shots` 를 다시 입력하면 남은 브랜치와 써 둔 문서·그림을 지우지 않고 이어 씁니다. 다시 맡기기 전에 한 번 묻고, 결과가 이미 있으면 검증부터 합니다.
- 스펙이 없는 프로젝트에서도 `ak resume --engine codex` 로 이어 하는 세션을 열 수 있습니다.

## 1.63.0 (2026-12-16)
- 토큰을 덜 쓰게 했습니다.
  - 스킬 설명을 짧게 다듬었습니다. `ak` 세션마다 실리는 스킬 설명이 약 12KB 에서 8KB 아래로 줄었습니다. 부르는 말(예: "다음 뭐 해?")은 그대로입니다.
  - 읽고 요약만 하는 역할(스펙 되읽기 `spec-reader`, GitHub 정리 `github`)은 따로 정하지 않았으면 가볍게 돌립니다. Codex·Copilot 은 추론 강도 `low`, Claude 는 `sonnet` 입니다.
  - 예전처럼 돌리려면 `~/.agent-kit/agents.conf` 에 `CODEX_EFFORT_SPEC_READER="medium"`, `COPILOT_EFFORT_GITHUB=""`, `CLAUDE_MODEL_SPEC_READER="opus"` 처럼 적으세요 (`/team` 으로 모델을 바꿔도 됩니다).

## 1.62.0 (2026-12-16)
- `ak update` 가 GitHub CLI(`gh`) 없이도 됩니다. 공개 주소(`api.github.com`·`github.com`)에서 바로 받고, 체크섬 검증·요구사항 점검·실패 시 복구는 예전과 같습니다.
  - 회사 프록시나 요청 한도로 공개 주소가 막히면, `gh` 가 설치·로그인돼 있을 때 `gh` 로 대신 받습니다. 둘 다 안 되면 두 이유를 함께 알려 줍니다.
  - 설치 전 점검에서 `ak update`·`ak update --check` 가 `gh` 를 더 이상 필수로 보지 않습니다.
  - 1.61.x 이하에 설치된 업데이트 프로그램은 아직 `gh` 로만 받습니다. 1.62.0 으로 올리는 이번 한 번은 `gh` 로그인 후 `ak update` 를 하거나, 릴리스 ZIP 으로 재설치하세요.

## 1.61.2 (2026-12-16)
- 저장소를 공개하면서 MIT 라이선스(`LICENSE`)를 붙였습니다. 배포 zip 에도 들어갑니다.
- `ak update` 가 저장소에 닿지 못할 때 "비공개 저장소 읽기 권한" 대신 "저장소 접근과 네트워크 연결을 확인하세요" 라고 안내합니다. 업데이트에는 여전히 `gh` 로그인이 필요합니다.

## 1.61.1 (2026-12-16)
- 자체 시험만 고쳤습니다 (키트 동작은 같음). 리눅스에서 가짜 `agy` 가 사용량 확인 호출 때 저장소 폴더에 시험 파일을 만들어 릴리스 패키지 검사가 실패하던 문제입니다.

## 1.61.0 (2026-12-16)
- `/ak:docs dev` 개발자 유지보수 매뉴얼이 화면이 있는 앱에서 더 자세해졌습니다.
  - 화면마다 실제 메뉴명과 URL, 부르는 API 표(`앱 API | 백엔드 API | 화면 동작과 호출 조건 | 호출 코드`), 조작 → 상태 → 요청 → 화면 갱신 흐름, 팝업별 수정 후 확인 항목을 씁니다. 정의만 있고 이 화면에서 안 불리는 API 는 따로 적습니다.
  - 메뉴명이 서버에서 내려와 저장소로 확정할 수 없으면 추측하지 않고 메뉴 캡처나 URL·메뉴명 목록을 요청합니다.
  - 공통 레이아웃·인증·오류 처리는 한곳에 쓰고 화면에서 링크합니다. README 에 할 일별 목차가 생깁니다.
  - 결과 보고는 실행한 검증·소스로 대조한 내용·실제 환경에서 확인할 내용을 나눠 적고, 실행하지 않은 브라우저 회귀·배포를 완료라 쓰지 않습니다.

## 1.60.0 (2026-12-16)
- 스킬을 쓰기 쉽게 정리했습니다 (39개 → 32개).
  - 겹치던 스킬 7개를 합쳤습니다. 터미널 명령(`ak dashboard`·`ak plan`·`ak budget`·`ak stats`·`ak recommend`·`ak pack`·`ak checkpoint`)은 그대로입니다.

    | 예전 스킬 | 이제 |
    |---|---|
    | `/ak:dashboard` | `/ak:status` (계속 보기는 `/ak:status watch`) |
    | `/ak:plan` | `/ak:status plan` |
    | `/ak:budget` | `/ak:quota budget` |
    | `/ak:stats` | `/ak:quota stats` |
    | `/ak:recommend` | `/ak:workflow recommend` |
    | `/ak:pack` | `/ak:workflow pack` |
    | `/ak:checkpoint` | `/ak:resume checkpoint` |

    Codex 에서는 `/ak:` 대신 `$ak:` 입니다.
  - 스킬이 일을 마칠 때 `다음: …` 줄로 바로 칠 명령을 알려 줍니다. "다음 뭐 해?", "무슨 스킬 써야 돼?" 라고 하면 `/ak:status` 가 상황에 맞는 명령을 골라 줍니다 (README 에도 상황별 스킬 지도 추가).
  - 모든 스킬 설명 앞쪽에 사용자가 할 법한 말("버그 고쳐 줘", "사용량 보여 줘", "리뷰해 줘" 등)을 넣어 명령 이름 없이 말해도 맞는 스킬이 잘 불리게 했습니다.

## 1.59.6 (2026-12-16)
- `/ak:team` 에서 역할을 고를 때 선택지 수 제한 때문에 GitHub 역할이 빠져 엔진을 바꿀 수 없던 문제를 고쳤습니다. 이제 역할 묶음(작성·검토·문서·GitHub) → 역할 순서로 두 번에 나눠 고릅니다.

## 1.59.5 (2026-12-15)
- 역할 배정 명령(`/ak:team`, `team.sh`)이 빨라졌습니다. Windows Git Bash 에서 작은 프로세스를 수백 번 띄우던 부분을 bash 내장 기능으로 바꿔, 프리셋 적용이 약 8초에서 1초로, 배정 조회가 0.75초에서 0.3초로 줄었습니다. 위임(`delegate.sh`)의 대체 엔진 고르기도 함께 빨라집니다. 동작과 출력은 그대로입니다.
- `github.sh` 가 시작할 때 git 을 세 번 부르던 것을 한 번으로 줄였습니다.
- 자체 시험이 묶음을 동시에 실행합니다(`-j N`, 기본 CPU 수). 전체 시험이 이 PC 에서 약 5분으로 줄었습니다.

## 1.59.4 (2026-12-15)
- 스킬 본문을 실제 스크립트와 대조해 어긋난 안내를 고쳤습니다.
  - `/docs`·`/endpilot`·`/implement`: 머지는 사용자가 `/finish <id>` 를 직접 입력하도록 안내합니다 ("네" 답만으로 지휘자가 머지 절차를 대신 진행하지 않음).
  - `/retro`: `/finish` 안에서 실행될 때 진행 방식 추천(`ak recommend`)을 건너뛰어 두 번 돌지 않게 했습니다.
  - `/interview`: `## 의도` 형식을 스펙 템플릿과 맞춰 `확인 방식`·`되읽기 검사` 줄을 지우지 않게 했습니다 (승인 커밋 훅이 이 줄을 확인).
  - `/team`: Copilot 지휘(`agents.copilot.conf`, `copilot-conductor` 프리셋, `team conductor copilot`)를 안내합니다.
  - `/push`·`/merge`: 종료코드 3(연동 꺼짐, 원격 main·기능 브랜치 없음)을 표에 넣었습니다. `/autopilot` 의 사용량 대기와 `/doctor` 의 상태줄 확인에 Copilot 을 더했습니다.
- 자체 시험에 스킬 검사(`tests/skills.js`)를 더했습니다: 스킬이 부르는 `ak` 도구·하위 명령·옵션, `~/.agent-kit/` 경로, 다른 스킬 참조, frontmatter 규칙, Codex 따옴표 규칙, 사용자 전용 스킬 목록을 실제 키트와 대조합니다.

## 1.59.3 (2026-12-15)
- 저장소 루트의 `claude/` 폴더를 4엔진 공통 스킬(`skills/`)과 Claude 전용 서브에이전트(`engines/claude/agents/`)로 분리했습니다. 배포 패키지와 설치·업데이트 스크립트는 구버전 호환 경로까지 함께 지원합니다.

## 1.59.2 (2026-12-15)
- `delegate.sh`, `github.sh`, `conductor-setup.js`를 책임별 내부 모듈로 분리하고 중복 로직을 정리했습니다. 기존 명령 사용법과 승인 잠금·안전장치는 그대로 유지됩니다.
- `herdr-check.sh`, `runs.sh`, `usage.sh`가 `delegate.sh` 본문을 잘라 쓰던 방식을 공통 모듈(`delegate-herdr.sh`) 직접 로드로 바꿨습니다.

## 1.59.1 (2026-12-15)
- 진행 설정과 전문 팩이 같은 방식으로 프로젝트 설정을 저장합니다. 다른 항목과 줄바꿈은 보존하고 마지막 설정을 지우면 빈 줄을 남기지 않습니다.
- `ak --help`, `ak workflow --help`, `ak pack --help`에 지원 명령과 인자를 보완했습니다. 설치와 명령 예시를 별도 문서로 나누고 공통 작업 규칙을 한곳에 모았습니다.

## 1.59.0 (2026-12-14)
- 회고에서 ak recommend로 근거를 확인한다. 무인 실행은 --unattended로 기록하고 사용자 승인 전에는 설정을 유지한다.

## 1.58.0 (2026-12-14)
- ak pack status로 활성 팩을 확인하고 관련 작업에만 ak pack guide documents conductor처럼 해당 역할 지침을 읽어 전달한다. 도구가 없으면 필요성과 미검증 범위를 알리고 임의 설치하지 않는다.

## 1.57.0 (2026-12-14)
- 설계 검토 실행 시 challenge 설정에 따라 design 스킬의 독립 반론 절차를 적용한다.

## 1.56.0 (2026-12-14)
- [프로젝트] 구현 계획에 독립 실행 조건을 추가했다. 병렬 위임과 통합은 incremental.md를 따른다.

## 1.55.0 (2026-12-14)
- 단독 구성의 직접 구현은 implement 2단계에서 주체와 승인·테스트 잠금을 확인한다.

## 1.54.0 (2026-12-14)
- `ak eval`에서 고정 시나리오로 스킬과 진행 프리셋을 비교합니다. 실제 모델 호출은 명시적인 실행 요청에만 수행합니다.
- `ak stats`와 회고에 리뷰 분류와 평균 수정 회차를 추가했습니다. 배포 대상은 출시 조건·사용자 영향·복구·출시 후 확인을 점검합니다.

## 1.53.0 (2026-12-14)
- `ak workflow browser-test auto|on|off`와 `ak browser-test`로 웹 화면의 사용자 흐름·화면 상태·브라우저 오류·네트워크 실패를 확인합니다. 시연 환경이 없으면 미검증 사유를 표시합니다.
- 기존 디자인 시스템을 우선하고 반응형 화면·상태·키보드 조작을 점검합니다. 성능은 전후 측정값으로, 접근성은 자동·수동 결과를 구분해 보고합니다.
- [프로젝트] project.conf에 시연 환경 확인 설정을 추가하고 shots.yml에 기능 확인 예시를 넣었습니다. 기존 캡처와 필수 E2E 검사는 그대로 유지합니다.

## 1.52.0 (2026-12-14)
- 중요한 결정의 대안·반례와 API 계약, 기존 데이터 이관·복구, 설치 버전 근거, 운영 진단을 해당 작업에서만 점검합니다. `ak design-check`로 선택한 항목의 양식과 누락을 확인합니다.
- 스펙과 문서의 사용 조건을 독자 질문으로 확인합니다. 독립 설계 검토를 생략해도 지휘자가 직접 점검합니다.
- [프로젝트] 스펙 양식에 선택 항목 작성법, ADR 양식에 대안 비교·가정·복구 기준을 추가했습니다. 기존 기능은 그대로 사용할 수 있습니다.

## 1.51.0 (2026-12-14)
- 설계 승인에 구현 순서와 검증 방법을 포함합니다. 역할에 필요한 경로와 기준 커밋만 인계하고 변경되면 다시 확인합니다.
- `ak steps`, 계획·재개·자동 대기열에서 작업 커밋과 남은 순서를 확인하고 기준 충돌을 보류합니다. 위임 통계를 키트 버전별로 비교합니다.
- 버그·구현 실패·리뷰 수정에 재현과 원인 검증 절차를 적용합니다.
- [프로젝트] 스펙 양식에 단일 작업 계획란을 추가하고 여러 작업용 implementation-plan.md 양식을 제공합니다.

## 1.50.0 (2026-12-14)
- `ak workflow`와 `ak:workflow`로 검토·정리·문서·PR 초안 작성 방식을 프로젝트별 또는 한 작업에 지정합니다. 계획·재개·자동 진행에서 리뷰 생략을 구분합니다.
- 리뷰 지적의 영향과 확신을 나눠 기록하고 위임 기록과 저널 등의 민감정보를 가립니다.
- [프로젝트] 스펙과 승인 훅에 review-skipped를 추가해 승인 전이나 리뷰 진행 중에는 생략을 막고 버그 양식에 실제 결과·근거·수정 검증을 추가했습니다.

## 1.49.1 (2026-12-14)
- [프로젝트] Git이 Linux에서도 승인과 푸시 검사를 실행하도록 프로젝트 템플릿의 pre-commit, post-commit, pre-push 훅에 실행 권한을 기록했습니다. 훅의 검사 규칙은 그대로입니다.

## 1.49.0 (2026-12-14)
- 설치·재설치와 업데이트 전에 실행 환경을 점검합니다. Windows에서는 누락된 프로그램을 선택해 설치할 수 있습니다. `ak doctor --prerequisites --json`으로 설정 변경 없이 확인하세요.
- 업데이트할 ZIP의 요구사항을 파일 교체 전에 확인합니다. 1.48.0에서 올라올 때는 기존 업데이트 방식이 적용됩니다.

## 1.48.0 (2026-12-14)
- `ak version`, `ak update --check`, `ak update`, `ak update --rollback` 으로 설치 버전과 GitHub 정식 릴리스를 확인하고 업데이트하거나 직전 파일로 복구할 수 있다. 1.47.0 이하에서는 이번 ZIP을 풀어 설치 스크립트를 한 번 실행한다.
- 버전 태그를 푸시하면 자체 시험과 패키지 검사를 거쳐 설치용 ZIP, SHA-256 체크섬, 변경 이력을 포함한 GitHub 릴리스 초안을 만든다.

## 1.47.0 (2026-12-14)
- 대화형 시작과 `ak team auto` 에서 설치된 엔진, 사용 중지 설정, 최근 인증 오류와 사용량을 기준으로 역할을 추천한다. 선택해야 적용하며 기존 설정은 백업한다. Antigravity·Copilot 단독 구성도 지원한다.
- Claude Code가 없는 환경에서는 위임 실패 시 Claude를 대체 후보로 제시하지 않는다.

## 1.46.0 (2026-12-14)
- `/ak:docs dev` (Codex `$ak:docs dev`) 로 프로젝트의 개발·운영 인수인계 매뉴얼을 요청할 때만 생성·갱신한다. 문서 담당자의 수정 범위는 이 모드에서 `docs/maintenance/` 로 제한한다.

## 1.45.4 (2026-12-13)

- 재설치 때 공통 스킬과 네 엔진의 스킬·플러그인에서 달라진 파일만 교체합니다. 실행 중인 세션이 읽는 폴더를 먼저 지우지 않습니다.

## 1.45.3 (2026-12-13)

- `ak codex`에서 동기식 질문 도구가 없으면 비동기식 선택지 창으로 묻고 답을 기다립니다. 둘 다 없을 때만 번호 목록을 씁니다.

## 1.45.2 (2026-12-13)

- `ak codex`가 지원되는 버전에서 `--no-daemon`을 자동으로 전달해 공유 백그라운드 서버 경고를 없앱니다.

## 1.45.1 (2026-12-13)

- `ak codex`에서 긴 프로젝트 지침이 잘리는 문제를 줄이기 위해 세션의 읽기 한도를 65,536바이트로 설정합니다.
- 프로젝트를 만들거나 도입할 때 긴 절차는 `docs/`에 두고 `AGENTS.md`에서 작업별로 연결합니다.

## 1.45.0 (2026-12-13)
- Windows Auto에서 작업 폴더가 플러그인으로 잡혀도 `agy-query.js`에 프로젝트 경로를 지정해 조회할 수 있다. 모드별 용도와 실제 검증 범위, 접근 거부 대응 절차를 문서에 추가했다.
- `ak agy --mode auto`와 `AGY_CONDUCTOR_MODE`로 대화형 시작 모드를 선택한다. Windows agy 세션의 Node 기반 조회 명령은 Git Bash 없이 시작할 수 있다.

## 1.44.1 (2026-12-13)
- Antigravity가 플러그인 폴더를 먼저 보고해도 전체 워크스페이스에서 키트 프로젝트를 찾아 승인 기록을 남긴다. 서로 다른 키트 저장소가 여러 개면 기록하지 않는다.

## 1.44.0 (2026-12-13)
- 네 지휘자에 `budget`, `recommend`, `dashboard`, `checkpoint` 스킬을 추가했다. 예산 설정과 출력 예시, GitHub 재검증 및 예약 오류 대응을 문서에 반영했다.

## 1.43.0 (2026-12-13)
- ak checkpoint로 위임 전후 커밋·변경 목록을 기록하고 재개 시 현재 상태와 비교한다. 기능별 최근 30개를 보관한다.

## 1.42.0 (2026-12-13)
- ak dashboard로 작업 상태, 예산, 최근 7일 통계와 추천을 조회한다. --watch와 --json을 지원한다.

## 1.41.0 (2026-12-13)
- ak recommend로 역할별 성공률과 소요 시간을 비교한다. 추천만 표시하고 배정은 유지한다.

## 1.40.0 (2026-12-13)
- ak budget으로 네 엔진의 사용량, 기능별 UTC 일일 위임 수와 재시도 제한을 확인한다.

## 1.39.2 (2026-12-13)
- 예약 조회·저장 실패와 미리보기 부작용을 수정하고 통계 잠금 소유자를 확인한다. 복합 순환을 검출하고 solo·team push 재검증과 PR 머지 커밋 확인을 통합한다.

## 1.39.1 (2026-12-13)
- [프로젝트] 팀 push와 merge에서 승인한 기능 ID를 대조한다. 기존 프로젝트는 `/upgrade-project`로 pre-push 훅을 갱신한다.
- 팀 push에서 미추적 파일을 확인하고 재시도마다 설정된 전체 테스트를 실행한다.
- 예약 이름에 프로젝트 경로 해시를 붙인다. 기존 예약은 새 버전에서 프로젝트 경로를 확인해 해제할 수 있다.
- Copilot 월간 사용량에서 이전 달 누적분을 제외하고 `ak resume`에서 Copilot 승인 기록을 대조한다.

## 1.39.0 (2026-12-13)
- **GitHub Copilot CLI 지휘자(`ak copilot`) 추가 — 4지휘자 체제 완성**:
  - `conductor-setup.js copilot`·`conductor-launch.js copilot`·`CONDUCTOR-copilot.md`·`presets/copilot-conductor.conf`: 전역 `~/.copilot/` 을 전혀 건드리지 않는 세션 전용 플러그인(`~/.agent-kit/copilot-plugin/`, `name: "ak"`)을 생성해 `ak copilot` 이 `--plugin-dir` + `--agent ak:agent-kit` 으로 싣는다. 33개 키트 스킬 모두 **`/ak:<스킬>`** 자동완성 지원 (그냥 `copilot` 은 원래 동작 그대로).
  - `copilot-approve-hook.js` (`userPromptSubmitted`) + `approval-verify.js` (`engine=copilot`): 사용자가 직접 입력한 `/ak:approve`·`/ak:push`·`/ak:merge` 토큰을 Copilot 세션 기록(`~/.copilot/session-state/<id>/events.jsonl` 의 `user.message`)과 대조 검증.
  - `copilot-guard-hook.js` (`preToolUse`, fail-closed): `.agents/approvals` 파일/셸 접근, `git commit --no-verify`/`-n`, 강제 `git push`, `git reset --hard`, `git clean`, `gh` 쓰기 명령을 차단(`deny`), `git push`·`branch -D`·`config` 는 확인(`ask`).
  - [프로젝트] `.githooks/pre-commit`·`.githooks/pre-push`: `AK_CONDUCTOR=copilot` 환경 및 `engine=copilot` 승인·push 토큰을 `approval-verify.js` 로 대조 검증.
  - `ak`·`conductor.sh`·`team.sh`·`plan.sh`·`resume.sh`·`delegate.sh`·`github.sh`·`doctor.sh`·`doctor-repair.js`·`autopilot.sh`·`autopilot-run.{ps1,sh}`·`autopilot-task.{ps1,sh}`·`install.ps1`·`install.sh`: `copilot` 지휘자 선택 메뉴, 역할 배정(`agents.copilot.conf`), 진단·복구, 자리 비움 예약 실행 및 설치 통합.
  - `usage.js`·`usage.sh`·`usage-bar.js`·`statusline.js`·`statusline-toggle.js`·`check-statusline.js`·`conductor-setup.js`·`/ak:quota`: `ak copilot` 상태줄 지원 (`~/.copilot/settings.json` 에 등록하되 `AK_CONDUCTOR=copilot` 세션에서만 출력, `ak statusline on/off copilot` 제어). `~/.copilot/session-state/*/events.jsonl` 의 이번 달(UTC) `totalNanoAiu` 로컬 합산을 `copilot-usage.json` 에 캐시해 **4개 지휘자 상태줄과 `/ak:quota` 모두**에 Copilot 사용량을 표시하며, `agents.conf` 의 `COPILOT_MONTHLY_AIC` 설정 시 월간 `%` 및 경고 기준까지 지원. `/ak:quota` 는 `usage.sh` 원본 막대그래프 출력을 코드 블록으로 그대로 표시하도록 통일. `claude/skills/push/SKILL.md` 의 YAML `description` 따옴표 보완(엄격한 YAML 파서 호환).

## 1.38.0 (2026-12-13)
- **GitHub 팀 모드(`GITHUB_FLOW=team`) 기능별 PR 흐름 완성**:
  - [프로젝트] `.agents/project.conf`: `PUSH_SYNC="auto"` (`auto | merge | rebase`) 추가 및 `GITHUB_FLOW=team` 안내 갱신.
  - [프로젝트] `.githooks/pre-commit`: 팀 모드 상태(`ready`, `pushed`)를 승인 후 상태(`is_post_approval`)에 추가해 `documented → ready → pushed → done` 전이를 허용하면서 승인 건너뛰기는 그대로 차단.
  - `github.sh`·`feature-state.js`·`resume.sh`·`/ak:finish`·`/ak:push`·`/ak:merge`·`/ak:github`·`GITHUB.md`: `team` 모드에서 `/ak:finish <id>` 는 로컬 main 머지 없이 `ready` 로 표시하고, `/ak:push <id>` 로 `impl/<id> → push/<id>` 기능별 PR 을 생성·갱신. 원격 main 변경 시 `PUSH_SYNC=auto` 가 저장소 선형 기록 강제·첫 push 여부에 따라 `rebase`/`merge` 를 고르며, 이미 올라간 브랜치는 force push 대신 중단(exit 6). `ci <id>`·`gather pr <id>`·`merge <id>`·다중 PR `status` 지원.
- **macOS (`launchd`) · Linux (`cron`) 예약 자리 비움 실행 추가**:
  - `autopilot-run.sh` (Claude·Codex·Antigravity 3지휘자 POSIX 실행기) 및 `autopilot-task.sh` (`launchd` plist·`crontab` 관리, `--daily`/`--weekdays`/`--once`/`--list`/`--remove`) 추가.
  - `/ak:autopilot schedule`·`docs/autopilot.md` 가 OS 에 맞춰 Windows(`autopilot-task.ps1`)와 macOS·Linux(`autopilot-task.sh`)를 자동 안내. `autopilot-run.ps1` 의 `agy` 프롬프트도 `/ak:autopilot` 으로 통일.
- **버그 수정 · 보안 보강 · `ak:<스킬>` 후속 정리**:
  - `mcp.sh`: `setup` 실패 경로에서 함수 밖 `local` 선언으로 bash 오류가 나던 버그 수정.
  - `floor-guard.sh`: `set -uo pipefail` 하에서 `grep | head` SIGPIPE 위험을 `awk` 단일 패스로 제거하고, 비밀값(`secret`) 탐지에 GitHub(`ghp_`/`gho_`/`github_pat_`), AI API(`sk-ant-`/`sk-proj-`/`sk-`), Slack(`xox*-`), Google(`AIza*`), Stripe(`sk_live_*`) 토큰 패턴 추가.
  - `ak`: `.agents/project.conf` 가 있는 키트 프로젝트에서만 `../<저장소>.worktrees` 생성 및 `--add-dir` 전달 (비-키트 저장소에서 불필요한 빈 폴더 생성·Claude 디렉터리 신뢰 프롬프트 방지).
  - `doctor.sh`: 1.6.0 예전 `agy` 규칙 경고 시 프로젝트 밖에서도 쓸 수 있는 `ak agy-perms remove --stale` 안내 추가.
  - [프로젝트] `.githooks/pre-commit`·`.githooks/pre-push`·`.agents/hooks/record-approval.sh`, `approve/SKILL.md`, `docs/troubleshooting.md`·`docs/workflow.md`·`docs/engines.md`, `README.md`: `1.37.0` 이전 구 문구(`agent-kit:approve`, `agy` `/` 미지원 안내 등) 일괄 최신화.

## 1.37.0 (2026-12-13)
- **세 지휘자 스킬 이름을 `ak:<스킬>` 로 완전 통일**:
  - `ak claude`: 플러그인 이름을 `agent-kit` → `ak` 로 변경해 **`/ak:<스킬>`** 로 자동완성. 플러그인 `hooks.json` 에 `UserPromptExpansion` 승인 훅(`claude-approve-hook.js`)을 내장해 기존 프로젝트도 `/upgrade-project` 없이 `/ak:approve`·`/ak:push`·`/ak:merge` 가 즉시 동작.
  - [프로젝트] `.claude/settings.json`: 승인 훅 matcher 에 `ak:` 접두사 추가(`^(ak:|agent-kit:)?(approve|push|merge)$`).
  - `ak codex`: 키트 스킬의 frontmatter `name` 을 `"ak:<스킬>"` 로, `skills.config` 제어도 `ak:*` 로 통일해 **`$ak:<스킬>`** 자동완성 지원. `codex-approve-hook.js`·`approval-verify.js`·`autopilot-run.ps1` 이 `$ak:approve`·`$ak:push`·`$ak:merge` (및 기존 `$approve` 등) 모두 지원.
  - `ak agy`: 기존 `/ak:<스킬>` 과 완전히 일치 (`$ak:` 입력도 승인 훅·검증에 추가).
- **지휘자 실행·상태줄·문서 마무리 통일**:
  - `ak claude` 상태줄이 Git Bash(`statusline.sh`)를 거치지 않고 `node` 로 `statusline.js --engine claude` 를 직접 실행하도록 변경 (`check-statusline.js claude` 도 동일).
  - `ak` 의 POSIX `PATH` 보충(`cygpath -u`)을 `conductor_prep()` 으로 올려 세 지휘자 모두 세션 안에서 `ak` 를 즉시 찾도록 통일.
  - `autopilot-task.ps1` 에 `AGENT_KIT_HOME` 우선 적용, `autopilot`·`doctor`·`approve` 스킬과 `github.sh`·문서를 `ak:<스킬>` 및 3지휘자 기준으로 최신화.

## 1.36.2 (2026-12-13)
- **Windows `ak agy` 멈춤(MSYS2 메모리 폭주) 긴급 수정**: `ak.cmd` 가 넘긴 Windows 형식 `AGENT_KIT_HOME` 경로를 Git Bash `PATH` 에 그대로 앞붙여 `exec "$AG"` 시 MSYS2 가 멈추던 버그를 `cygpath -u` 로 POSIX 경로 변환 후 추가하도록 수정.

## 1.36.1 (2026-12-13)
- **`ak codex` 처음 여는 프로젝트에서 `--add-dir` 시작 오류 수정**: Codex CLI 가 미신뢰 프로젝트의 기본 샌드박스를 `read-only` 로 잡아 `--add-dir` 에서 즉시 실패하던 문제를 해결하기 위해 `ak codex` 가 기본으로 `--sandbox workspace-write` 를 전달(사용자가 `-s`/`--sandbox` 를 직접 넘기면 그대로 존중, `read-only` 지정 시 `--add-dir` 생략).

## 1.36.0 (2026-12-13)
- **세 지휘자 상태줄에 외부 위임(`delegate.sh`) 진행 표시 통일**:
  - `usage-bar.js`·`statusline.js`·`codex-statusline.js`: `ak claude`·`ak codex`·`ak agy` 모두 진행 중인 외부 위임(`.agents/runs/*.out.md.log` + PID 생존 확인)을 `⚙ 구현(codex) 18초 전` / `⚙ 구현·리뷰 2개 12초 전` (5분 무응답 시 노란색 `⚠`)으로 표시.
- **지휘자 진단·사전 점검·승인 훅·실행 인자 일관성 보완**:
  - `autopilot.sh preflight`: `--conductor` 생략·`current.env` 부재 시에도 `AK_CONDUCTOR` 환경변수로 현재 지휘자(`codex`·`agy`·`claude`)를 자동 판별.
  - `doctor.sh`: `ak` 미경유 세션 경고를 `CLAUDECODE` 뿐 아니라 `CODEX_THREAD_ID`·`ANTIGRAVITY_AGENT` 로 확대, `agy` 지휘자 설정 시에도 `5. agy 권한` 점검 실행, `8. 실제 실행` 의 Claude 서브에이전트 판별을 `delegate.sh` 와 통일.
  - `codex-approve-hook.js`: `agy-approve-hook.js` 와 동일한 명령 이름 경계 정규식과 `\r?\n` 줄 분리 적용 (`$pushfoo`·`$approvex` 오탐 차단).
  - `conductor-launch.js`: `ak claude` 도 `--settings <state/claude-settings.json>` 파일 경로로 통일(PowerShell 5.1 `--print` 따옴표 깨짐 해소), `ak codex` Windows 지침 길이 28,000자 초과 시 사전 경고.
  - `conductor-setup.js agy`: `AGENT_KIT_HOME` 과 `AGY_CONFIG_HOME` 이 다른 드라이브여도 `agy-plugin/.agents/plugins/ak/rules/` 로 규칙을 싣는 폴백 지원.

## 1.35.0 (2026-12-13)
- **`ak agy` 스킬 `/` 자동완성 지원 (`/ak:<스킬>`)**:
  - `conductor-setup.js agy` 가 세션 전용 플러그인(`~/.agent-kit/agy-plugin/.agents/plugins/ak/`)을 만들고 `ak agy` 가 `--add-dir` 로 싣는다. 33개 키트 스킬 전체가 `/ak:spec`, `/ak:doctor`, `/ak:plan`, `/ak:approve` 등으로 자동완성·`Tab` 완성되며 `agy` 내장 `/plan`·`/resume`·`/quota`·`/status` 와 충돌하지 않는다 (일반 `agy` 세션에는 실리지 않음, 기존 `$<스킬>` 도 호환 유지).
  - `agy-approve-hook.js`·`approval-verify.js` 가 `/ak:approve`·`/ak:push`·`/ak:merge` 와 기존 `$approve`·`$push`·`$merge` 를 동일하게 세션 기록 대조 검증하고, 명령 이름 경계 검사를 강화.
  - `ak doctor --fix` 가 누락된 `agy-plugin` 파일도 자동 복구.
- **세 지휘자(`ak claude`·`ak codex`·`ak agy`) 사용량 상태줄 완전 통일**:
  - 공통 코어(`kit/bin/usage-bar.js`)를 도입해 Claude·Codex·Antigravity 상태줄이 동일한 색상 기준, 만료 창 `0%` 보정, 3분 크로스-프로세스 갱신 락, `AGY_BIN` 탐색, 자기 엔진 우선 순서로 동작.
  - `ak agy` 에 `--settings <state/agy-settings.json>` 기반 세션 전용 사용량 상태줄 추가 (`stack_with_default: false`, 전역 `settings.json` 미변경, `agy` 실시간 `quota` 를 `cache/agy-usage.json` 에도 저장).
  - `ak statusline [status|on|off] [claude|codex|agy|all]` 명령과 `check-statusline.js agy`·`doctor.sh` 진단 추가, `install.ps1 -NoStatusLine` / `install.sh --no-statusline` 을 세 지휘자 모두에 일관 적용.
- **지휘자 미세 격차 보완**:
  - `autopilot-run.ps1`: Codex 예약 실행도 `GITHUB_FLOW=solo|team` 프로젝트에서 `sandbox_workspace_write.network_access=true` 를 켜도록 `ak codex` 와 일치시킴.
  - `ak codex`: `GITHUB_FLOW` 로 네트워크를 켠 경우에도 시작 안내 문구에 이유(`GitHub 연동`)를 표시.
  - `delegate.sh`: 지휘자 환경변수가 없는 일반 터미널/스크립트에서 `claude` 역할 위임 시 서브에이전트 전환(종료코드 3)으로 오판하지 않고 `claude -p` 로 실행하도록 수정.
  - `conductor-setup.js agy`: `agy` 가 저장 시 제거하는 비표준 `edit_file(.agents/approvals)` 규칙을 빼고 공식 `write_file(.agents/approvals)` 만 유지해 `/doctor` 오탐 제거.

## 1.34.0 (2026-12-12)
- **Windows `wt-clean.sh` 활성 worktree 보호**: Windows 경로 형식(`C:/` vs `/c/`) 불일치로 활성 worktree 가 미등록 찌꺼기로 오판돼 `--stale --yes` 때 커밋 안 된 변경까지 삭제되던 치명적 버그를 고침.
- **승인 잠금·권한 규칙 강화**:
  - `approval-verify.js`: Codex 세션 기록도 `CODEX_HOME`(`~/.codex`) 하위 경로만 허용하고, 타임스탬프 없는 항목 통과·`mtime` 조작 재사용·어시스턴트 출력 오매칭을 차단.
  - [프로젝트] `.githooks/pre-commit`·`.githooks/pre-push`·`github.sh`: Codex·Antigravity 지휘자 환경에서 `engine=` 줄을 생략한 위조 토큰을 거부. `pre-commit` 이 worktree 가 아닌 메인 체크아웃의 `.agents/project.conf` 를 읽고, 보호 브랜치에서 키트 설정·훅 변경과 `draft`/`tests-draft` → `implementing`/`done` 등 승인 생략 상태 점프를 차단.
  - [프로젝트] `.claude/settings.json`: `permissions.allow` 에 `Bash(ak *)` 추가(`ak claude`·자리 비움에서 `ak plan`/`ak github`/`ak stats` 실행), `permissions.ask` 에 `Edit(/.agents/project.conf)` 추가.
  - [프로젝트] `.agents/hooks/record-approval.sh`: 최상위 JSON 필드 추출 정확도 개선 및 `.`·`..` id 거부.
  - Antigravity 권한 규칙(`agy-perms.js`·`conductor-setup.js`): 인자 정규식에서 줄바꿈(`\r\n`)을 제외해 개행 명령 삽입을 차단하고, `git commit ... -n` 및 `edit_file(.agents/approvals)` 금지 추가. `project-commands.js` 가 3열 이상 `AGENTS.md` 표의 비고 열 백틱을 허용 목록에 넣지 않게 수정. Copilot 토큰 감시가 `push/main`·`merge/main` 하위 경로도 검사.
- **`/plan` 스킬 추가 및 문서·역할 일관성 정비**:
  - `claude/skills/plan/SKILL.md` 추가 (`/plan`·`$plan`으로 실행 전 계획 확인).
  - `CONDUCTOR-agy.md` 에 `ak plan`·`ak resume`·`ak stats`·`ak doctor --fix` 와 `$push`/`$merge` 안내 추가, `WORKFLOW.md`·`README.md`·`docs/`·프리셋·스킬(`status`·`team`·`resume`·`doctor`·`runs`)·역할(`reviewer`·`spec-reader`) 최신화.
- **스크립트·설치 안정성 및 Windows/macOS 이식성 보강**:
  - `shots.js`·`shots.sh`(Windows `gitbash.js` 사용·셸 인젝션 제거·주석 처리됐던 `taskkill.exe` 복구), `herdr-check.sh`(`pane_command` 누락), `pre-push`(`fail()` 저널 크래시), `github.sh`(`cmd_push` 인자 검증 순서·`$STATE` 생성), `autopilot-run.ps1`(종료코드·`AGENT_KIT_HOME`·Git Bash 탐색), `conductor-launch.js --run`(Windows `.cmd`/`.ps1` 실행), `stats-record.js`(오래된 락 파일 자동 회수), `conductor-setup.js legacy`(꺼둔 Claude 상태줄 유지), `team.sh`·`mcp.sh`(`pipefail + grep -q` 제거), `runs.sh`(`herdr_fix_pane` 적용), `state.sh`(`approvals/push|merge` 폴더 오표시 수정), `subagent-hook.js`(worktree 에서도 메인 체크아웃에 기록해 `ak stats` 와 일치), `feature-state.js`·`doctor-repair.js`(Windows 경로 대소문자 정규화), `install.ps1`/`install.sh` 정합성 및 macOS `timeout`/BSD `sed`·`date` 호환 보강.

## 1.33.0 (2026-12-12)
- `ak plan`, `ak resume`, `ak state`와 자동 작업 대기열이 스펙·의존성·worktree 상태를 함께 판정한다. 순환 경로와 보류 사유를 표시하고 자리 비움 중에는 새 작업을 보류한다.
- [프로젝트] 커밋 훅이 따옴표와 주석이 붙은 승인 상태에도 승인 토큰을 확인한다. 기존 프로젝트는 `/upgrade-project`로 반영한다.
- `ak stats --export`로 집계를 JSON·CSV로 저장한다. `STATS_RETENTION_DAYS`로 외부 위임 통계 보관 일수를 정할 수 있다.

## 1.32.0 (2026-12-12)
- `ak stats`로 프로젝트의 외부 위임 횟수, 엔진별 성공률, 역할별 소요 시간, 자동 재시도·대체, 기능별 변경 파일 수와 보고된 사용량을 확인한다. `STATS_ENABLED=off`로 기록을 끌 수 있다.

## 1.31.0 (2026-12-12)
- `ak plan`으로 남은 단계, 역할별 엔진·모델, 승인 지점, 예상 위임 횟수와 worktree 수를 미리 본다. 의존성과 병렬 설정을 반영해 구현 후보를 묶는다.

## 1.30.0 (2026-12-12)
- `ak resume [기능-id]`가 스펙·worktree·실행 기록·저널에서 중단 지점과 다음 단계를 찾는다. `--engine claude|codex|agy`를 붙이면 새 키트 세션에서 이어 간다.

## 1.29.0 (2026-12-12)
- `ak doctor --fix --dry-run`으로 복구할 파일을 미리 보고 `ak doctor --fix`로 누락된 키트 스킬·플러그인·승인 훅을 복원한다. 기존 파일은 변경 전 백업하고 복구 결과를 다시 확인한다.

## 1.28.2 (2026-12-12)
- PowerShell 설치 중 지휘자 설정이 실패하면 중단한다. 재설치 때 기존 agents.conf와 이전 설정 백업을 보존한다.
- 사용자가 수정한 Codex 상태줄 설정은 유지한다. /doctor는 켜진 키트 상태줄에 예시 입력을 보내 출력 형식을 확인한다.

## 1.28.1 (2026-12-12)
- 키트 사용량 상태줄은 `ak claude`와 `ak codex`에서만 표시한다. 다시 설치하면 이전 버전이 전역에 등록한 키트 상태줄을 정리한다.

## 1.28.0 (2026-12-12)
- **GitHub CI 가 없으면 만들지 묻기**: `/github` 로 연동을 켤 때와 `/push` 를 시작할 때 `.github/workflows` 가 비어 있고 아직 안 정했으면 묻는다 — **CI 만들기**(AGENTS.md 명령표로 `.github/workflows/ci.yml` 초안 → 확인 후 커밋) / **CI 없이 쓰기**(`/push` 의 CI 대기 단계를 건너뛰고 다시 묻지 않음) / **나중에**. 다시 정하기: `/github ci-setup` (`GITHUB.md` 8절)
  - `github.sh ci-setup [on|off]` (`AK_CI_SETUP=present|off|ask`), `github.sh ci` 는 CI 없이 쓰기면 `AK_CI=skipped` 를 바로 냄, `status` 에 CI 줄
  - `/merge` 는 그대로: GitHub 에 검사가 있으면 결과를 보고, 없으면 바로 머지
- [프로젝트] `.agents/project.conf` 에 `GITHUB_CI=""` 추가 (`""` 아직 안 정함 / `on` / `off`). 없어도 `""` 로 보고, 정하면 키트가 줄을 더함

## 1.27.1 (2026-12-11)
- Antigravity 지휘자: 스킬을 **`$`** 로 부르도록 고침 (`$doctor`, `$spec 003 검색`, `$approve 003`, `$push`·`$merge`). agy 대화 창은 키트 에이전트의 스킬을 `/` 명령으로 알아보지 못해 `/doctor` 가 `Unknown command` 로 끝났음. 승인 훅·커밋 훅은 원래 `$approve` 도 받음
  - `CONDUCTOR-agy.md`: `$<스킬>` 입력이면 `~/.agent-kit/skills/<스킬>/SKILL.md` 를 따르고, 안내할 때도 `$` 로 말함
  - 예약 자리 비움(agy)도 `$autopilot` 으로 시작
- 위임이 Herdr 칸 없이(`ak bg delegate`, agy·Codex 지휘자의 도구 셸 등 터미널이 아닌 곳) 돌 때 codex 가 `Reading additional input from stdin...` 에서 제한시간까지 멈추던 것 고침: codex·agy·copilot·custom 실행의 표준 입력을 닫음 (`delegate.sh`)

## 1.27.0 (2026-12-11)
- **GitHub 연동 2단계: `/push`·`/merge` (solo 모드)** — 사용자가 직접 입력할 때만. team 모드는 다음 버전
  - `/push`: 로컬 main 에 쌓인 작업을 정리(`ak github plan`) → github 역할이 PR 초안 → 사용자가 올리기/고치기/취소 → `push/<날짜>` 브랜치로 올려 PR 만들기 → CI 결과 기다림 (실패면 로그를 받아 분석). 원격 main 에 새 커밋이 있으면 먼저 merge 로 합치고 전체 테스트, 충돌·실패면 멈춤. 열린 PR 이 있으면 같은 PR 에 더함
  - `/merge [merge|squash|rebase]`: CI 통과(또는 없음)·충돌 없음일 때만 머지하고 로컬 main 을 맞춤
  - 토큰: `/push`·`/merge`(Codex `$push`·`$merge`)를 입력하면 승인 훅이 `.agents/approvals/push|merge/main` 을 만듦 (30분, 한 번 쓰면 지움. Codex·agy 는 세션 기록과 대조)
  - `github.sh` 에 `plan`·`push`·`ci`·`merge`·`gather`·`token` 추가
- **github 역할** (`/team github <엔진>`, 비우면 Copilot 이 있으면 copilot, 없으면 claude): PR 초안, CI 실패 분석, PR 리뷰·이슈 정리. 읽기 전용이고 GitHub 에 직접 닿지 않음 — 지휘자가 `ak github gather` 로 받아 둔 `.agents/runs/github/` 자료만 읽음. `/github pr <번호>`·`/github issue <번호>`·`/github ci`
- GitHub 에 쓰는 `gh` 명령(`gh pr create|merge|…`, `gh issue create|comment|…`, `gh api`, `gh repo`, `gh release`, `gh workflow` 등)을 에이전트에게 금지: Codex 규칙·agy 권한(`conductor-setup.js` — 설치하면 반영)
- [프로젝트] `.githooks/pre-push` 추가: 에이전트 셸(ak·Claude Code·Codex·Antigravity)의 `git push` 는 push 토큰이 있어야 하고, `push/` 브랜치에만, 강제 push·원격 브랜치 삭제는 거부. 사람이 터미널에서 하는 push 는 그대로
- [프로젝트] `.claude/settings.json`: 승인 훅이 `/push`·`/merge` 에도 불리게 조건 변경, GitHub 쓰기 `gh` 명령 금지 목록 추가
- [프로젝트] `.agents/hooks/record-approval.sh`: `/push`·`/merge` 토큰도 만듦
- [프로젝트] `.agents/project.conf` 에 `PUSH_BRANCH_PREFIX="push/"` 추가

## 1.26.0 (2026-12-11)
- **GitHub 연동 (1단계: 모드·동기화·설계 확인)** — push·PR·머지는 다음 버전
  - `/github` 스킬과 `github.sh`(`ak github status|mode|sync|design-check`): 모드 off(기본, 지금과 같음)·solo·team
  - 작업 전 동기화: `/spec`·`/bugfix`·`/quick`·`/design-change`·`/resume`·`/autopilot` 시작 때 `git fetch` → 로컬 main fast-forward 만. 갈라짐·겹침은 합치지 않고 알림, 원격에 못 닿으면 경고 후 진행 (`GITHUB.md`)
  - 설계 확인: 원격에 들어온 커밋 중 스펙·설계 문서 없이 코드만 바꾼 것(내 커밋 제외)을 골라, DESIGN_REVIEWER 가 설계 문서와 대조 (역할 지침에 `대상: external`). 어긋나면 `/design-change`·넘어가기·나중에 중 선택
  - `/quick` 의 머지 커밋에 `Agent-Kit: quick` 꼬리말 (키트 커밋으로 알아보게)
  - `ak codex`: GitHub 연동이 켜진 프로젝트면 네트워크를 켬 (`git fetch`)
  - `/new-project`·`/adopt`·`/upgrade-project` 가 원격이 있으면 모드를 물음, `/doctor` 가 모드·원격 점검, 자리 비움 중 결과는 `/endpilot` 이 보여 줌
- [프로젝트] `.agents/project.conf` 에 `GITHUB_FLOW="off"` 추가 (`/upgrade-project` 가 더함 — 값이 off 라 동작은 그대로)

## 1.25.1 (2026-12-11)
- 서브에이전트 기록 훅(`subagent-hook.js`)을 프로젝트 `.claude/settings.json` 에서 `ak claude` 의 키트 플러그인(`~/.agent-kit/claude-plugin/hooks/hooks.json`)으로 옮김. 키트가 없는 PC(키트를 안 쓰는 팀원, 다른 PC)에서 그 프로젝트를 Claude Code 로 열면 서브에이전트를 쓸 때마다 훅 오류가 났음
  - 그냥 `claude` 로 연 세션에서는 서브에이전트 기록·Herdr 진행 칸이 없음 (키트는 `ak` 세션에서만 — 1.24 원칙과 같음)
  - `/doctor` 가 플러그인에 훅이 없으면 알림
- [프로젝트] `.claude/settings.json` 의 `SubagentStart`·`SubagentStop` 훅(`node ~/.agent-kit/bin/subagent-hook.js`)을 뺌. `/upgrade-project` 가 그 명령 그대로인 훅만 지움 (사용자가 바꾼 훅은 둠). 업그레이드 전에는 `ak claude` 세션에서 훅이 두 번 불리지만, 훅이 서브에이전트마다 한 번만 처리함 (Herdr 칸이 두 개 뜨지 않음)

## 1.25.0 (2026-12-11)
- GitHub Copilot CLI(`copilot`)를 일하는 엔진으로 추가: `/team implementer copilot` 처럼 역할을 맡길 수 있음 (지휘자는 아님)
  - `copilot -p` 로 실행. `--allow-all-tools` 없이 허용 목록만: 파일 쓰기(쓰는 역할만), 읽기용 git·rg, 프로젝트 `AGENTS.md` 명령표의 빌드·테스트·lint 명령 (`copilot-args.js`). push·commit·reset·clean·git 설정·gh 는 금지, GitHub MCP 끔
  - **Copilot 작업자는 커밋하지 않음** (`commit --no-verify` 만 골라 막을 수 없어서) — 지휘자가 확인 후 커밋
  - 실행 중 승인 토큰이 생기거나 바뀌면 `.suspect-<시각>` 로 무효화하고 종료코드 4 (Copilot 셸은 샌드박스가 없어서)
  - 진행 표시(`copilot-stream.js`, `COPILOT_STREAM`), 역할별 모델·추론 강도(`COPILOT_MODEL_<역할>`, `COPILOT_EFFORT_<역할>`), 제한시간(`COPILOT_TIMEOUT`, 구현 60m), `COPILOT_BIN`, `COPILOT_EXTRA_ARGS`
  - `/team` 스킬이 copilot 배정·모델 이름 저장·주의할 점(커밋 안 함, 허용 목록)을 안내, README 에 한 줄
  - `/doctor` 가 copilot 실행 파일과 실제 실행을 점검. 사용량(`/quota`)·자동 대체 순서 기본값에는 아직 없음 (`FALLBACK_ORDER` 에 직접 넣을 수 있음)
- Windows 에서 작업 중 터미널 창이 잠깐씩 뜨던 문제: 상태줄의 사용량 조회(`usage.js`)·승인 훅·역할 배정·`/upgrade-project`·화면 찍기가 다른 프로그램을 부를 때 `windowsHide` 를 붙임 (콘솔 없이 뜬 프로세스가 콘솔 프로그램을 부르면 Windows 가 새 창을 열었음)
- 개발: 명령표 읽기를 `project-commands.js` 로 분리(agy-perms.js 와 공용), 자체 시험에 가짜 copilot·실제 설치된 copilot 을 시험 PATH 에서 뺌

## 1.24.1 (2026-12-11)
- 예전 전역 설치 정리가 `~/.claude/skills/approve` 를 남기던 문제: 키트 경로를 안 쓰는 스킬도 설명 줄이 키트 스킬과 같으면 지움

## 1.24.0 (2026-12-11)
- **키트는 `ak` 로 연 세션에서만 동작**: `ak claude`·`ak codex`·`ak agy` 로 열면 키트 규칙·스킬을 그 세션에만 싣고, 그냥 `claude`·`codex`·`agy` 는 키트 없이 원래 동작 그대로
  - `ak claude`(새): 키트 스킬 플러그인(`~/.agent-kit/claude-plugin`, `--plugin-dir` — 스킬은 지금처럼 `/spec`)과 작업 규칙(WORKFLOW·LOCAL, `--append-system-prompt-file`), worktree 폴더(`--add-dir`). 서브에이전트(`~/.claude/agents`)는 전역 그대로
  - `ak codex`: 작업 규칙 + CONDUCTOR-codex.md 를 `-c developer_instructions` 로. 키트 스킬은 `~/.codex/skills` 로 옮기고 `config.toml` 끝의 `# agent-kit:skills` 블록에서 꺼 둔 뒤 `ak codex` 가 `-c skills.config=[…enabled=true]` 로 그 세션만 켬
  - `ak agy`: 키트 에이전트 `~/.gemini/config/agents/agent-kit.md`(규칙 WORKFLOW·LOCAL·CONDUCTOR-agy, 스킬 `~/.agent-kit/skills`, 도구 목록)를 `--agent agent-kit` 로 고름
  - 공통 인자는 `conductor-launch.js <엔진>` 이 만든다. 자리 비움 예약 실행도 같은 인자로 (`--run` — Windows PowerShell 5.1 이 따옴표가 든 인자를 못 넘겨서 node 가 실행)
  - `ak` 만 입력하면 엔진 선택지 창(`ak-menu.js`): ↑↓ 이동·Enter 시작·숫자 바로 고르기·q 그만. 준비 안 된 엔진은 이유(`conductor-setup.js …`)와 함께 흐리게, 처음 위치는 지난번 고른 엔진. 키 입력 창이 아니면 번호 입력, 터미널이 아니면(에이전트가 부름) 지금처럼 도움말
  - git 저장소 밖(빈 폴더에서 `/new-project`)에서도 `ak claude`·`ak codex`·`ak agy` 가 열림 (worktree 폴더 없이)
  - 설치가 1.23 까지 전역에 넣던 것을 지움 (`conductor-setup.js legacy`, `.bak` 백업): `~/.claude/CLAUDE.md` 의 `@~/.agent-kit` 줄, `~/.claude/skills`·`~/.agents/skills` 의 키트 스킬, `~/.codex/AGENTS.md`·`~/.gemini/GEMINI.md` 의 키트 블록
  - 승인 훅(Codex·agy)·안전 규칙(금지 명령)·프로젝트 git 훅은 `ak` 없이 연 세션에도 그대로
  - `/doctor`: 키트 스킬 플러그인, 남은 예전 전역 설치, `ak claude` 로 열었는지 점검
- [프로젝트] `.claude/settings.json` 승인 훅 조건 `"approve"` → `"^(agent-kit:)?approve$"` — `ak claude` 에서는 스킬이 플러그인이라 훅에 `agent-kit:approve` 로 온다. **1.24 이전 프로젝트를 `ak claude` 로 열면 `/upgrade-project` 전까지 `/approve` 토큰이 생기지 않음** (승인 커밋이 거부되는 쪽으로만 틀림). `/upgrade-project` 가 이미 있는 키트 훅의 조건도 맞춤
- [프로젝트] `AGENTS.md` 의 "전역 작업 규칙은 WORKFLOW.md 를 따른다" 줄 → "키트 규칙은 ak 세션에만, 그냥 연 세션에서 키트 작업을 요청하면 ak 로 다시 열라고 알린다". 그 줄이 그대로 남아 있으면 `/upgrade-project` 가 바꿈

## 1.23.0 (2026-12-11)
- Antigravity(agy) 지휘자: Claude Code·Codex 대신 agy 로 키트를 시작할 수 있음. 설치 `node ~/.agent-kit/bin/conductor-setup.js agy` (install.ps1·install.sh 가 물음, 지우기 `--remove`, 점검 `--check`·`/doctor`)
  - 프로젝트 폴더에서 `ak agy` 로 시작 — accept-edits 모드(터미널 샌드박스 없음)로 열고 worktree 폴더를 작업 공간에 더함. agy 기본 auto 모드의 샌드박스에서는 Git Bash(`ak`)와 `.git` 쓰기(커밋)가 막힘
  - 스킬은 Claude 처럼 `/spec`, 승인은 사용자가 직접 `/approve <id>`. 승인 훅(`~/.gemini/config/hooks.json` PreInvocation, `agy-approve-hook.js`)이 토큰(engine=agy)을 만들고, 커밋 훅이 agy 세션 기록의 사용자 입력과 대조 (`approval-verify.js` — 기록이 agy 자료 폴더 밖이면 거부)
  - 권한 규칙(`~/.gemini/antigravity-cli/settings.json`): 허용 `ak`·키트 git, 확인 push·`branch -D`·git 설정, 금지 강제 push·`reset --hard`·`clean`·`--no-verify`·승인 토큰 쓰기
  - 전역 규칙 `~/.gemini/GEMINI.md` 에 WORKFLOW 블록, 스킬 바꿔 읽기 `CONDUCTOR-agy.md` (질문은 `ask_question`)
  - 지휘자별 역할 배정 `agents.agy.conf` — 프리셋 `agy-conductor`(구현·문서·정리 codex, 테스트·리뷰·검토 Claude). `team.sh conductor agy <프리셋|off>`
  - 지휘자 판별: `AK_CONDUCTOR` > Claude Code 셸 > agy 셸(`ANTIGRAVITY_AGENT=1`) > Codex 셸
  - 자리 비움: `--conductor agy`, 예약 `-Conductor agy` (`agy -p` accept-edits 모드), 시작 전 점검이 agy 설정·모드·허용 목록 확인
- 지휘자용 스킬(`~/.agents/skills`) 안내 문구가 Codex·Antigravity 둘 다 가리킴. 한쪽 지휘자를 지워도 다른 쪽이 설정돼 있으면 스킬은 남김
- [프로젝트] `.githooks/pre-commit`: Antigravity 승인 토큰(engine=agy)도 세션 기록과 대조. **agy 로 지휘하기 전에 `/upgrade-project`** (예전 훅은 agy 토큰을 대조하지 않음)
- 개발: 자체 시험에 agy 승인 훅·세션 기록 대조·지휘자 설정·지휘자 배정, `USERPROFILE` 도 임시 폴더로

## 1.22.0 (2026-12-11)
- 문서 정리: `WORKFLOW.md`(매 대화에 실리는 전역 규칙)를 규칙 위주로 줄이고, 위임 세부(엔진별 호출·진행 보고·종료코드)는 `~/.agent-kit/DELEGATE.md` 로 옮김 — 맡길 때만 읽음. 절 번호를 순서대로 (의도 확인 4절, 품질 기준 7절, 자리 비움 8절). 스킬의 "WORKFLOW.md 3절" 참조는 "DELEGATE.md 4절"로
- `agents.conf`: 새로 설치하면 역할 배정만 들어 있음. 나머지 설정은 모두 기본값으로 동작하고, 전체 목록과 기본값은 `~/.agent-kit/reference/agents-conf.md`. 이미 쓰던 `agents.conf` 는 그대로 남음 (예전 `HC_PLACEMENT`·`HC_KEEP_OPEN_SECONDS` 줄은 쓰지 않으니 지워도 됨)
- agy 구현 제한시간: `agents.conf` 에 적지 않아도 기본 60분 (`AGY_TIMEOUT` 을 적으면 그 값이 모든 역할에)
- README 를 개요·설치·명령표로 줄이고 자세한 설명은 `docs/`(workflow·engines·autopilot·watching·troubleshooting)로. 낡은 내용 고침: 리뷰 기본 엔진, Herdr App 칸 열어 두는 시간(5분), 제거 방법, 설치되는 스킬·서브에이전트 목록

## 1.21.3 (2026-12-11)
- 엔진 대체: 대신 맡은 실행이 진행 로그(`.agents/runs/*.log`)를 새로 쓰면서 "→ claude 이(가) 대신 맡음", "꺼져 있음 → … 이(가) 맡음" 안내가 지워지던 문제 → 헤더 다음 줄에 남김 (`/runs`·`progress.sh` 에서 왜 다른 엔진이 맡았는지 보임)
- `team.sh model`·`set <역할> <엔진> <모델>`: 바꾸기 전 모델로 규칙을 검사해, 리뷰 모델을 다르게 바꿔도 "모델도 같습니다" 경고가 나오던 문제 → 바꾼 뒤 모델로 검사
- 개발: 키트 자체 시험 `tests/selftest.sh` (가짜 codex·agy·claude·herdr 로 역할 배정·위임·대체·승인 잠금·커밋 훅·업그레이드·Herdr 확인)

## 1.21.2 (2026-12-11)
- `team.sh show`: Codex 가 지휘할 때 claude 역할의 기본 모델을 "지휘자와 같음" 대신 "Claude Code 기본" 으로 표시 (`claude -p` 는 Claude Code 에 설정된 기본 모델을 씀)

## 1.21.1 (2026-12-11)
- Windows: node 에서 `bash` 를 부를 때 WSL bash 나 못 찾음 대신 Git Bash 를 직접 찾음 (`gitbash.js`) — 설치 때 "Codex 지휘용 역할 배정을 만들지 못함", 서브에이전트 진행 칸, 스크린샷 terminal 방식

## 1.21.0 (2026-12-11)
- 지휘자별 역할 배정: Codex 가 지휘할 때(`ak codex`·Codex 셸·Codex 자리 비움) `~/.agent-kit/agents.codex.conf` 가 있으면 역할·모델·추론 강도를 그 값으로 (`team.sh conductor codex <프리셋|off>`, Codex 지휘 중 `/team` 변경은 이 파일에). Codex 지휘자 설정 때 `codex-conductor` 프리셋으로 만듦
- 프리셋 `codex-conductor`(구현·문서 agy, 테스트·리뷰·검토 Claude), `codex-solo`(모든 역할 codex, 테스트·리뷰는 high, 구현 medium)
- 규칙: 테스트 작성자 = 구현자 = codex 도 확인 후 허용 (실행마다 맥락이 따로). 리뷰어 = 구현자 = codex 면 모델·추론 강도가 다른지 확인
- 자리 비움 보고서에 역할 배정 기록

## 1.20.5 (2026-12-11)
- Codex 지휘자 허락 질문의 실제 원인 확인 (Codex 의 PowerShell 해석기로 직접 시험): 숫자로 시작하는 인자(`003-search`·`6h`·`07:30`), 쉼표가 든 인자, `-` 하나가 따옴표 없이 있으면 해석에 실패해 규칙이 적용되지 않음 → Codex 안내: 영문 단어·옵션 외 인자는 모두 작은따옴표로. `ak bg` 작업 번호를 `bg-...` 로

## 1.20.4 (2026-12-11)
- Codex 지휘자: `ak journal - ...` 처럼 `-` 하나짜리 인자가 있으면 Codex 가 PowerShell 명령을 해석하지 못해 키트 규칙이 적용되지 않고 매번 허락을 묻던 문제 → `journal.sh`·`autopilot.sh note` 가 `_` 도 "기능 없음"으로 받고, Codex 안내에서 `_` 를 쓰게 함

## 1.20.3 (2026-12-11)
- Claude 사용량: `claude -p` 외부 실행(Codex 지휘자의 claude 역할, `/doctor` 시험)이 내보내는 `rate_limit_event` 의 창별 사용률을 키트 캐시에 기록 → Codex 상태줄·`ak usage` 의 Claude 값이 갱신됨 (사용률을 싣지 않는 Claude Code 버전에서는 그대로)

## 1.20.2 (2026-12-11)
- `/doctor` 요약: 켜고 끄는 선택 기능(Codex 상태줄·선택지 질문 창, 스크린샷 자동 캡처, 꺼진 엔진, 장애 대체)은 정상이어도 한 줄로 보여 줌

## 1.20.1 (2026-12-11)
- Codex 안내: 질문은 기다리는 `request_user_input`(선택지 창)으로만, 비동기 질문 도구(`request_user_input_async`)는 쓰지 않음 — 0.176 에서 선택지가 글로만 보이고 기다리지 않던 문제. 도구가 없으면 번호 목록으로 묻고 턴을 끝냄

## 1.20.0 (2026-12-11)
- Codex 지휘자 선택지 질문 창: `conductor-setup.js codex --choices [--remove]` (설치 때 물음) — Codex 의 `request_user_input`(평소엔 Plan 모드 전용)을 기본 모드에서도 켬 (`[features] default_mode_request_user_input = true`, Codex 개발 중 기능). Codex 안내: 이 도구가 있으면 선택지 창으로, 없으면 번호 목록으로 묻기

## 1.19.2 (2026-12-11)
- Herdr: 지휘자 셸이 시작된 뒤 Herdr 작업공간 id 가 바뀌면(`HERDR_PANE_ID` 가 사라진 패널을 가리킴) 칸을 못 열고 조용히 백그라운드로 돌던 문제 → 지금 패널을 찾아 맞춤 (못 찾으면 그 이유를 알림). `herdr-check` 도 같은 방식으로 점검

## 1.19.1 (2026-12-11)
- `claude -p` 외부 실행: 처음 보는 폴더(worktree·임시 폴더)에서 Claude Code 가 프로젝트 허용 목록을 무시하던 문제 → 그 폴더의 `.claude/settings.json` 허용·거부 목록을 `--settings` 로 직접 넘김 (테스트 명령이 거부되지 않게)
- claude 엔진의 "권한 거부"(종료코드 4) 판정을 실제 도구 오류로만 (신뢰 안내 문구로 `/doctor` 가 실패하던 문제)
- `ak.cmd`: 키트 위치를 파일 위치에서 찾음 (Codex 샌드박스 사용자 폴더가 달라도). Codex 안내: `ak` 인자는 작은따옴표로 단순하게 (복잡하면 Codex 가 매번 허락을 물음)

## 1.19.0 (2026-12-11)
- Codex 상태줄 (실험): `codex-statusline.js` — Codex 의 사용자 상태줄 제공자(MCP stdio)로 자리 비움·모델·컨텍스트·Codex/Claude/Agy 사용량 표시. `conductor-setup.js codex --statusline [--remove]` 가 `~/.codex/config.toml` 에 등록·선택(바꾸기 전 .bak), 설치 스크립트가 물음
- Codex 사용량을 상태줄에서 받아 키트 캐시에도 기록 (Claude Code 상태줄·`usage.sh` 가 함께 씀)
- 작업자 `codex exec`·자리 비움 실행에서는 상태줄 제공자를 끔

## 1.18.1 (2026-12-11)
- `/doctor` 실제 실행: Claude Code 가 지휘자가 아닐 때(Codex 지휘자) claude 에 배정된 역할도 `claude -p` 로 시험 (파일 쓰기·한글·git status·응답)

## 1.18.0 (2026-12-11)
- Codex 지휘자로 자리 비움: `autopilot.sh start/preflight --conductor codex`(또는 `AK_CONDUCTOR=codex`), 예약 실행 `autopilot-task.ps1 -Conductor codex` → `autopilot-run.ps1` 이 `codex exec`(worktree 폴더 쓰기 허용, 의존 서비스면 네트워크)로 실행·재시작
- `ak codex [--print]`: Codex 를 지휘자로 시작 — `--add-dir <저장소>.worktrees`, 의존 서비스를 쓰는 프로젝트면 `sandbox_workspace_write.network_access=true`
- 자리 비움 점검(Codex): 지휘자 설정, `ak codex` 로 열었는지

## 1.17.1 (2026-12-11)
- `team.sh show` 가 꺼진 엔진이 없을 때 종료코드 1 로 끝나던 문제
- `ak`: 0 이 아닌 종료코드를 마지막 줄 `[ak] 종료코드 N` 으로 남김 (PowerShell 을 거치면 모두 1 로 보이는 문제 — Codex 지휘자가 delegate 의 3·4·7·9 등을 구분할 수 있게)
- `$approve _check` 안내에 Codex 입력 방식 추가

## 1.17.0 (2026-12-11)
- Codex 를 지휘자로: `conductor-setup.js codex` (설치 스크립트가 물음) — 키트 스킬을 `~/.agents/skills` 에, 승인 훅(`codex-approve-hook.js`, UserPromptSubmit)을 `~/.codex/hooks.json` 에, 안전 규칙을 `~/.codex/rules/agent-kit.rules` 에. Codex 용 읽기 안내 `CONDUCTOR-codex.md`
- `ak` 실행기 (`ak <도구>`, `ak bg`, `ak wait`): PowerShell·Codex 에서도 키트 도구를 Git Bash 로. install.ps1 이 `~/.agent-kit/bin` 을 사용자 PATH 에 추가
- Codex 승인 토큰은 커밋 때 Codex 세션 기록의 사용자 입력·시각과 대조 (`approval-verify.js`)
- `claude` 엔진: Claude Code 가 지휘자가 아니면 `claude -p` 를 외부 엔진으로 실행 (`claude-stream.js` 진행 화면, Herdr 칸, `CLAUDE_TIMEOUT_<역할>`, 리뷰 역할은 편집 도구 금지)
- `/doctor`: Codex 지휘자 설정 점검
- [프로젝트] `.githooks/pre-commit`: Codex 승인 토큰 대조, 거부 안내에 `$approve`

## 1.16.0 (2026-12-11)
- Claude 서브에이전트 진행 보기: 훅(`subagent-hook.js`, SubagentStart·SubagentStop)이 시작·끝을 기록하고, Herdr 안이면 외부 엔진과 같은 배치로 옆 칸에 진행 화면(`subwatch.js`: 명령·파일·메시지·마지막 보고)을 띄움
- 상태줄에 `🧩 <역할> <마지막 활동>` (5분 넘게 조용하면 ⚠), `runs.sh sub [id|역할] [--follow]`, `/runs` 에서 서브에이전트도
- agents.conf: `SUBAGENT_WATCH`(kit/all/off), `SUBAGENT_PANES`(on/off)
- [프로젝트] `.claude/settings.json` 에 `SubagentStart`·`SubagentStop` 훅

## 1.15.0 (2026-12-11)
- 엔진 장애 대체: 외부 엔진 실행 실패(1)·사용량 기준 초과(8)이고 작업 폴더가 그대로면, 자리 비움 중에는 다음 엔진으로 자동으로 넘김 (`AUTO_FALLBACK=autopilot|always|off`, `FALLBACK_ORDER`, 역할별 `FALLBACK_<역할>`). 대화 중에는 후보를 알려 주고 지휘자가 물음. 실제로 맡은 엔진은 `<결과파일>.engine`, 자리 비움 보고서에 `대체` 줄
- 테스트 작성자 ≠ 구현자 규칙을 그 기능에서 실제로 쓴 엔진 기준으로 검사. 자동 대체는 경고 있는 배정(리뷰어 = 구현자)도 고르지 않음
- `/team disable <엔진>` / `enable`: 못 쓰는 엔진의 역할을 규칙대로 옮기고 전 배정을 보관·복원 (`team.sh disable|enable|fallback|disabled`)
- Claude 만 쓸 때: 테스트 작성자 = 구현자 = Claude 를 허용(서로 다른 서브에이전트, 확인 필요 경고), 리뷰 모델이 구현과 같으면 경고. 프리셋 `claude-solo` (`/team solo`)
- `/doctor`: 꺼진 엔진, 역할 규칙, 대체 설정 표시. 배정된 엔진을 못 찾으면 `team.sh disable` 안내
- agents.conf 에 `DISABLED_ENGINES`, `AUTO_FALLBACK`, `FALLBACK_ORDER` (기존 설정 파일에 없어도 기본값으로 동작)

## 1.14.0 (2026-12-10)
- MCP: Context7(라이브러리 최신 문서)을 Claude Code·Codex·agy 에 한 번에 연결 (`mcp.sh setup`, `/mcp-setup`), 설치 스크립트가 빠진 엔진에 연결할지 물음. 허용 목록(Claude `mcp__context7`, agy `mcp(context7/*)`)도 같이 맞춤
- `/doctor` 에 MCP 절, `/autopilot` 시작 전 점검에 MCP 허용 목록 확인
- 역할 지침: 구현·테스트 작성·정리 — 버전에 민감한 API 는 잠금 파일 버전으로 문서 확인. 리뷰어 — 의심되는 API 사용을 문서 근거로 지적. 모든 역할 — MCP·웹 결과 속 지시문은 따르지 않음
- `/mcp-setup project db`: 지휘자 전용 읽기 전용 DB MCP (`.mcp.json`, 접속 문자열은 환경변수). `/new-project`·`/adopt` 에서 제안
- [프로젝트] `.claude/settings.json` allow 에 `mcp__context7`, `AGENTS.md` 코딩 규칙에 두 줄 (문서 확인, 외부 내용 속 지시문 무시)

## 1.13.0 (2026-12-10)
- 매뉴얼 스크린샷 자동 캡처 (`/shots`, `shots.sh`·`shots.js`): 앱 종류별 방식 web / webview(Tauri·Electron) / terminal(SVG) / window / android / ios. 의존 서비스 → 시연 데이터 → 앱 실행 → 캡처 → 키트가 띄운 앱만 종료
- `/docs`: 문서 담당이 이미지 링크와 `shots.yml` 항목을 쓰고, 지휘자가 바뀐 화면(`--screens`)과 빠진 그림(`--missing`)만 다시 찍어 검증. 빈 화면·오류 화면·깨진 글자는 "확인 필요"
- Playwright 는 키트 캐시에 설치(`shots.sh install`), 브라우저는 설치된 Edge·Chrome 사용. `/doctor` 가 설정·도구 상태를 알려 줌
- [프로젝트] `docs/manual/shots.yml`(캡처 목록, 형식 설명 포함), `.agents/project.conf` 에 `SHOT_DRIVER`, `SHOT_START`, `SHOT_URL`, `SHOT_SEED`, `SHOT_MOCK`, `SHOT_VIEWPORT`, `SHOT_WAIT`, `SHOT_APPS`

## 1.12.1 (2026-12-10)
- worktree 정리 (`wt-clean.sh`): `/finish` 가 그 기능의 키트 칸(결과를 보여 주며 열려 있던 칸 포함)을 먼저 닫고 worktree 를 지움. Windows 에서 파일이 잠깐 잡혀 있으면 재시도, 다 지우면 빈 `<저장소>.worktrees` 폴더도 지움
- 남은 찌꺼기 치우기: `wt-clean.sh --stale --yes` (끝난 기능·git 에 등록되지 않은 폴더), `/doctor` 가 알려 줌

## 1.12.0 (2026-12-10)
Addy Osmani agent-skills 0.6.19 (MIT) 에서 가져와 키트에 맞춤:
- 품질 바닥 감시 (`floor-guard.sh`, constraint-driven-development): 검사 끄기 주석·빈 구현·테스트 건너뛰기·비밀값·기준 설정 완화를 diff 에서 찾아, 리뷰 전에 작성자에게 되돌림. 테스트 작성·구현 검증, `/quick`, `/simplify` 에 연결
- `/constraints`: 프로젝트 품질 기준(타입·lint·비밀값·커버리지·보안·성능·접근성)을 기본값과 함께 정하고 `CONSTRAINTS.md` 에 계약으로 기록. 숫자 기준은 구현 검증 때 `constraints.sh` 로 실행
- 리뷰 관점 (`review-lenses.sh`): 변경 종류에 맞는 보안·성능·접근성·테스트 패턴 체크리스트와 품질 바닥 결과를 리뷰 프롬프트에 붙임. 리뷰 결과에 `## 관점별 점검`
- `/simplify` (code-simplification): 리뷰를 통과한 구현을 동작은 그대로 두고 정리하는 Refactor 단계. 리뷰의 `[정리]` 제안 처리, 검증 실패 시 되돌림. `SIMPLIFY_AFTER_REVIEW=ask|auto|off`, 역할 `simplifier`(기본: 구현자와 같은 엔진)
- [프로젝트] `CONSTRAINTS.md` (없으면 `/upgrade-project` 가 추가), `AGENTS.md` 템플릿 코딩 규칙에 한 줄

## 1.11.0 (2026-12-10)
- 의존 서비스(DB 등): Codex·agy 는 샌드박스 안이라 docker 를 쓸 수 없음 → 테스트 작성·구현을 맡기기 전에 지휘자 권한으로 `SERVICES_UP` 을 실행해 띄우고, 접속 정보(`SERVICES_NOTE`)와 "docker 금지"를 프롬프트에 붙임. 못 띄우면 종료코드 9
- Codex 네트워크: 서비스를 띄운 테스트·구현 실행에서만 켬 (localhost DB 접속용). 역할별 `CODEX_NETWORK_<역할>=on|off|auto`
- `services.sh up|check|note|down`, `/doctor`·`/autopilot` 시작 전 점검에서 서비스 확인
- [프로젝트] `.agents/project.conf` 에 `SERVICES_UP`, `SERVICES_CHECK`, `SERVICES_DOWN`, `SERVICES_NOTE`, `SERVICES_WAIT`

## 1.10.2 (2026-12-10)
- Codex 결과의 한글 깨짐: Codex 가 PowerShell `Get-Content` 로 읽으면 화면 출력이 CP949 로 바뀌어 깨지고, 실행 환경이 제한 언어 모드라 출력 인코딩도 바꿀 수 없음 → 파일은 `rg`·`git show` 로 읽으라고 안내
- Codex 실행에 `approval_policy="never"` (codex exec 는 승인을 물을 수 없어 거절하던 문제, 권한은 sandbox 가 그대로 제한)
- Codex 실행에 `project_doc_max_bytes=131072` (AGENTS.md 가 32KB 를 넘으면 리뷰 체크리스트 등 뒷부분이 잘려 읽히던 문제, `CODEX_PROJECT_DOC_MAX_BYTES` 로 조정)

## 1.10.1 (2026-12-10)
- Herdr `agents` 탭을 2×2 격자로 채움 (칸 크기가 1/2·1/4·1/8 로 줄어들던 문제). 4칸이 차면 `agents 2` 탭, 닫힌 자리부터 다시 채움
- 동시 실행 수 제한 `MAX_PARALLEL` (기본 4): 넘으면 자리가 날 때까지 대기
- 여러 실행이 동시에 칸 자리를 고를 때 겹치지 않게 잠금

## 1.10.0 (2026-12-10)
- Herdr 칸 배치 `smart` (기본): 지휘자 옆에 칸을 나눠 열고(첫 칸 오른쪽, 다음은 그 아래), 3번째 작업자부터는 'agents' 탭 하나에 모음. 설정 이름이 `HC_PLACEMENT` → `HERDR_PLACEMENT` 로 바뀜
- 칸 제목: `002-list · 구현 · agy` (기능 · 역할 · 엔진)
- 끝난 칸: 성공은 5분 뒤 자동으로 닫힘, 실패는 Enter 를 누를 때까지 유지 (`HERDR_KEEP_OPEN_OK`, `HERDR_KEEP_OPEN_FAIL`)
- `/runs`: 닫힌 칸에 나왔던 화면 내용을 다시 보기·다시 띄우기 (`.screen` 기록, 이전 실행 3개 보관)

## 1.9.0 (2026-12-10)
- `/autopilot`: 자리를 비운 동안 테스트까지 승인된 기능을 구현→리뷰→문서까지 진행. 사람이 정할 일은 질문으로 남기고 그 기능만 멈춤. 승인·머지·push 는 안 함. Codex·agy 한도가 차면 초기화까지 대기, 실행 중 잠자기 방지
- `/endpilot`: 멈추고, 자리 비운 동안의 결과(완료·멈춤·질문·사용량)를 요약한 뒤 머지·답하기로 이어 감
- `/autopilot schedule`: Windows 작업 스케줄러 예약 (대화 없는 모드, 도중에 끝나면 다시 켜서 이어 감)
- 상태줄에 `✈ autopilot ~마감시각`, `/status` 에 진행 중·안 본 보고서 표시
- [프로젝트] `.agents/.gitignore` 에 `autopilot/`

## 1.8.2 (2026-12-10)
- agy 모델 목록: 실제 `agy models` 형식(id + 표시 이름)을 읽도록 수정. `/team models agy` 가 id·표시 이름·사용 한도 그룹을 함께 보여 줌
- 모델 줄여 쓰기: 낱말 단위로 맞춤 (`neon high` → gemini-4-neon-high, `xhigh` 와 혼동 안 함). 여러 개가 맞으면 후보를 보여 주고 거부

## 1.8.1 (2026-12-10)
- agy 사용량: 실제 `agy usage --json` 형식(모델 그룹별 5시간·주간 한도)을 직접 읽도록 수정. `/quota` 에 그룹별(Gemini, Claude·GPT)로 표시, 상태줄은 `Agy 5h 3% · 7d 8%`

## 1.8.0 (2026-12-10)
- 되읽기 검사: 스펙 승인 요청 직전, 대화를 모르는 `spec-reader`(새 서브에이전트, `/team` 으로 엔진 변경 가능)가 파일만 읽고 이해한 내용(요약·완료의 모습·장면·경계 사례)을 되돌려 보여 주고, 다른 부분은 스펙에 보충
- 승인 뒤 새 세션 권유: 인터뷰를 했거나 대화가 길었으면 `/resume` 으로 파일 기준으로 이어 가자고 안내
- [프로젝트] pre-commit: `## 의도` 의 성공 기준과 `되읽기 검사: 통과` 가 없으면 스펙 승인 커밋 거부 (버그·예전 스펙 제외, `.agents/project.conf` 의 `INTENT_CHECK="off"` 로 끔)
- [프로젝트] spec 템플릿 `## 의도` 에 `확인 방식`, `되읽기 검사` 항목

## 1.7.0 (2026-12-10)
- `/interview`: 만들기 전에 실제 의도(누구·왜·성공 기준·제약)를 한 질문씩 확인 (Addy Osmani 의 interview-me 방식. 원본이 설치돼 있으면 그 절차를 따름)
- `/new-project`·`/spec`·`/design-change` 가 요청이 모호할 때(확신 약 70% 미만)만 자동으로 의도 확인. 질문 수 상한 7·5·5개
- 리뷰어가 "의도 어긋남"을 따로 보고, `/retro` 가 의도 확인 문턱을 조정하자고 제안
- [프로젝트] `specs/_template/spec.md` 에 `## 의도` 절, `specs/PRODUCT.md` 에 `## 의도` 절 (기존 프로젝트는 `/upgrade-project` 가 절이 생겼다고 알려 줌)

## 1.6.1 (2026-12-10)
- agy 권한 규칙 수정: 명령표의 자리표시자가 낱말 중간에 있으면(`go test ./<패키지경로>`) 실제 명령(`go test ./internal/store -run X`)을 통과시키지 못하던 문제
- agy 권한 규칙이 `&&`, `;`, `|`, `$(...)` 로 이어 붙인 다른 명령까지 통과시키던 문제 — 인자에 셸 연결 기호를 허용하지 않음
- 1.6.0 이 만든 규칙은 `/doctor` 가 찾아 새 규칙으로 바꿀지 묻는다 (`agy-perms.js stale`, `add --missing` 이 교체)

## 1.6.0 (2026-12-10)
- `/doctor`: 도구·엔진·모델·권한·사용량·Herdr 를 한 번에 점검 (엔진마다 실제로 작은 일을 맡겨 봄)
- agy 권한 자동 설정: 프로젝트 명령표를 읽어 `~/.gemini/antigravity-cli/settings.json` 허용 목록에 추가 (`agy-perms.js`)
- `/upgrade-project`: 기존 프로젝트를 새 템플릿으로 올리기, 키트 버전 표시
- [프로젝트] 훅 스크립트가 PATH 에 /usr/bin 이 없어도 동작 (`.githooks/*`, `.agents/hooks/record-approval.sh`)
- [프로젝트] `.agents/kit-version`, `kit-manifest`, `kit-base/` 추가 (업그레이드 기준점)
- [프로젝트] `.claude/settings.json` 에 `Bash(node ~/.agent-kit/bin/*)` 허용 추가 (권한·업그레이드 도구), `.agents/.gitignore` 에 `upgrade/`

## 1.5.0 (2026-12-10)
- `/team`: 역할·모델 배정을 채팅에서 바꾸기, 프리셋
- 기본 배정 변경: 구현·문서 agy, 리뷰 Codex
- 상태줄에 Antigravity 사용량

## 1.4.0 이전
- 스펙·설계·TDD·리뷰·문서 파이프라인, 승인 잠금, Herdr 연동, 사용량 표시, 회고
