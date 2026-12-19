package com.aigongbang.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

/**
 * TauriActivity 확장:
 * 1. Android 뒤로 가기 자연스럽게 처리 (칸 화면 → 작업 공간 목록 → 런처)
 * 2. 잠금 화면 알림 클릭 시 해당 칸(#s=<id>)으로 바로 이동
 * 3. JS 브리지(window.AgbAndroid)로 포그라운드 알림 서비스 시작·중지
 */
class MainActivity : TauriActivity() {
    override val handleBackNavigation: Boolean = false
    private var pendingTargetUrl: String? = null
    private var webViewRef: WebView? = null
    private var launcherBaseUrl: String = "http://tauri.localhost/"
    private var lastBackAt: Long = 0L
    private var batteryPromptShown: Boolean = false
    @Volatile
    private var skipAutoConnectOnce: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestNotificationPermissionIfNeeded()
        pendingTargetUrl = intent?.getStringExtra(AlertService.EXTRA_TARGET_URL)
    }

    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        webViewRef = webView
        val initial = webView.url ?: ""
        if (initial.contains("tauri.localhost") || initial.startsWith("tauri://")) {
            launcherBaseUrl = initial.substringBefore("#").substringBefore("?")
        }
        webView.addJavascriptInterface(AndroidBridge(), "AgbAndroid")
        // Tauri 내장 플러그인이 등록하는 기본 WebView.goBack() 콜백보다 뒤에 등록(LIFO 최우선)
        webView.post {
            onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    val wv = webViewRef
                    val url = wv?.url ?: ""
                    val isLauncher = url.isEmpty() || url.contains("tauri.localhost") || url.startsWith("tauri://") || url.startsWith("file://")
                    when {
                        !isLauncher && url.contains("#s=") -> wv?.evaluateJavascript("location.hash = ''", null)
                        !isLauncher && (url.startsWith("http://") || url.startsWith("https://")) -> {
                            skipAutoConnectOnce = true
                            wv?.loadUrl("${launcherBaseUrl}#launcher")
                        }
                        else -> {
                            val now = System.currentTimeMillis()
                            if (now - lastBackAt < 2000L) {
                                // finish()는 Tauri의 Rust.onDestroy()로 프로세스와 AlertService까지 같이 종료시킨다.
                                moveTaskToBack(true)
                            } else {
                                lastBackAt = now
                                Toast.makeText(this@MainActivity, "한 번 더 누르면 앱이 닫힙니다", Toast.LENGTH_SHORT).show()
                            }
                        }
                    }
                }
            })
        }
        pendingTargetUrl?.let { target ->
            pendingTargetUrl = null
            webView.post { webView.loadUrl(target) }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val target = intent.getStringExtra(AlertService.EXTRA_TARGET_URL) ?: return
        val wv = webViewRef
        if (wv != null) wv.post { wv.loadUrl(target) }
        else pendingTargetUrl = target
    }

    private fun requestNotificationPermissionIfNeeded() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        // Android 16/17(API 36+) 로컬 네트워크(집 Wi-Fi 192.168.x.x 등) 접근 권한
        if (Build.VERSION.SDK_INT >= 36) {
            val localNet = "android.permission.ACCESS_LOCAL_NETWORK"
            if (ContextCompat.checkSelfPermission(this, localNet) != PackageManager.PERMISSION_GRANTED) {
                needed.add(localNet)
            }
        }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), 100)
        }
    }

    private fun isBatteryUnrestricted(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        val pm = getSystemService(PowerManager::class.java) ?: return true
        return pm.isIgnoringBatteryOptimizations(packageName)
    }

    @SuppressLint("BatteryLife")
    private fun openBatteryOptimizationSetting() {
        try {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:$packageName")
            }
            startActivity(intent)
        } catch (_: Exception) {
            try {
                val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.parse("package:$packageName")
                }
                startActivity(fallback)
            } catch (_: Exception) {}
        }
    }

    private fun promptBatteryUnrestrictedIfNeeded() {
        if (batteryPromptShown || isBatteryUnrestricted()) return
        batteryPromptShown = true
        AlertDialog.Builder(this)
            .setTitle("잠금 화면 알림 설정")
            .setMessage("화면이 꺼진 상태에서도 '사람 필요' 알림을 놓치지 않으려면 배터리 사용을 '제한 없음'으로 허용해 주세요.")
            .setPositiveButton("설정으로 이동") { _, _ -> openBatteryOptimizationSetting() }
            .setNegativeButton("나중에", null)
            .show()
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun configureServer(url: String, alertsEnabled: Boolean) {
            runOnUiThread {
                if (alertsEnabled && url.isNotBlank()) {
                    AlertService.start(this@MainActivity, url)
                    promptBatteryUnrestrictedIfNeeded()
                } else {
                    AlertService.stop(this@MainActivity)
                }
            }
        }

        @JavascriptInterface
        fun isBatteryUnrestricted(): Boolean = this@MainActivity.isBatteryUnrestricted()

        @JavascriptInterface
        fun openBatterySettings() {
            runOnUiThread { openBatteryOptimizationSetting() }
        }

        @JavascriptInterface
        fun consumeSkipAutoConnect(): Boolean {
            val v = skipAutoConnectOnce
            skipAutoConnectOnce = false
            return v
        }

        @JavascriptInterface
        fun openLauncher() {
            runOnUiThread {
                skipAutoConnectOnce = true
                webViewRef?.loadUrl("${launcherBaseUrl}#launcher")
            }
        }
    }
}
