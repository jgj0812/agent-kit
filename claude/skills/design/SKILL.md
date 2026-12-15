---
name: design
description: 아키텍처 문서, 화면설계서(화면 목록·흐름도·화면별 설계·와이어프레임), 설계 결정 기록(ADR)을 작성·갱신한다. 스펙 작성 중 승인 요청 전에 자동으로 실행되며, `/design all` 로 전체 설계를 점검할 수도 있다.
argument-hint: "<기능 id> | all | init"
---

# /design

대상: $ARGUMENTS

전역 규칙 `~/.agent-kit/WORKFLOW.md` 를 따른다. 설계 문서는 **메인 체크아웃(main 브랜치)** 에서만 수정한다.
설계 결정은 사용자와 대화하며 정하므로, 작성은 지휘자인 네가 직접 한다. 독립 검토를 실행할 때만 DESIGN_REVIEWER 에게 맡긴다.

## 모드
- `init` — `/new-project`, `/adopt` 에서 호출. 시스템 전체 아키텍처 초안과 화면 목록(기능 목록 기준)을 만든다.
- `<id>` — `/spec` 에서 호출. 그 기능이 설계에 미치는 영향만 반영한다.
- `all` — 설계 문서 전체를 현재 코드와 대조해 어긋난 곳을 찾아 고친다.

## 1. 영향 분석 (`<id>` 모드)
스펙과 기존 설계 문서를 읽고 다음을 정리한다:
- **화면**: 새 화면, 바뀌는 화면(SCR id), 바뀌는 흐름. UI 가 없는 프로젝트면 생략하고 인터페이스(API, CLI 인자, 파일 형식)로 대신한다.
- **아키텍처**: 새/변경 컴포넌트, 데이터 모델 변경(마이그레이션 필요 여부), 새 외부 연동, 흐름 변경.
- **결정**: 선택지가 둘 이상이고 나중에 되돌리기 비싼 결정이 있으면 ADR 대상이다.

결정이 필요한 선택지는 사용자에게 장단점과 함께 묻는다 (스펙 질문과 한 번에 모아서 물어도 된다).
**설계에 영향이 없으면**(작은 로직 변경 등) 그렇게 판단한 이유를 한 줄로 남기고 구현 순서만 작성한 뒤 4단계로 넘어간다.

## 2. 작성
- 화면: `docs/design/screens/_template.md` 를 복사해 `SCR-xxx-<이름>.md` 로 만들거나 기존 화면 문서를 고친다.
  - 와이어프레임은 `~/.agent-kit/reference/wireframe-guide.md` 규칙에 따라 `wireframes/SCR-xxx.html` 로 만든다.
  - 동작 표의 "관련 AC" 칸에 스펙의 AC 번호를 연결한다.
  - `screens/README.md` 의 화면 목록·흐름도를 갱신한다.
- 아키텍처: `architecture.md` 의 해당 절과 Mermaid 다이어그램을 고친다. 다이어그램 문법이 맞는지 확인한다.
- ADR: `decisions/_template.md` → `ADR-xxx-<제목>.md`, `status: proposed`. 기존 결정을 뒤집으면 기존 ADR 을 `superseded(by ADR-xxx)` 로 바꾼다.
- 각 문서의 `updated` 와 "변경 이력" 표에 날짜·변경·기능 id 를 적는다.
- 스펙의 "설계 반영" 절에 관련 SCR id, 아키텍처 영향 요약, ADR id 를 적는다.

### 구현 순서 (<id> 모드)
단일 작업은 스펙의 구현 계획에 순서, 변경·생성 파일, AC, 테스트·검증, 의존성과 공통 제약을 적는다. 여러 영역 또는 선후 관계가 있으면 `~/.agent-kit/reference/incremental.md`를 읽고 같은 스펙 폴더에 implementation-plan.md를 작성해 연결한다. 승인 요청 전 AC·의존 순서·파일과 검증 방법을 대조한다. 독립 검토를 실행하면 계획 파일 경로도 넘긴다. 새 파일은 git diff에 빠질 수 있어 직접 읽게 한다.

## 3. 설계 검토 (교차 검증)
WORKFLOW.md의 `design-review`를 먼저 적용한다. 생략이면 아래 위임·재검토 없이 작성자가 `~/.agent-kit/roles/design-reviewer.md`의 검토 항목으로 직접 대조한다. 생략 사유와 자체 점검 결과를 보고한 뒤 4단계로 간다.

프롬프트 파일 `.agents/runs/<id>-design-reviewer.prompt.md`:
```
ROLE: design-reviewer
작업 폴더: <메인 체크아웃 절대경로>
대상: <id>, 스펙: specs/<id>/spec.md
검토할 변경: git diff -- docs/design specs/<id>  (아직 커밋 전)
```
```bash
bash ~/.agent-kit/bin/delegate.sh design-reviewer "$REPO" "$REPO/.agents/runs/$ID-design-reviewer.prompt.md" "$REPO/.agents/runs/$ID-design-reviewer.out.md"
```
종료코드 처리는 `~/.agent-kit/DELEGATE.md` 4절을 따른다.
- `REVISE` → 지적을 반영하거나, 반영하지 않을 이유가 있으면 그 이유를 정리한다. 다시 검토는 1회까지.
- 검토 결과는 사용자 승인 요청 때 요약해서 함께 보여준다 (반영한 것 / 반영하지 않은 것과 이유).

설계 변경이 아주 작으면(문구 수정, 화면 요소 1~2개 추가) 검토를 건너뛰어도 된다. 건너뛰었다고 알린다.

## 4. 넘겨주기
- `<id>` 모드: 커밋하지 않는다. 호출한 `/spec` 이 스펙과 설계를 **한 번에** 사용자 승인 받고 같이 커밋한다.
  승인 처리(이번 ADR `accepted`, 화면 문서 `approved`)는 사용자가 입력하는 `/approve <id>` 가 한다.
- `init`, `all` 모드: 변경 요약(바뀐 문서, 다이어그램, 와이어프레임 파일 경로)을 보여주고 승인받아 `design: ...` 로 커밋한다.

## 보여주는 방법
- 와이어프레임은 파일 경로를 알려주고 "브라우저로 열어 확인해 주세요"라고 안내한다.
- Mermaid 다이어그램은 문서 경로와 함께 핵심 다이어그램 코드 블록을 대화에도 보여준다.
