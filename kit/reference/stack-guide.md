# 스택 선택 참고 자료

**이 목록은 예시다.** 여기 없는 언어·프레임워크·플랫폼도 얼마든지 선택할 수 있다.
도구 이름과 버전은 바뀌므로, 스캐폴딩 전에 공식 문서로 현재 권장 방법을 확인한다.

## 1. 스택을 고르는 질문
1. 어디서 실행되나? (브라우저 / Windows·macOS·Linux 데스크톱 / Android·iOS / 서버 / 터미널 / 기기·하드웨어)
2. 어떻게 배포하나? (URL, 설치 파일, 앱 스토어, 패키지 매니저, 컨테이너)
3. 오프라인이어야 하나? 데이터는 어디에 저장하나? (로컬 파일, 로컬 DB, 서버 DB, 클라우드)
4. 여러 플랫폼을 하나의 코드로 커버해야 하나?
5. 성능·하드웨어 접근(파일시스템, 카메라, 블루투스, GPU)이 중요한가?
6. 사용자가 익숙하거나 배우고 싶은 언어가 있나?
7. 혼자 오래 유지보수할 수 있는 복잡도인가?

후보는 2~3개로 좁히고, 각 후보의 장점·단점·테스트 용이성·배포 난이도를 표로 비교해 제안한다.

## 2. 플랫폼별 예시와 테스트 도구 힌트

| 분야 | 스택 예시 | 테스트 도구 예시 | 테스트하기 어려운 부분 |
|---|---|---|---|
| 웹 프론트엔드 | React/Vue/Svelte/Solid + Vite, Next.js, Astro, 순수 HTML/JS | Vitest, Jest, Testing Library, Playwright | 시각적 레이아웃 → E2E·스크린샷 비교 |
| 웹 백엔드/API | Node(Express/Fastify/Hono), Python(FastAPI/Django), Go, Rust(Axum), Java/Kotlin(Spring), C#(ASP.NET) | 각 언어 기본 테스트 + HTTP 통합 테스트, Testcontainers | 외부 서비스 → 계약 테스트·mock 서버 |
| 데스크톱 | Tauri, Electron, .NET(WPF/WinUI/Avalonia/MAUI), Qt, Flutter Desktop, Wails, JavaFX | 로직: 언어 기본 테스트 / E2E: WebDriver 계열, Playwright(Electron), WinAppDriver 등 | OS 통합·설치 과정 → 수동 체크리스트 |
| 모바일 크로스플랫폼 | Flutter, React Native(Expo), Kotlin Multiplatform, .NET MAUI | flutter test, Jest + RNTL, Maestro/Detox(E2E) | 기기 권한·푸시 → 실기기 수동 확인 |
| 모바일 네이티브 | Kotlin(Android), Swift(iOS) | JUnit/Espresso, XCTest/XCUITest | iOS 빌드는 macOS 필요 |
| CLI 도구 | Go, Rust, Python, Node, C# | 언어 기본 테스트 + 스냅샷(출력 비교) 테스트 | 대화형 입력 → 입력 주입 테스트 |
| 브라우저 확장 | Manifest V3 + TS (WXT, Plasmo 등) | Vitest + Playwright(확장 로드) | 스토어 심사 정책 |
| 게임 | Godot, Unity, Bevy, Phaser, LÖVE | GUT/gdUnit(Godot), Unity Test Framework, cargo test | 재미·조작감 → 플레이 테스트 |
| 자동화·데이터 스크립트 | Python, PowerShell, Node | pytest, Pester, Vitest | 실제 데이터 → 샘플 픽스처 |
| 임베디드/IoT | C/C++, Rust(embedded), MicroPython, Arduino | Unity(C), cargo test(호스트 측 로직), 시뮬레이터 | 하드웨어 → HIL·수동 |

## 3. Windows 환경 메모
- 각 worktree 마다 빌드 산출물 폴더가 따로 생긴다(`node_modules`, `target`, `bin/obj`, `build` 등). 디스크 사용량에 주의하고, 가능하면 컴파일 캐시(sccache, ccache, pnpm store 등)를 쓴다.
- 경로 길이 제한 문제가 생기면 `git config --global core.longpaths true`.
- 쉘 스크립트(.sh)는 Git Bash 로 실행된다. 프로젝트 명령은 PowerShell/cmd 에서도 돌아가는 형태(npm scripts, Makefile 대체 도구 등)를 선호한다.

## 4. TDD 적용 범위 원칙
- **로직 계층(도메인, 데이터 처리, API, 상태 관리)** 은 TDD 로 촘촘하게.
- **UI·플랫폼 통합** 은 핵심 흐름만 E2E 몇 개로, 나머지는 스펙의 "수동 확인 절차"로.
- 테스트 도구 설치가 지나치게 무거운 스택이면 그 사실을 스택 비교표에 적는다.
