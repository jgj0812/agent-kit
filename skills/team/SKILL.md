---
name: team
description: 역할별 담당 엔진(claude·codex·agy·copilot)과 모델을 보여 주고 바꾼다. 프리셋으로 배정을 한 번에 바꾸거나 지금 배정을 프리셋으로 저장한다. 사용자가 "구현은 claude 로", "리뷰를 agy 에게", "구현은 copilot 한테", "문서는 carbon low 로", "모델 바꿔", "역할 바꿔", "배정 보여 줘" 처럼 말할 때, 그리고 "agy 못 써", "codex 다시 돼", "Claude 만 쓸래" 처럼 엔진을 끄고 켤 때도 사용한다. 설치 환경에 맞는 팀 추천과 단독 구성은 auto 로 처리한다.
---

# /team — 역할·모델 배정

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. 배정은 `~/.agent-kit/agents.conf` 에 저장되고, **설정 파일은 직접 고치지 말고 항상 아래 스크립트로 바꾼다** (규칙 검사와 모델 이름 확인을 거친다).

```bash
T="bash $HOME/.agent-kit/bin/team.sh"
```

## 설치 환경에 맞추기 (`/team auto`)

`$T auto` 로 후보와 변경될 역할을 보여 준다. 설치 여부는 로그인 성공을 보장하지 않는다. 단독 구성은 역할별로 별도 실행하며 교차 검증에 한계가 있음을 설명한다. 추천 적용, 직접 설정, 현재 설정 유지 중 사용자가 고르게 한다. 추천 적용을 선택한 경우에만 `$T auto --yes` 를 실행하고 `$T show` 로 확인한다. 직접 설정은 아래 역할 선택 절차를 따른다. 후보가 없으면 로그인과 사용 중지 상태를 점검한다.

## 인자 없이 (`/team`)
1. `$T show` 결과를 표로 보여 준다 (역할 · 엔진 · 모델 · 추론 강도). 괄호 안 모델은 역할별 지정이 없어 엔진 기본값을 쓴다는 뜻이다.
2. `bash ~/.agent-kit/bin/usage.sh` 로 사용량을 한 줄 요약해 덧붙인다 (어느 엔진이 여유 있는지 판단 근거).
3. 무엇을 바꿀지 **AskUserQuestion** 으로 묻는다:
   - "역할의 엔진 바꾸기" / "역할의 모델 바꾸기" / "프리셋 적용" / "지금 배정을 프리셋으로 저장"
   - "역할의 엔진 바꾸기"·"역할의 모델 바꾸기" 는 역할을 **두 단계**로 고른다. 역할 8개를 한 질문에 넣지 않는다 — 선택지 수 제한으로 뒤쪽 역할(GitHub 등)이 빠진다.
     ① 역할 묶음: `작성: 테스트·구현·정리` / `검토: 리뷰·설계 검토·되읽기` / `문서·GitHub`
     ② 고른 묶음 안의 역할 (test-writer·implementer·simplifier / reviewer·design-reviewer·spec-reader / doc-writer·github). 선택지 설명에 지금 엔진·모델을 붙인다.
   - 엔진 선택지는 claude·codex·agy·copilot 중 **지금 엔진을 뺀** 것으로 만든다. `custom` 은 사용자가 직접 입력.
   - 모델 선택지는 `$T models <엔진>` 결과에서 만든다 (최대 4개, 나머지는 사용자가 직접 입력).

## 인자가 있으면 바로 처리
| 사용자 입력 예 | 실행 |
|---|---|
| `/team implementer claude` | `$T set implementer claude` |
| `/team reviewer agy neon high` | `$T set reviewer agy "neon high"` (엔진과 모델을 함께, 여러 낱말이면 따옴표) |
| `/team model doc-writer carbon low` / "문서는 carbon low 로" | `$T model doc-writer "carbon low"` |
| `/team model implementer default` | 역할별 모델 지정을 지우고 엔진 기본값으로 |
| `/team implementer copilot` / "구현은 copilot 한테" | `$T set implementer copilot` (GitHub Copilot CLI. 지휘는 `ak copilot` 으로 따로 연다) |
| `/team github claude` / "GitHub 일은 claude 로" | `$T set github claude` (github 역할: PR 초안·CI 분석·PR/이슈 정리, 읽기 전용. 비워 두면 Copilot 이 있으면 copilot) |
| `/team preset` | `$T preset list` 를 보여 주고 고르게 한다 |
| `/team preset save-claude` | `$T preset apply save-claude` |
| `/team save my-team` | `$T preset save my-team "<사용자 설명>"` (프리셋 이름은 영문·숫자·`-`·`_`만) |
| `/team models` | `$T models` |
| "agy 못 써", "codex 로그인 안 돼", `/team disable agy` | `$T disable agy` — 그 엔진의 역할을 규칙에 맞게 다른 엔진으로 옮기고, 전 배정은 보관 |
| "agy 다시 돼", `/team enable agy` | `$T enable agy` — 보관해 둔 배정으로 되돌림 |
| "Claude 만 쓸래", `/team solo` | `$T preset apply claude-solo` (확인 필요 경고가 나오면 아래 4번 처리) |
| "Codex 만 쓸래", `/team codex-solo` | 지휘자가 Codex 면 `$T conductor codex codex-solo`, Antigravity 면 `$T conductor agy codex-solo`, Copilot 이면 `$T conductor copilot codex-solo`, Claude 면 `$T preset apply codex-solo` (확인 필요 경고 → 아래 4번) |
| "Codex 로 지휘할 때 배정", "agy 로 지휘할 때 배정", "Copilot 으로 지휘할 때 배정", `/team conductor` | `$T conductor` 로 지금 상태를 보여 주고, 바꾸려면 `$T conductor codex <프리셋>` (권장 `codex-conductor`), `$T conductor agy <프리셋>` (권장 `agy-conductor`) 또는 `$T conductor copilot <프리셋>` (권장 `copilot-conductor`), 끄려면 `$T conductor <codex|agy|copilot> off` |

역할 이름은 한국어로 말해도 된다: 테스트=test-writer, 구현=implementer, 리뷰=reviewer, 문서=doc-writer, 설계 검토=design-reviewer, 되읽기=spec-reader, 정리=simplifier, GitHub=github. 모델은 줄임말(`neon high`, `sonnet medium`, 표시 이름 `Gemini 4 Carbon (Low)`)도 되고, 낱말이 모두 맞는 모델이 하나뿐이면 스크립트가 실제 id 로 바꾼다. 여럿이면 후보를 보여 주며 종료코드 4 로 거부하므로, 후보를 선택지로 보여 주고 다시 실행한다 (이때는 `--yes` 를 붙이지 않는다).

agy 모델 고르기: `$T models agy` 는 `id  표시 이름  그룹` 으로 나온다. 선택지가 많으므로 두 번에 나눠 묻는다 — ① 모델 계열(Neon / Carbon / Hydrogen / Orchestrator / Claude Opus / Claude Sonnet 중 목록에 있는 것) ② 추론 강도(Low / Medium / High / XHigh 중 그 계열에 있는 것). agy 는 **그룹마다 사용 한도가 따로**라서(Gemini 그룹 / Claude·GPT 그룹), 한쪽 한도가 빠듯하면 다른 그룹 모델이 대안이 된다고 함께 알린다.

copilot 모델 고르기: Copilot CLI 는 모델 목록 명령이 없어 `$T models copilot` 이 안내만 낸다. 사용자에게 copilot 안의 `/model` 에서 본 이름(예: `gpt-5.4`, `auto`)을 물어 `$T model <역할> <이름>` 으로 그대로 저장한다 (스크립트가 이름을 확인할 수 없으니, 저장한 뒤 이름이 틀리면 실제 위임 때 실패한다고 알린다).

## 종료코드 처리
- `0` → 바뀐 결과 한 줄과 `$T show` 표를 보여 준다.
- `3` 규칙 위반(테스트 작성자 = 구현자) → 저장되지 않았다. 이유를 전하고, 대신 가능한 배정을 1~2개 제안한다 (예: 구현을 claude 로 바꾸고 싶으면 테스트를 codex/agy 로).
- `4` 확인 필요 (리뷰어 = 구현자, 모델 목록에 없는 이름, 실행 파일을 못 찾음) → stderr 경고를 그대로 전하고 **"그래도 바꿀까요?"** 를 묻는다. 사용자가 원하면 같은 명령에 `--yes` 를 붙여 다시 실행한다. 스스로 `--yes` 를 붙이지 않는다.
- `2` 사용법 오류 → 올바른 형태를 알려 준다.

## 알릴 것
- 바뀐 배정은 **다음에 맡기는 작업부터** 적용된다. 이미 돌고 있는 외부 실행은 원래 엔진·모델로 끝난다.
- 진행 중인 기능이 있으면(`bash ~/.agent-kit/bin/state.sh`) 어느 단계부터 새 배정이 쓰이는지 한 줄로 알린다.
- 어떤 역할을 `agy` 로 바꿨고 지금 폴더가 키트 프로젝트면: `node ~/.agent-kit/bin/agy-perms.js missing --project "$PWD" --why` 로 빠진 권한을 확인한다. 있으면 규칙과 이유를 보여 주고 추가할지 묻고, 승낙하면 `node ~/.agent-kit/bin/agy-perms.js add --missing --project "$PWD"`. agy 는 권한 없는 명령을 조용히 건너뛰기 때문이다. 이어서 `/doctor` 로 실제 실행을 확인할지 제안한다.
- 어떤 역할을 `copilot` 으로 바꿨으면 두 가지를 알린다: ① **Copilot 작업자는 커밋하지 않는다** — 지휘자가 결과를 확인하고 커밋한다. ② 허용 목록에 있는 명령만 실행한다 (파일 쓰기, 읽기용 git·rg, 프로젝트 `AGENTS.md` 명령표의 빌드·테스트·lint 명령). 그 밖의 명령이 필요해 종료코드 4 로 멈추면 `COPILOT_EXTRA_ARGS` 로 더 허용할 수 있다 (`~/.agent-kit/reference/agents-conf.md`). 처음이면 `/doctor` 로 실제 실행을 확인할지 제안한다.
- 지휘자(이 세션) 자신의 모델은 이 스킬로 바꿀 수 없다. 사용자가 원하면 지금 쓰는 엔진의 `/model` 을 쓰라고 안내한다.
- 사용량 때문에 바꾼 거라면, 초기화 시각 이후 되돌릴 수 있게 원래 배정을 `$T preset save before-<날짜>` 로 먼저 저장할지 묻는다.
- **엔진을 못 쓸 때** (`disable`): 잠깐의 장애면 끄지 않아도 된다 — 자리 비움 중에는 실행이 실패하면 키트가 다음 엔진으로 넘기고(`AUTO_FALLBACK`), 대화 중에는 지휘자가 묻는다. 로그인 만료·구독 해지·다른 PC 처럼 한동안 계속되면 `disable` 을 권한다. 끈 엔진은 `/doctor`·`show` 에 "꺼진 엔진"으로 남으니, 다시 쓸 수 있게 되면 `enable` 하라고 알린다.
- **Claude 만 남았을 때**: 테스트 작성·구현·리뷰가 모두 Claude 서브에이전트가 된다. 서로 다른 서브에이전트라 TDD 는 유지되지만 다른 회사 모델의 교차 검증이 없어진다는 점, 리뷰는 구현과 다른 모델(예: 구현 sonnet, 리뷰 opus)로 하는 것이 좋다는 점을 알린다. Claude 사용량이 그만큼 빨리 찬다.
- **지휘자별 배정**: Codex 가 지휘하는 동안(`ak codex`, Codex 자리 비움)은 `~/.agent-kit/agents.codex.conf` 가, Antigravity 가 지휘하는 동안(`ak agy`, agy 자리 비움)은 `~/.agent-kit/agents.agy.conf` 가, Copilot 이 지휘하는 동안(`ak copilot`, Copilot 자리 비움)은 `~/.agent-kit/agents.copilot.conf` 가 있으면 그 배정을 쓴다. 이때 `set`·`model`·`preset apply` 로 바꾸면 **그 지휘자용 배정만** 바뀌고 Claude Code 지휘 때 배정은 그대로라는 점을 알린다. `show` 맨 아래 줄에 어느 배정을 쓰는지 나온다.

단독 구성을 새로 적용하면 지휘 엔진과 전체 역할이 같은 경우에만 구현 기본값이 auto다. 기존 배정과 명시한 프로젝트 설정을 보존하고 테스트 작성과 리뷰는 분리한다.
