package com.vastrasync.shop

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.app.KeyguardManager
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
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
import android.os.Environment
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.Settings
import android.util.Base64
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
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.regex.Pattern

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var isUnlockedThisSession = false
    private var authInProgress = false
    private var pendingDownloadId: Long = -1L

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

    private val downloadCompleteReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val id = intent?.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L) ?: -1L
            if (id != -1L && id == pendingDownloadId) {
                pendingDownloadId = -1L
                installDownloadedApk()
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
        settings.allowFileAccessFromFileURLs = false
        settings.allowUniversalAccessFromFileURLs = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.setSupportMultipleWindows(false)
        WebView.setWebContentsDebuggingEnabled(false)

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: android.webkit.WebResourceRequest?): Boolean {
                val uri = request?.url ?: return true
                val scheme = uri.scheme?.lowercase() ?: return true
                val host = uri.host?.lowercase() ?: ""
                val isLocalAsset = scheme == "file" && uri.toString().startsWith("file:///android_asset/")
                val isTrustedWeb = scheme == "https" && host == "n4492223-web.github.io"
                if (isLocalAsset || isTrustedWeb) return false
                // Strictly allow only safe external schemes (https, upi, whatsapp, tel, mailto)
                val safeExternalSchemes = setOf("https", "upi", "whatsapp", "tel", "mailto")
                if (scheme !in safeExternalSchemes) return true
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    true
                }
            }
        }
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
        val dlFilter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(liveEventReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            registerReceiver(downloadCompleteReceiver, dlFilter, Context.RECEIVER_EXPORTED)
        } else {
            registerReceiver(liveEventReceiver, filter)
            registerReceiver(downloadCompleteReceiver, dlFilter)
        }
    }

    private fun installDownloadedApk() {
        try {
            val apkFile = File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "BhabhiSarees-Update.apk")
            if (!apkFile.exists()) return
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apkFile)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(intent)
        } catch (_: Exception) { }
    }

    override fun onResume() {
        super.onResume()
        enforceAppLockIfNeeded()
    }

    override fun onStop() {
        super.onStop()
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
        unregisterReceiver(downloadCompleteReceiver)
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun getAppVersionCode(): Int {
            return try {
                val pInfo = packageManager.getPackageInfo(packageName, 0)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pInfo.longVersionCode.toInt() else @Suppress("DEPRECATION") pInfo.versionCode
            } catch (_: Exception) { 2 }
        }

        @JavascriptInterface
        fun getAppVersionName(): String {
            return try {
                packageManager.getPackageInfo(packageName, 0).versionName ?: "2.0.0"
            } catch (_: Exception) { "2.0.0" }
        }

        @JavascriptInterface
        fun downloadAndInstallUpdate(apkUrl: String): String {
            return try {
                val parsed = Uri.parse(apkUrl)
                val host = parsed.host?.lowercase() ?: ""
                val allowedApkHost = parsed.scheme == "https" && (
                    (host == "github.com" && (parsed.path ?: "").startsWith("/n4492223-web/bhabhi-saree-sync/")) ||
                    (host == "n4492223-web.github.io" && (parsed.path ?: "").startsWith("/bhabhi-saree-sync/")) ||
                    host == "objects.githubusercontent.com"
                )
                if (!allowedApkHost) return "ERROR:Untrusted update source blocked" 
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
                    val permIntent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))
                    startActivity(permIntent)
                    return "PERMISSION_NEEDED"
                }
                val dest = File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "BhabhiSarees-Update.apk")
                if (dest.exists()) dest.delete()
                val req = DownloadManager.Request(Uri.parse(apkUrl))
                    .setTitle("Bhabhi Sarees Update")
                    .setDescription("Downloading latest version...")
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationInExternalFilesDir(this@MainActivity, Environment.DIRECTORY_DOWNLOADS, "BhabhiSarees-Update.apk")
                val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                pendingDownloadId = dm.enqueue(req)
                "DOWNLOADING"
            } catch (e: Exception) {
                "ERROR:" + (e.message ?: "Download failed")
            }
        }

        @JavascriptInterface
        fun shareWhatsAppMedia(phone: String, message: String, base64DataUrl: String, mimeType: String) {
            try {
                val allowedMime = setOf("image/png", "image/jpeg", "image/gif", "image/webp")
                val safeMime = if (mimeType.lowercase() in allowedMime) mimeType.lowercase() else "image/png"
                val cleanB64 = if (base64DataUrl.contains(",")) base64DataUrl.substringAfter(",") else base64DataUrl
                if (cleanB64.length > 14_000_000) return
                val bytes = Base64.decode(cleanB64, Base64.DEFAULT)
                val ext = if (mimeType.contains("gif")) "gif" else "png"
                val file = File(cacheDir, "bill_share.$ext")
                FileOutputStream(file).use { it.write(bytes) }
                val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", file)

                val cleanPhone = phone.replace(Regex("[^0-9]"), "")
                val fullPhone = if (cleanPhone.length == 10) "91$cleanPhone" else cleanPhone
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = safeMime
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_TEXT, message)
                    if (fullPhone.isNotEmpty()) {
                        putExtra("jid", "$fullPhone@s.whatsapp.net")
                    }
                    setPackage("com.whatsapp")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                try {
                    startActivity(intent)
                } catch (_: Exception) {
                    intent.setPackage(null)
                    startActivity(Intent.createChooser(intent, "Send Bill to Customer"))
                }
            } catch (_: Exception) {
                openWhatsApp(phone, message)
            }
        }

        @JavascriptInterface
        fun printCurrentPage(jobName: String) {
            runOnUiThread {
                val pm = getSystemService(Context.PRINT_SERVICE) as PrintManager
                val adapter = webView.createPrintDocumentAdapter(jobName.ifEmpty { "Bhabhi_Sarees_Bill" })
                pm.print(jobName.ifEmpty { "Bhabhi_Sarees_Bill" }, adapter, PrintAttributes.Builder().build())
            }
        }

        @JavascriptInterface
        fun sendBluetoothEscPos(macAddress: String, textPayload: String): String {
            return try {
                val bm = getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
                val adapter: BluetoothAdapter = bm.adapter ?: return "NO_BLUETOOTH"
                if (!adapter.isEnabled) return "BLUETOOTH_OFF"
                val device = adapter.getRemoteDevice(macAddress)
                val sppUuid = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
                val socket = device.createRfcommSocketToServiceRecord(sppUuid)
                socket.connect()
                socket.outputStream.use { os ->
                    os.write(byteArrayOf(0x1B, 0x40)) // ESC @ init
                    os.write(textPayload.toByteArray(Charsets.UTF_8))
                    os.write(byteArrayOf(0x0A, 0x0A, 0x0A, 0x1D, 0x56, 0x00)) // feed + cut
                    os.flush()
                }
                socket.close()
                "PRINTED"
            } catch (e: Exception) {
                "ERROR:" + (e.message ?: "Bluetooth print failed")
            }
        }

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
