# 설계 문서

이 폴더는 **지금 시점의 설계**를 담는다. 코드보다 먼저 바뀌고, 코드와 항상 일치해야 한다.
설계 문서는 main 브랜치에서 `/design`, `/design-change` 로만 수정한다 (구현 브랜치에서는 훅이 막는다).

| 문서 | 내용 |
|---|---|
| [architecture.md](architecture.md) | 시스템 구성, 컴포넌트, 데이터 모델, 주요 흐름, 배포 구조 |
| [screens/](screens/README.md) | 화면 목록, 화면 흐름도, 화면별 설계서와 와이어프레임 (UI 가 있는 경우) |
| [decisions/](decisions/) | 설계 결정 기록(ADR): 무엇을 왜 그렇게 정했는지 |

다이어그램은 Mermaid 로 작성한다 (GitHub, VS Code 확장 "Markdown Preview Mermaid Support" 등에서 그림으로 보인다).
와이어프레임(`screens/wireframes/*.html`)은 브라우저로 열어 본다.
