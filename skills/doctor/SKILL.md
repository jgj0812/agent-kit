---
name: doctor
description: 사용자가 "점검", "진단", "왜 안 돼", "키트 고장 난 것 같아", "엔진 잘 되는지 봐 줘" 라고 할 때 쓴다. agent-kit 종합 점검 — 기본 도구, 키트 설치, 엔진 실행 파일과 모델, 사용량 조회, agy 권한, 프로젝트 키트 버전, Herdr 를 확인하고, 외부 엔진(codex·agy·copilot)마다 실제로 작은 일을 맡겨 파일 쓰기·한글·명령 실행이 되는지 본다. 설치·재설치 뒤, 엔진을 새로 깔거나 바꾼 뒤, 위임이 이상하게 실패할 때 사용한다.
argument-hint: "[quick | herdr | --fix [--dry-run]]"
---

# /doctor — 키트 점검

- `--prerequisites` 요청은 `ak doctor --prerequisites`로 설치 환경만 확인한다. `--json`을 함께 요청하면 그대로 전달한다. 결과와 수동 설치 방법을 안내하고 종료한다.

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다.

## 1. 실행
- 사용자가 `--fix --dry-run`을 요청하면 `ak doctor --fix --dry-run`으로 복구 예정 항목만 보여 준다. `--fix`를 요청하면 `ak doctor --fix`를 실행하고 복구·재검사 건수, 백업 경로, 직접 확인할 항목과 실패를 보고한다. 두 경우 모두 여기서 끝낸다. 다른 옵션을 함께 받으면 자동 복구를 실행하지 말고 사용법을 안내한다.
- 인자 `quick` 이면 실제 실행 없이: `bash ~/.agent-kit/bin/doctor.sh --quick`
- 그 외: 실제 실행까지 한다. 1~3분 걸리고 엔진마다 사용량을 조금 쓴다고 한 줄 알린 뒤 실행한다.
  ```bash
  bash ~/.agent-kit/bin/doctor.sh            # Herdr 안이면 인자 herdr 일 때만 --herdr 를 붙인다
  ```
  현재 폴더가 키트 프로젝트면 그 프로젝트 기준으로 권한·버전을 본다.

## 2. 보고
- 결과를 **표 하나**로 요약한다: 항목 | 상태(✔ ⚠ ✖) | 내용 | 조치. 정상 항목이 많으면 "정상 N개" 한 줄로 묶고 ⚠ ✖ 만 행으로 보여 준다.
- 표 아래에 **켜고 끄는 선택 기능**은 정상이어도 한 줄로 켜짐/꺼짐을 보여 준다 (묶어서 감추지 않는다): `ak claude`·`ak codex`·`ak agy` 상태줄(`ak statusline`)과 Codex 선택지 질문 창, 매뉴얼 스크린샷 자동 캡처, 꺼진 엔진, 엔진 장애 대체(AUTO_FALLBACK). 예: `선택 기능: 상태줄(Claude·Codex·Agy 모두 켜짐) · Codex 선택지 질문 창 꺼짐(conductor-setup.js codex --choices) · 스크린샷 자동 캡처 꺼짐 · 장애 대체 autopilot`
- 종료코드: 0 모두 정상 / 10 경고만 / 1 실패 있음.
- ✖ 마다 원인 추정을 한 줄 덧붙인다. 실제 실행 실패면 `<기록 파일>` 의 `.log`·`.err` 끝부분을 읽고 판단한다 (예: "agy 가 git status 실행을 승인 없이 거부함 → 권한 문제").

## 3. 고칠 수 있는 것은 제안 → 승인 → 실행
사용자에게 묻고(AskUserQuestion, 여러 개면 multiSelect) 승낙한 것만 한다. 스스로 고치지 않는다.

| 문제 | 조치 |
|---|---|
| 키트 플러그인·스킬·승인 훅 누락 | `ak doctor --fix --dry-run`으로 변경할 파일을 보여 주고 승낙하면 `ak doctor --fix` 실행 |
| agy 권한 부족 또는 예전 키트 규칙 (5번 항목) | `node ~/.agent-kit/bin/agy-perms.js missing --project "<프로젝트>" --why` 로 추가될 규칙과 이유를 보여 주고, 예전 키트 규칙이 있으면 `agy-perms.js stale` 로 함께 보여 준다. 승낙하면 `node ~/.agent-kit/bin/agy-perms.js add --missing --project "<프로젝트>"` (빠진 규칙 추가 + 예전 키트 규칙 교체, 설정 파일은 자동 백업됨) |
| 프로젝트 키트 버전 낡음/없음 | `/upgrade-project` 실행 제안 |
| git 훅 꺼짐 | `git config core.hooksPath .githooks` |
| 역할 배정 규칙 위반, 없는 모델 | `/team` 으로 안내 (어떻게 바꾸면 되는지 한 가지 제안) |
| 실행 파일 못 찾음 | 설치 명령 또는 `agents.conf` 의 `*_BIN` 경로 지정을 안내 (`(Get-Command <이름>).Source` 로 경로 확인) |
| 키트 상태줄 실행 실패 또는 출력 형식 오류 | 해당 엔진의 `node ~/.agent-kit/bin/check-statusline.js claude` · `codex` · `agy` · `copilot` 결과 확인 후 재설치 안내 |
| 실제 실행에서 한글 깨짐 | Windows "Beta: 세계 언어 지원을 위해 Unicode UTF-8 사용" 설정을 안내 (키트 저장소 docs/troubleshooting.md) |

고친 뒤에는 해당 부분만 다시 확인한다 (권한이면 `doctor.sh` 를 다시 돌려 8번 항목 확인).

## 4. 알려 줄 것
- 사용량 조회에서 agy 가 "형식을 해석하지 못함" 이면, 사용자에게 PowerShell 에서 `agy usage --json` 결과를 붙여 달라고 해서 키트 개선에 쓴다.
- 모델 목록을 못 읽으면 `agy models` 출력을 붙여 달라고 한다.
- Codex 가 npm 버전이면 독립 설치를 권하는 경고가 나온다 (Node 버전 변경에 영향받지 않게).
