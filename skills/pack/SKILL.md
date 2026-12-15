---
name: pack
description: "전문 팩 목록과 프로젝트 활성 상태를 확인하고 선택한 팩을 켜거나 끈다."
---

ak pack list·status·info documents로 확인하고 enable frontend browser 또는 disable documents로 선택한다. all은 전체, reset은 초기화다. 메인 .agents/project.conf의 AK_PACKS="frontend,browser"를 모든 worktree에서 공유하며 기본은 비어 있다. 외부 팩 설치와 자동 업데이트는 지원하지 않는다.

ak pack list와 status를 보여주고 필요한 팩과 도구를 설명한다. 사용자가 선택한 변경만 실행하고 status를 다시 대조한다. 팀·워크플로우 설정은 건드리지 않는다.

활성 팩을 사용할 때는 `ak pack info documents`로 역할을 확인하고 `ak pack guide documents conductor`처럼 필요한 지침만 읽는다.
