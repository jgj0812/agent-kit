# 작업 폴더 만들기 (`/new-project` 에서 개발이 아닌 일을 고른 경우)

번역·기획서·보고서처럼 프로그램을 만들지 않는 일을 하는 폴더다. 스택·스캐폴딩·테스트·매뉴얼·설계 문서를 만들지 않는다. 일은 이 폴더에서 `/ak:task` 로 한다.

## 1. 준비
```bash
git init -b main 2>/dev/null || true
cp -rn ~/.aigongbang/templates/project/. .
rm -rf docs CHANGELOG.md CONSTRAINTS.md specs/PRODUCT.md      # 개발용 문서 (업그레이드도 다시 만들지 않음)
cp -f ~/.aigongbang/templates/workspace/AGENTS.md AGENTS.md
bash ~/.aigongbang/bin/journal.sh - new-project "작업 폴더 시작: $ARGUMENTS"
```
- 폴더에 사용자 파일이 이미 있으면 지우지 않는다. 위 `rm` 은 방금 복사한 키트 템플릿 파일만 대상이다 — 같은 이름의 사용자 파일이 있었으면(`cp -n` 이 덮지 않음) 그 파일은 남긴다.
- `.agents/project.conf` 에서 `PROJECT_KIND="work"` 로 바꾸고, `TEST_GLOBS=""` 로 비운다 (보호할 테스트 파일이 없다).

## 2. 묻기 (한 번에 모아서, 선택지를 붙여서)
설명에서 알 수 있는 것은 묻지 않는다. 답을 받을 때마다 `AGENTS.md` 의 `{{...}}` 를 채운다.
- 이 폴더에서 주로 할 일: 번역 / 기획서 / 보고서 (여럿 가능)
- 결과물 독자와 언어·말투
- 자료를 둘 폴더와 결과물을 둘 폴더 (기본 `자료/`, `결과/`) — 만들고 빈 폴더면 `.gitkeep` 을 둔다.

## 3. Git
```bash
printf '.agents/runs/\n' >> .gitignore
git config core.hooksPath .githooks
chmod +x .githooks/* .agents/hooks/*.sh
bash ~/.aigongbang/bin/upgrade-project.sh --init
git add -A && git commit -m "chore: 작업 폴더 시작 (agent kit)"
```
- GitHub 연동은 개발 폴더와 같다: 원격(origin)이 있으면 혼자(`solo`)·팀(`team`)·그대로(`off`)를 묻고, 없으면 "나중에 `/github` 으로 켤 수 있다" 고 한 줄만 알린다.

## 4. 확인과 보고
- 승인 잠금 확인: 이 폴더에서 `ak claude` 로 다시 시작한 뒤 `/approve _check` 를 한 번 입력해 보라고 안내한다 (`.agents/approvals/_check` 가 생기면 동작).
- `bash ~/.aigongbang/bin/state.sh` 의 "초기 설정" 이 모두 체크인지 본다.
- 저널: `bash ~/.aigongbang/bin/journal.sh - new-project "완료"`.
- 보고: 만든 것(작업 폴더, 자료·결과 폴더), 쓸 수 있는 작업 유형(`ak playbook list`), 첫 명령 예 (`/ak:task 이 자료로 3분기 보고서 써 줘`), 역할 배정은 `/ak:team`.
