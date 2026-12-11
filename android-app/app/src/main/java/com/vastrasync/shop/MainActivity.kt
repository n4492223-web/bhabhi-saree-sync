package com.vastrasync.shop

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.provider.Settings
import android.view.View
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
import java.util.regex.Pattern

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var isUnlockedThisSession = false
    private var authInProgress = false

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val data = result.data
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, data)
        fileUploadCallback?.onReceiveValue(uris)
        fileUploadCallback = null
    }

    private val deviceLockLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        authInProgress = false
        if (result.resultCode == Activity.RESULT_OK) {
            isUnlockedThisSession = true
            webView.visibility = View.VISIBLE
        } else {
            finish()
        }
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

    override fun onResume() {
        super.onResume()
        enforceAppLockIfNeeded()
    }

    override fun onStop() {
        super.onStop()
        // Re-lock when app goes to background (unless a file/camera picker is open)
        if (fileUploadCallback == null && !authInProgress) {
            isUnlockedThisSession = false
        }
    }

    private fun enforceAppLockIfNeeded() {
        val prefs = getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
        val lockEnabled = prefs.getBoolean("app_lock_enabled", true)
        val signedIn = prefs.getBoolean("user_signed_in", false)
        if (!lockEnabled || !signedIn || isUnlockedThisSession || authInProgress) {
            webView.visibility = View.VISIBLE
            return
        }

        val km = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if (!km.isDeviceSecure) {
            isUnlockedThisSession = true
            webView.visibility = View.VISIBLE
            return
        }

        webView.visibility = View.INVISIBLE
        authInProgress = true

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val prompt = BiometricPrompt.Builder(this)
                .setTitle("Unlock Bhabhi Sarees")
                .setSubtitle("Use your phone fingerprint, face, or PIN")
                .setAllowedAuthenticators(
                    BiometricManager.Authenticators.BIOMETRIC_STRONG or
                    BiometricManager.Authenticators.BIOMETRIC_WEAK or
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL
                )
                .build()
            prompt.authenticate(
                CancellationSignal(),
                mainExecutor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) {
                        authInProgress = false
                        isUnlockedThisSession = true
                        runOnUiThread { webView.visibility = View.VISIBLE }
                    }
                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
                        authInProgress = false
                        runOnUiThread { finish() }
                    }
                }
            )
        } else {
            @Suppress("DEPRECATION")
            val intent = km.createConfirmDeviceCredentialIntent(
                "Unlock Bhabhi Sarees",
                "Use your phone PIN, pattern, or fingerprint"
            )
            if (intent != null) {
                deviceLockLauncher.launch(intent)
            } else {
                authInProgress = false
                isUnlockedThisSession = true
                webView.visibility = View.VISIBLE
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        unregisterReceiver(liveEventReceiver)
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun setSignedIn(signedIn: Boolean) {
            getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
                .edit().putBoolean("user_signed_in", signedIn).apply()
            if (signedIn) isUnlockedThisSession = true
        }

        @JavascriptInterface
        fun setAppLockEnabled(enabled: Boolean) {
            getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
                .edit().putBoolean("app_lock_enabled", enabled).apply()
        }

        @JavascriptInterface
        fun isAppLockEnabled(): Boolean {
            return getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
                .getBoolean("app_lock_enabled", true)
        }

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
        fun scanInboxBankSms(): String {
            if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread {
                    smsPermissionLauncher.launch(arrayOf(Manifest.permission.RECEIVE_SMS, Manifest.permission.READ_SMS))
                }
                return "{\"status\":\"PERMISSION_REQUIRED\"}"
            }
            val accounts = JSONObject()
            val events = JSONArray()
            val bankHints = listOf("SBI", "HDFC", "ICICI", "AXIS", "BOB", "PNB", "KOTAK", "BOI", "CANARA", "UNION", "IDBI", "INDUS", "YES", "UCO", "IOB", "PAYTM", "AIRTEL")
            try {
                val cursor = contentResolver.query(
                    Uri.parse("content://sms/inbox"),
                    arrayOf("address", "body", "date"),
                    null, null, "date DESC LIMIT 250"
                )
                cursor?.use { c ->
                    val idxAddr = c.getColumnIndex("address")
                    val idxBody = c.getColumnIndex("body")
                    val idxDate = c.getColumnIndex("date")
                    while (c.moveToNext()) {
                        val addr = if (idxAddr >= 0) (c.getString(idxAddr) ?: "") else ""
                        val body = if (idxBody >= 0) (c.getString(idxBody) ?: "") else ""
                        val ts = if (idxDate >= 0) c.getLong(idxDate) else System.currentTimeMillis()
                        val isCredit = body.contains("credited", true) || body.contains("received", true)
                        val isDebit = body.contains("debited", true) || body.contains("cheque", true)
                        val hasBal = body.contains("Avl Bal", true) || body.contains("Avail Bal", true) || body.contains("Available Bal", true)
                        if (!isCredit && !isDebit && !hasBal) continue

                        val amtM = Pattern.compile("(?:₹|Rs\\.?|INR)\\s*([0-9,]+(?:\\.[0-9]{1,2})?)", Pattern.CASE_INSENSITIVE).matcher(body)
                        val balM = Pattern.compile("(?:Avl\\s*Bal|Avail\\s*Bal|Available\\s*Bal(?:ance)?|Balance)\\s*(?:is|:)?\\s*(?:₹|Rs\\.?|INR)?\\s*([0-9,]+(?:\\.[0-9]{1,2})?)", Pattern.CASE_INSENSITIVE).matcher(body)
                        val accM = Pattern.compile("(?:A/c|Acct|Account|XX|\\*)\\s*[Xx*]*([0-9]{3,4})").matcher(body)

                        val amount = if (amtM.find()) amtM.group(1)?.replace(",", "")?.toDoubleOrNull() else null
                        val avlBal = if (balM.find()) balM.group(1)?.replace(",", "")?.toDoubleOrNull() else null
                        val accMask = if (accM.find()) (accM.group(1) ?: "Bank") else continue
                        if (avlBal == null && amount == null) continue

                        val upper = (addr + " " + body).uppercase()
                        val bankName = bankHints.firstOrNull { upper.contains(it) } ?: addr.replace(Regex("[^A-Za-z]"), "").take(6).ifEmpty { "BANK" }
                        val label = "$bankName *$accMask"

                        if (avlBal != null && !accounts.has(label)) {
                            accounts.put(label, JSONObject().apply {
                                put("label", label)
                                put("balance", avlBal)
                                put("timestamp", ts)
                            })
                        }
                        if (amount != null && events.length() < 30) {
                            events.put(JSONObject().apply {
                                put("type", "BANK_SMS")
                                put("direction", if (isCredit) "CREDIT" else "DEBIT")
                                put("amount", amount)
                                put("avlBalance", avlBal ?: JSONObject.NULL)
                                put("accountMask", accMask)
                                put("bankLabel", label)
                                put("timestamp", ts)
                            })
                        }
                    }
                }
            } catch (e: Exception) {
                return JSONObject().put("status", "ERROR").put("error", e.message ?: "Scan failed").toString()
            }
            return JSONObject().put("status", "OK").put("accounts", accounts).put("events", events).toString()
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
