# AI공방 Android · PC 앱 (`com.aigongbang.app`)

Tauri 2 (Rust) + 소량 Android Kotlin 백그라운드 알림 서비스로 만든 **AI공방(`agb serve`)** 전용 앱입니다.

## 주요 기능
- 브라우저 주소창 없는 전체 화면 + Android 뒤로 가기 자연스럽게 처리 (칸 → 목록 → 런처)
- 집 Wi-Fi LAN IP / Tailscale 주소 등 여러 서버 프로필 저장·연결 확인·빠른 전환
- **잠금 상태 백그라운드 '사람 필요' 알림** (`AlertService`, 외부 중계 서버 없이 `/ws/events` 직접 감시, 알림을 누르면 해당 칸으로 바로 열림)
- 기존 AI공방 웹앱 100% 재사용 (작업 공간 카드, 4개 엔진 채팅 모드, 질문·승인 카드, xterm 터미널)

두 플랫폼의 릴리스 빌드를 마친 뒤에는 [앱 배포 준비 절차](../../docs/releases.md#ai공방-앱을-함께-배포할-때)에 따라 서명과 버전을 확인하고 첨부 파일을 만드세요.

앱 0.1.1부터 **연결 확인**은 서버가 응답하는지와 서버 버전을 보여 줍니다. **연결**을 누르면 기존 기기 인증으로 작업 공간을 열고, 인증이 없을 때만 짝짓기를 안내합니다. 이전 버전에서 연결이 정상인데 확인 결과에 ‘짝짓기 필요’가 표시됐다면 앱을 삭제하지 말고 업데이트하세요.

## 1. Rust 단위 테스트 (Android SDK 없이 실행 가능)
```powershell
cd apps/aigongbang/src-tauri
cargo test --lib
```

## 2. PC 데스크톱 앱 (Windows) 실행 · 빌드
```powershell
cd apps/aigongbang
npm.cmd install

# 개발 실행
npm.cmd run dev

# 릴리스 빌드 (.exe 및 NSIS 설치 파일, ~1.7MB)
npm.cmd run build
```
- 단일 실행 파일: `src-tauri/target/release/aigongbang.exe`
- Windows 설치 파일: `src-tauri/target/release/bundle/nsis/AI공방_0.1.1_x64-setup.exe`
- 상단 메뉴 **`AI공방 → 서버 선택 (Ctrl+Shift+L)`** 로 언제든 다른 서버로 전환할 수 있습니다.

## 3. Android APK 빌드 준비 (최초 1회)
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
   cd apps/aigongbang
   npm.cmd install
   npx.cmd tauri android init
   npm.cmd run android:overlay
   ```
   `android:overlay` 스크립트가 `MainActivity.kt`·`AlertService.kt`·`network_security_config.xml`·`proguard-rules.pro` 복사, `AndroidManifest.xml` 권한/서비스 추가, `build.gradle.kts` OkHttp·릴리스 서명 설정을 자동으로 반영합니다.
5. **릴리스 서명 키 설정 (최초 1회, 저장소 밖 보관)**:
   - 키스토어(`%USERPROFILE%\.aigongbang\android-release.keystore`)와 설정 파일(`%USERPROFILE%\.aigongbang\android-keystore.properties`)을 두면 릴리스 빌드 시 자동 서명됩니다.
   - `android-keystore.properties` 형식 (`storeFile` 은 슬래시 `/` 사용):
     ```properties
     storeFile=C:/Users/<사용자>/.aigongbang/android-release.keystore
     storePassword=<비밀번호>
     keyAlias=aigongbang
     keyPassword=<비밀번호>
     ```
6. **APK 빌드 및 설치**:
   ```powershell
   # 릴리스 APK (권장, ~7MB대 — LTO + strip + R8 최적화)
   npm.cmd run android:apk

   # 디버그 APK (개발·디버깅용)
   npm.cmd run android:apk:debug
   ```
   - 출력 위치: `src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk`
   - 기존에 **디버그 APK**가 설치돼 있다면 서명이 다르므로 최초 1회 기존 앱을 삭제(`adb uninstall com.aigongbang.app`)한 뒤 릴리스 APK를 설치하세요. 이후부터는 `adb install -r`로 덮어쓰기 업데이트가 됩니다.
   - 설치 뒤 폰 설정 → 앱 → AI공방 → 배터리에서 **제한 없음**으로 두면 잠금 상태에서도 알림이 끊기지 않습니다.
