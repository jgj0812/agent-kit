# agy 권한 확인·추가 (지휘자 절차)

agy 는 허용 목록에 없는 명령을 **묻지 않고 조용히 건너뛴다**. 그래서 agy 에 역할이 배정된 키트 프로젝트에서는 프로젝트 명령(빌드·테스트·lint 등)을 agy 허용 목록에 넣어 두어야 한다.

쓰는 곳: `/new-project` 6단계, `/adopt`, `/team` 에서 역할을 agy 로 바꿨을 때, `/doctor` 의 agy 권한 항목.

1. 빠진 규칙을 본다 (`<프로젝트>` 는 메인 체크아웃 경로, 보통 `"$PWD"`):
   ```bash
   node ~/.aigongbang/bin/agy-perms.js missing --project "<프로젝트>" --why
   ```
   예전 키트(1.6.0)가 만든 규칙이 남았는지는 `node ~/.aigongbang/bin/agy-perms.js stale` 로 함께 본다.
2. 빠진 것이 없으면 여기서 끝낸다.
3. 나온 규칙과 이유를 보여 주고 "agy 허용 목록(`~/.gemini/antigravity-cli/settings.json`, 모든 프로젝트 공통)에 추가할까요?" 라고 묻는다.
4. 승낙하면:
   ```bash
   node ~/.aigongbang/bin/agy-perms.js add --missing --project "<프로젝트>"
   ```
   빠진 규칙을 더하고 예전 키트 규칙은 새 규칙으로 바꾼다. 설정 파일은 자동으로 백업된다. 규칙은 명령표의 명령과 그 뒤 인자만 허용하는 좁은 형태다 (`&&`·`;`·`|` 로 이어 붙인 다른 명령은 통과하지 않는다).
