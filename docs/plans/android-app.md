# 계획: AI공방 Android 앱 (Tauri 2 · Rust)

> 작성: 2026-12-19 · 패키지 ID: `com.aigongbang.app` · 앱 이름: **AI공방** · 소스: `apps/aigongbang/`

## 1. 확정된 방향

- **구조**: **Tauri 2 (Rust + 시스템 WebView + 소량 Android Kotlin 백그라운드 서비스)**. 추후 PC 앱(Windows·macOS·Linux)도 같은 코드베이스(`apps/aigongbang/`)에서 빌드한다.
- **기존 웹앱 재사용**: `agb serve`가 제공하는 작업 공간 카드·4개 엔진 웹 채팅·질문/승인 카드·xterm 터미널을 그대로 연다.
- **첫 버전 핵심 기능**:
  1. 브라우저 주소창 없는 전체 화면 + Android 뒤로 가기 자연스럽게 처리 (세션 → 목록 → 종료/서버 선택).
  2. 서버 주소 저장·빠른 전환 (집 Wi-Fi LAN IP / Tailscale HTTPS 등 프로필 관리, 연결 확인, 마지막 접속 서버 기억).
  3. **잠금 상태 백그라운드 "사람 필요" 알림** — 외부 중계(FCM 등) 없이 Android `ForegroundService`가 `agb serve`의 `/ws/events`에 직접 연결해 `blocked` 진입 시 고우선순위 알림을 울리고, 누르면 해당 칸(`#s=<id>`)으로 바로 연다.

## 2. 보안 경계 (깨지 않는 원칙)

- **기기 짝짓기**: 기존과 동일하게 6자리 코드 + 집 PC 터미널에서 사람이 직접 `y` 허락.
- **인증 쿠키(`ak_dev`)**: 서버의 `HttpOnly` 쿠키·`Origin` 검사를 약화시키지 않는다. Android 포그라운드 서비스는 `CookieManager.getInstance().getCookie(serverUrl)`에서 현재 짝지은 기기의 쿠키를 읽어 `Cookie`·`Origin` 헤더와 함께 `/ws/events`에 붙는다.
- **서버 주소 검증 (Rust)**: `http://`·`https://` 만 허용하고, 사설 IP·루프백·`.ts.net`·로컬 호스트만 저장·접속한다 (`auth.js` 의 `isAllowedAddress`·`isAllowedHost` 와 같은 경계).
- **외부 중계 없음**: 알림 내용은 집 PC의 `agb serve`에서 폰으로 직접 전달한다.

## 3. 화면·동작 흐름

1. **앱 시작 (런처 화면 — `apps/aigongbang/ui/`)**:
   - 저장된 서버 프로필 목록(이름·주소·마지막 연결 시각)과 `+ 서버 추가` 폼을 보여 준다.
   - 마지막 접속 서버가 있고 자동 접속이 켜져 있으면 바로 연결을 시도하고, 실패하면 런처로 돌아와 다른 주소(예: Wi-Fi ↔ Tailscale)를 바로 고를 수 있다.
2. **서버 접속 상태**:
   - WebView가 선택한 `agb serve` 주소로 이동해 전체 화면으로 AI공방 웹앱을 띄운다.
   - Android 뒤로 가기: `#s=<id>`(칸 화면)에서는 `#`(작업 공간 목록)으로 돌아가고, 목록에서는 서버 선택 런처 또는 앱 종료 확인으로 넘어간다.
3. **잠금 상태 백그라운드 알림 (`ForegroundService`, Kotlin)**:
   - 사용자가 알림을 켜면 Android 상단 바에 조용한 연결 상태 알림(`AI공방 연결됨`)을 두고, `/ws/events` WebSocket에 붙어 세션 목록 이벤트를 감시한다.
   - 어떤 칸이 새로 `blocked`("사람 필요") 상태에 진입하면 잠금 화면에서도 보이는 고우선순위 알림(소리·진동)을 1회 띄운다 (같은 대기 상태 중복 방지).
   - 알림을 누르면 앱을 열고 `https://<host>/#s=<id>` (또는 `http://<ip>:<port>/#s=<id>`)로 바로 이동한다.
   - 연결이 끊기면 지수 백오프(2초 → 최대 30초)로 자동 재연결한다.

## 4. 디렉터리 구조

```text
apps/aigongbang/
├── ui/                         # 로컬 런처 UI (서버 프로필 저장·전환·연결 확인)
│   ├── index.html
│   ├── app.js
│   └── style.css
├── src-tauri/
│   ├── Cargo.toml              # Tauri 2 + serde + url + reqwest
│   ├── tauri.conf.json         # 앱 이름 AI공방, com.aigongbang.app
│   ├── capabilities/default.json
│   ├── src/
│   │   ├── lib.rs              # Tauri 앱 진입점·명령(프로필 CRUD·주소 검증·연결 확인)
│   │   ├── main.rs             # PC 데스크톱 진입점
│   │   └── profiles.rs         # 서버 프로필 저장소·URL 보안 검증 (단위 테스트 포함)
│   └── android-overlay/        # `tauri android init` 후 덮어쓰는 Android 네이티브 코드
│       ├── AndroidManifest.overlay.xml
│       ├── network_security_config.xml
│       └── kotlin/com/aigongbang/app/
│           ├── MainActivity.kt         # 뒤로 가기 처리·알림 딥링크·JS 브리지
│           └── AlertService.kt         # ForegroundService (/ws/events 감시·잠금 화면 알림)
└── README.md                   # Android SDK/NDK 준비 및 APK 빌드 방법
```

## 5. 빌드 요구사항 (APK)

- Rust (`rustc`·`cargo`) + `cargo install tauri-cli --version "^2"`
- Rust Android 타깃: `rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android`
- JDK 21 (설치됨), Android SDK + NDK (`ANDROID_HOME`, `NDK_HOME`)
- 초기화 및 빌드: `cd apps/aigongbang/src-tauri && cargo tauri android init` → `android-overlay` 적용 → `cargo tauri android build --apk`
