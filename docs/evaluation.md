# 스킬과 진행 방식 평가

`ak eval`은 키트 개발자가 고정된 예제로 지침의 효과를 비교하는 도구입니다. 기본 실행은 시나리오와 비교 대상만 보여 줍니다. 사용자 프로젝트와 팀 설정은 바꾸지 않습니다.

```bash
ak eval workflow
ak eval skill review
ak eval compare full balanced
```

## 실제 모델로 평가하기

인증된 Codex CLI와 사용할 모델 이름이 필요합니다. **아래 실행은 모델 사용량과 비용이 발생합니다.** 같은 모델과 CLI 설정을 유지하세요. 예시의 MODEL_ID를 사용 가능한 모델 이름으로 바꾸세요.

```bash
ak eval skill review --run --model MODEL_ID
ak eval workflow --baseline ../previous/kit --run --model MODEL_ID
ak eval compare full balanced --run --model MODEL_ID
```

baseline은 이전 버전의 설치 폴더 또는 소스의 kit 폴더입니다. 이전과 현재의 지침을 현재 평가기의 같은 고정 예제에 적용합니다. 프리셋 비교는 현재 버전에서만 실행합니다. 비교 결과는 표준 출력의 JSON으로 제공하며 이전 결과나 사용자 설정을 덮어쓰지 않습니다.

- workflow는 열 추가, API와 화면 동시 변경, 페이지 크기 오류 수정, 요구 확인, 반응형 UI 상태, 구버전 데이터 호환, 결함과 오탐이 섞인 리뷰, 결함 없는 리뷰를 실행합니다.
- skill review는 두 리뷰 예제에 review 스킬 지침을 적용합니다. 실제 결함을 놓쳤는지와 잘못된 지적을 수용했는지 따로 검사합니다.
- compare는 같은 예제와 모델에 두 프리셋을 적용합니다. full에서는 별도 요구 검토를 먼저 호출합니다. balanced와 lean에서는 이를 생략합니다.

각 예제는 같은 초기 app.json을 가진 임시 Git 폴더에서 시작합니다. 모델이 반환한 JSON 앱 설정을 고정 검사로 채점합니다. 실패하면 검사 이름을 전달해 한 번 재시도합니다. 실제 제품의 빌드·브라우저·배포나 전체 위임 파이프라인을 측정하는 시험은 아닙니다. UI 예제는 화면 폭과 상태 설정을 확인하며 실제 화면 검증은 [웹 UI 동작 검증](workflow.md#웹-ui-동작-검증)을 따릅니다.

## 결과 읽기

| 항목 | 계산 방식 |
|---|---|
| completionRate | 모든 검사를 통과한 예제 비율(%) |
| testPassRate | 전체 고정 검사 중 통과 비율(%) |
| omissions, missing | 최종 미충족 검사 수와 예제별 항목 |
| falsePositiveRate | 수용한 리뷰 지적 중 오탐 비율(%). 수용한 지적이 없으면 null |
| retries, delegations | 재시도 횟수와 재시도·요구 검토를 포함한 외부 모델 호출 수 |
| tokens, ms | 전체 입력·출력 토큰 합계와 경과 시간(밀리초). 토큰 미보고 시 null |

예제별 rows와 전체 summary를 함께 확인합니다. 모델 오류로 실행이 중단된 경우 일부 호출에도 비용이 발생할 수 있습니다. 단일 결과로 모델 우열을 판단하지 마세요. 같은 조건에서 반복해 누락과 오탐이 늘지 않으면서 호출이 줄었다면 balanced를 검토할 수 있습니다. 요구 누락이 반복되면 full의 독립 검토 결과와 대조하세요. 역할 배정은 `ak recommend`의 역할별 표본과 실제 리뷰 근거를 함께 봅니다. 도구는 추천을 자동 적용하지 않습니다.

## 프로젝트 리뷰 통계

`ak stats --json`의 reviews는 메인과 구현 작업 폴더의 specs/<id>/review.md에서 회차별 최종 판정과 분류를 읽습니다. 같은 작업과 회차는 한 번만 집계합니다.

```text
## Round 1 — 2026-12-14 — CHANGES_REQUIRED
리뷰 통계: codex confirmed/test falsePositive/context
최종 판정: CHANGES_REQUIRED
```

분류는 confirmed(확인된 결함), falsePositive(오탐), duplicate(중복), withdrawn(철회)입니다. 각 지적에 원인 context, requirement, compatibility, test, ui, other 중 하나를 붙입니다. 새 지적이 없으면 엔진명 다음에 none을 씁니다. 분류 없는 과거 회차와 보류·생략은 제외합니다. 기간은 회차 제목 날짜(UTC 일 단위), 엔진은 통계 줄의 실제 엔진 기준입니다.

프로젝트 오탐률은 오탐을 확인된 결함과 오탐의 합으로 나눈 값입니다. 평균 수정 회차는 CHANGES_REQUIRED 횟수를 분류된 작업 수로 나눈 값입니다. 진행 중인 작업도 포함됩니다. 회고에서는 반복 분류와 수정 커밋을 대조해 맥락 누락과 재작업의 원인을 확인합니다.

## 출시 준비

배포 대상은 [운영 지침](../kit/reference/design/operations.md)에 따라 출시 조건, 사용자 영향과 정상 기준, 장애 복구 방법, 출시 후 확인할 항목을 기록합니다. 기존 push·merge 승인과 배포 권한은 유지합니다.
