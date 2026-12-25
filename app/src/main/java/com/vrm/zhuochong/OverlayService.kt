package com.vrm.zhuochong

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.Icon
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import java.io.File

class OverlayService : Service() {
    companion object {
        const val ACTION_START = "com.vrm.zhuochong.START"
        const val ACTION_STOP = "com.vrm.zhuochong.STOP"
        const val ACTION_RELOAD = "com.vrm.zhuochong.RELOAD"
        const val ACTION_TOUCH_THROUGH = "com.vrm.zhuochong.TOUCH_THROUGH"
        const val ACTION_TOGGLE_TOUCH = "com.vrm.zhuochong.TOGGLE_TOUCH"
        const val ACTION_PLAY_ACTION = "com.vrm.zhuochong.PLAY_ACTION"
        const val ACTION_NEXT_ACTION = "com.vrm.zhuochong.NEXT_ACTION"
        const val ACTION_SET_AUTO_RANDOM = "com.vrm.zhuochong.SET_AUTO_RANDOM"
        const val ACTION_SET_TOUCH_FOLLOW = "com.vrm.zhuochong.SET_TOUCH_FOLLOW"
        private const val CHANNEL_ID = "vrm_overlay"
        private const val NOTIFICATION_ID = 1001
        @Volatile
        var running = false
    }

    private lateinit var windowManager: WindowManager
    private var webView: WebView? = null
    private var params: WindowManager.LayoutParams? = null
    private var assetLoader: WebViewAssetLoader? = null

    private val mainHandler = Handler(Looper.getMainLooper())
    private lateinit var displayManager: DisplayManager
    private var screenPaused: Boolean? = null

    private val displayListener = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) {}
        override fun onDisplayRemoved(displayId: Int) {}
        override fun onDisplayChanged(displayId: Int) {
            syncScreenPower()
        }
    }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> applyScreenPaused(true)
                Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT -> applyScreenPaused(false)
            }
        }
    }

    private var startX = 0
    private var startY = 0
    private var downRawX = 0f
    private var downRawY = 0f
    private var downTime = 0L
    private var moved = false

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        displayManager = getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
        displayManager.registerDisplayListener(displayListener, mainHandler)
        createChannel()
        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/files/", WebViewAssetLoader.InternalStoragePathHandler(this, filesDir))
            .build()
        // Power saving: stop the WebGL loop while the screen is off.
        val screenFilter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // Screen on/off are protected system broadcasts; EXPORTED is required to reliably receive them.
            registerReceiver(screenReceiver, screenFilter, Context.RECEIVER_EXPORTED)
        } else {
            registerReceiver(screenReceiver, screenFilter)
        }
    }

    private fun applyScreenPaused(paused: Boolean) {
        if (screenPaused == paused) return
        screenPaused = paused
        webView?.evaluateJavascript("window.__vrmPet?.setPaused($paused)", null)
    }

    /** Re-check the real display power state; keeps the JS loop in sync after reloads. */
    private fun syncScreenPower(force: Boolean = false) {
        val shouldPause = !isScreenOn()
        if (!force && screenPaused == shouldPause) return
        screenPaused = shouldPause
        webView?.evaluateJavascript("window.__vrmPet?.setPaused($shouldPause)", null)
    }

    private fun isScreenOn(): Boolean {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        return pm?.isInteractive ?: true
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureForeground()
        when (intent?.action) {
            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_TOUCH_THROUGH -> {
                applyTouchThrough()
                updateNotification()
            }
            ACTION_TOGGLE_TOUCH -> {
                Prefs.setTouchThrough(this, !Prefs.touchThrough(this))
                applyTouchThrough()
                updateNotification()
            }
            ACTION_PLAY_ACTION -> {
                val name = intent.getStringExtra("action") ?: "idle"
                webView?.evaluateJavascript("window.__vrmPet?.playAction('${name.replace("'", "")}')", null)
            }
            ACTION_NEXT_ACTION -> {
                webView?.evaluateJavascript("window.__vrmPet?.nextAction()", null)
            }
            ACTION_SET_AUTO_RANDOM -> {
                val enabled = intent.getBooleanExtra("enabled", true)
                Prefs.setAutoRandom(this, enabled)
                webView?.evaluateJavascript("window.__vrmPet?.setAutoRandom($enabled)", null)
            }
            ACTION_SET_TOUCH_FOLLOW -> {
                val enabled = intent.getBooleanExtra("enabled", true)
                Prefs.setTouchFollow(this, enabled)
                webView?.evaluateJavascript("window.__vrmPet?.setTouchFollow($enabled)", null)
            }
            ACTION_RELOAD -> reload()
            else -> showOverlay()
        }
        return START_STICKY
    }

    private fun ensureForeground() {
        startForeground(NOTIFICATION_ID, buildNotification())
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "悬浮窗", NotificationManager.IMPORTANCE_LOW).apply {
                description = "VRM桌宠"
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        val icon = Icon.createWithResource(this, android.R.drawable.ic_menu_view)
        val toggleIntent = PendingIntent.getService(
            this, 1,
            Intent(this, OverlayService::class.java).setAction(ACTION_TOGGLE_TOUCH),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = PendingIntent.getService(
            this, 2,
            Intent(this, OverlayService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val actionIntent = PendingIntent.getService(
            this, 4,
            Intent(this, OverlayService::class.java).setAction(ACTION_NEXT_ACTION),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val openIntent = PendingIntent.getActivity(
            this, 3,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return builder
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .setContentTitle("VRM桌宠")
            .setContentText(if (Prefs.touchThrough(this)) "点击穿透已开启" else "拖动 VRM 调整位置")
            .setContentIntent(openIntent)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(icon, "动作", actionIntent).build())
            .addAction(Notification.Action.Builder(icon, if (Prefs.touchThrough(this)) "解锁" else "穿透", toggleIntent).build())
            .addAction(Notification.Action.Builder(icon, "停止", stopIntent).build())
            .build()
    }

    private fun updateNotification() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, buildNotification())
    }

    private fun showOverlay() {
        if (webView != null) {
            reload()
            return
        }
        val view = WebView(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            WebView.setWebContentsDebuggingEnabled(true)
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    return assetLoader?.shouldInterceptRequest(uri)
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    // The page starts unpaused; sync it with the real screen state after load.
                    view?.postDelayed({ syncScreenPower(true) }, 500)
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                    Log.d("VrmPet", "${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})")
                    return true
                }
            }
        }
        val sizeDp = Prefs.sizeDp(this)
        val width = dp(sizeDp)
        val height = (width * 1.5f).toInt()
        val lp = WindowManager.LayoutParams(
            width,
            height,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                (if (Prefs.touchThrough(this)) WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE else 0),
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = Prefs.x(this@OverlayService)
            y = Prefs.y(this@OverlayService)
        }
        params = lp
        view.setOnTouchListener { _, event ->
            if (Prefs.touchThrough(this)) return@setOnTouchListener false
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    startX = lp.x
                    startY = lp.y
                    downRawX = event.rawX
                    downRawY = event.rawY
                    downTime = System.currentTimeMillis()
                    moved = false
                    sendLookAt(view, event)
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downRawX
                    val dy = event.rawY - downRawY
                    if (dx * dx + dy * dy > 100f) moved = true
                    lp.x = startX + dx.toInt()
                    lp.y = startY + dy.toInt()
                    windowManager.updateViewLayout(view, lp)
                    sendLookAt(view, event)
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    Prefs.setPosition(this, lp.x, lp.y)
                    if (!moved && System.currentTimeMillis() - downTime < 400) {
                        webView?.evaluateJavascript("window.__vrmPet?.nextAction()", null)
                    }
                    true
                }
                else -> false
            }
        }
        try {
            windowManager.addView(view, lp)
            webView = view
            running = true
            screenPaused = null
            loadModel()
            // Fallback sync if onPageFinished is delayed; deduped by screenPaused.
            view.postDelayed({ syncScreenPower(true) }, 1500)
        } catch (e: Exception) {
            Log.e("VrmPet", "addView failed", e)
            android.widget.Toast.makeText(this, "悬浮窗创建失败：${e.message}", android.widget.Toast.LENGTH_LONG).show()
            stopSelf()
        }
    }

    private fun loadModel() {
        val view = webView ?: return
        Thread {
            var model = Prefs.modelPath(this)
            if (model == null || !File(model).exists()) {
                BuiltInModels.ensureDefault(this)
                model = Prefs.modelPath(this)
            }
            if (model == null || !File(model).exists()) {
                Log.w("VrmPet", "No model")
                return@Thread
            }
            val autoRandom = if (Prefs.autoRandom(this)) 1 else 0
            val touchFollow = if (Prefs.touchFollow(this)) 1 else 0
            val url = "https://appassets.androidplatform.net/assets/vrm/index.html?t=${System.currentTimeMillis()}&autoRandom=$autoRandom&touchFollow=$touchFollow"
            view.post { view.loadUrl(url) }
        }.start()
    }

    private fun reload() {
        val view = webView ?: return
        val lp = params ?: return
        val width = dp(Prefs.sizeDp(this))
        lp.width = width
        lp.height = (width * 1.5f).toInt()
        applyTouchThrough()
        windowManager.updateViewLayout(view, lp)
        screenPaused = null
        loadModel()
        mainHandler.postDelayed({ syncScreenPower(true) }, 1500)
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Power saving / user expectation: clearing the app from recents stops the pet
        // and all WebGL work completely.
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    private fun sendLookAt(view: View, event: MotionEvent) {
        if (!Prefs.touchFollow(this)) return
        val nx = (event.x / view.width.coerceAtLeast(1)).coerceIn(0f, 1f)
        val ny = (event.y / view.height.coerceAtLeast(1)).coerceIn(0f, 1f)
        webView?.evaluateJavascript("window.__vrmPet?.lookAt($nx, $ny)", null)
    }

    private fun applyTouchThrough() {
        val view = webView ?: return
        val lp = params ?: return
        lp.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
            (if (Prefs.touchThrough(this)) WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE else 0)
        windowManager.updateViewLayout(view, lp)
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    override fun onDestroy() {
        running = false
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Exception) {
        }
        try {
            displayManager.unregisterDisplayListener(displayListener)
        } catch (_: Exception) {
        }
        screenPaused = null
        webView?.let {
            try {
                windowManager.removeView(it)
            } catch (_: Exception) {
            }
            it.destroy()
        }
        webView = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}

