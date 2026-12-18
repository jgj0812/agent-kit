@rem Git Bash 에서 뜬 엔진이 PowerShell 로 tar 를 부르면 Git 의 GNU tar 가 잡혀 C:\ 경로를 원격 주소로 읽는다 (Codex 업데이트 실패)
@rem 키트가 엔진을 띄울 때 이 폴더를 PATH 맨 앞에 둔다 (conductor-launch.js). Git Bash 는 .cmd 를 tar 로 치지 않아 영향 없음
@"%SystemRoot%\System32\tar.exe" %*
