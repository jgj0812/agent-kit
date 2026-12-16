---
name: upgrade-project
description: 사용자가 "프로젝트 키트 올려 줘", "프로젝트 업그레이드", "키트 버전 맞춰" 라고 할 때, 그리고 /status·/doctor 가 키트 버전이 낡았다고 할 때 쓴다. 이 프로젝트의 키트 파일(git 훅, 승인 훅, .claude/settings.json, .agents/project.conf, 스펙·설계 템플릿)을 설치된 agent-kit 버전으로 올린다. 사용자가 고친 부분은 살리고 키트 변경만 합친다.
---

# /upgrade-project — 프로젝트를 새 키트로 올리기

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다.
```bash
U="bash $HOME/.agent-kit/bin/upgrade-project.sh"
```

## 0. 준비
- 메인 체크아웃의 메인 브랜치에서 한다 (worktree 안이면 메인 체크아웃 경로로 옮겨 실행). 스크립트가 아니면 거부한다.
- 키트 관리 파일에 커밋 안 된 변경이 있으면 스크립트가 거부한다. 그 변경을 보여 주고 커밋할지 되돌릴지 사용자에게 묻는다.
- `bash ~/.agent-kit/bin/journal.sh - upgrade-project "시작"`

## 1. 계획 보여 주기
`$U` (바꾸지 않고 계획만). 결과를 사용자에게 정리해 보여 준다:
- 키트 버전: 프로젝트 → 설치, 그 사이 **변경 이력**(`[프로젝트]` 표시 항목이 이 프로젝트에 영향)
- 파일별 처리 (표): 경로 | 처리 | 이유
  - 추가: 새 파일 / 갱신: 사용자가 안 고친 키트 파일을 새 버전으로 / 병합: settings.json 규칙 추가(키트가 뺀 훅은 지움), project.conf 빠진 설정 추가, 사용자 수정과 키트 수정 자동 합치기 / **충돌**: 자동으로 못 합침 / 확인: 사용자 문서에 새로 생긴 절
- 종료코드 0 이고 버전이 같으면 "이미 최신" 이라고 알리고 끝낸다.

"적용할까요?" 를 묻는다. 승낙하면 다음 단계.

## 2. 적용
`$U --apply`
- 충돌 파일마다 `.agents/upgrade/<경로>.diff` (지금 파일 → 새 템플릿), 기준점이 있으면 `.merged` (충돌 표시가 든 합친 결과)를 읽는다.
- 각 충돌을 **직접 합친 안**을 만든다: 키트의 새 내용은 모두 넣고, 사용자가 추가·수정한 줄은 살린다. 둘이 같은 곳을 다르게 고쳤으면 어떻게 합칠지 보여 주고 사용자에게 고르게 한다.
- 합친 안을 diff 로 보여 주고 승낙받은 뒤 파일에 쓰고 `$U --resolved <경로> ...` 로 표시한다. 마지막 충돌이 해결되면 키트 버전이 기록된다.
- 훅 파일(`.githooks/*`, `.agents/hooks/*`)과 `.claude/settings.json` 은 편집 승인을 묻는 설정이 있을 수 있다. 사용자가 승인하면 된다.

## 3. 확인 항목 처리
- `AGENTS.md`·`specs/PRODUCT.md` 에 새로 생긴 절이 있으면, 템플릿의 그 절(`~/.agent-kit/templates/project/` 의 같은 파일)과 이 프로젝트에 맞게 채운 안을 보여 주고 추가할지 묻는다. `{{...}}` 자리는 실제 값으로 채우거나, 모르면 사용자에게 묻는다. `PRODUCT.md` 의 `## 의도` 처럼 인터뷰가 필요한 절은 채우지 말고 빈 절만 넣은 뒤, 원하면 `/interview` 로 채울 수 있다고 알린다.

## 4. 마무리
- 검증: `bash -n .githooks/pre-commit .githooks/post-commit .githooks/pre-push .agents/hooks/record-approval.sh`, `node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8'))"`, `git config core.hooksPath` 가 `.githooks` 인지.
- 바뀐 파일을 보여 주고 `chore: agent-kit <버전> 으로 업그레이드` 로 커밋한다 (`.agents/kit-base/`, `kit-manifest`, `kit-version` 포함).
- 알린다:
  - 진행 중인 기능 worktree(`impl/*`, `tests/*`)는 각자 브랜치의 옛 훅을 쓴다. 그 브랜치가 main 을 병합할 때(설계 변경 동기화, `/finish` 전) 새 훅을 받는다. 급하면 해당 worktree 에서 `git merge main` 을 제안한다.
  - `.claude/settings.json` 이 바뀌었으면 Claude Code 를 다시 시작해야(`ak claude`) 적용된다.
  - agy 에 배정된 역할이 있으면 `/doctor` 로 권한을 확인할지 제안한다.
  - 이번 업그레이드로 `GITHUB_FLOW` 가 새로 생겼고(`off`) 원격(origin)이 있으면, 켤지(`solo`·`team`) **AskUserQuestion** 으로 한 번 묻는다. 켜면 `/github mode <값>` 절차 (별도 커밋).
- `bash ~/.agent-kit/bin/journal.sh - upgrade-project "완료: <버전>"`
