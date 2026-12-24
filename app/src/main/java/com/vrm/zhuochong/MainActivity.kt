package com.vrm.zhuochong

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.provider.Settings
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private val pickRequest = 1001
    private val notifRequest = 1002

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.parseColor("#FFF8EE")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        }

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#FFF8EE"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            WebView.setWebContentsDebuggingEnabled(true)
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    return assetLoader.shouldInterceptRequest(uri)
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                    android.util.Log.d("VrmPetUi", "${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})")
                    return true
                }
            }
            addJavascriptInterface(Bridge(), "Android")
            loadUrl("https://appassets.androidplatform.net/assets/ui/index.html")
        }
        setContentView(webView)
        Thread {
            BuiltInModels.ensureDefault(applicationContext)
            runOnUiThread { refreshWebState() }
        }.start()
    }

    override fun onResume() {
        super.onResume()
        refreshWebState()
    }

    private fun refreshWebState() {
        if (::webView.isInitialized) {
            webView.evaluateJavascript("window.__refreshState && window.__refreshState()", null)
        }
    }

    private fun sendService(action: String, extraAction: String? = null) {
        val intent = Intent(this, OverlayService::class.java).setAction(action)
        if (extraAction != null) intent.putExtra("action", extraAction)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
    }

    private fun sendServiceFlag(action: String, enabled: Boolean) {
        val intent = Intent(this, OverlayService::class.java).setAction(action)
        intent.putExtra("enabled", enabled)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
    }

    private fun buildState(): String {
        val model = Prefs.modelPath(this)
        val file = if (model != null) File(model) else null
        val exists = file != null && file.exists()
        val json = JSONObject()
        json.put("overlayPermission", Settings.canDrawOverlays(this))
        json.put("running", OverlayService.running)
        json.put("modelName", if (exists) (Prefs.modelName(this) ?: file!!.name) else "")
        json.put("modelSize", if (exists) file!!.length() else 0L)
        json.put("sizeDp", Prefs.sizeDp(this))
        json.put("touchThrough", Prefs.touchThrough(this))
        json.put("autoRandom", Prefs.autoRandom(this))
        json.put("touchFollow", Prefs.touchFollow(this))
        json.put(
            "notificationGranted",
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            } else {
                true
            },
        )
        return json.toString()
    }

    inner class Bridge {
        @JavascriptInterface
        fun getState(): String = buildState()

        @JavascriptInterface
        fun requestOverlayPermission() {
            runOnUiThread {
                startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            }
        }

        @JavascriptInterface
        fun pickModel() {
            runOnUiThread {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                startActivityForResult(intent, pickRequest)
            }
        }

        @JavascriptInterface
        fun useBuiltInModel(id: String) {
            Thread {
                val ok = BuiltInModels.install(applicationContext, id)
                runOnUiThread {
                    if (ok) {
                        if (OverlayService.running) sendService(OverlayService.ACTION_RELOAD)
                        refreshWebState()
                    } else {
                        toast("内置模型切换失败")
                    }
                }
            }.start()
        }

        @JavascriptInterface
        fun startOverlay() {
            runOnUiThread {
                if (!Settings.canDrawOverlays(this@MainActivity)) {
                    toast("请先授权悬浮窗")
                    return@runOnUiThread
                }
                val model = Prefs.modelPath(this@MainActivity)
                if (model == null || !File(model).exists()) {
                    toast("请先选择 VRM 模型")
                    return@runOnUiThread
                }
                sendService(OverlayService.ACTION_START)
            }
        }

        @JavascriptInterface
        fun stopOverlay() {
            runOnUiThread { sendService(OverlayService.ACTION_STOP) }
        }

        @JavascriptInterface
        fun setSize(dp: Int) {
            runOnUiThread {
                Prefs.setSizeDp(this@MainActivity, dp.coerceIn(120, 360))
                if (OverlayService.running) sendService(OverlayService.ACTION_RELOAD)
            }
        }

        @JavascriptInterface
        fun setTouchThrough(enabled: Boolean) {
            runOnUiThread {
                Prefs.setTouchThrough(this@MainActivity, enabled)
                sendService(OverlayService.ACTION_TOUCH_THROUGH)
            }
        }

        @JavascriptInterface
        fun setAutoRandom(enabled: Boolean) {
            runOnUiThread {
                Prefs.setAutoRandom(this@MainActivity, enabled)
                sendServiceFlag(OverlayService.ACTION_SET_AUTO_RANDOM, enabled)
            }
        }

        @JavascriptInterface
        fun setTouchFollow(enabled: Boolean) {
            runOnUiThread {
                Prefs.setTouchFollow(this@MainActivity, enabled)
                sendServiceFlag(OverlayService.ACTION_SET_TOUCH_FOLLOW, enabled)
            }
        }

        @JavascriptInterface
        fun playAction(id: String) {
            runOnUiThread { sendService(OverlayService.ACTION_PLAY_ACTION, id) }
        }

        @JavascriptInterface
        fun nextAction() {
            runOnUiThread { sendService(OverlayService.ACTION_NEXT_ACTION) }
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            runOnUiThread {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), notifRequest)
                } else {
                    toast("当前系统不需要单独授权通知")
                }
            }
        }

        @JavascriptInterface
        fun resetPosition() {
            runOnUiThread {
                Prefs.setPosition(this@MainActivity, 40, 300)
                if (OverlayService.running) sendService(OverlayService.ACTION_RELOAD)
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == pickRequest && resultCode == RESULT_OK && data?.data != null) {
            try {
                val uri = data.data!!
                val displayName = contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) cursor.getString(0) else null
                } ?: "current.vrm"
                val dir = File(filesDir, "models").apply { mkdirs() }
                val out = File(dir, "current.vrm")
                contentResolver.openInputStream(uri)?.use { input ->
                    out.outputStream().use { output -> input.copyTo(output) }
                }
                Prefs.setModelPath(this, out.absolutePath)
                Prefs.setModelName(this, displayName)
                toast("已导入：${out.length() / 1024 / 1024} MB")
                if (OverlayService.running) sendService(OverlayService.ACTION_RELOAD)
                refreshWebState()
            } catch (e: Exception) {
                toast("导入失败：${e.message}")
            }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == notifRequest) {
            val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
            toast(if (granted) "通知权限已授予" else "通知权限被拒绝")
            refreshWebState()
        }
    }

    private fun toast(message: String) {
        android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_SHORT).show()
    }
}

