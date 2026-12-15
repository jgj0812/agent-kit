# specs/

- `PRODUCT.md` — 앱 전체 개요: 목표, 사용자, 플랫폼, 기능 목록과 우선순위.
- `<id>/spec.md` — 기능별 스펙. id 는 `001-login`, `002-sync` 처럼 번호-이름 형식.
- `<id>/review.md` — 리뷰 결과.
- `_template/spec.md` — 새 스펙 양식.

상태 흐름: `draft → approved → tests-draft → tests-approved → implementing → (in-review → review-passed | review-skipped) → documented → done`
`approved`, `tests-approved` 는 사용자 승인으로만 바뀐다.
