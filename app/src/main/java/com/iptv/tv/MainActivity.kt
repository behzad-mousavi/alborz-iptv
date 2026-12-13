package com.iptv.tv

import android.annotation.SuppressLint
import android.content.Context
import android.os.Bundle
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import com.iptv.tv.server.LocalProxyServer
import com.iptv.tv.server.RemoteEventListener
import java.io.File
import java.net.Inet4Address
import java.net.NetworkInterface

class AndroidStorageBridge(private val context: Context) {
    private val prefs = context.getSharedPreferences("alborz_iptv_prefs", Context.MODE_PRIVATE)
    private val accountsFile = File(context.filesDir, "accounts.json")
    private val progressFile = File(context.filesDir, "watch_progress.json")

    @JavascriptInterface
    fun saveAccounts(json: String) {
        try {
            prefs.edit().putString("accounts", json).apply()
            accountsFile.writeText(json)
            Log.i("AndroidStorageBridge", "Accounts successfully persisted (${json.length} bytes)")
        } catch (e: Exception) {
            Log.e("AndroidStorageBridge", "Failed to save accounts", e)
        }
    }

    @JavascriptInterface
    fun getAccounts(): String {
        try {
            if (accountsFile.exists()) {
                val content = accountsFile.readText().trim()
                if (content.isNotBlank() && content != "[]") return content
            }
            val fromPrefs = prefs.getString("accounts", null)?.trim()
            if (!fromPrefs.isNullOrBlank() && fromPrefs != "[]") return fromPrefs
        } catch (e: Exception) {
            Log.e("AndroidStorageBridge", "Failed to read accounts", e)
        }
        return "[]"
    }

    @JavascriptInterface
    fun saveActiveAccountIndex(idx: Int) {
        try {
            prefs.edit().putInt("active_account_idx", idx).apply()
        } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun getActiveAccountIndex(): Int {
        return try {
            prefs.getInt("active_account_idx", 0)
        } catch (_: Exception) {
            0
        }
    }

    @JavascriptInterface
    fun saveWatchProgress(json: String) {
        try {
            prefs.edit().putString("watch_progress", json).apply()
            progressFile.writeText(json)
        } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun getWatchProgress(): String {
        try {
            if (progressFile.exists()) {
                val content = progressFile.readText().trim()
                if (content.isNotBlank() && content != "{}") return content
            }
            return prefs.getString("watch_progress", "{}") ?: "{}"
        } catch (_: Exception) {
            return "{}"
        }
    }

    @JavascriptInterface
    fun saveFavorites(json: String) {
        try {
            prefs.edit().putString("favorites", json).apply()
            File(context.filesDir, "favorites.json").writeText(json)
        } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun getFavorites(): String {
        try {
            val favFile = File(context.filesDir, "favorites.json")
            if (favFile.exists()) {
                val content = favFile.readText().trim()
                if (content.isNotBlank() && content != "[]") return content
            }
            return prefs.getString("favorites", "[]") ?: "[]"
        } catch (_: Exception) {
            return "[]"
        }
    }

    @JavascriptInterface
    fun getDeviceIp(): String {
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces.hasMoreElements()) {
                val iface = interfaces.nextElement()
                val addrs = iface.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (!addr.isLoopbackAddress && addr is Inet4Address) {
                        val host = addr.hostAddress
                        if (!host.isNullOrBlank() && host != "127.0.0.1") {
                            return host
                        }
                    }
                }
            }
        } catch (_: Exception) {}
        return "127.0.0.1"
    }

    @JavascriptInterface
    fun getServerPort(): Int {
        return (context as? MainActivity)?.getServerPort() ?: 9876
    }
}

class MainActivity : ComponentActivity(), RemoteEventListener {

    private var proxyServer: LocalProxyServer? = null
    private lateinit var webView: WebView

    fun getServerPort(): Int = proxyServer?.port ?: 9876

    override fun onRemoteKey(key: String, text: String?) {
        runOnUiThread {
            if (::webView.isInitialized) {
                val escapedText = text?.replace("\\", "\\\\")?.replace("'", "\\'")?.replace("\n", " ")
                val js = if (escapedText != null) {
                    "window.handleRemoteKey && window.handleRemoteKey('$key', '$escapedText')"
                } else {
                    "window.handleRemoteKey && window.handleRemoteKey('$key', null)"
                }
                webView.evaluateJavascript(js, null)
            }
        }
    }

    override fun onRemoteCredentials(json: String) {
        runOnUiThread {
            if (::webView.isInitialized) {
                val escaped = json.replace("\\", "\\\\")
                    .replace("'", "\\'")
                    .replace("\r", "")
                    .replace("\n", " ")
                webView.evaluateJavascript("window.handleRemoteCredentials && window.handleRemoteCredentials('$escaped')", null)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Hide system UI / status bar for leanback immersive TV mode
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        )

        // Start internal high-speed proxy server with remote listener
        proxyServer = LocalProxyServer(this, this)
        val port = proxyServer?.start() ?: 9876

        webView = WebView(this).apply {
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isFocusable = true
            isFocusableInTouchMode = true
            isClickable = true
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false

            addJavascriptInterface(AndroidStorageBridge(this@MainActivity), "AndroidNativeStorage")

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = true
                allowContentAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                useWideViewPort = true
                loadWithOverviewMode = true
                userAgentString = "Mozilla/5.0 (Linux; Android TV; Smart TV Build) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            }

            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    view?.requestFocus()
                }
            }

            webChromeClient = WebChromeClient()

            loadUrl("http://127.0.0.1:$port/index.html")
        }

        setContentView(webView)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
            webView.evaluateJavascript("window.handleAndroidTvBack ? window.handleAndroidTvBack() : false") { result ->
                if (result != "true") {
                    // Root level: close the app completely and remove it from
                    // recents so the next launch always starts fresh (splash →
                    // mode picker) instead of restoring the last page.
                    finishAndRemoveTask()
                }
            }
            return true
        }

        if (event.action == KeyEvent.ACTION_DOWN) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                    webView.evaluateJavascript("window.handleRemoteKey && window.handleRemoteKey('PLAY', null)", null)
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                    webView.evaluateJavascript("window.handleRemoteKey && window.handleRemoteKey('FAST_FORWARD', null)", null)
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_REWIND -> {
                    webView.evaluateJavascript("window.handleRemoteKey && window.handleRemoteKey('REWIND', null)", null)
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_NEXT -> {
                    webView.evaluateJavascript("window.handleRemoteKey && window.handleRemoteKey('NEXT_EPISODE', null)", null)
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onPause() {
        super.onPause()
        webView.onPause()
    }

    override fun onDestroy() {
        super.onDestroy()
        webView.destroy()
        proxyServer?.stop()
    }
}
