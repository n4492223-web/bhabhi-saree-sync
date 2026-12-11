package com.vastrasync.shop

import android.content.Context
import android.content.Intent
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.util.regex.Pattern

class UpiBankListenerService : NotificationListenerService() {

    private val upiPackages = setOf(
        "com.google.android.apps.nbu.paisa.user", // GPay
        "com.phonepe.app",                        // PhonePe
        "net.one97.paytm",                        // Paytm
        "in.org.npci.upiapp",                     // BHIM
        "com.whatsapp"                            // WhatsApp Pay
    )

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        val prefs = getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("father_upi_sync_enabled", false)) return

        val pkg = sbn.packageName ?: return
        if (!upiPackages.contains(pkg)) return

        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence("android.title")?.toString() ?: ""
        val text = extras.getCharSequence("android.text")?.toString() ?: ""
        val combined = "$title $text"

        if (!combined.contains("received", ignoreCase = true) &&
            !combined.contains("credited", ignoreCase = true) &&
            !combined.contains("paid you", ignoreCase = true)) {
            return
        }

        val amountMatcher = Pattern.compile("(?:₹|Rs\\.?|INR)\\s*([0-9,]+(?:\\.[0-9]{1,2})?)", Pattern.CASE_INSENSITIVE).matcher(combined)
        if (!amountMatcher.find()) return
        val amount = amountMatcher.group(1)?.replace(",", "")?.toDoubleOrNull() ?: return

        val event = JSONObject().apply {
            put("type", "UPI_NOTIFICATION")
            put("sourceApp", pkg)
            put("amount", amount)
            put("rawText", combined)
            put("timestamp", System.currentTimeMillis())
        }

        queueAndBroadcast(prefs, event)
    }

    private fun queueAndBroadcast(prefs: android.content.SharedPreferences, event: JSONObject) {
        val arr = JSONArray(prefs.getString("pending_bank_events", "[]") ?: "[]")
        arr.put(event)
        prefs.edit().putString("pending_bank_events", arr.toString()).apply()

        val intent = Intent("com.vastrasync.shop.NEW_BANK_EVENT").apply {
            putExtra("event_json", event.toString())
            setPackage(packageName)
        }
        sendBroadcast(intent)
    }
}
