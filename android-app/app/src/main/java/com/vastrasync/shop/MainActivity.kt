package com.vastrasync.shop

import android.Manifest
import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val data = result.data
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, data)
        fileUploadCallback?.onReceiveValue(uris)
        fileUploadCallback = null
    }

    private val smsPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { }

    private val liveEventReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val json = intent?.getStringExtra("event_json") ?: return
            webView.post {
                val safe = JSONObject.quote(json)
                webView.evaluateJavascript("window.onNativeBankEvent && window.onNativeBankEvent($safe);", null)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this)
        setContentView(webView)

        val settings: WebSettings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")
        webView.webViewClient = WebViewClient()
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                val intent = fileChooserParams?.createIntent() ?: return false
                fileChooserLauncher.launch(intent)
                return true
            }
        }

        // Loads bundled mobile app UI (works offline + syncs live with Firestore)
        webView.loadUrl("file:///android_asset/www/index.html?mode=mobile")

        val filter = IntentFilter("com.vastrasync.shop.NEW_BANK_EVENT")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(liveEventReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(liveEventReceiver, filter)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        unregisterReceiver(liveEventReceiver)
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun setFatherUpiSyncEnabled(enabled: Boolean) {
            val prefs = getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
            prefs.edit().putBoolean("father_upi_sync_enabled", enabled).apply()
            if (enabled) {
                runOnUiThread {
                    if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED) {
                        smsPermissionLauncher.launch(arrayOf(Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS))
                    }
                }
            }
        }

        @JavascriptInterface
        fun isFatherUpiSyncEnabled(): Boolean {
            return getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
                .getBoolean("father_upi_sync_enabled", false)
        }

        @JavascriptInterface
        fun openNotificationAccessSettings() {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }

        @JavascriptInterface
        fun isNotificationAccessGranted(): Boolean {
            val flat = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: return false
            return flat.contains(packageName)
        }

        @JavascriptInterface
        fun popPendingBankEvents(): String {
            val prefs = getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
            val raw = prefs.getString("pending_bank_events", "[]") ?: "[]"
            prefs.edit().putString("pending_bank_events", "[]").apply()
            return raw
        }

        @JavascriptInterface
        fun openWhatsApp(phone: String, message: String) {
            val clean = phone.replace(Regex("[^0-9]"), "")
            val fullPhone = if (clean.length == 10) "91$clean" else clean
            val url = "https://wa.me/$fullPhone?text=" + Uri.encode(message)
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }
    }
}
