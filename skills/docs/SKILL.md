---
name: docs
description: 사용자가 "매뉴얼 써 줘", "CHANGELOG 적어 줘", "매뉴얼 전체 점검", "개발자 문서 만들어" 라고 할 때 쓴다. 사용자 매뉴얼과 CHANGELOG 를 갱신한다 (all 전체 점검, dev 개발자 유지보수 매뉴얼).
argument-hint: "<기능 id> | all | dev"
---

# /docs

대상: $ARGUMENTS

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. 너는 지휘자다. 작업의 docs가 direct이면 아래 모든 모드에서 프롬프트 파일 생성·위임·대체 호출을 건너뛴다. 지휘자가 `~/.agent-kit/roles/doc-writer.md`(dev는 reference/maintenance.md)와 해당 모드의 작업 지시대로 직접 작성한다. 같은 경로 제한·검증·승인·커밋 절차를 지킨다. delegate이면 아래 위임 절차를 쓴다.

인자가 정확히 `dev` 이면 아래 절만 실행하고 끝낸다. 리뷰·버그 수정·자동 진행 중에는 dev 를 호출하지 않는다.

## 개발자 유지보수 매뉴얼 (`/docs dev`)

0. **이어 하기 확인**: `git branch --list 'docs/maintenance-*'` 와 `git status --porcelain --no-renames -uall` 을 본다. 현재 브랜치가 `docs/maintenance-*` 이거나, 그런 브랜치가 남아 있고 `docs/maintenance/` 아래 미커밋 변경이 있거나 `maintenance-doc-writer` 위임이 끝나지 않은 채 멈췄으면 중단된 작업을 **이어 하기**다 (`ak state` 의 "이어 쓸 개발자 매뉴얼 작업" 줄과 같은 기준) (PC 가 꺼지거나 세션이 끊긴 경우). 여러 개면 가장 최근 것을 고르고 목록을 보여 준다.
   - 새 브랜치를 만들지 않고 그 브랜치로 옮긴다(이미 그 브랜치면 그대로). 미커밋 문서를 지우거나 되돌리지 않는다. `docs/maintenance/` 밖의 변경이 섞여 있으면 보존하고 중단한다.
   - 기준 커밋은 `.agents/runs/maintenance-doc-writer.prompt.md` 의 `기준 커밋:` 값, 없으면 `git merge-base main HEAD` 다. 브랜치에 그 뒤 커밋이 있으면 추측하지 않고 사용자에게 묻는다.
   - 위임 기록(`.agents/runs/maintenance-doc-writer.out.md` 와 `.log`)을 본다. 종료 코드 0 이고 결과가 프롬프트보다 새것이면 다시 맡기지 않고 4단계 검증부터 한다. 실패·중단·기록 없음이면 남은 파일 목록을 보여 주고 이어서 맡길지 한 번 묻는다. 맡길 때는 2단계 프롬프트에 `이어 하기: 예 — docs/maintenance/ 에 이전 실행이 남긴 문서가 있다` 줄을 더한다.
   - `bash ~/.agent-kit/bin/journal.sh _ docs-dev "이어 하기 <브랜치>"` 로 남기고 2단계부터 진행한다 (끝낼 때 `"완료 …"` 를 남기는 것은 같다).
1. 메인 체크아웃이 main 이고 작업 폴더가 깨끗한지 확인한다. 아니면 변경을 보존하고 중단한다. 기준 커밋(`git rev-parse HEAD`)과 날짜를 기록하고 새 브랜치 `docs/maintenance-<YYYYMMDD-HHmmss>` 를 만든다. 기존 프로젝트도 템플릿 업그레이드나 스펙 없이 진행한다. `bash ~/.agent-kit/bin/journal.sh _ docs-dev "시작 <브랜치>"` 로 남긴다. 위임 직전·검증 시작 때도 한 줄씩 남기고, 커밋하거나 변경이 없거나 사용자가 그만두면 `"완료 …"` 로 끝낸다 (중단되면 `/resume` 이 `시작`·`완료` 짝으로 찾는다).
2. `~/.agent-kit/reference/maintenance.md` 를 읽는다. 아래 첫 두 줄을 그대로 유지해 UTF-8(BOM 없음)으로 `$REPO/.agents/runs/maintenance-doc-writer.prompt.md` 를 쓴다.

```
ROLE: doc-writer
모드: dev
작업 폴더: <메인 체크아웃 절대경로>
분석 날짜: <YYYY-MM-DD>
기준 커밋: <SHA>
수정 가능 범위: docs/maintenance/ 아래 Markdown만
프로젝트 전체를 조사해 개발자 유지보수 매뉴얼을 생성하거나 갱신한다.
```

```bash
bash ~/.agent-kit/bin/delegate.sh doc-writer "$REPO" "$REPO/.agents/runs/maintenance-doc-writer.prompt.md" "$REPO/.agents/runs/maintenance-doc-writer.out.md"
```

3. 종료코드는 DELEGATE.md 4절을 따른다. 3이면 같은 머리말과 작업 내용으로 doc-writer 서브에이전트에 맡긴다. 범위 위반이나 BLOCKED 는 커밋하지 않고 보고한다.
4. `git status --porcelain --no-renames -uall` 로 새 파일까지 확인한다. 기준 커밋이 그대로이고 변경이 docs/maintenance/ 아래 Markdown뿐인지 검사한다. 목차와 상대 링크, 실제 소스 경로·함수, 실행·테스트 명령을 코드와 설정에 대조한다. 운영 메모 보존과 비밀값 노출 여부도 검토한다. 인수자가 문서만으로 사전 조건·정상 상태·장애 대응을 찾을 수 있는지 확인하고 답이 없는 질문은 누락으로 보고한다. 화면별 가이드가 있으면 API 표의 메서드·경로·호출 코드 몇 개를 grep 으로 대조하고, 보고의 ‘실행한 검증’에 실제로 실행하지 않은 것(브라우저 회귀·배포 등)이 없는지 확인한다. 문제는 같은 모드로 고친 뒤 재검사한다.
5. 새 파일 내용까지 포함해 변경 내역과 확인 필요 사항을 보여 준다. 변경이 없으면 main 으로 돌아간다. 사용자가 승인하면 검토한 문서만 커밋하고 일반 로컬 흐름에서는 main 에 병합한다. 팀 모드에서는 브랜치를 남기고 기존 push·PR·머지 승인 규칙을 따른다. 승인 전에는 브랜치와 변경을 보존한다. 스펙 상태·사용자 매뉴얼·CHANGELOG 는 그대로 두고 스크린샷은 찍지 않는다.

## A. 기능 하나 (`/docs <id>`)

### 0. 사전 확인
- 메인 체크아웃의 spec 상태가 `review-passed` 또는 `review-skipped`이고 미해결 수정 요구가 없는지 확인.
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
- 직접 작성과 위임 모두 예상 독자가 문서만으로 시작 조건, 성공 여부, 실패 시 다음 행동을 찾을 수 있는지 질문별로 확인한다. 관련 권한·지원 버전·이관 전 준비·복구 절차가 빠졌다면 질문과 문서 위치, 누락 조건을 결과에 표시한다. 실제 동작에 근거해 보완하고 남은 중대한 불확실성은 완료 처리 전에 사용자에게 알린다.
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
- 종료코드 0: 시연 데이터를 우선한다. 새로 반영할 그림은 모두 검사하고 개인정보가 있거나 안전 여부가 불명확하면 이미지와 링크를 커밋에서 제외하고 보고한다. 그림을 Read 로 직접 열어 보고, 매뉴얼 설명과 맞는지(맞는 화면·맞는 상태·개인 정보 없음) 확인한다.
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
그리고 "main 에 머지하려면 **`/finish <id>`** 를 직접 입력해 주세요." 라고 안내한다. `/finish` 는 사용자만 입력하는 명령이라, "네"라는 답만으로 지휘자가 머지 절차를 대신 진행하지 않는다.

## B. 전체 점검 (`/docs all`)
- **이어 하기**: 남은 `docs/sync-*` 브랜치가 있고 지금 그 브랜치이거나 `docs/manual/`·`CHANGELOG.md` 미커밋 변경이 있으면 끊긴 작업이다. 새 브랜치를 만들지 않고 그 브랜치에서 이어 가며, 남은 문서는 지우지 않는다. 다시 맡길 때는 프롬프트에 `이어 하기: 예 — docs/manual/ 에 이전 실행이 남긴 문서가 있다` 를 더하고, 맡기기 전에 한 번 묻는다.
- 시작할 때 `bash ~/.agent-kit/bin/journal.sh _ docs-all "시작 <브랜치>"`, 커밋하거나 그만두면 `"완료 …"` 를 남긴다.
- 메인 체크아웃(main)에서 브랜치 `docs/sync-<날짜>` 를 만들고, 같은 방식으로 `모드: all` 프롬프트를 DOC_WRITER 에게 맡긴다 (작업 폴더 = 메인 체크아웃).
- 결과 diff 를 사용자에게 보여주고, 승인하면 커밋 후 main 에 머지한다.
- 이미 출시된 기능 중 매뉴얼이 없는 것도 이때 채운다 (`/adopt` 직후 처음 매뉴얼을 만들 때 유용).
- 이때 `shots.sh run --missing` 으로 빠진 그림을 채우고, 화면이 많이 바뀌었으면 `shots.sh run`(전부 다시)을 제안한다.

## 웹 UI

화면 캡처 성공과 사용자 흐름 검증을 구분한다. 기존 shots.yml의 checks와 expect를 보존한다.
