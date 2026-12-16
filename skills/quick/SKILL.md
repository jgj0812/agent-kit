---
name: quick
description: 사용자가 "오타 고쳐 줘", "문구만 바꿔", "이 값만 바꿔 줘", "패치 버전 올려", "간단한 거 하나" 라고 할 때 쓴다. 사소한 변경(오타, 문구, 설정값, 의존성 패치 버전, 주석·포맷, 명백한 한 줄 수정)을 가볍게 처리한다. 테스트 실행과 짧은 확인만 하고, 기준을 넘으면 멈추고 /bugfix 나 /spec 으로 넘긴다.
argument-hint: "[바꿀 내용]"
---

# /quick

요청: $ARGUMENTS

## 1. 기준 확인 — 하나라도 해당하면 quick 이 아니다
| 해당하면 | 대신 쓸 것 |
|---|---|
| 사용자가 보는 **동작**이 바뀐다 (문구·오타 수정은 괜찮음) | `/spec` 또는 `/bugfix` |
| 테스트를 고치거나 새로 써야 한다 | `/bugfix` (버그) / `/spec` (기능) |
| 설계 문서·스펙과 다른 결과가 된다 | `/design-change` |
| 새 의존성 추가, 메이저 버전 업그레이드 | `/spec` |
| 변경 파일이 5개를 넘거나, 원인 파악이 필요한 수정이다 | `/bugfix` |

판단 결과를 한 줄로 말하고 시작한다. 애매하면 사용자에게 묻는다.

## 2. 작업 (메인 체크아웃)
WORKFLOW.md에 따라 고유한 quick 작업 ID로 설정을 귀속하고 저널에 기록한다. 먼저 **원격 동기화**: `ak github sync` — 연동이 꺼져 있으면(`AK_SYNC=off`) 아무것도 하지 않는다. 결과 처리는 `~/.agent-kit/GITHUB.md`.
```bash
git switch main && git switch -c quick/<짧은-이름>
```
- `quick/*` 브랜치는 테스트·설계 문서·스펙 변경이 훅으로 막혀 있다. 막히면 기준을 넘은 것이니 멈추고 1단계 표대로 안내한다.
- 변경 후 전체 테스트·lint·빌드를 실행해 통과를 확인한다.
- 작업 중 기준을 넘는 것을 발견하면(생각보다 큰 수정) 멈추고, 지금까지 한 것을 보여준 뒤 어떤 흐름으로 옮길지 묻는다.

## 3. 확인
- diff 를 직접 다시 읽고 의도하지 않은 변경이 없는지 확인한다.
- `bash ~/.agent-kit/bin/floor-guard.sh` (main...HEAD) — 위반이 있으면 고친다. `bash ~/.agent-kit/bin/constraints.sh check 검증` 도 통과해야 한다.
- **코드 로직이 바뀐 경우**(문서·문구·설정값만이 아닌 경우) WORKFLOW.md의 review 설정을 적용한다. 생략이면 사유와 검증 결과를 저널에 review-skipped로 남기고 정리도 생략한다. 미해결 수정 요구가 있으면 생략·머지 금지. 실행 시에만 REVIEWER 에게 짧은 리뷰를 맡기고 review 3절의 근거 판정과 이의 처리 기준을 사용한다. 결과는 저널에 남긴다. 프롬프트: `ROLE: reviewer` + "빠른 리뷰: 이 diff 만 본다 (스펙 없음). 의도하지 않은 동작 변경과 명백한 결함만 지적한다." + `git diff main...HEAD`.
- 사용자에게 보이는 변경(문구, 오타)이면 `CHANGELOG.md` 의 `[Unreleased]` 에 한 줄 추가 (변경/수정).

## 4. 머지
변경 요약(파일, diff 요약, 테스트 결과, 리뷰 결과)을 보여주고 머지 여부를 묻는다. 동의하면:
```bash
git switch main && git merge --no-ff quick/<짧은-이름> -m "chore: <요약>" -m "Agent-Kit: quick" && git branch -d quick/<짧은-이름>
```

## 웹 UI

웹 UI 변경 시 `~/.agent-kit/reference/frontend.md`에 따라 설계와 구현 화면을 대조하고 구현 폴더에서 `ak browser-test '<id>' --ui`를 실행한다. 미검증 사유를 보고하고 필수 E2E·품질 검사를 유지한다.
