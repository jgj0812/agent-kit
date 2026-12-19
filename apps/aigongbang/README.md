# AI공방 Android · PC 앱 (`com.aigongbang.app`)

Tauri 2 (Rust) + 소량 Android Kotlin 백그라운드 알림 서비스로 만든 **AI공방(`agb serve`)** 전용 앱입니다.

## 주요 기능
- 브라우저 주소창 없는 전체 화면 + Android 뒤로 가기 자연스럽게 처리 (칸 → 목록 → 런처)
- 집 Wi-Fi LAN IP / Tailscale 주소 등 여러 서버 프로필 저장·연결 확인·빠른 전환
- **잠금 상태 백그라운드 '사람 필요' 알림** (`AlertService`, 외부 중계 서버 없이 `/ws/events` 직접 감시, 알림을 누르면 해당 칸으로 바로 열림)
- 기존 AI공방 웹앱 100% 재사용 (작업 공간 카드, 4개 엔진 채팅 모드, 질문·승인 카드, xterm 터미널)

## 1. Rust 단위 테스트 (Android SDK 없이 실행 가능)
```powershell
cd apps/aigongbang/src-tauri
cargo test --lib profiles
```

## 2. Android APK 빌드 준비 (최초 1회)
1. **Tauri 2 CLI** 설치:
   ```powershell
   cargo install tauri-cli --version "^2"
   ```
2. **Rust Android 타깃** 추가:
   ```powershell
   rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android
   ```
3. **Android SDK + NDK** 설치 (Android Studio 또는 Command-line Tools):
   - 환경변수 설정: `ANDROID_HOME` (`%LOCALAPPDATA%\Android\Sdk`), `NDK_HOME` (`%ANDROID_HOME%\ndk\<버전>`)
4. **Android 프로젝트 초기화 및 오버레이 적용**:
   ```powershell
   cd apps/aigongbang/src-tauri
   cargo tauri android init
   ```
   - `android-overlay/kotlin/com/aigongbang/app/*.kt` 를 `gen/android/app/src/main/java/com/aigongbang/app/` 에 복사
   - `android-overlay/network_security_config.xml` 를 `gen/android/app/src/main/res/xml/` 에 복사
   - `android-overlay/AndroidManifest.overlay.xml` 의 권한·`<service>` 를 `gen/android/app/src/main/AndroidManifest.xml` 에 반영
   - `gen/android/app/build.gradle.kts` 의 `dependencies` 에 `implementation("com.squareup.okhttp3:okhttp:4.12.0")` 추가
5. **APK 빌드**:
   ```powershell
   cargo tauri android build --apk
   ```
   생성된 APK를 폰에 설치한 뒤, 폰 설정 → 앱 → AI공방 → 배터리에서 **제한 없음**으로 두면 잠금 상태에서도 알림이 끊기지 않습니다.
