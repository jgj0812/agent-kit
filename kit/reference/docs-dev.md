# 개발자 유지보수 매뉴얼 만들기·갱신 (`/docs dev`, 지휘자 절차)

`/docs dev` 일 때 지휘자가 따르는 절차다. 문서 작성자(doc-writer)에게 넘기는 작성 지침은 `maintenance.md` 에 따로 있다. 작업의 docs 설정이 direct 이면 `/docs` 스킬 첫머리 규칙대로 프롬프트 파일·위임을 건너뛰고 지휘자가 `maintenance.md` 대로 직접 쓰되, 아래의 경로 제한·검증·승인·커밋 절차는 같게 지킨다. 직접 작성·위임·서브에이전트 대체 어느 쪽이든 4단계 검증은 `maintenance.md` 의 **완료 점검표**로 한다.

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
4. **검증** (직접 작성·위임 공통. `maintenance.md` 의 완료 점검표를 지휘자가 직접 확인한다):
   - 범위: `git status --porcelain --no-renames -uall` 로 새 파일까지 확인한다. 기준 커밋이 그대로이고 변경이 docs/maintenance/ 아래 Markdown뿐인지 검사한다.
   - 링크: 첫 페이지 목차에서 각 문서로 갈 수 있는지, 상대 링크·제목 앵커·소스 경로와 줄 번호가 실제와 맞는지 파일을 열어 확인한다. 실행·테스트 명령은 설정 파일과 대조한다.
   - 화면·팝업 (UI 가 있을 때): 라우트 정의, 팝업·모달 컴포넌트, `confirm(` 등을 grep 해 코드의 화면·팝업·중첩 팝업·변경 승인 확인창 목록을 만들고 문서 제목과 대조한다. 각각 API 목록·관리 흐름·수정 후 확인이 있는지 본다. API 표 몇 줄의 메서드·경로·호출 조건을 호출 코드와 대조한다. UI 가 없으면 화면·팝업 절 없이 기능·명령 중심으로 썼는지 본다.
   - API 레퍼런스: 서버 라우트 정의를 grep 해 API 레퍼런스와 대조한다. 빠진 라우트가 없는지, 호출부 없는 라우트에 `사용처 확인 필요` 가 있는지 확인한다. 작성자가 보고한 화면·팝업·라우트 수와 지휘자가 센 수를 맞춰 본다.
   - 내용: 운영 메모 보존, 비밀값·운영 데이터가 없는지 검토한다. 인수자가 문서만으로 사전 조건·정상 상태·장애 대응을 찾을 수 있는지 확인하고 답이 없는 질문은 누락으로 보고한다.
   - 보고: `실행한 검증`·`소스로 대조한 내용`·`실제 환경에서 확인이 필요한 내용` 이 나뉘어 있고, ‘실행한 검증’에 실제로 실행하지 않은 것(브라우저 회귀·배포 등)이 없는지 확인한다.
   - 문제는 같은 모드로 고친 뒤 재검사한다.
5. 새 파일 내용까지 포함해 변경 내역과 확인 필요 사항을 보여 준다. 변경이 없으면 main 으로 돌아간다. 사용자가 승인하면 검토한 문서만 커밋하고 일반 로컬 흐름에서는 main 에 병합한다. 팀 모드에서는 브랜치를 남기고 기존 push·PR·머지 승인 규칙을 따른다. 승인 전에는 브랜치와 변경을 보존한다. 스펙 상태·사용자 매뉴얼·CHANGELOG 는 그대로 두고 스크린샷은 찍지 않는다.
