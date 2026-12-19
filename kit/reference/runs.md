# 실행 기록 다시 보기 (`/status runs`, 지휘자 절차)

외부 에이전트와 Claude 서브에이전트의 실행 기록·화면을 다시 보여 준다. 아래 "인자" 는 `runs` 뒤의 낱말이다. 조회만 한다 (`open` 이 Herdr 칸에 기록을 띄우는 것도 보기다).
```bash
R="bash $HOME/.aigongbang/bin/runs.sh"
```
- 인자 없음 → `$R list` 를 표로 보여 준다 (실행 · 시작 · 상태 · 화면 기록). 어느 것을 볼지 묻는다.
- `<id> [역할]` → `$R show <id> [역할]`. 길면 처음 20줄과 끝 40줄, 오류·경고·결과 부분을 골라 보여 주고 전체 경로를 알려 준다. 역할은 한국어로 말해도 된다 (구현=implementer, 리뷰=reviewer, 테스트=test-writer, 문서=doc-writer, 설계 검토=design-reviewer, 되읽기=spec-reader, 정리=simplifier, GitHub=github).
- `prev N` → `--prev N` (같은 기능·역할의 N번째 전 실행, 최근 3개까지 보관)
- `open` → `$R open <id> [역할]` — Herdr 옆 칸에 기록을 다시 띄운다 (q 로 닫기). 사용자가 직접 스크롤하며 보고 싶어 할 때.
- 진행 중인 실행이면 지금까지의 화면을 보여 주고, 계속 보려면 `open` 을 제안한다.
- **Claude 서브에이전트** (`sub`, "서브에이전트 뭐 해?", "구현 서브에이전트 보여 줘"):
  - 목록: `$R sub` (진행 중 · 마지막 활동 · 완료 시간)
  - 지금까지 한 일: `$R sub <id 앞 몇 글자|역할>` — 실행한 명령·수정한 파일·중간 메시지가 시간순으로 나온다. 길면 끝 40줄과 마지막 보고만 보여 준다.
  - 사용자가 직접 계속 보고 싶어 하면: 다른 창(또는 Herdr 칸)에서 `bash ~/.aigongbang/bin/runs.sh sub --follow` 를 실행하라고 안내한다. Claude Code 안에서는 `/tasks` 에서 그 서브에이전트를 골라 Enter 로도 볼 수 있다.
