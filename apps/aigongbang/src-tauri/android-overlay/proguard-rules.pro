# AI공방 Android 릴리스 R8/ProGuard 규칙
# WebView JavaScript 브리지(@JavascriptInterface) 메서드 이름·시그니처 보존
-keepattributes *Annotation*
-keepclassmembers class com.aigongbang.app.** {
    @android.webkit.JavascriptInterface <methods>;
}
