# 역할 배정을 바꾼 뒤 알릴 것 — 경우별 (`/team`, 지휘자 절차)

`/team` 으로 배정을 바꾼 뒤, 아래에서 해당하는 경우만 사용자에게 알린다.

- 어떤 역할을 `copilot` 으로 바꿨으면 두 가지를 알린다: ① **Copilot 작업자는 커밋하지 않는다** — 지휘자가 결과를 확인하고 커밋한다. ② 허용 목록에 있는 명령만 실행한다 (파일 쓰기, 읽기용 git·rg, 프로젝트 `AGENTS.md` 명령표의 빌드·테스트·lint 명령). 그 밖의 명령이 필요해 종료코드 4 로 멈추면 `COPILOT_EXTRA_ARGS` 로 더 허용할 수 있다 (`~/.aigongbang/reference/agents-conf.md`). 처음이면 `/doctor` 로 실제 실행을 확인할지 제안한다.
- **엔진을 못 쓸 때** (`disable`): 잠깐의 장애면 끄지 않아도 된다 — 자리 비움 중에는 실행이 실패하면 키트가 다음 엔진으로 넘기고(`AUTO_FALLBACK`), 대화 중에는 지휘자가 묻는다. 로그인 만료·구독 해지·다른 PC 처럼 한동안 계속되면 `disable` 을 권한다. 끈 엔진은 `/doctor`·`show` 에 "꺼진 엔진"으로 남으니, 다시 쓸 수 있게 되면 `enable` 하라고 알린다.
- **Claude 만 남았을 때**: 테스트 작성·구현·리뷰가 모두 Claude 서브에이전트가 된다. 서로 다른 서브에이전트라 TDD 는 유지되지만 다른 회사 모델의 교차 검증이 없어진다는 점, 리뷰는 구현과 다른 모델(예: 구현 sonnet, 리뷰 opus)로 하는 것이 좋다는 점을 알린다. Claude 사용량이 그만큼 빨리 찬다.
- **단독 구성을 새로 적용할 때**: 지휘 엔진과 전체 역할이 같은 경우에만 구현 기본값이 auto다. 기존 배정과 명시한 프로젝트 설정은 보존하고, 테스트 작성과 리뷰는 분리한다.
- **지휘자별 배정**: Codex 가 지휘하는 동안(`ak codex`, Codex 자리 비움)은 `~/.aigongbang/agents.codex.conf` 가, Antigravity 가 지휘하는 동안(`ak agy`, agy 자리 비움)은 `~/.aigongbang/agents.agy.conf` 가, Copilot 이 지휘하는 동안(`ak copilot`, Copilot 자리 비움)은 `~/.aigongbang/agents.copilot.conf` 가 있으면 그 배정을 쓴다. 이때 `set`·`model`·`preset apply` 로 바꾸면 **그 지휘자용 배정만** 바뀌고 Claude Code 지휘 때 배정은 그대로라는 점을 알린다. `show` 맨 아래 줄에 어느 배정을 쓰는지 나온다.
