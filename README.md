# AI공방

**AI공방(AIgongbang)**은 여러 AI 엔진의 개발 작업을 한곳에서 관리하고 PC와 휴대폰에서 이어서 작업하는 도구입니다. 이전 이름은 Agent Kit입니다.

Claude Code, Codex, Antigravity, GitHub Copilot 중 하나로 개발을 지휘하고 테스트 작성, 구현, 리뷰, 문서 작업을 역할별로 나눕니다. `ak`로 연 세션에서 키트 규칙과 스킬을 불러옵니다. 프로젝트의 Git 보호 훅은 세션 밖에서도 작동합니다.

## 설치

1.110.0부터 기본 설치 위치는 `~/.aigongbang`입니다. 기존 `ak`·`agb` 명령과 `/ak:*` 스킬은 그대로 사용할 수 있습니다. [기존 설치 이전 안내](docs/setup.md#기존-설치-이전)를 먼저 읽어 주세요.

[최신 릴리스](https://github.com/jgj0812/aigongbang/releases/latest)의 ZIP을 풀고 해당 폴더에서 실행하세요. Git 2.31 이상, Bash 4 이상, Node.js 18 이상이 필요합니다.

| 환경 | 설치 전 확인 | 설치 |
|---|---|---|
| Windows PowerShell | `.\install.ps1 -CheckOnly` | `powershell -ExecutionPolicy Bypass -File .\install.ps1` |
| macOS·Linux·Git Bash | `bash install.sh --check-only` | `bash install.sh` |

사용할 엔진에 로그인한 뒤 새 터미널에서 프로젝트 폴더로 이동하세요. `ak`로 엔진을 고르거나 `ak claude`, `ak codex`, `ak agy`, `ak copilot`으로 바로 엽니다.

## 첫 작업

| 세션에서 할 일 | Claude Code·Antigravity·Copilot | Codex |
|---|---|---|
| 설치 점검 | `/ak:doctor` | `$ak:doctor` |
| 빈 폴더에서 시작 | `/ak:new-project 가족 일정 앱` | `$ak:new-project 가족 일정 앱` |
| 기존 저장소에 적용 | `/ak:adopt` | `$ak:adopt` |
| 기능 요청 | `/ak:spec 일정 검색` | `$ak:spec 일정 검색` |
| 진행 중인 작업 재개 | `/ak:resume` | `$ak:resume` |
| 다음에 무엇을 할지 모를 때 | `/ak:status` (또는 "다음 뭐 해?") | `$ak:status` |

스킬은 일을 마칠 때 `다음: …` 줄로 바로 칠 명령을 알려 줍니다. 명령 이름을 몰라도 "버그 고쳐 줘", "사용량 보여 줘"처럼 말하면 맞는 스킬이 불립니다.

## 상황별 스킬 지도

| 상황 | 세션 명령 (Codex 는 `/ak:` 대신 `$ak:`) |
|---|---|
| 새 기능·큰 변경 / 버그 / 사소한 수정 | `/ak:spec` / `/ak:bugfix` / `/ak:quick` |
| 개발이 아닌 일 (번역·기획서·보고서, 그 밖의 일은 즉석 편성) | `/ak:task` · 작업 폴더는 `/ak:new-project` 에서 "작업 폴더" 선택 |
| 승인 (직접 입력) | `/ak:approve <id>` |
| 테스트 → 구현 → 리뷰 → 정리 → 문서 | `/ak:write-tests` → `/ak:implement` → `/ak:review` → `/ak:review simplify` → `/ak:docs` |
| main 반영 · GitHub 올리기·머지 (직접 입력) | `/ak:finish <id>` · `/ak:push` · `/ak:merge` |
| 현황·다음 할 일 / 실행 계획 | `/ak:status` / `/ak:status plan` |
| 끊긴 작업 이어 하기 / 복구 지점 | `/ak:resume` / `/ak:resume checkpoint` |
| 자리 비울 때 / 돌아왔을 때 | `/ak:autopilot` / `/ak:autopilot end` |
| 남은 사용량 / 위임 예산 / 위임 통계 | `/ak:quota` / `/ak:quota budget` / `/ak:quota stats` |
| 역할별 엔진·모델 | `/ak:team` |
| 진행 방식 / 전문 팩 / 설정 추천 | `/ak:workflow` / `/ak:workflow pack` / `/ak:workflow recommend` |
| 설치·실행이 이상할 때 | `/ak:doctor` |

모든 명령은 [작업별 명령](docs/commands.md)에 있습니다.

## 기능 하나가 흐르는 방식

1. 스펙과 설계, 구현 순서를 함께 검토하고 승인합니다.
2. 별도 역할이 작성한 테스트를 확인하고 승인합니다.
3. 기능별 작업 폴더에서 구현하고 전체 테스트를 실행합니다. 기본 설정에서는 독립 리뷰 후 매뉴얼과 변경 이력을 갱신합니다.
4. 병합 전 결과를 확인합니다. 원격 푸시와 병합에는 별도 사용자 명령이 필요합니다.

**승인할 때마다** 안내받은 ID로 `/ak:approve 003-search` 또는 Codex의 `$ak:approve 003-search`를 직접 입력하세요. [진행 설정](docs/workflow.md#프로젝트별-진행-방식)에서 리뷰를 생략해도 승인과 테스트 보호는 유지됩니다.

## 자세한 문서

| 문서 | 내용 |
|---|---|
| [작업별 명령](docs/commands.md) | 기능·버그·문서·GitHub 작업, 예산과 현황 예시 |
| [설치와 프로젝트 관리](docs/setup.md) | 설치 옵션, 프로젝트 갱신, 보호 훅, 제거, 폴더 구조 |
| [업데이트와 배포](docs/releases.md) | 다운로드 검증, `ak update`, 롤백, 자동 시험과 AI공방 앱 배포 |
| [평가](docs/evaluation.md) | 스킬·프리셋 비교와 리뷰 품질 |
| [docs/workflow.md](docs/workflow.md) | 승인 잠금, 의도 확인·되읽기 검사, 설계 문서, 설계 변경, 품질 기준, 문서화·스크린샷, 버그, 사소한 변경, GitHub 연동, 회고 |
| [docs/engines.md](docs/engines.md) | `/team` 과 프리셋, 못 쓰는 엔진, 설정 파일, 사용량, Codex·Antigravity·Copilot 지휘자, agy 주의, 의존 서비스(DB), MCP |
| [docs/autopilot.md](docs/autopilot.md) | 자리 비움 실행과 예약, 중단했다가 이어 하기 |
| [docs/watching.md](docs/watching.md) | 진행 화면 보기: 로그, Herdr 칸과 배치, `/status runs`, 서브에이전트 |
| [docs/remote.md](docs/remote.md) | AI공방(`agb`) — Windows·macOS·Linux 로그인 자동 시작, 작업 공간 화면(프로젝트마다 키트 지휘자·키트 없는 엔진·셸 칸, 왼쪽 목록으로 오가기), 폰·웹 작업 공간 카드·네 엔진 웹 채팅 모드·질문 및 승인 카드, 작업 상태·사람 필요 감지, 다른 창(`agb attach`)에서 이어 하기, 기기 연결, 휴대폰 알림, WireGuard·Tailscale HTTPS |
| [docs/troubleshooting.md](docs/troubleshooting.md) | 처음 써볼 때 확인할 것, fnm·nvm, 한글 깨짐 |
| [kit/reference/agents-conf.md](kit/reference/agents-conf.md) | `agents.conf` 의 모든 설정과 기본값 |

## 라이선스

[MIT](LICENSE)
