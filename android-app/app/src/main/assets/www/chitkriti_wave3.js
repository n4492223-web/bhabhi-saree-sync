/* ==========================================================================
   ChitKriti V2.9.0 — Wave 3 Phone-First India Power Pack (₹0/Month Infra)
   100% Zero-Barcode · Mobile Phone + Handwritten Short-Code Tags → WhatsApp
   1. AI Wholesaler Bill Photo OCR → 1-Tap Stock-In (Free Cloudflare AI Worker)
   2. Clickable `upi://pay` "Pay Now" Link inside WhatsApp Bills
   3. Free Read-Only CA / Accountant Mode + Complete CA Monthly Bundle
   4. Immutable Append-Only Bill Audit Trail + Auto IGST vs CGST/SGST Split
   5. MSME Section 43B(h) 45-Day Supplier Payment Tracker
   6. Regional Indian Language WhatsApp Bills (EN / Hinglish / HI / MR / GU / TA / BN)
   ========================================================================== */
(function () {
  if (window.ChitKritiWave3) return;

  const STORAGE_KEY = "ck_wave3_v29_store";
  const AI_WORKER_URL = "https://chitkriti-ai-support.bhabhisareesramgarh.workers.dev";

  const BILL_LANGUAGES = {
    hinglish: {
      label: "Hinglish (Default)",
      greeting: (n, s) => `Namaste ${n} ji, *${s}* se shopping karne ke liye dhanyavaad!`,
      billHdr: (ser, dt) => `*Bill #${ser}* (${dt})`,
      discLbl: "Discount",
      netLbl: "Net Payable",
      payNow: "1-Tap UPI Pay Now",
      exchNote: d => `(Exchange / Store Credit ${d} din ke andar original tag ke saath.)`
    },
    en: {
      label: "English",
      greeting: (n, s) => `Hello ${n}, thank you for shopping at *${s}*!`,
      billHdr: (ser, dt) => `*Bill of Supply #${ser}* (${dt})`,
      discLbl: "Discount",
      netLbl: "Net Payable",
      payNow: "Pay Now via UPI",
      exchNote: d => `(Exchange or Store Credit within ${d} days with original tag & un-altered.)`
    },
    hi: {
      label: "हिन्दी (Hindi)",
      greeting: (n, s) => `नमस्ते ${n} जी, *${s}* से खरीदारी के लिए धन्यवाद!`,
      billHdr: (ser, dt) => `*बिल संख्या #${ser}* (${dt})`,
      discLbl: "छूट",
      netLbl: "कुल देय राशि",
      payNow: "UPI से तुरंत भुगतान करें",
      exchNote: d => `(${d} दिनों के भीतर असली टैग के साथ एक्सचेंज/स्टोर क्रेडिट उपलब्ध।)`
    },
    mr: {
      label: "मराठी (Marathi)",
      greeting: (n, s) => `नमस्कार ${n} जी, *${s}* मधून खरेदी केल्याबद्दल धन्यवाद!`,
      billHdr: (ser, dt) => `*बिल क्र. #${ser}* (${dt})`,
      discLbl: "सवलत",
      netLbl: "एकूण देय रक्कम",
      payNow: "UPI द्वारे त्वरित पेमेंट करा",
      exchNote: d => `(${d} दिवसांत मूळ टॅगसह एक्सचेंज उपलब्ध.)`
    },
    gu: {
      label: "ગુજરાતી (Gujarati)",
      greeting: (n, s) => `નમસ્તે ${n} જી, *${s}* માંથી ખરીદી કરવા બદલ આભાર!`,
      billHdr: (ser, dt) => `*બિલ નં. #${ser}* (${dt})`,
      discLbl: "ડિસ્કાઉન્ટ",
      netLbl: "કુલ રકમ",
      payNow: "UPI થી તરત જ ચૂકવો",
      exchNote: d => `(${d} દિવસમાં મૂળ ટેગ સાથે એક્સચેન્જ ઉપલબ્ધ.)`
    },
    ta: {
      label: "தமிழ் (Tamil)",
      greeting: (n, s) => `வணக்கம் ${n}, *${s}* இல் வாங்கியமைக்கு நன்றி!`,
      billHdr: (ser, dt) => `*பில் எண் #${ser}* (${dt})`,
      discLbl: "தள்ளுபடி",
      netLbl: "மொத்த தொகை",
      payNow: "UPI மூலம் உடனடியாக செலுத்தவும்",
      exchNote: d => `(${d} நாட்களுக்குள் அசல் டேக்குடன் மாற்றிக்கொள்ளலாம்.)`
    },
    bn: {
      label: "বাংলা (Bengali)",
      greeting: (n, s) => `নমস্কার ${n}, *${s}* থেকে কেনাকাটার জন্য ধন্যবাদ!`,
      billHdr: (ser, dt) => `*বিল নং #${ser}* (${dt})`,
      discLbl: "ছাড়",
      netLbl: "মোট প্রদেয়",
      payNow: "UPI দিয়ে এখনই পেমেন্ট করুন",
      exchNote: d => `(${d} দিনের মধ্যে আসল ট্যাগসহ এক্সচেঞ্জ সুবিধা।)`
    }
  };

  const INDIA_STATE_CODES = [
    ["20", "Jharkhand (20)"], ["10", "Bihar (10)"], ["19", "West Bengal (19)"],
    ["09", "Uttar Pradesh (09)"], ["27", "Maharashtra (27)"], ["24", "Gujarat (24)"],
    ["07", "Delhi (07)"], ["08", "Rajasthan (08)"], ["23", "Madhya Pradesh (23)"],
    ["21", "Odisha (21)"], ["29", "Karnataka (29)"], ["33", "Tamil Nadu (33)"],
    ["36", "Telangana (36)"], ["06", "Haryana (06)"], ["03", "Punjab (03)"]
  ];

  let store = {
    billLang: "hinglish",
    shopStateCode: "20", // Jharkhand default
    caReadOnlyMode: false,
    auditLogs: [],       // append-only: { id, ts, date, actor, action, billSerial, amount, detail }
    msmeBills: [],       // { id, supplier, udyamNo, billNo, billDate, amount, paid, paidDate }
    ocrDraftItems: []    // temporary parsed items awaiting 1-tap Stock-In commit
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtInr(n) {
    return "₹" + Math.round(Number(n || 0)).toLocaleString("en-IN");
  }

  function todayStr(offsetDays) {
    return new Date(Date.now() + (offsetDays || 0) * 86400000).toISOString().slice(0, 10);
  }

  function genId(prefix) {
    return prefix + "-" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  }

  function getShopKey() {
    try {
      if (window.ChitKritiShopSwitcher && typeof window.ChitKritiShopSwitcher.getActiveShopId === "function") {
        return window.ChitKritiShopSwitcher.getActiveShopId() || "bhabhi-sarees";
      }
    } catch (_) {}
    try { return localStorage.getItem("ck_active_shop_id") || "bhabhi-sarees"; } catch (_) { return "bhabhi-sarees"; }
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY + "_" + getShopKey());
      if (raw) {
        const p = JSON.parse(raw);
        if (p.billLang && BILL_LANGUAGES[p.billLang]) store.billLang = p.billLang;
        if (p.shopStateCode) store.shopStateCode = String(p.shopStateCode);
        store.auditLogs = Array.isArray(p.auditLogs) ? p.auditLogs : [];
        store.msmeBills = Array.isArray(p.msmeBills) ? p.msmeBills : [];
      }
    } catch (_) {}
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY + "_" + getShopKey(), JSON.stringify({
        billLang: store.billLang,
        shopStateCode: store.shopStateCode,
        auditLogs: store.auditLogs.slice(0, 500),
        msmeBills: store.msmeBills
      }));
    } catch (_) {}
  }

  function syncWave3Doc(col, id, doc) {
    saveStore();
    try {
      if (typeof window.syncDocToCloud === "function") {
        window.syncDocToCloud(col, id, doc);
      } else if (window.fbDb && navigator.onLine && !(window.state && window.state.practiceMode)) {
        window.fbDb.collection("shops").doc(getShopKey()).collection(col).doc(String(id)).set(doc, { merge: true }).catch(() => {});
      }
    } catch (_) {}
  }

  function showToast(msg, tone) {
    let el = document.getElementById("ckWave3Toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "ckWave3Toast";
      el.style.cssText = "position:fixed;bottom:22px;right:18px;z-index:99999;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:700;color:#fff;box-shadow:0 10px 28px rgba(0,0,0,.28);transition:opacity .25s;max-width:360px;";
      document.body.appendChild(el);
    }
    el.style.background = tone === "err" ? "#dc2626" : tone === "warn" ? "#d97706" : "#059669";
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = "0"; }, 3400);
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
  }

  /* ========================================================================
     1. IMMUTABLE APPEND-ONLY AUDIT TRAIL & AUTO IGST vs CGST/SGST
     ======================================================================== */
  function appendAuditLog(action, billSerial, amount, detail) {
    const actor = (window.currentUser && (window.currentUser.name || window.currentUser.email)) || "System";
    const entry = {
      id: genId("AUD"),
      ts: Date.now(),
      date: new Date().toISOString().replace("T", " ").slice(0, 19),
      actor: String(actor),
      action: String(action || "BILL_EVENT"),
      billSerial: String(billSerial || ""),
      amount: Number(amount || 0),
      detail: String(detail || "")
    };
    store.auditLogs.unshift(entry);
    syncWave3Doc("audit_logs", entry.id, entry);
    return entry;
  }

  function computeTaxSplitWithState(amount, ratePct, custStateCode) {
    const net = Math.max(0, Number(amount || 0));
    const rate = Number(ratePct || (net > 1000 ? 12 : 5));
    const taxable = +(net / (1 + rate / 100)).toFixed(2);
    const totalTax = +(net - taxable).toFixed(2);
    const isInterState = Boolean(custStateCode && String(custStateCode) !== String(store.shopStateCode));
    return {
      isInterState,
      ratePct: rate,
      taxable,
      igst: isInterState ? totalTax : 0,
      cgst: isInterState ? 0 : +(totalTax / 2).toFixed(2),
      sgst: isInterState ? 0 : +(totalTax / 2).toFixed(2),
      totalTax
    };
  }

  /* ========================================================================
     2. CLICKABLE `upi://pay` LINK + REGIONAL LANGUAGE WHATSAPP BILLS
     ======================================================================== */
  function buildUpiPayLink(amount, serial) {
    const s = (window.state && window.state.settings) || {};
    const pa = (s.fatherUpi || s.upiId || "").trim();
    const amt = Math.max(0, Number(amount || 0));
    if (!pa || amt <= 0) return "";
    const pn = encodeURIComponent(s.shopName || "Bhabhi Sarees");
    const tn = encodeURIComponent("Bill #" + (serial || ""));
    return `upi://pay?pa=${encodeURIComponent(pa)}&pn=${pn}&am=${amt.toFixed(2)}&cu=INR&tn=${tn}`;
  }

  function buildLocalizedWhatsAppBill(bill, langKey) {
    const lang = BILL_LANGUAGES[langKey || store.billLang] || BILL_LANGUAGES.hinglish;
    const s = (window.state && window.state.settings) || {};
    const shopName = s.shopName || "Bhabhi Sarees";
    const exchDays = Number(s.exchangeDays ?? 7);
    const itemsText = (bill.items && bill.items.length)
      ? bill.items.map((i, idx) => `${idx + 1}. ${i.code ? "[" + i.code + "] " : ""}${i.desc} x${i.qty} (₹${Number(i.mrp || 0) * Number(i.qty || 1)})`).join("\n")
      : `${bill.desc} (₹${bill.mrp})`;

    const payAmt = Number(bill.due || 0) > 0 ? Number(bill.due) : Number(bill.total || 0);
    const upiLink = buildUpiPayLink(payAmt, bill.serial);

    const lines = [
      lang.greeting(bill.custName || "Customer", shopName),
      lang.billHdr(bill.serial, bill.date),
      itemsText,
      `${lang.discLbl}: ₹${bill.discAmt || 0} | *${lang.netLbl}: ₹${bill.total}*`
    ];
    if (upiLink) lines.push(`${lang.payNow}: ${upiLink}`);
    lines.push(lang.exchNote(exchDays));
    return lines.join("\n");
  }

  function setBillLanguage(langKey) {
    if (!BILL_LANGUAGES[langKey]) return;
    store.billLang = langKey;
    saveStore();
    showToast(`WhatsApp Bill Language set to ${BILL_LANGUAGES[langKey].label}.`);
  }

  /* ========================================================================
     3. AI WHOLESALER BILL PHOTO OCR → 1-TAP STOCK-IN (FREE CLOUDFLARE AI)
     ======================================================================== */
  function parseOcrJsonReply(text) {
    const str = String(text || "");
    const m = str.match(/\[[\s\S]*\]/);
    if (!m) return [];
    try {
      const arr = JSON.parse(m[0]);
      if (!Array.isArray(arr)) return [];
      return arr.map((r, i) => ({
        shortCode: String(r.shortCode || r.code || ("LOT-" + (101 + i))).toUpperCase(),
        desc: String(r.desc || r.item || r.name || "Saree Lot").trim(),
        qty: Math.max(1, Number(r.qty || 1)),
        unitCost: Math.max(0, Number(r.unitCost || r.rate || r.cost || 0)),
        gstPct: Number(r.gstPct || 5)
      }));
    } catch (_) { return []; }
  }

  function runWholesalerBillOcr(fileInput) {
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) return;
    const statusEl = document.getElementById("ck3OcrStatus");
    if (statusEl) statusEl.textContent = "⏳ Compressing photo & scanning with ChitKriti Free Cloud AI...";

    const reader = new FileReader();
    reader.onload = function () {
      const dataUrl = reader.result;
      const preview = document.getElementById("ck3OcrPreview");
      if (preview) { preview.src = dataUrl; preview.style.display = "block"; }

      fetch(AI_WORKER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "Extract all saree/garment line items from this Indian wholesaler purchase bill photo. Return ONLY a JSON array of objects with keys: shortCode, desc, qty, unitCost, gstPct.",
          image: dataUrl,
          mode: "ocr_purchase_bill"
        })
      })
        .then(r => r.json())
        .then(res => {
          const rawText = res.reply || res.response || res.text || JSON.stringify(res);
          const parsed = parseOcrJsonReply(rawText);
          if (parsed.length) {
            store.ocrDraftItems = parsed;
            if (statusEl) statusEl.textContent = `✅ Extracted ${parsed.length} item(s) from bill photo! Review below & click Commit to Stock-In.`;
          } else {
            store.ocrDraftItems = [{ shortCode: "SR-" + Math.floor(100 + Math.random() * 900), desc: "New Wholesaler Lot (edit name)", qty: 5, unitCost: 850, gstPct: 5 }];
            if (statusEl) statusEl.textContent = "Photo attached! AI could not read handwriting clearly — edit the quick row below and commit to Stock-In.";
          }
          renderOcrTab(document.getElementById("ckWave3OcrRoot"));
        })
        .catch(() => {
          store.ocrDraftItems = [{ shortCode: "SR-" + Math.floor(100 + Math.random() * 900), desc: "Offline Wholesaler Lot (edit name)", qty: 5, unitCost: 900, gstPct: 5 }];
          if (statusEl) statusEl.textContent = "Offline mode: added quick draft row so you can still log Stock-In immediately.";
          renderOcrTab(document.getElementById("ckWave3OcrRoot"));
        });
    };
    reader.readAsDataURL(file);
  }

  function addBlankOcrRow() {
    store.ocrDraftItems.push({
      shortCode: "SR-" + Math.floor(100 + Math.random() * 900),
      desc: "Banarasi / Cotton Saree Lot",
      qty: 5,
      unitCost: 950,
      gstPct: 5
    });
    renderOcrTab(document.getElementById("ckWave3OcrRoot"));
  }

  function commitOcrDraftToStockIn() {
    if (!store.ocrDraftItems.length) {
      showToast("No items to commit. Snap a bill photo or add a row first.", "warn");
      return;
    }
    const supplier = (document.getElementById("ck3OcrSupplier")?.value || "Wholesaler").trim();
    let count = 0;
    store.ocrDraftItems.forEach((it, idx) => {
      const code = (document.getElementById("ck3OcrCode_" + idx)?.value || it.shortCode).trim().toUpperCase();
      const desc = (document.getElementById("ck3OcrDesc_" + idx)?.value || it.desc).trim();
      const qty = Math.max(1, Number(document.getElementById("ck3OcrQty_" + idx)?.value || it.qty));
      const cost = Math.max(0, Number(document.getElementById("ck3OcrCost_" + idx)?.value || it.unitCost));
      if (!code || !desc) return;

      if (window.ChitKritiWave2) {
        const mrp = window.ChitKritiWave2.roundCharmMrp(cost * 1.7);
        const existing = window.ChitKritiWave2.lookupShortCode(code);
        if (!existing) {
          window.ChitKritiWave2.addVariantEntry({
            sku: code, fabric: desc, work: "Lot", color: "Assorted",
            qty: 0, baseCost: cost, landedCost: cost, mrp
          });
        }
        window.ChitKritiWave2.recordStockMovement("IN", code, qty, "AI Bill OCR — " + supplier, "OCR", desc);
        count++;
      }
    });

    appendAuditLog("OCR_STOCK_IN", supplier, store.ocrDraftItems.reduce((s, x) => s + x.qty * x.unitCost, 0), `${count} Short-Code lot(s) stocked in`);
    store.ocrDraftItems = [];
    renderOcrTab(document.getElementById("ckWave3OcrRoot"));
    showToast(`Committed ${count} lot(s) directly to Stock-In & Variant Matrix ✓`);
  }

  function renderOcrTab(host) {
    if (!host) return;
    host.innerHTML = `
      <div class="card">
        <h3 style="margin:0 0 6px 0;">📸 AI Wholesaler Bill Photo OCR → 1-Tap Stock-In</h3>
        <div style="font-size:12.5px; color:var(--muted); margin-bottom:12px;">
          Snap a photo of any Surat/Kolkata/Benaras wholesaler bill on your phone — ChitKriti extracts items &amp; costs and pushes them straight into your Zero-Barcode Stock-In ledger (₹0/month Free AI Worker).
        </div>
        <div class="row" style="align-items:flex-end;">
          <div class="field"><label>Wholesaler / Supplier Name</label><input id="ck3OcrSupplier" class="input" placeholder="e.g. Laxmi Silk Surat" /></div>
          <div class="field"><label>Snap or Upload Bill Photo</label><input id="ck3OcrFile" class="input" type="file" accept="image/*" capture="environment" onchange="ChitKritiWave3.runWholesalerBillOcr(this)" /></div>
          <div class="ckw-btn-row" style="padding-bottom:10px;">
            <button class="btn" onclick="ChitKritiWave3.addBlankOcrRow()">+ Add Manual Row</button>
          </div>
        </div>
        <div id="ck3OcrStatus" style="font-size:12.5px; font-weight:700; color:#2563eb; margin:6px 0 10px 0;"></div>
        <img id="ck3OcrPreview" alt="Wholesaler bill preview" style="display:none;max-width:260px;border-radius:10px;border:1px solid var(--border);margin-bottom:12px;" />

        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Short Code</th><th>Saree / Lot Description</th><th>Qty</th><th>Unit Cost ₹</th></tr></thead>
            <tbody>
              ${store.ocrDraftItems.length ? store.ocrDraftItems.map((it, idx) => `
                <tr>
                  <td><input id="ck3OcrCode_${idx}" class="input" value="${esc(it.shortCode)}" style="min-width:95px;" /></td>
                  <td><input id="ck3OcrDesc_${idx}" class="input" value="${esc(it.desc)}" style="min-width:180px;" /></td>
                  <td><input id="ck3OcrQty_${idx}" class="input" type="number" value="${it.qty}" style="max-width:75px;" /></td>
                  <td><input id="ck3OcrCost_${idx}" class="input" type="number" value="${it.unitCost}" style="max-width:95px;" /></td>
                </tr>
              `).join("") : `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:16px;">Snap a wholesaler bill photo above (or click "+ Add Manual Row") to populate Stock-In.</td></tr>`}
            </tbody>
          </table>
        </div>
        ${store.ocrDraftItems.length ? `<div style="margin-top:12px;"><button class="btn btn-success" onclick="ChitKritiWave3.commitOcrDraftToStockIn()">✅ Commit All to Zero-Barcode Stock-In</button></div>` : ""}
      </div>
    `;
  }

  /* ========================================================================
     4. MSME SECTION 43B(h) 45-DAY TRACKER & CA / AUDIT VAULT
     ======================================================================== */
  function getMsmeStatus(bill) {
    if (bill.paid) return { daysElapsed: 0, daysLeft: 45, label: "Paid ✓", cls: "ckw-pill-green" };
    const startTs = new Date(bill.billDate + "T00:00:00").getTime();
    const elapsed = Number.isFinite(startTs) ? Math.max(0, Math.floor((Date.now() - startTs) / 86400000)) : 0;
    const left = 45 - elapsed;
    if (left < 0) return { daysElapsed: elapsed, daysLeft: left, label: `Overdue ${Math.abs(left)}d`, cls: "ckw-pill-red ckw-pill-pulse" };
    if (left <= 7) return { daysElapsed: elapsed, daysLeft: left, label: `Due in ${left}d`, cls: "ckw-pill-amber" };
    return { daysElapsed: elapsed, daysLeft: left, label: `${left}d left`, cls: "ckw-pill-blue" };
  }

  function addMsmeBill(data) {
    const rec = {
      id: genId("MSME"),
      supplier: (data.supplier || "").trim(),
      udyamNo: (data.udyamNo || "").trim().toUpperCase(),
      billNo: (data.billNo || "").trim(),
      billDate: data.billDate || todayStr(0),
      amount: Math.max(0, Number(data.amount || 0)),
      paid: Boolean(data.paid),
      paidDate: data.paid ? todayStr(0) : ""
    };
    store.msmeBills.unshift(rec);
    syncWave3Doc("msme_bills", rec.id, rec);
    return rec;
  }

  function submitMsmeForm() {
    const supplier = document.getElementById("ck3MsmeSup").value.trim();
    const amount = Number(document.getElementById("ck3MsmeAmt").value || 0);
    if (!supplier || amount <= 0) {
      showToast("Enter MSME Supplier Name and Bill Amount > ₹0.", "warn");
      return;
    }
    addMsmeBill({
      supplier,
      udyamNo: document.getElementById("ck3MsmeUdyam").value.trim(),
      billNo: document.getElementById("ck3MsmeNo").value.trim(),
      billDate: document.getElementById("ck3MsmeDate").value || todayStr(0),
      amount
    });
    renderCaVaultTab(document.getElementById("ckWave3CaRoot"));
    showToast("MSME 43B(h) supplier bill logged.");
  }

  function toggleMsmePaid(id) {
    const b = store.msmeBills.find(x => x.id === id);
    if (!b) return;
    b.paid = !b.paid;
    b.paidDate = b.paid ? todayStr(0) : "";
    syncWave3Doc("msme_bills", b.id, b);
    renderCaVaultTab(document.getElementById("ckWave3CaRoot"));
  }

  function exportCompleteCaBundle() {
    const gst = (window.ChitKritiWave1 && typeof window.ChitKritiWave1.buildGstAggregate === "function")
      ? window.ChitKritiWave1.buildGstAggregate("this_month")
      : { billCount: 0, totalNet: 0 };
    const bundle = {
      generatedAt: new Date().toISOString(),
      shopName: (window.state && window.state.settings && window.state.settings.shopName) || "Bhabhi Sarees",
      shopStateCode: store.shopStateCode,
      gstSummary: gst,
      msme43bhPayables: store.msmeBills,
      immutableAuditTrail: store.auditLogs.slice(0, 200)
    };
    triggerDownload(`ChitKriti_CA_Complete_Bundle_${todayStr(0)}.json`, JSON.stringify(bundle, null, 2), "application/json");
    showToast("Complete Read-Only CA Bundle downloaded ✓");
  }

  function renderCaVaultTab(host) {
    if (!host) return;
    const unpaidMsme = store.msmeBills.filter(b => !b.paid);
    const urgentMsme = unpaidMsme.filter(b => getMsmeStatus(b).daysLeft <= 7).length;
    const totalMsmeDue = unpaidMsme.reduce((s, b) => s + Number(b.amount || 0), 0);

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div class="row" style="justify-content:space-between; align-items:center; margin-bottom:10px;">
          <div>
            <h3 style="margin:0;">🏛️ CA Read-Only Vault, Regional Language &amp; State Tax</h3>
            <div style="font-size:12px;color:var(--muted);">Configure WhatsApp Bill Language, Home State (CGST+SGST vs IGST), MSME 43B(h) 45-day tracker &amp; Immutable Audit Log.</div>
          </div>
          <button class="btn btn-success" onclick="ChitKritiWave3.exportCompleteCaBundle()">⬇ Download CA Monthly Bundle</button>
        </div>

        <div class="row">
          <div class="field">
            <label>🗣️ WhatsApp Bill Language (Zero-API)</label>
            <select id="ck3LangSel" class="input" onchange="ChitKritiWave3.setBillLanguage(this.value)">
              ${Object.entries(BILL_LANGUAGES).map(([k, v]) => `<option value="${k}" ${store.billLang === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>📍 Home State Code (Auto CGST+SGST vs IGST)</label>
            <select id="ck3StateSel" class="input" onchange="ChitKritiWave3.setShopStateCode(this.value)">
              ${INDIA_STATE_CODES.map(([code, lbl]) => `<option value="${code}" ${store.shopStateCode === code ? "selected" : ""}>${esc(lbl)}</option>`).join("")}
            </select>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px;">
        <h4 style="margin:0 0 8px 0;">⏰ MSME Section 43B(h) 45-Day Supplier Payment Tracker</h4>
        <div class="ckw-grid">
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Unpaid MSME Bills</div><div class="ckw-kpi-val">${unpaidMsme.length}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Urgent / Overdue (≤7d)</div><div class="ckw-kpi-val" style="color:#dc2626;">${urgentMsme}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Total MSME Payable</div><div class="ckw-kpi-val" style="color:#d97706;">${fmtInr(totalMsmeDue)}</div></div>
        </div>
        <div class="row">
          <div class="field"><label>MSME Supplier *</label><input id="ck3MsmeSup" class="input" placeholder="e.g. Mahavir Textiles Surat" /></div>
          <div class="field"><label>Udyam No. (optional)</label><input id="ck3MsmeUdyam" class="input" placeholder="UDYAM-GJ-..." /></div>
          <div class="field"><label>Invoice #</label><input id="ck3MsmeNo" class="input" placeholder="INV-442" /></div>
          <div class="field"><label>Bill Date</label><input id="ck3MsmeDate" class="input" type="date" value="${todayStr(0)}" /></div>
          <div class="field"><label>Amount ₹ *</label><input id="ck3MsmeAmt" class="input" type="number" placeholder="45000" /></div>
        </div>
        <button class="btn btn-primary" onclick="ChitKritiWave3.submitMsmeForm()">+ Track MSME 45-Day Bill</button>

        <div class="ckw-table-wrap" style="margin-top:10px;">
          <table class="ckw-table">
            <thead><tr><th>Supplier &amp; Udyam</th><th>Invoice &amp; Date</th><th>Amount</th><th>45-Day Status</th><th>Action</th></tr></thead>
            <tbody>
              ${store.msmeBills.length ? store.msmeBills.map(b => {
                const st = getMsmeStatus(b);
                return `
                  <tr>
                    <td><strong>${esc(b.supplier)}</strong> ${b.udyamNo ? `<br/><span style="font-size:11px;color:var(--muted);">${esc(b.udyamNo)}</span>` : ""}</td>
                    <td>${esc(b.billNo || "-")} • ${esc(b.billDate)}</td>
                    <td><strong>${fmtInr(b.amount)}</strong></td>
                    <td><span class="ckw-pill ${st.cls}">${esc(st.label)}</span></td>
                    <td><button class="btn btn-sm" onclick="ChitKritiWave3.toggleMsmePaid('${b.id}')">${b.paid ? "Paid ✓" : "Mark Paid"}</button></td>
                  </tr>
                `;
              }).join("") : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:12px;">No MSME supplier bills tracked yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h4 style="margin:0 0 8px 0;">🛡️ Immutable Append-Only Bill Audit Trail (${store.auditLogs.length})</h4>
        <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">Every bill creation, status change, and OCR Stock-In is logged here permanently for anti-theft and CA verification.</div>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th>Ref / Bill #</th><th>Amount</th><th>Details</th></tr></thead>
            <tbody>
              ${store.auditLogs.length ? store.auditLogs.slice(0, 40).map(a => `
                <tr>
                  <td style="font-size:11.5px;">${esc(a.date)}</td>
                  <td><strong>${esc(a.actor)}</strong></td>
                  <td><span class="ckw-pill ckw-pill-blue">${esc(a.action)}</span></td>
                  <td>${esc(a.billSerial || "-")}</td>
                  <td>${fmtInr(a.amount)}</td>
                  <td style="font-size:12px;">${esc(a.detail)}</td>
                </tr>
              `).join("") : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:12px;">Audit events will appear automatically as bills are created or updated.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function setShopStateCode(code) {
    store.shopStateCode = String(code || "20");
    saveStore();
    showToast(`Home State Code set to ${store.shopStateCode} (auto IGST for out-of-state bills).`);
  }

  /* ========================================================================
     RUNTIME HOOKS: AUDIT LOGGING + LOCALIZED WHATSAPP BILL WITH UPI PAY LINK
     ======================================================================== */
  function mountWave3Hooks() {
    // 1. Wrap shareBillWhatsApp for regional language + clickable UPI Pay Now link
    if (typeof window.shareBillWhatsApp === "function" && !window.shareBillWhatsApp.__ckWave3Hooked) {
      const prevWa = window.shareBillWhatsApp;
      window.shareBillWhatsApp = function () {
        const giftBtn = document.getElementById("ckBtnGiftToggle");
        const isGiftOn = giftBtn && giftBtn.textContent.includes("Normal Bill");
        if (isGiftOn) return prevWa.apply(this, arguments);
        if (!window.activeReceiptBill) return prevWa.apply(this, arguments);
        const b = window.activeReceiptBill;
        const msg = buildLocalizedWhatsAppBill(b, store.billLang);
        const clean = String(b.custPhone || "").replace(/\D/g, "").slice(-10);
        if (window.AndroidBridge && typeof window.AndroidBridge.openWhatsApp === "function") {
          window.AndroidBridge.openWhatsApp(clean, msg);
        } else {
          window.open("https://wa.me/91" + clean + "?text=" + encodeURIComponent(msg), "_blank");
        }
      };
      window.shareBillWhatsApp.__ckWave3Hooked = true;
    }

    // 2. Wrap saveStaffBill to append immutable audit entry
    if (typeof window.saveStaffBill === "function" && !window.saveStaffBill.__ckWave3Hooked) {
      const prevSave = window.saveStaffBill;
      window.saveStaffBill = function (hold) {
        const prevLen = (window.state && Array.isArray(window.state.bills)) ? window.state.bills.length : 0;
        const res = prevSave.call(this, hold);
        if (!hold && window.state && Array.isArray(window.state.bills) && window.state.bills.length > prevLen) {
          const latest = window.state.bills[0];
          if (latest) {
            appendAuditLog("BILL_CREATED", latest.serial || latest.id, latest.total, `Cash:${latest.cash} UPI:${latest.upi} Card:${latest.card} Due:${latest.due}`);
          }
        }
        return res;
      };
      window.saveStaffBill.__ckWave3Hooked = true;
    }

    // 3. Wrap setBillStatus to append immutable status-change audit entry
    if (typeof window.setBillStatus === "function" && !window.setBillStatus.__ckWave3Hooked) {
      const prevStatus = window.setBillStatus;
      window.setBillStatus = function (billId, newStatus) {
        const bill = (window.state && Array.isArray(window.state.bills)) ? window.state.bills.find(x => x.id === billId) : null;
        const prevSt = bill ? bill.status : "unknown";
        const res = prevStatus.apply(this, arguments);
        appendAuditLog("BILL_STATUS_CHANGE", bill ? bill.serial : billId, bill ? bill.total : 0, `${prevSt} → ${newStatus}`);
        return res;
      };
      window.setBillStatus.__ckWave3Hooked = true;
    }

    // 4. Add quick language dropdown inside #billReceiptModal
    const modal = document.getElementById("billReceiptModal");
    if (modal && !document.getElementById("ck3ModalLangSel")) {
      const row = modal.querySelector(".row");
      if (row) {
        const sel = document.createElement("select");
        sel.id = "ck3ModalLangSel";
        sel.className = "input";
        sel.style.cssText = "width:auto;padding:6px 8px;font-size:12px;";
        sel.innerHTML = Object.entries(BILL_LANGUAGES).map(([k, v]) => `<option value="${k}" ${store.billLang === k ? "selected" : ""}>🗣️ ${esc(v.label)}</option>`).join("");
        sel.onchange = () => setBillLanguage(sel.value);
        row.appendChild(sel);
      }
    }
  }

  function init() {
    loadStore();
    mountWave3Hooks();
  }

  window.ChitKritiWave3 = {
    init,
    getStore: () => store,
    BILL_LANGUAGES,
    // Audit & Tax
    appendAuditLog,
    computeTaxSplitWithState,
    setShopStateCode,
    // UPI Pay Now & Regional WhatsApp
    buildUpiPayLink,
    buildLocalizedWhatsAppBill,
    setBillLanguage,
    // AI OCR Stock-In
    parseOcrJsonReply,
    runWholesalerBillOcr,
    addBlankOcrRow,
    commitOcrDraftToStockIn,
    renderOcrTab,
    // MSME 43B(h) & CA Vault
    getMsmeStatus,
    addMsmeBill,
    submitMsmeForm,
    toggleMsmePaid,
    exportCompleteCaBundle,
    renderCaVaultTab
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
