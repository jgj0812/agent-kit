# 끝난 기능의 worktree·브랜치 정리 (`/finish` 3단계, `/resume`)

`/finish` 가 머지한 뒤에, 그리고 `/resume` 이 `done` 인데 worktree·브랜치가 남은 기능을 찾았을 때 쓴다. `$ID` 는 기능 id 다. 메인 체크아웃에서 실행한다.

```bash
bash ~/.aigongbang/bin/wt-clean.sh "$ID"      # 이 기능의 키트 칸을 닫고 worktree 를 지운다 (재시도, 비면 <저장소>.worktrees 폴더도)
git branch -d "impl/$ID" "tests/$ID"
rm -f .agents/runs/$ID-*
```
- 종료코드 4(커밋 안 된 변경): 무엇이 남았는지 보여 주고, 버려도 되는지 묻는다. 승낙하면 `wt-clean.sh "$ID" --force`.
- 종료코드 1(폴더를 다 못 지움): Windows 에서 다른 프로그램(그 폴더를 연 에디터·탐색기·터미널, 개발 서버, rust-analyzer 등)이 파일을 쓰는 중이다. 출력의 안내를 전하고, 닫은 뒤 `wt-clean.sh "$ID"` 를 다시 실행하자고 한다. 브랜치 삭제와 기록 정리는 그대로 진행해도 된다.
- 의존 서비스(`SERVICES_DOWN`)가 설정돼 있고 진행 중인 다른 기능이 없으면, 서비스를 내릴지 묻는다 (`bash ~/.aigongbang/bin/services.sh down`).
