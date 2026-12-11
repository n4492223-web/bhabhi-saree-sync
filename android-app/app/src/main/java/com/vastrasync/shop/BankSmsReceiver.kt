package com.vastrasync.shop

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import org.json.JSONArray
import org.json.JSONObject
import java.util.regex.Pattern

class BankSmsReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context?, intent: Intent?) {
        context ?: return
        intent ?: return
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val prefs = context.getSharedPreferences("vastrasync_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("father_upi_sync_enabled", false)) return

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
        for (sms in messages) {
            val body = sms.messageBody ?: continue
            val isCredit = body.contains("credited", ignoreCase = true) || body.contains("received", ignoreCase = true)
            val isDebit = body.contains("debited", ignoreCase = true) || body.contains("cheque", ignoreCase = true)
            if (!isCredit && !isDebit) continue

            val amtMatch = Pattern.compile("(?:₹|Rs\\.?|INR)\\s*([0-9,]+(?:\\.[0-9]{1,2})?)", Pattern.CASE_INSENSITIVE).matcher(body)
            val balMatch = Pattern.compile("(?:Avl\\s*Bal|Avail\\s*Bal|Balance)\\s*(?:is|:)?\\s*(?:₹|Rs\\.?|INR)?\\s*([0-9,]+(?:\\.[0-9]{1,2})?)", Pattern.CASE_INSENSITIVE).matcher(body)
            val accMatch = Pattern.compile("(?:A/c|Acct|Account|XX|\\*)\\s*[Xx*]*([0-9]{3,4})").matcher(body)

            val amount = if (amtMatch.find()) amtMatch.group(1)?.replace(",", "")?.toDoubleOrNull() else null
            val avlBal = if (balMatch.find()) balMatch.group(1)?.replace(",", "")?.toDoubleOrNull() else null
            val accLast4 = if (accMatch.find()) accMatch.group(1) else "Bank"
            val bankHints = listOf("SBI", "HDFC", "ICICI", "AXIS", "BOB", "PNB", "KOTAK", "BOI", "CANARA", "UNION", "IDBI", "INDUS", "YES")
            val upper = ((sms.originatingAddress ?: "") + " " + body).uppercase()
            val bName = bankHints.firstOrNull { upper.contains(it) } ?: "BANK"
            val bankLabel = "$bName *$accLast4"

            if (amount == null && avlBal == null) continue

            val event = JSONObject().apply {
                put("type", "BANK_SMS")
                put("direction", if (isCredit) "CREDIT" else "DEBIT")
                put("amount", amount ?: 0.0)
                put("avlBalance", avlBal ?: JSONObject.NULL)
                put("accountMask", accLast4)
                put("bankLabel", bankLabel)
                put("sender", sms.originatingAddress ?: "")
                put("rawText", body)
                put("timestamp", System.currentTimeMillis())
            }

            val arr = JSONArray(prefs.getString("pending_bank_events", "[]") ?: "[]")
            arr.put(event)
            prefs.edit().putString("pending_bank_events", arr.toString()).apply()

            val bIntent = Intent("com.vastrasync.shop.NEW_BANK_EVENT").apply {
                putExtra("event_json", event.toString())
                setPackage(context.packageName)
            }
            context.sendBroadcast(bIntent)
        }
    }
}
