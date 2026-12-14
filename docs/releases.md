# Agent Kit 설치와 업데이트

## 처음 설치하거나 1.47.0 이하에서 올릴 때

1. [정식 릴리스](https://github.com/jgj0812/agent-kit/releases/latest)에서 `agent-kit-<버전>.zip`과 `SHA256SUMS.txt`를 같은 폴더에 받습니다. Private 저장소에 접근할 수 있는 계정이 필요합니다.
2. Windows에서는 `Get-FileHash .\agent-kit-1.48.0.zip -Algorithm SHA256` 결과를 체크섬 파일과 비교하세요. 파일명은 받은 버전에 맞춥니다. macOS에서는 `shasum -a 256 -c SHA256SUMS.txt`, Linux에서는 `sha256sum -c SHA256SUMS.txt`를 사용합니다. 값이 다르면 설치하지 마세요.
3. 압축을 풀고 `agent-kit` 폴더에서 Windows는 `powershell -ExecutionPolicy Bypass -File .\install.ps1`, macOS/Linux는 `bash install.sh`를 실행합니다. 새 터미널에서 `ak version`을 확인합니다.

## 1.48.0부터

Git Bash 또는 Bash, Node.js, unzip, GitHub CLI가 필요합니다. `gh auth status`로 저장소 읽기 권한이 있는 계정으로 로그인했는지 확인하세요.

| 명령 | 동작 |
|---|---|
| `ak version` | 설치된 버전을 로컬에서 확인 |
| `ak update --check` | 최신 정식 버전과 비교. 다운로드나 설정 변경 없음 |
| `ak update` | 최신 버전이 더 높으면 확인을 받고 ZIP과 체크섬을 내려받아 검증 후 적용 |
| `ak update --rollback` | 네트워크 연결 없이 마지막 업데이트가 교체한 파일을 한 번 복구 |

다른 키트 세션과 위임 작업을 종료하고 일반 터미널에서 실행하세요. 자동 실행에서 확인을 생략하려면 업데이트 또는 복구 명령에 `--yes`를 붙입니다. 새 세션에서 `/ak:doctor` (Codex `$ak:doctor`)로 점검하세요.

- 사용자 역할 설정, LOCAL.md, 로그인과 프로젝트 파일은 유지됩니다. 기존 프로젝트의 템플릿은 별도로 `/ak:upgrade-project`를 사용하세요.
- 업데이트가 파일 교체나 설치 검사 중 실패하면 이전 내용을 복원합니다. 마지막 성공 기록은 `~/.agent-kit/state/update/last.json`에 저장합니다. 업데이트 뒤 변경한 대상 파일이 있으면 복구를 중단합니다. 해당 변경을 따로 보관한 뒤 확인하세요.
- 설치 스크립트를 통한 재설치는 롤백 기록을 만들지 않습니다. 새 Codex 스킬 등록이 필요하거나 강제 종료로 설치가 중단됐으면 정식 ZIP으로 재설치하세요. 실행 중인 업데이트가 없을 때만 남아 있는 빈 `~/.agent-kit/state/update/lock` 폴더를 정리하세요.

## 유지보수자가 릴리스를 만들 때

1. `kit/VERSION`과 `kit/KIT_CHANGES.md` 첫 항목을 맞추고 변경을 커밋합니다. 배포할 버전의 커밋에 `v1.48.0` 형식의 태그를 붙입니다.
2. 태그와 master를 푸시하면 Release 워크플로가 자체 시험, 패키징, 체크섬 검증과 임시 설치를 거쳐 초안을 생성합니다. 태그와 버전이 다르면 배포를 중단합니다.
3. [릴리스 목록](https://github.com/jgj0812/agent-kit/releases)에서 변경 이력과 두 첨부 파일을 검토하고 정식 게시합니다. 이미 게시한 태그의 파일을 교체할 때는 새 패치 버전을 사용하세요.
4. 로컬에서 같은 ZIP을 만들려면 태그가 가리키는 커밋에서 `node scripts/release.js v1.48.0`을 실행합니다. 출력은 `dist/v1.48.0/`에 생깁니다. 설치용 ZIP은 Git에 기록한 키트, 에이전트와 스킬, 문서, 설치 스크립트만 포함합니다.
