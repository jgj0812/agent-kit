---
name: quota
description: Claude Code, Codex, Antigravity(agy), GitHub Copilot(CLI)의 남은 사용량(5시간·주간·월간 창, 초기화까지 남은 시간)을 한 번에 보여 주고, 부족한 엔진이 있으면 역할 배정 조정을 제안한다. 사용자가 "사용량", "남은 한도", "리밋" 을 물을 때도 사용한다.
---

# /quota — AI 남은 사용량

프로젝트별 토큰 사용량·위임 성과를 묻는 경우에는 `stats` 스킬로 확인한다. 계정의 남은 사용량을 물으면 아래 절차를 따른다.

```bash
bash ~/.agent-kit/bin/usage.sh
```
`usage.sh` 의 원본 출력(엔진별 제목·막대그래프 `░░░░░░░░░░`·세부 수치 줄 포함)을 **마크다운 표로 다시 바꾸거나 생략하지 말고 코드 블록(```` ```text ````)으로 그대로 보여준 뒤**, 아래 내용을 덧붙인다:

1. 각 값이 언제 기록됐는지 함께 말한다. Claude는 상태줄, Codex는 마지막 실행 기록, Copilot은 `~/.copilot/session-state`의 UTC 월간 합산을 사용한다. Copilot은 개별 기록이 없으면 누적값의 증가분을 사용하므로 월 경계에서 오차가 생길 수 있고 웹·IDE 사용량이 빠질 수 있다.
2. **경고**: 사용률이 `USAGE_WARN_PERCENT`(기본 90%) 이상인 창이 있으면, 그 엔진이 맡은 역할(`~/.agent-kit/agents.conf`)과 초기화까지 남은 시간을 짚는다.
3. **제안** (필요할 때만, 바꾸기 전에 사용자에게 묻는다):
   - 지금 배정은 `bash ~/.agent-kit/bin/team.sh show` 로 확인한다.
   - 곧 할 작업이 그 엔진의 역할이면: 초기화까지 기다릴지, 그 역할만 잠시 다른 엔진으로 바꿀지 (예: "리뷰를 claude 로").
   - 한도가 빠듯한 엔진에 맞는 프리셋이 있으면 함께 제안한다: Claude → `save-claude`, Codex → `save-codex`, agy → `save-agy`.
   - 사용자가 승낙하면 **먼저** 지금 배정을 `team.sh preset save before-<날짜>` 로 저장하고, `/team` 스킬의 규칙(종료코드 3·4 처리)대로 `team.sh set …` 또는 `team.sh preset apply …` 를 실행한다. 초기화 시각 이후 `/team preset before-<날짜>` 로 되돌릴 수 있다고 알린다.
4. 정보가 없다고 나온 엔진은 이유를 그대로 전한다 (예: Claude 는 상태줄이 켜져 있어야 기록됨).

## 참고
- 상태줄에 상시 표시: `Opus 5.5 · ctx 22% │ Claude 5h 34% · 7d 12% │ Codex 5h 39% · 7d 15% │ Agy 5h 3% · 7d 9% │ Copilot 월 1% (1.26/200)`
- 기계용: `bash ~/.agent-kit/bin/usage.sh --json`
- agy 는 **모델 그룹마다 한도가 따로**다 (예: Gemini 그룹, Claude·GPT 그룹). 같은 그룹의 모델끼리 5시간·주간 한도를 함께 쓴다. 상태줄은 그룹 중 가장 많이 쓴 값을 보여 주고, 표는 그룹별로 보여 준다. 한 그룹이 빠듯하면 다른 그룹 모델로 바꾸는 것(`/team model <역할> <다른 그룹 모델>`)도 선택지로 제안한다.

`ak budget <id>`로 기능별 일일 예산과 엔진별 차단 여부를 확인한다.
