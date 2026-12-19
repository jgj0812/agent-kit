package com.aigongbang.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * 잠금 상태에서도 집 PC(agb serve)의 /ws/events에 직접 붙어
 * '사람 필요(blocked)' 진입 시 고우선순위 로컬 알림을 띄우는 포그라운드 서비스.
 * 외부 중계 서버(FCM 등)를 거치지 않으며, 기존 기기 짝짓기 쿠키(ak_dev)를 그대로 사용한다.
 */
class AlertService : Service() {
    companion object {
        const val CHANNEL_CONN = "agb_connection"
        const val CHANNEL_ALERT = "agb_needs_you"
        const val NOTIF_CONN_ID = 1001
        const val EXTRA_SERVER_URL = "server_url"
        const val EXTRA_TARGET_URL = "target_url"

        fun start(context: Context, serverUrl: String) {
            val intent = Intent(context, AlertService::class.java).putExtra(EXTRA_SERVER_URL, serverUrl)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, AlertService::class.java))
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private val client = OkHttpClient.Builder()
        .pingInterval(15, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private var serverUrl: String = ""
    private var socket: WebSocket? = null
    private var retrySec = 2L
    private var initialized = false
    private val blockedKeys = mutableSetOf<String>()
    private val doneKeys = mutableSetOf<String>()
    private val sessionStates = mutableMapOf<String, String>()
    private val activeBlockedNotifIds = mutableMapOf<String, Int>()
    private val activeDoneNotifIds = mutableMapOf<String, Int>()
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    private val reconnectRunnable = Runnable { connect() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createChannels()
        registerNetworkWatch()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val nextUrl = intent?.getStringExtra(EXTRA_SERVER_URL)?.trim()?.trimEnd('/') ?: ""
        if (nextUrl.isEmpty()) {
            stopSelf()
            return START_NOT_STICKY
        }
        val alreadyConnected = nextUrl == serverUrl && socket != null
        val fgType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
        } else 0
        val initText = if (alreadyConnected) "서버에 연결됨 · 알림 대기 중" else "AI공방 서버 연결 중…"
        ServiceCompat.startForeground(this, NOTIF_CONN_ID, buildConnectionNotification(initText), fgType)
        Log.i("AgbAlert", "onStartCommand url=$nextUrl connected=$alreadyConnected")
        if (!alreadyConnected) {
            serverUrl = nextUrl
            initialized = false
            blockedKeys.clear()
            doneKeys.clear()
            sessionStates.clear()
            retrySec = 2L
            connect()
        }
        return START_STICKY
    }

    override fun onDestroy() {
        unregisterNetworkWatch()
        handler.removeCallbacks(reconnectRunnable)
        socket?.close(1000, "service stopped")
        socket = null
        client.dispatcher.executorService.shutdown()
        super.onDestroy()
    }

    private fun registerNetworkWatch() {
        try {
            val cm = getSystemService(ConnectivityManager::class.java) ?: return
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    if (serverUrl.isNotEmpty() && socket == null) {
                        retrySec = 2L
                        handler.post { connect() }
                    }
                }
            }
            cm.registerDefaultNetworkCallback(cb)
            networkCallback = cb
        } catch (_: Exception) {}
    }

    private fun unregisterNetworkWatch() {
        try {
            val cb = networkCallback ?: return
            getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(cb)
            networkCallback = null
        } catch (_: Exception) {}
    }

    private fun createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_CONN, "AI공방 연결 상태", NotificationManager.IMPORTANCE_LOW).apply {
                setShowBadge(false)
            }
        )
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ALERT, "작업 알림 (사람 필요 · 완료)", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "에이전트가 확인을 기다리거나 작업을 완료했을 때 알립니다."
                enableVibration(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
    }

    private fun buildConnectionNotification(text: String): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            this, 0, openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_CONN)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("AI공방")
            .setContentText(text)
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(pi)
            .build()
    }

    private fun updateConnectionText(text: String) {
        val nm = getSystemService(NotificationManager::class.java)
        nm.notify(NOTIF_CONN_ID, buildConnectionNotification(text))
    }

    private fun connect() {
        handler.removeCallbacks(reconnectRunnable)
        val prev = socket
        socket = null
        prev?.cancel()
        if (serverUrl.isEmpty()) return

        val cookie = CookieManager.getInstance().getCookie(serverUrl) ?: ""
        val wsUrl = serverUrl
            .replaceFirst(Regex("^https://", RegexOption.IGNORE_CASE), "wss://")
            .replaceFirst(Regex("^http://", RegexOption.IGNORE_CASE), "ws://") + "/ws/events"

        val reqBuilder = Request.Builder()
            .url(wsUrl)
            .header("Origin", serverUrl)
        if (cookie.isNotEmpty()) reqBuilder.header("Cookie", cookie)

        socket = client.newWebSocket(reqBuilder.build(), object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                if (socket !== webSocket) return
                handler.removeCallbacks(reconnectRunnable)
                retrySec = 2L
                Log.i("AgbAlert", "ws open")
                updateConnectionText("서버에 연결됨 · 알림 대기 중")
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (socket !== webSocket) return
                handleEvent(text)
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (socket !== webSocket) return
                socket = null
                Log.i("AgbAlert", "ws closed code=$code")
                scheduleReconnect("연결 끊김 · 다시 연결하는 중…", 30L)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (socket !== webSocket) return
                socket = null
                Log.w("AgbAlert", "ws fail code=${response?.code} err=${t.javaClass.simpleName}:${t.message}")
                val isAuth = response?.code == 401
                val msg = if (isAuth) "기기 짝짓기 필요 · 앱을 열어 연결해 주세요" else "연결 대기 중… (${retrySec}초 후 재시도)"
                scheduleReconnect(msg, if (isAuth) 10L else 30L)
            }
        })
    }

    private fun scheduleReconnect(status: String, maxBackoff: Long = 30L) {
        updateConnectionText(status)
        handler.removeCallbacks(reconnectRunnable)
        handler.postDelayed(reconnectRunnable, retrySec * 1000L)
        retrySec = (retrySec * 2L).coerceAtMost(maxBackoff)
    }

    private fun handleEvent(raw: String) {
        val root = try { JSONObject(raw) } catch (_: Exception) { return }
        if (root.optString("t") != "sessions") return
        val arr = root.optJSONArray("sessions") ?: return

        val currentBlocked = mutableSetOf<String>()
        val currentDone = mutableSetOf<String>()
        val blockedSessionIds = mutableSetOf<String>()
        val nextStates = mutableMapOf<String, String>()
        val nm = getSystemService(NotificationManager::class.java)

        for (i in 0 until arr.length()) {
            val s = arr.optJSONObject(i) ?: continue
            if (s.optString("status") == "exited") continue
            val id = s.optString("id")
            if (id.isEmpty()) continue
            val agent = s.optJSONObject("agent")
            val state = agent?.optString("state") ?: ""
            val prevState = sessionStates[id] ?: ""
            nextStates[id] = state

            val at = agent?.optLong("at", 0L) ?: 0L
            val wsName = s.optString("wsName").ifEmpty { "작업 공간" }
            val title = s.optString("title").ifEmpty { s.optString("engine") }

            if (state == "blocked") {
                val key = "b:$id:$at"
                currentBlocked.add(key)
                blockedSessionIds.add(id)
                if (initialized && !blockedKeys.contains(key)) {
                    val msg = agent?.optString("msg")?.ifEmpty { "확인이 필요합니다." } ?: "확인이 필요합니다."
                    Log.i("AgbAlert", "notify blocked sid=$id")
                    notifySession(id, key, "$wsName · 사람 필요", "$title — $msg", activeBlockedNotifIds)
                }
            } else if (state == "done") {
                val key = "d:$id:$at"
                currentDone.add(key)
                if (initialized && prevState == "working" && !doneKeys.contains(key)) {
                    val msg = agent?.optString("msg")?.ifEmpty { "작업이 완료되었습니다." } ?: "작업이 완료되었습니다."
                    Log.i("AgbAlert", "notify done sid=$id")
                    notifySession(id, key, "$wsName · 작업 완료", "$title — $msg", activeDoneNotifIds)
                }
            } else if (state == "working") {
                // 새 작업을 시작하면 이전 완료 알림 정리
                activeDoneNotifIds.remove(id)?.let { nm.cancel(it) }
            }
        }
        Log.i("AgbAlert", "sessions total=${arr.length()} blocked=${blockedSessionIds.size} done=${currentDone.size} init=$initialized")
        // 사람 필요 상태가 끝난 칸의 이전 알림은 정리해 다음 알림이 억제되지 않게 한다.
        val clearedBlocked = activeBlockedNotifIds.keys.filter { !blockedSessionIds.contains(it) }
        for (sid in clearedBlocked) {
            activeBlockedNotifIds.remove(sid)?.let { nm.cancel(it) }
        }
        // 사라진 세션의 완료 알림도 정리
        val clearedDone = activeDoneNotifIds.keys.filter { !nextStates.containsKey(it) }
        for (sid in clearedDone) {
            activeDoneNotifIds.remove(sid)?.let { nm.cancel(it) }
        }
        blockedKeys.clear()
        blockedKeys.addAll(currentBlocked)
        doneKeys.clear()
        doneKeys.addAll(currentDone)
        sessionStates.clear()
        sessionStates.putAll(nextStates)
        initialized = true
    }

    private fun notifySession(
        sessionId: String,
        key: String,
        title: String,
        body: String,
        store: MutableMap<String, Int>,
    ) {
        val wl = try {
            getSystemService(PowerManager::class.java)
                ?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aigongbang:alert")
                ?.apply { acquire(3000L) }
        } catch (_: Exception) { null }
        try {
            val target = "$serverUrl/#s=$sessionId"
            val notifId = key.hashCode()
            val nm = getSystemService(NotificationManager::class.java)
            store[sessionId]?.let { prevId -> if (prevId != notifId) nm.cancel(prevId) }
            store[sessionId] = notifId

            val openIntent = Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_TARGET_URL, target)
            }
            val pi = PendingIntent.getActivity(
                this, notifId, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val notif = NotificationCompat.Builder(this, CHANNEL_ALERT)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setOnlyAlertOnce(false)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build()

            nm.notify(notifId, notif)
        } finally {
            try { if (wl != null && wl.isHeld) wl.release() } catch (_: Exception) {}
        }
    }
}
