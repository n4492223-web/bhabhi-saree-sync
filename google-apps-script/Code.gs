/**
 * ChitKriti / VastraSync - Hardened 15 GB Google Drive Photo Vault & Google Sheets Mirror
 * Deploy as Web App: Execute as "Me", Who has access "Anyone"
 *
 * SECURITY SETUP (Required once in Apps Script editor):
 *   Project Settings -> Script Properties -> Add property:
 *     Name:  SECRET_TOKEN
 *     Value: <your random 32+ character secret>
 */
const ROOT_FOLDER_NAME = "VastraSync_Shop_Vault";
const SHEET_NAME = "VastraSync_Master_Ledger";
const MAX_REQUESTS_PER_MIN = 40;
const MAX_BASE64_LENGTH = 3500000; // ~2.5 MB binary image cap

function getConfiguredToken() {
  try {
    const t = PropertiesService.getScriptProperties().getProperty("SECRET_TOKEN");
    if (t && t.length >= 16) return t;
  } catch (e) {}
  return "";
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function checkRateLimit() {
  const cache = CacheService.getScriptCache();
  const bucket = "rl_" + Math.floor(Date.now() / 60000);
  const count = Number(cache.get(bucket) || "0") + 1;
  if (count > MAX_REQUESTS_PER_MIN) return false;
  cache.put(bucket, String(count), 90);
  return true;
}

function doPost(e) {
  try {
    if (!checkRateLimit()) {
      return jsonOut({ ok: false, error: "Rate limit exceeded. Try again shortly." });
    }

    const secret = getConfiguredToken();
    if (!secret) {
      return jsonOut({ ok: false, error: "Server SECRET_TOKEN is not configured in Script Properties." });
    }

    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "";
    if (!raw || raw.length > MAX_BASE64_LENGTH + 50000) {
      return jsonOut({ ok: false, error: "Invalid or oversized request payload." });
    }

    const payload = JSON.parse(raw);

    // Public rate-limited 6-digit Email OTP sender for new ChitKriti showroom signups (₹0/month via MailApp)
    if (payload.action === "send_signup_email_otp") {
      const toEmail = String(payload.email || "").trim().toLowerCase();
      const otpCode = String(payload.otp || "").replace(/\D/g, "").slice(0, 6);
      const shopName = String(payload.shopName || "Your Showroom").trim().slice(0, 60);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail) || otpCode.length !== 6) {
        return jsonOut({ ok: false, error: "Invalid email or OTP." });
      }
      const otpCache = CacheService.getScriptCache();
      const emailKey = "otp_rl_" + toEmail;
      if (otpCache.get(emailKey)) {
        return jsonOut({ ok: false, error: "Please wait 30 seconds before requesting another OTP." });
      }
      otpCache.put(emailKey, otpCode, 30);
      MailApp.sendEmail({
        to: toEmail,
        subject: "ChitKriti Verification OTP: " + otpCode,
        body: "Namaste!\n\nYour 6-digit Email Verification OTP for " + shopName + " on ChitKriti Showroom OS is:\n\n" + otpCode + "\n\nEnter this code on the signup screen and click Validate.\n\n— Team ChitKriti (+91 62040 03259)"
      });
      return jsonOut({ ok: true, sent: true });
    }
    if (!safeEqual(String(payload.token || ""), secret)) {
      return jsonOut({ ok: false, error: "Unauthorized" });
    }

    if (payload.action === "upload_photo") {
      const b64 = String(payload.base64 || "");
      if (!b64 || b64.length > MAX_BASE64_LENGTH) {
        return jsonOut({ ok: false, error: "Image missing or exceeds 2.5 MB limit." });
      }
      const allowedFolders = ["Manual_Bills", "Cropped_Tags", "Generated_Bills", "POS_Slips", "DR_Backups"];
      const safeFolder = allowedFolders.indexOf(payload.folder) !== -1 ? payload.folder : "Manual_Bills";
      const safeName = String(payload.filename || ("bill_" + Date.now() + ".webp")).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
      const mime = (payload.mimeType === "image/png" || payload.mimeType === "image/jpeg" || payload.mimeType === "application/json")
        ? payload.mimeType
        : "image/webp";

      const folder = getOrCreateSubfolder(safeFolder);
      const bytes = Utilities.base64Decode(b64);
      const blob = Utilities.newBlob(bytes, mime, safeName);
      const file = folder.createFile(blob);

      // Keep vault files PRIVATE by default so bills/tags are never publicly indexed.
      // Only make public if explicitly requested by the owner.
      if (payload.makePublic === true) {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } else {
        file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
      }

      return jsonOut({
        ok: true,
        fileId: file.getId(),
        viewUrl: payload.makePublic === true ? ("https://drive.google.com/uc?export=view&id=" + file.getId()) : "",
        driveUrl: file.getUrl()
      });
    }

    if (payload.action === "sync_sheet") {
      const allowedTabs = ["Bills", "Expenses", "Stock_Lots", "Customers", "Wholesaler_Payments", "UPI_Events"];
      if (allowedTabs.indexOf(payload.tab) === -1) {
        return jsonOut({ ok: false, error: "Disallowed sheet tab." });
      }
      if (!Array.isArray(payload.row) || payload.row.length > 30) {
        return jsonOut({ ok: false, error: "Invalid row format." });
      }
      const ss = getOrCreateSpreadsheet();
      const tab = getOrCreateTab(ss, payload.tab, Array.isArray(payload.headers) ? payload.headers : []);
      // Neutralize spreadsheet formula injection (CSV/Excel "=CMD(...)" attacks)
      const safeRow = payload.row.map(v => {
        const s = String(v == null ? "" : v);
        return /^[=+\-@\t\r]/.test(s) ? ("'" + s) : s;
      });
      tab.appendRow(safeRow);
      return jsonOut({ ok: true, sheetUrl: ss.getUrl() });
    }

    if (payload.action === "scan_bank_emails") {
      const threads = GmailApp.search('(credited OR debited OR "Avl Bal" OR "Available Balance" OR "UPI") newer_than:60d', 0, 40);
      const accounts = {};
      threads.forEach(t => {
        const msg = t.getMessages().pop();
        if (!msg) return;
        const text = msg.getSubject() + " " + msg.getPlainBody().slice(0, 1200);
        const balM = text.match(/(?:Avl\s*Bal|Avail\s*Bal|Available\s*Balance)\s*(?:is|:)?\s*(?:₹|Rs\.?|INR)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
        const accM = text.match(/(?:A\/c|Acct|Account|XX|\*)\s*[Xx*]*([0-9]{3,4})/);
        if (balM && accM) {
          const bal = parseFloat(balM[1].replace(/,/g, ""));
          const mask = accM[1];
          const bankM = text.toUpperCase().match(/\b(SBI|HDFC|ICICI|AXIS|BOB|PNB|KOTAK|BOI|CANARA|UNION|IDBI|INDUS|YES)\b/);
          const label = (bankM ? bankM[1] : "BANK") + " *" + mask;
          if (!accounts[label]) accounts[label] = { label, balance: bal, timestamp: msg.getDate().getTime() };
        }
      });
      return jsonOut({ ok: true, accounts: Object.values(accounts) });
    }

    return jsonOut({ ok: false, error: "Unknown action" });
  } catch (err) {
    return jsonOut({ ok: false, error: "Internal server error" });
  }
}

function getOrCreateSubfolder(subName) {
  const roots = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  const root = roots.hasNext() ? roots.next() : DriveApp.createFolder(ROOT_FOLDER_NAME);
  const subs = root.getFoldersByName(subName);
  return subs.hasNext() ? subs.next() : root.createFolder(subName);
}

function getOrCreateSpreadsheet() {
  const files = DriveApp.getFilesByName(SHEET_NAME);
  if (files.hasNext()) return SpreadsheetApp.open(files.next());
  const ss = SpreadsheetApp.create(SHEET_NAME);
  const root = getOrCreateSubfolder("Ledgers");
  DriveApp.getFileById(ss.getId()).moveTo(root);
  return ss;
}

function getOrCreateTab(ss, tabName, headers) {
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
    if (headers && headers.length) sheet.appendRow(headers);
  }
  return sheet;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
