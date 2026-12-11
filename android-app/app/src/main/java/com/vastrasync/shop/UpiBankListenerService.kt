package com.vastrasync.shop

import android.content.Context
import android.content.Intent
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.util.regex.Pattern

class UpiBankListenerService : NotificationListenerService() {

    private val trackedPackages = setOf(
        // UPI Apps
        "com.google.android.apps.nbu.paisa.user", // GPay
        "com.phonepe.app",                        // PhonePe
        "net.one97.paytm",                        // Paytm
        "in.org.npci.upiapp",                     // BHIM
        "com.whatsapp",                           // WhatsApp Pay
        "in.amazon.mShop.android.shopping",       // Amazon Pay
        "com.dreamplug.androidapp",               // CRED
        // Indian Banking Apps
        "com.sbi.lotusintouch",                   // YONO SBI
        "com.sbi.SBIFreedomPlus",                 // YONO Lite SBI
        "com.snapwork.hdfc",                      // HDFC Bank
        "com.csam.icici.bank.imobile",            // iMobile ICICI
        "com.axis.mobile",                        // Axis Mobile
        "com.msf.kbank.mobile",                   // Kotak Mobile Banking
        "com.bankofbaroda.mconnect",              // bob World
        "com.fss.pnbpsp",                         // PNB ONE
        "com.canarabank.mobility",                // Canara ai1
        "com.unionbank.ecommerce.mobile.android", // Vyom Union Bank
        "com.bankofindia.boimobile",              // BOI Mobile
        "com.idbi.mpassbook"                      // IDBI
    )

    private val bankHints = listOf("SBI", "HDFC", "ICICI", "AXIS", "BOB", "PNB", "KOTAK", "BOI", "CANARA", "UNION", "IDBI", "INDUS", "YES", "GPAY", "PHONEPE", "PAYTM", "BHIM")

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        val prefs = getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("father_upi_sync_enabled", false)) return

        val pkg = sbn.packageName ?: return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence("android.title")?.toString() ?: ""
        val text = extras.getCharSequence("android.text")?.toString() ?: ""
        val bigText = extras.getCharSequence("android.bigText")?.toString() ?: ""
        val combined = "$title $text $bigText".trim()
        if (combined.isEmpty()) return

        val isKnownApp = trackedPackages.contains(pkg) || pkg.contains("bank", true) || pkg.contains("upi", true)
        if (!isKnownApp) return

        val isCredit = combined.contains("received", true) || combined.contains("credited", true) || combined.contains("paid you", true)
        val isDebit = combined.contains("debited", true) || combined.contains("sent", true) || combined.contains("paid ₹", true) || combined.contains("cheque", true)
        val hasBal = combined.contains("Avl Bal", true) || combined.contains("Avail Bal", true) || combined.contains("Available Bal", true)
        if (!isCredit && !isDebit && !hasBal) return

        val amtM = Pattern.compile("(?:₹|Rs\\.?|INR)\\s*([0-9,]+(?:\\.[0-9]{1,2})?)", Pattern.CASE_INSENSITIVE).matcher(combined)
        val balM = Pattern.compile("(?:Avl\\s*Bal|Avail\\s*Bal|Available\\s*Bal(?:ance)?|Balance)\\s*(?:is|:)?\\s*(?:₹|Rs\\.?|INR)?\\s*([0-9,]+(?:\\.[0-9]{1,2})?)", Pattern.CASE_INSENSITIVE).matcher(combined)
        val accM = Pattern.compile("(?:A/c|Acct|Account|XX|\\*)\\s*[Xx*]*([0-9]{3,4})").matcher(combined)

        val amount = if (amtM.find()) amtM.group(1)?.replace(",", "")?.toDoubleOrNull() else null
        val avlBal = if (balM.find()) balM.group(1)?.replace(",", "")?.toDoubleOrNull() else null
        val accMask = if (accM.find()) accM.group(1) else null
        if (amount == null && avlBal == null) return

        val upper = "$pkg $combined".uppercase()
        val bankName = bankHints.firstOrNull { upper.contains(it) } ?: "UPI"
        val bankLabel = if (accMask != null) "$bankName *$accMask" else bankName

        val event = JSONObject().apply {
            put("type", "UPI_NOTIFICATION")
            put("direction", if (isCredit) "CREDIT" else "DEBIT")
            put("sourceApp", pkg)
            put("amount", amount ?: 0.0)
            put("avlBalance", avlBal ?: JSONObject.NULL)
            put("accountMask", accMask ?: JSONObject.NULL)
            put("bankLabel", bankLabel)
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
