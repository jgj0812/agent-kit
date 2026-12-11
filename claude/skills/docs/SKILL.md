---
name: docs
description: 리뷰를 통과한 기능의 사용자 매뉴얼(docs/manual)과 CHANGELOG 를 갱신한다. 리뷰 통과 직후 자동으로 이어지며, `/docs all` 로 매뉴얼 전체를 현재 코드와 대조해 고칠 수도 있다.
argument-hint: "<기능 id> | all"
---

# /docs

대상: $ARGUMENTS

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. 너는 지휘자다. 문서는 DOC_WRITER 에게 맡긴다.

## A. 기능 하나 (`/docs <id>`)

### 0. 사전 확인
- 메인 체크아웃의 spec 상태가 `review-passed` 인지 확인.
- 스펙의 "사용자 문서 영향"이 `없음`(내부 리팩터링, 개발 도구 등)이면: CHANGELOG 한 줄만 필요한지 판단해 사용자에게 알리고, 매뉴얼 작업 없이 상태를 `documented` 로 바꾼다.
- worktree(`$REPO/../$NAME.worktrees/$ID`)에 커밋 안 된 변경이 없는지 확인한다 (있으면 먼저 정리·커밋).

### 1. 맡기기 (worktree 에서 — 문서가 기능과 같은 머지에 포함되도록)
프롬프트 파일 `$REPO/.agents/runs/$ID-doc-writer.prompt.md`:
```
ROLE: doc-writer
모드: feature
작업 폴더: <WT 절대경로>
기능: <id>, 스펙: specs/<id>/spec.md
구현 diff: git diff main...HEAD
수정 가능 범위: docs/manual/ 과 CHANGELOG.md 만
스크린샷: <자동 | 표시만>
```
`스크린샷:` 값 — `bash ~/.agent-kit/bin/shots.sh status` 가 0 으로 끝나고 `docs/manual/shots.yml` 이 있으면 `자동`, 아니면 `표시만`.
```bash
bash ~/.agent-kit/bin/delegate.sh doc-writer "$WT" "$REPO/.agents/runs/$ID-doc-writer.prompt.md" "$REPO/.agents/runs/$ID-doc-writer.out.md"
```
종료코드 처리는 `~/.agent-kit/DELEGATE.md` 4절을 따른다 (3 → `doc-writer` 서브에이전트, 6 → 허용 범위 밖 파일 수정).

### 2. 지휘자 검증
- `git -C "$WT" status --porcelain` 로 바뀐 파일이 `docs/manual/`, `CHANGELOG.md` 뿐인지 다시 확인.
- 매뉴얼에 적힌 버튼·메뉴·명령어 이름을 코드에서 grep 해서 실제로 존재하는지 몇 개 확인한다.
- 목차(`docs/manual/README.md`)에서 새 페이지로 가는 링크가 깨지지 않았는지 확인.
- "설계 문서와 실제 동작이 다른 점"이 보고되면 `design-change` 스킬로 처리한다 (설계를 실제에 맞출지, 구현을 고칠지 사용자가 정한다).
- "스펙과 실제 동작이 다른 점"이 보고되면, 문서를 커밋하기 전에 사용자에게 알린다 (스펙을 고칠지, 구현을 고칠지는 사용자가 정한다).

### 2-1. 스크린샷 찍기 (`스크린샷: 자동` 일 때)
문서 담당이 shots.yml 에 추가·수정한 항목과, 이번 기능이 바꾼 화면(스펙·화면설계서의 화면 id)을 다시 찍는다. worktree 에서 실행한다 — 이 기능의 코드로 앱을 띄워야 하기 때문이다.
```bash
cd "$WT" && bash ~/.agent-kit/bin/shots.sh run --only <문서 담당이 보고한 id,...> --screens <바뀐 화면 id,...>
cd "$WT" && bash ~/.agent-kit/bin/shots.sh run --missing   # 아직 파일이 없는 이미지 자리
cd "$WT" && bash ~/.agent-kit/bin/shots.sh check
```
- 종료코드 0: 찍힌 그림 중 2~3장을 Read 로 직접 열어 보고, 매뉴얼 설명과 맞는지(맞는 화면·맞는 상태·개인 정보 없음) 확인한다.
- 10 (확인 필요): 빈 화면·오류 화면·깨진 글자가 의심되는 그림이다. 반드시 열어 보고, 정말 문제면 그 항목의 `steps`·`wait`·`settle` 을 고쳐 다시 찍는다 (두 번까지). 그래도 안 되면 그 그림 링크를 `<!-- SCREENSHOT: ... -->` 표시로 바꾸고 보고에 넣는다.
- 1 (실패): 앱이 안 뜨면(`.agents/runs/shots-*-app.log`) 설정(`SHOT_*`) 문제일 가능성이 크다 — 사용자에게 알리고 `/shots setup` 을 제안한다. 찾지 못한 버튼·글자 때문이면 코드에서 실제 문자열을 찾아 shots.yml 을 고쳐 다시 찍는다.
- Playwright 가 없다는 오류: 대화 중이면 설치(`shots.sh install`)할지 묻는다. 자리 비움 모드(autopilot)에서는 설치하지 않고 보고서에 적는다.
- 찍기는 문서 커밋에 포함된다 (`docs/manual/images/`). 그림 파일이 아주 크면(장당 1MB 이상) `full_page` 를 빼거나 `element` 로 좁힌다.

### 3. 커밋과 상태
```bash
git -C "$WT" add docs/manual CHANGELOG.md && git -C "$WT" commit -m "docs($ID): update user manual and changelog"
```
메인 체크아웃의 spec 상태를 `documented` 로 바꾸고 커밋.

### 4. 보고
바뀐 문서 페이지 목록과 CHANGELOG 줄을 보여준다. 자동으로 찍은 그림 수와, 아직 직접 찍어야 할 화면(`<!-- SCREENSHOT -->` 표시)이 있으면 그 목록을 알려준다.
그리고 "main 에 머지(`/finish <id>`)할까요?" 라고 묻는다.

## B. 전체 점검 (`/docs all`)
- 메인 체크아웃(main)에서 브랜치 `docs/sync-<날짜>` 를 만들고, 같은 방식으로 `모드: all` 프롬프트를 DOC_WRITER 에게 맡긴다 (작업 폴더 = 메인 체크아웃).
- 결과 diff 를 사용자에게 보여주고, 승인하면 커밋 후 main 에 머지한다.
- 이미 출시된 기능 중 매뉴얼이 없는 것도 이때 채운다 (`/adopt` 직후 처음 매뉴얼을 만들 때 유용).
- 이때 `shots.sh run --missing` 으로 빠진 그림을 채우고, 화면이 많이 바뀌었으면 `shots.sh run`(전부 다시)을 제안한다.
