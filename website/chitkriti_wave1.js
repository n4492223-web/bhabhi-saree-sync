/* ==========================================================================
   ChitKriti V2.7.0 — Wave 1 Counter & CA Core Engine (₹0/Month Infra)
   1. 1-Click CA GST & Tally Export Pack (GSTR-1/3B CSV/JSON + Tally XML + Textile HSN)
   2. Fall-Pico, Blouse Stitching & Alteration Tracker + Karigar Payouts
   3. Split-Tender Live Checkout + Enhanced Park Cart + Token Layaway
   4. Store Credit Notes (Exchange Upgrade) + Price-Hidden Gift Receipts
   5. "Ghar Dikhane" (On-Approval / Home-Trial) Memo + 1-Tap Bill Conversion
   ========================================================================== */
(function () {
  if (window.ChitKritiWave1) return;

  const STORAGE_KEY = "ck_wave1_v27_store";

  const TEXTILE_HSN_PRESETS = [
    { hsn: "5007", label: "Silk Sarees & Woven Silk Fabrics", keywords: ["silk", "banarasi", "kanjivaram", "kanchipuram", "tussar", "katan", "paithani", "patola", "chanderi", "organza"] },
    { hsn: "5208", label: "Cotton Sarees & Handloom Cotton", keywords: ["cotton", "tant", "khadi", "mulmul", "linen", "handloom", "jaipuri", "bandhani", "kota"] },
    { hsn: "5407", label: "Synthetic / Georgette / Chiffon / Crepe", keywords: ["georgette", "chiffon", "crepe", "satin", "polyester", "net", "shimmer", "jimmy", "fancy", "printed", "daily"] },
    { hsn: "6204", label: "Suits, Lehengas, Kurtis & Readymade Blouses", keywords: ["lehenga", "suit", "kurti", "blouse", "gown", "bridal", "salwar", "dupatta", "sharara"] },
    { hsn: "5810", label: "Heavy Embroidered / Zari Fabrics", keywords: ["zari", "embroider", "sequin", "velvet", "brocade", "zardozi"] }
  ];

  let store = {
    alterations: [],
    creditNotes: [],
    gharDikhane: [],
    layaways: []
  };

  let giftReceiptMode = false;
  let activeAppliedCreditNote = null;
  let cloudUnsubs = [];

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
    const d = new Date(Date.now() + (offsetDays || 0) * 86400000);
    return d.toISOString().slice(0, 10);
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
    return localStorage.getItem("ck_active_shop_id") || "bhabhi-sarees";
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY + "_" + getShopKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        store.alterations = Array.isArray(parsed.alterations) ? parsed.alterations : [];
        store.creditNotes = Array.isArray(parsed.creditNotes) ? parsed.creditNotes : [];
        store.gharDikhane = Array.isArray(parsed.gharDikhane) ? parsed.gharDikhane : [];
        store.layaways = Array.isArray(parsed.layaways) ? parsed.layaways : [];
      }
    } catch (_) {}
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY + "_" + getShopKey(), JSON.stringify(store));
    } catch (_) {}
  }

  function syncWaveDoc(col, id, doc) {
    saveStore();
    try {
      if (typeof window.syncDocToCloud === "function") {
        window.syncDocToCloud(col, id, doc);
      } else if (window.fbDb && navigator.onLine && !(window.state && window.state.practiceMode)) {
        const shopId = getShopKey();
        window.fbDb.collection("shops").doc(shopId).collection(col).doc(String(id)).set(doc, { merge: true }).catch(() => {});
      }
    } catch (_) {}
  }

  function deleteWaveDoc(col, id) {
    saveStore();
    try {
      if (typeof window.deleteDocFromCloud === "function") {
        window.deleteDocFromCloud(col, id);
      } else if (window.fbDb && navigator.onLine && !(window.state && window.state.practiceMode)) {
        const shopId = getShopKey();
        window.fbDb.collection("shops").doc(shopId).collection(col).doc(String(id)).delete().catch(() => {});
      }
    } catch (_) {}
  }

  function getShopMeta() {
    const s = (window.state && window.state.settings) || {};
    return {
      shopName: s.shopName || "Bhabhi Sarees",
      shopAddr: s.shopAddr || "Satkodi Complex 2, Ramgarh Thana Chowk",
      gstin: (s.gstin || "").trim().toUpperCase(),
      whatsapp: s.whatsapp || "",
      exchangeDays: Number(s.exchangeDays ?? 7)
    };
  }

  function openWhatsAppMsg(phone, msg) {
    const clean = String(phone || "").replace(/\D/g, "").slice(-10);
    if (clean.length < 10) {
      showToast("Valid 10-digit customer phone number required for WhatsApp.", "warn");
      return;
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.openWhatsApp === "function") {
      window.AndroidBridge.openWhatsApp(clean, msg);
    } else {
      window.open("https://wa.me/91" + clean + "?text=" + encodeURIComponent(msg), "_blank");
    }
  }

  function showToast(msg, tone) {
    let el = document.getElementById("ckWave1Toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "ckWave1Toast";
      el.style.cssText = "position:fixed;bottom:22px;right:18px;z-index:99999;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:700;color:#fff;box-shadow:0 10px 28px rgba(0,0,0,.28);transition:opacity .25s;max-width:340px;";
      document.body.appendChild(el);
    }
    el.style.background = tone === "err" ? "#dc2626" : tone === "warn" ? "#d97706" : "#059669";
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = "0"; }, 3200);
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
  }

  function injectStyles() {
    if (document.getElementById("ckWave1Styles")) return;
    const st = document.createElement("style");
    st.id = "ckWave1Styles";
    st.textContent = `
      .ckw-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(155px,1fr)); gap:10px; margin-bottom:14px; }
      .ckw-kpi { background:var(--surface-2, #f8fafc); border:1px solid var(--border, #e2e8f0); border-radius:12px; padding:12px; }
      .ckw-kpi-lbl { font-size:11px; color:var(--muted, #64748b); font-weight:700; text-transform:uppercase; letter-spacing:.03em; }
      .ckw-kpi-val { font-size:20px; font-weight:800; margin-top:4px; color:var(--text, #0f172a); }
      .ckw-pill { display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:999px; font-size:11px; font-weight:700; border:1px solid transparent; }
      .ckw-pill-green { background:rgba(16,185,129,.14); color:#047857; border-color:rgba(16,185,129,.3); }
      .ckw-pill-amber { background:rgba(245,158,11,.15); color:#b45309; border-color:rgba(245,158,11,.35); }
      .ckw-pill-red { background:rgba(239,68,68,.14); color:#b91c1c; border-color:rgba(239,68,68,.35); }
      .ckw-pill-blue { background:rgba(59,130,246,.14); color:#1d4ed8; border-color:rgba(59,130,246,.3); }
      .ckw-pill-pulse { animation:ckwPulse 1.6s infinite; }
      @keyframes ckwPulse { 0%,100%{opacity:1} 50%{opacity:.55} }
      .ckw-pos-bar { background:var(--surface-2, #f8fafc); border:1px solid var(--border, #e2e8f0); border-radius:12px; padding:10px 12px; margin:10px 0; }
      .ckw-pos-bar-top { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
      .ckw-btn-row { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
      .ckw-table { width:100%; border-collapse:collapse; font-size:12.5px; }
      .ckw-table th, .ckw-table td { padding:8px 8px; border-bottom:1px solid var(--border, #e2e8f0); text-align:left; vertical-align:middle; }
      .ckw-table th { font-size:11px; text-transform:uppercase; color:var(--muted, #64748b); font-weight:700; }
      .ckw-table-wrap { overflow-x:auto; }
      .ckw-modal-overlay { position:fixed; inset:0; background:rgba(15,23,42,.58); z-index:9998; display:flex; align-items:center; justify-content:center; padding:14px; }
      .ckw-modal-box { background:var(--surface, #fff); color:var(--text, #0f172a); border-radius:16px; max-width:520px; width:100%; max-height:88vh; overflow-y:auto; padding:18px; box-shadow:0 20px 50px rgba(0,0,0,.3); border:1px solid var(--border, #e2e8f0); }
      .ckw-gift-banner { background:linear-gradient(135deg,#7c2d12,#be185d); color:#fff; border-radius:8px; padding:6px 10px; font-size:11px; font-weight:700; text-align:center; margin-bottom:8px; letter-spacing:.04em; }
    `;
    document.head.appendChild(st);
  }

  /* ========================================================================
     FEATURE #1: 1-CLICK CA GST & TALLY EXPORT PACK
     ======================================================================== */
  function detectTextileHsn(desc) {
    const low = String(desc || "").toLowerCase();
    for (const p of TEXTILE_HSN_PRESETS) {
      if (p.keywords.some(k => low.includes(k))) return p.hsn;
    }
    return "5407"; // Default textile saree HSN
  }

  function computeGstForBill(bill) {
    const items = (bill.items && bill.items.length)
      ? bill.items
      : [{ code: bill.code || "", desc: bill.desc || "Saree", qty: 1, mrp: Number(bill.total || bill.mrp || 0) }];
    const grossMrp = items.reduce((s, i) => s + Number(i.mrp || 0) * Number(i.qty || 1), 0) || 1;
    const netTotal = Number(bill.total || 0);
    const ratio = netTotal / grossMrp;

    const lines = items.map(it => {
      const qty = Math.max(1, Number(it.qty || 1));
      const unitNet = Number(it.mrp || 0) * ratio;
      const lineTotal = unitNet * qty;
      const ratePct = unitNet > 1000 ? 12 : 5;
      const taxable = lineTotal / (1 + ratePct / 100);
      const gstAmt = lineTotal - taxable;
      return {
        hsn: it.hsn || detectTextileHsn(it.desc),
        desc: it.desc || "Garment",
        qty,
        ratePct,
        taxable: +taxable.toFixed(2),
        cgst: +(gstAmt / 2).toFixed(2),
        sgst: +(gstAmt / 2).toFixed(2),
        total: +lineTotal.toFixed(2)
      };
    });
    return lines;
  }

  function getFilteredBills(periodKey) {
    const bills = (window.state && Array.isArray(window.state.bills)) ? window.state.bills : [];
    const now = new Date();
    const ym = now.toISOString().slice(0, 7);
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevYm = prevDate.toISOString().slice(0, 7);
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const fyStart = fyStartYear + "-04-01";

    return bills.filter(b => {
      if (b.status === "cancelled" || b.status === "rejected") return false;
      const d = String(b.date || "");
      if (periodKey === "this_month") return d.startsWith(ym);
      if (periodKey === "last_month") return d.startsWith(prevYm);
      if (periodKey === "this_fy") return d >= fyStart;
      return true;
    });
  }

  function buildGstAggregate(periodKey) {
    const bills = getFilteredBills(periodKey);
    const hsnMap = {};
    let taxable5 = 0, tax5 = 0, taxable12 = 0, tax12 = 0;
    let totalNet = 0, cashTotal = 0, digitalTotal = 0;
    const rows = [];

    bills.forEach(b => {
      totalNet += Number(b.total || 0);
      cashTotal += Number(b.cash || 0);
      digitalTotal += Number(b.upi || 0) + Number(b.card || 0);
      const lines = computeGstForBill(b);
      lines.forEach(ln => {
        if (ln.ratePct === 5) { taxable5 += ln.taxable; tax5 += ln.cgst + ln.sgst; }
        else { taxable12 += ln.taxable; tax12 += ln.cgst + ln.sgst; }
        const key = ln.hsn + "_" + ln.ratePct;
        if (!hsnMap[key]) hsnMap[key] = { hsn: ln.hsn, ratePct: ln.ratePct, qty: 0, taxable: 0, cgst: 0, sgst: 0, total: 0 };
        hsnMap[key].qty += ln.qty;
        hsnMap[key].taxable += ln.taxable;
        hsnMap[key].cgst += ln.cgst;
        hsnMap[key].sgst += ln.sgst;
        hsnMap[key].total += ln.total;
        rows.push({
          serial: b.serial || b.id,
          date: b.date || todayStr(0),
          custName: b.custName || "Walk-in",
          custPhone: b.custPhone || "",
          hsn: ln.hsn,
          desc: ln.desc,
          qty: ln.qty,
          ratePct: ln.ratePct,
          taxable: ln.taxable,
          cgst: ln.cgst,
          sgst: ln.sgst,
          total: ln.total,
          cash: Number(b.cash || 0),
          upi: Number(b.upi || 0),
          card: Number(b.card || 0),
          due: Number(b.due || 0)
        });
      });
    });

    return {
      periodKey,
      billCount: bills.length,
      totalNet: +totalNet.toFixed(2),
      totalTaxable: +(taxable5 + taxable12).toFixed(2),
      totalGst: +(tax5 + tax12).toFixed(2),
      taxable5: +taxable5.toFixed(2),
      tax5: +tax5.toFixed(2),
      taxable12: +taxable12.toFixed(2),
      tax12: +tax12.toFixed(2),
      cashTotal: +cashTotal.toFixed(2),
      digitalTotal: +digitalTotal.toFixed(2),
      hsnSummary: Object.values(hsnMap),
      rows,
      bills
    };
  }

  function exportGstr1Csv(periodKey) {
    const agg = buildGstAggregate(periodKey);
    const header = ["Invoice No", "Invoice Date", "Customer Name", "Phone", "HSN Code", "Item Description", "Qty", "GST Rate %", "Taxable Value", "CGST", "SGST", "Invoice Value"];
    const lines = [header.join(",")];
    agg.rows.forEach(r => {
      lines.push([
        `"${String(r.serial).replace(/"/g, '""')}"`,
        r.date,
        `"${String(r.custName).replace(/"/g, '""')}"`,
        r.custPhone,
        r.hsn,
        `"${String(r.desc).replace(/"/g, '""')}"`,
        r.qty,
        r.ratePct,
        r.taxable.toFixed(2),
        r.cgst.toFixed(2),
        r.sgst.toFixed(2),
        r.total.toFixed(2)
      ].join(","));
    });
    lines.push("");
    lines.push("HSN SUMMARY");
    lines.push("HSN,Rate %,Total Qty,Taxable Value,CGST,SGST,Total Value");
    agg.hsnSummary.forEach(h => {
      lines.push([h.hsn, h.ratePct, h.qty, h.taxable.toFixed(2), h.cgst.toFixed(2), h.sgst.toFixed(2), h.total.toFixed(2)].join(","));
    });
    triggerDownload(`ChitKriti_GSTR1_${periodKey}_${todayStr(0)}.csv`, lines.join("\n"), "text/csv;charset=utf-8");
    showToast(`GSTR-1 CSV downloaded (${agg.billCount} bills).`);
  }

  function exportGstr1Json(periodKey) {
    const agg = buildGstAggregate(periodKey);
    const meta = getShopMeta();
    const payload = {
      gstin: meta.gstin || "UNREGISTERED_OR_COMPOSITION",
      shopName: meta.shopName,
      period: periodKey,
      generatedAt: new Date().toISOString(),
      b2cs: [
        { rt: 5, txval: agg.taxable5, camt: +(agg.tax5 / 2).toFixed(2), samt: +(agg.tax5 / 2).toFixed(2) },
        { rt: 12, txval: agg.taxable12, camt: +(agg.tax12 / 2).toFixed(2), samt: +(agg.tax12 / 2).toFixed(2) }
      ],
      hsn: {
        data: agg.hsnSummary.map((h, i) => ({
          num: i + 1,
          hsn_sc: h.hsn,
          uqc: "PCS",
          qty: h.qty,
          txval: +h.taxable.toFixed(2),
          camt: +h.cgst.toFixed(2),
          samt: +h.sgst.toFixed(2),
          val: +h.total.toFixed(2)
        }))
      }
    };
    triggerDownload(`ChitKriti_GSTR1_${periodKey}_${todayStr(0)}.json`, JSON.stringify(payload, null, 2), "application/json");
    showToast("GSTR-1 JSON downloaded for CA portal.");
  }

  function exportGstr3bCsv(periodKey) {
    const agg = buildGstAggregate(periodKey);
    const meta = getShopMeta();
    const lines = [
      "ChitKriti GSTR-3B Monthly Outward Summary",
      `Shop Name,"${meta.shopName.replace(/"/g, '""')}"`,
      `GSTIN,${meta.gstin || "Not Set (Composition / Unregistered)"}`,
      `Period,${periodKey}`,
      "",
      "Table 3.1 Details of Outward Supplies,Taxable Value,Integrated Tax (IGST),Central Tax (CGST),State Tax (SGST),Total Invoice Value",
      `"3.1(a) Outward Taxable Supplies (5% Textile Slab)",${agg.taxable5.toFixed(2)},0.00,${(agg.tax5 / 2).toFixed(2)},${(agg.tax5 / 2).toFixed(2)},${(agg.taxable5 + agg.tax5).toFixed(2)}`,
      `"3.1(a) Outward Taxable Supplies (12% Textile Slab)",${agg.taxable12.toFixed(2)},0.00,${(agg.tax12 / 2).toFixed(2)},${(agg.tax12 / 2).toFixed(2)},${(agg.taxable12 + agg.tax12).toFixed(2)}`,
      `"TOTAL OUTWARD SUPPLIES",${agg.totalTaxable.toFixed(2)},0.00,${(agg.totalGst / 2).toFixed(2)},${(agg.totalGst / 2).toFixed(2)},${agg.totalNet.toFixed(2)}`
    ];
    triggerDownload(`ChitKriti_GSTR3B_${periodKey}_${todayStr(0)}.csv`, lines.join("\n"), "text/csv;charset=utf-8");
    showToast("GSTR-3B Summary CSV downloaded.");
  }

  function xmlEsc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function exportTallyXml(periodKey) {
    const agg = buildGstAggregate(periodKey);
    const meta = getShopMeta();
    const vouchers = agg.bills.map(b => {
      const tallyDate = String(b.date || todayStr(0)).replace(/-/g, "");
      const party = (b.custName || "Cash Sales") + (b.custPhone ? " (" + b.custPhone + ")" : "");
      const amt = Number(b.total || 0).toFixed(2);
      const lines = computeGstForBill(b);
      const taxableSum = lines.reduce((s, l) => s + l.taxable, 0).toFixed(2);
      const cgstSum = lines.reduce((s, l) => s + l.cgst, 0).toFixed(2);
      const sgstSum = lines.reduce((s, l) => s + l.sgst, 0).toFixed(2);
      return `    <TALLYMESSAGE xmlns:UDF="TallyUDF">
      <VOUCHER VCHTYPE="Sales" ACTION="Create">
        <DATE>${xmlEsc(tallyDate)}</DATE>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>${xmlEsc(b.serial || b.id)}</VOUCHERNUMBER>
        <PARTYLEDGERNAME>${xmlEsc(party)}</PARTYLEDGERNAME>
        <NARRATION>${xmlEsc((b.desc || "Showroom Sale") + " | Cash:" + (b.cash || 0) + " UPI:" + (b.upi || 0) + " Card:" + (b.card || 0))}</NARRATION>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>${xmlEsc(party)}</LEDGERNAME>
          <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
          <AMOUNT>-${amt}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Sales Account</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${taxableSum}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Output CGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${cgstSum}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
        <ALLLEDGERENTRIES.LIST>
          <LEDGERNAME>Output SGST</LEDGERNAME>
          <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
          <AMOUNT>${sgstSum}</AMOUNT>
        </ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </TALLYMESSAGE>`;
    }).join("\n");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${xmlEsc(meta.shopName)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
${vouchers}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
    triggerDownload(`ChitKriti_TallyPrime_${periodKey}_${todayStr(0)}.xml`, xml, "application/xml");
    showToast(`TallyPrime XML downloaded (${agg.billCount} vouchers).`);
  }

  function renderGstTab(host) {
    if (!host) return;
    const selEl = document.getElementById("ckwGstPeriod");
    const periodKey = selEl ? selEl.value : "this_month";
    const agg = buildGstAggregate(periodKey);
    const meta = getShopMeta();

    host.innerHTML = `
      <div class="card">
        <div class="row" style="justify-content:space-between; align-items:center; margin-bottom:12px;">
          <div>
            <h3 style="margin:0;">🧾 1-Click CA GST &amp; Tally Export Pack</h3>
            <div style="font-size:12px; color:var(--muted);">Auto-mapped Indian Textile HSN (5007 / 5208 / 5407 / 6204) • 5% (≤₹1,000) &amp; 12% (&gt;₹1,000) GST Split</div>
          </div>
          <div class="ckw-btn-row">
            <select id="ckwGstPeriod" class="input" style="width:auto; min-width:150px;" onchange="ChitKritiWave1.renderGstTab(document.getElementById('ckWave1GstRoot'))">
              <option value="this_month" ${periodKey === "this_month" ? "selected" : ""}>This Month</option>
              <option value="last_month" ${periodKey === "last_month" ? "selected" : ""}>Last Month</option>
              <option value="this_fy" ${periodKey === "this_fy" ? "selected" : ""}>Current Financial Year</option>
              <option value="all" ${periodKey === "all" ? "selected" : ""}>All Saved Bills</option>
            </select>
          </div>
        </div>

        <div class="ckw-grid">
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Bills Included</div><div class="ckw-kpi-val">${agg.billCount}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Gross Sales</div><div class="ckw-kpi-val">${fmtInr(agg.totalNet)}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">5% Textile Slab</div><div class="ckw-kpi-val">${fmtInr(agg.taxable5)}</div><div style="font-size:11px;color:var(--muted);">GST: ${fmtInr(agg.tax5)}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">12% Textile Slab</div><div class="ckw-kpi-val">${fmtInr(agg.taxable12)}</div><div style="font-size:11px;color:var(--muted);">GST: ${fmtInr(agg.tax12)}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Output CGST + SGST</div><div class="ckw-kpi-val" style="color:#059669;">${fmtInr(agg.totalGst)}</div><div style="font-size:11px;color:var(--muted);">CGST ${fmtInr(agg.totalGst / 2)} • SGST ${fmtInr(agg.totalGst / 2)}</div></div>
        </div>

        <div class="ckw-btn-row" style="margin-bottom:14px;">
          <button class="btn btn-primary" onclick="ChitKritiWave1.exportGstr1Csv('${periodKey}')">⬇ GSTR-1 CSV (B2C + HSN)</button>
          <button class="btn btn-success" onclick="ChitKritiWave1.exportGstr3bCsv('${periodKey}')">⬇ GSTR-3B Summary CSV</button>
          <button class="btn" onclick="ChitKritiWave1.exportGstr1Json('${periodKey}')">⬇ GSTR-1 Portal JSON</button>
          <button class="btn" onclick="ChitKritiWave1.exportTallyXml('${periodKey}')">⬇ TallyPrime Vouchers XML</button>
        </div>

        <div style="font-size:12px; color:var(--muted); margin-bottom:10px;">
          <strong>Shop GSTIN:</strong> ${esc(meta.gstin || "Not configured (update in Staff & Settings for regular GST invoices)")}
        </div>

        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>HSN Code</th><th>GST Slab</th><th>Qty</th><th>Taxable Value</th><th>CGST</th><th>SGST</th><th>Total</th></tr></thead>
            <tbody>
              ${agg.hsnSummary.length ? agg.hsnSummary.map(h => `
                <tr>
                  <td><strong>${esc(h.hsn)}</strong></td>
                  <td><span class="ckw-pill ${h.ratePct === 12 ? "ckw-pill-amber" : "ckw-pill-green"}">${h.ratePct}%</span></td>
                  <td>${h.qty}</td>
                  <td>${fmtInr(h.taxable)}</td>
                  <td>${fmtInr(h.cgst)}</td>
                  <td>${fmtInr(h.sgst)}</td>
                  <td><strong>${fmtInr(h.total)}</strong></td>
                </tr>
              `).join("") : `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">No bills recorded in this period yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     FEATURE #2: FALL-PICO, BLOUSE STITCHING & ALTERATION TRACKER + KARIGAR
     ======================================================================== */
  const ALT_STAGES = ["Pending", "At Karigar", "Ready", "Delivered"];

  function addAlterationSlip(data) {
    const slip = {
      id: genId("ALT"),
      date: todayStr(0),
      ts: Date.now(),
      custName: (data.custName || "").trim(),
      custPhone: String(data.custPhone || "").replace(/\D/g, "").slice(-10),
      billSerial: (data.billSerial || "").trim(),
      itemDesc: (data.itemDesc || "").trim(),
      workType: data.workType || "Fall-Pico",
      karigarName: (data.karigarName || "In-House Master").trim(),
      karigarCost: Math.max(0, Number(data.karigarCost || 0)),
      customerCharge: Math.max(0, Number(data.customerCharge || 0)),
      dueDate: data.dueDate || todayStr(2),
      status: data.status || "Pending",
      karigarPaid: Boolean(data.karigarPaid),
      notes: (data.notes || "").trim()
    };
    store.alterations.unshift(slip);
    syncWaveDoc("alterations", slip.id, slip);
    return slip;
  }

  function advanceAlterationStatus(id) {
    const s = store.alterations.find(x => x.id === id);
    if (!s) return;
    const idx = ALT_STAGES.indexOf(s.status);
    s.status = ALT_STAGES[(idx + 1) % ALT_STAGES.length];
    s.updatedAt = Date.now();
    syncWaveDoc("alterations", s.id, s);
    renderAlterationsTab(document.getElementById("ckWave1AltRoot"));
    showToast(`Alteration ${s.id} moved to "${s.status}".`);
  }

  function toggleKarigarPaid(id) {
    const s = store.alterations.find(x => x.id === id);
    if (!s) return;
    s.karigarPaid = !s.karigarPaid;
    s.updatedAt = Date.now();
    syncWaveDoc("alterations", s.id, s);
    renderAlterationsTab(document.getElementById("ckWave1AltRoot"));
  }

  function notifyAlterationReady(id) {
    const s = store.alterations.find(x => x.id === id);
    if (!s) return;
    const meta = getShopMeta();
    const msg = `Namaste ${s.custName || "Customer"} ji! Aapka *${s.workType}* (${s.itemDesc || "Saree"}${s.billSerial ? ", Bill #" + s.billSerial : ""}) bilkul ready hai. Aap *${meta.shopName}* se kabhi bhi pickup kar sakte hain. Dhanyavaad!`;
    openWhatsAppMsg(s.custPhone, msg);
  }

  function deleteAlteration(id) {
    store.alterations = store.alterations.filter(x => x.id !== id);
    deleteWaveDoc("alterations", id);
    renderAlterationsTab(document.getElementById("ckWave1AltRoot"));
  }

  function submitAlterationForm() {
    const custName = document.getElementById("ckAltName").value.trim();
    const custPhone = document.getElementById("ckAltPhone").value.trim();
    const itemDesc = document.getElementById("ckAltItem").value.trim();
    if (!custName || !itemDesc) {
      showToast("Enter Customer Name and Saree/Item description.", "warn");
      return;
    }
    addAlterationSlip({
      custName,
      custPhone,
      billSerial: document.getElementById("ckAltBill").value.trim(),
      itemDesc,
      workType: document.getElementById("ckAltWork").value,
      karigarName: document.getElementById("ckAltKarigar").value.trim() || "Master Ji",
      karigarCost: document.getElementById("ckAltKCost").value,
      customerCharge: document.getElementById("ckAltCCharge").value,
      dueDate: document.getElementById("ckAltDue").value || todayStr(2)
    });
    renderAlterationsTab(document.getElementById("ckWave1AltRoot"));
    showToast("Alteration / Fall-Pico slip saved.");
  }

  function renderAlterationsTab(host) {
    if (!host) return;
    const filterEl = document.getElementById("ckAltFilter");
    const filterVal = filterEl ? filterEl.value : "ALL";
    const list = store.alterations.filter(x => filterVal === "ALL" || x.status === filterVal);

    const activeCount = store.alterations.filter(x => x.status !== "Delivered").length;
    const readyCount = store.alterations.filter(x => x.status === "Ready").length;
    const karigarDue = store.alterations.filter(x => !x.karigarPaid).reduce((s, x) => s + Number(x.karigarCost || 0), 0);
    const netMargin = store.alterations.reduce((s, x) => s + (Number(x.customerCharge || 0) - Number(x.karigarCost || 0)), 0);

    const stageBadge = st => {
      if (st === "Ready") return "ckw-pill-green";
      if (st === "At Karigar") return "ckw-pill-blue";
      if (st === "Pending") return "ckw-pill-amber";
      return "";
    };

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h3 style="margin:0 0 10px 0;">✂️ Fall-Pico, Blouse Stitching &amp; Karigar Tracker</h3>
        <div class="ckw-grid">
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Active Slips</div><div class="ckw-kpi-val">${activeCount}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Ready for Pickup</div><div class="ckw-kpi-val" style="color:#059669;">${readyCount}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Due to Karigars</div><div class="ckw-kpi-val" style="color:#d97706;">${fmtInr(karigarDue)}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Alteration Margin</div><div class="ckw-kpi-val">${fmtInr(netMargin)}</div></div>
        </div>

        <div class="row">
          <div class="field"><label>Customer Name *</label><input id="ckAltName" class="input" placeholder="e.g. Sunita Devi" /></div>
          <div class="field"><label>Phone</label><input id="ckAltPhone" class="input" type="tel" maxlength="10" placeholder="98XXXXXXXX" /></div>
          <div class="field"><label>Bill # (optional)</label><input id="ckAltBill" class="input" placeholder="816" /></div>
          <div class="field"><label>Saree / Item *</label><input id="ckAltItem" class="input" placeholder="Red Banarasi Silk" /></div>
        </div>
        <div class="row">
          <div class="field">
            <label>Work Type</label>
            <select id="ckAltWork" class="input">
              <option>Fall-Pico</option>
              <option>Blouse Stitching</option>
              <option>Saree Polishing</option>
              <option>Lehenga Alteration</option>
              <option>Pico Only</option>
              <option>Custom Alteration</option>
            </select>
          </div>
          <div class="field"><label>Karigar / Tailor Name</label><input id="ckAltKarigar" class="input" placeholder="Raju Master" /></div>
          <div class="field"><label>Karigar Cost ₹</label><input id="ckAltKCost" class="input" type="number" value="80" /></div>
          <div class="field"><label>Customer Charge ₹</label><input id="ckAltCCharge" class="input" type="number" value="150" /></div>
          <div class="field"><label>Pickup Due Date</label><input id="ckAltDue" class="input" type="date" value="${todayStr(2)}" /></div>
        </div>
        <button class="btn btn-primary" onclick="ChitKritiWave1.submitAlterationForm()">+ Create Alteration Slip</button>
      </div>

      <div class="card">
        <div class="row" style="justify-content:space-between; align-items:center; margin-bottom:10px;">
          <h4 style="margin:0;">Active &amp; Past Slips (${list.length})</h4>
          <select id="ckAltFilter" class="input" style="width:auto;" onchange="ChitKritiWave1.renderAlterationsTab(document.getElementById('ckWave1AltRoot'))">
            <option value="ALL" ${filterVal === "ALL" ? "selected" : ""}>All Stages</option>
            ${ALT_STAGES.map(st => `<option value="${st}" ${filterVal === st ? "selected" : ""}>${st}</option>`).join("")}
          </select>
        </div>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Customer &amp; Item</th><th>Work &amp; Due</th><th>Karigar &amp; Payout</th><th>Stage</th><th>Actions</th></tr></thead>
            <tbody>
              ${list.length ? list.map(s => `
                <tr>
                  <td><strong>${esc(s.custName)}</strong> ${s.custPhone ? `<span style="color:var(--muted);font-size:11px;">(${esc(s.custPhone)})</span>` : ""}<br/><span style="font-size:12px;">${esc(s.itemDesc)} ${s.billSerial ? "• #" + esc(s.billSerial) : ""}</span></td>
                  <td><strong>${esc(s.workType)}</strong><br/><span style="font-size:11px;color:var(--muted);">Due: ${esc(s.dueDate)} • Charge: ${fmtInr(s.customerCharge)}</span></td>
                  <td>${esc(s.karigarName)} (${fmtInr(s.karigarCost)})<br/>
                    <button class="btn btn-sm" style="margin-top:3px;font-size:11px;" onclick="ChitKritiWave1.toggleKarigarPaid('${s.id}')">${s.karigarPaid ? "✅ Paid" : "⏳ Mark Paid"}</button>
                  </td>
                  <td><span class="ckw-pill ${stageBadge(s.status)}">${esc(s.status)}</span></td>
                  <td>
                    <div class="ckw-btn-row">
                      <button class="btn btn-sm btn-primary" onclick="ChitKritiWave1.advanceAlterationStatus('${s.id}')">Next Stage →</button>
                      <button class="btn btn-sm btn-success" onclick="ChitKritiWave1.notifyAlterationReady('${s.id}')">WhatsApp Ready</button>
                      <button class="btn btn-sm" onclick="ChitKritiWave1.deleteAlteration('${s.id}')">✕</button>
                    </div>
                  </td>
                </tr>
              `).join("") : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:18px;">No alteration slips yet. Create one above or fill the Alteration field during billing!</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     FEATURE #3 & #4: SPLIT-TENDER, TOKEN LAYAWAY, STORE CREDIT NOTES & GIFT RECEIPT
     ======================================================================== */
  function issueStoreCreditNote(data) {
    const code = "CN-" + Math.random().toString(36).slice(2, 8).toUpperCase();
    const note = {
      id: code,
      code,
      date: todayStr(0),
      expiryDate: data.expiryDate || todayStr(90),
      ts: Date.now(),
      custName: (data.custName || "Customer").trim(),
      custPhone: String(data.custPhone || "").replace(/\D/g, "").slice(-10),
      originBill: (data.originBill || "").trim(),
      amount: Math.max(0, Math.round(Number(data.amount || 0))),
      remaining: Math.max(0, Math.round(Number(data.amount || 0))),
      status: "Active",
      notes: (data.notes || "Issued on Exchange / Return").trim()
    };
    store.creditNotes.unshift(note);
    syncWaveDoc("credit_notes", note.id, note);
    return note;
  }

  function shareCreditNoteWhatsApp(code) {
    const cn = store.creditNotes.find(x => x.code === code);
    if (!cn) return;
    const meta = getShopMeta();
    const msg = `Namaste ${cn.custName} ji! Your *Store Credit Note* at *${meta.shopName}* is ready:\nCode: *${cn.code}*\nCredit Balance: *${fmtInr(cn.remaining)}*\nValid Until: ${cn.expiryDate}\nShow this code at our counter on your next saree purchase!`;
    openWhatsAppMsg(cn.custPhone, msg);
  }

  function applyCreditNoteInPos() {
    const inp = document.getElementById("ckPosCreditCode");
    if (!inp) return;
    const code = inp.value.trim().toUpperCase();
    const cn = store.creditNotes.find(x => x.code === code && x.status === "Active" && x.remaining > 0);
    const msgEl = document.getElementById("ckPosCreditMsg");
    if (!cn) {
      activeAppliedCreditNote = null;
      if (msgEl) { msgEl.textContent = "Invalid or already redeemed Credit Note."; msgEl.style.color = "#dc2626"; }
      return;
    }
    activeAppliedCreditNote = cn;
    const exchEl = document.getElementById("bExch");
    if (exchEl) exchEl.value = cn.remaining;
    if (typeof window.recalcStaffBill === "function") window.recalcStaffBill();
    updateSplitTenderBar();
    if (msgEl) { msgEl.textContent = `Applied ${cn.code} (-${fmtInr(cn.remaining)}) ✓`; msgEl.style.color = "#059669"; }
    showToast(`Credit Note ${cn.code} applied (-${fmtInr(cn.remaining)}).`);
  }

  function consumeAppliedCreditNote(billSerial) {
    if (!activeAppliedCreditNote) return;
    const cn = store.creditNotes.find(x => x.code === activeAppliedCreditNote.code);
    if (cn) {
      cn.remaining = 0;
      cn.status = "Redeemed";
      cn.redeemedOnBill = billSerial || "";
      cn.redeemedAt = todayStr(0);
      syncWaveDoc("credit_notes", cn.id, cn);
    }
    activeAppliedCreditNote = null;
    const inp = document.getElementById("ckPosCreditCode");
    if (inp) inp.value = "";
    const msgEl = document.getElementById("ckPosCreditMsg");
    if (msgEl) msgEl.textContent = "";
  }

  function createLayawayFromPos() {
    const items = typeof window.collectCurrentItems === "function" ? window.collectCurrentItems() : [];
    const phone = (document.getElementById("bPhone")?.value || "").trim();
    const name = (document.getElementById("bName")?.value || "").trim();
    const total = items.reduce((s, i) => s + Number(i.mrp || 0) * Number(i.qty || 1), 0);
    if (!items.length || total <= 0) {
      showToast("Add at least one item to the bill before creating a Token Layaway.", "warn");
      return;
    }
    openCustomModal("🔖 Save Token Layaway / Bridal Reservation", `
      <div style="font-size:13px; color:var(--muted); margin-bottom:10px;">Reserve <strong>${items.length} item(s)</strong> worth <strong>${fmtInr(total)}</strong> against a token deposit.</div>
      <div class="field"><label>Customer Name *</label><input id="ckLayName" class="input" value="${esc(name)}" placeholder="Bridal / Customer Name" /></div>
      <div class="field"><label>Customer Phone *</label><input id="ckLayPhone" class="input" type="tel" maxlength="10" value="${esc(phone)}" placeholder="98XXXXXXXX" /></div>
      <div class="row">
        <div class="field"><label>Token Deposit ₹ *</label><input id="ckLayToken" class="input" type="number" value="${Math.min(1000, Math.round(total * 0.25))}" /></div>
        <div class="field"><label>Deposit Mode</label>
          <select id="ckLayMode" class="input"><option>UPI</option><option>Cash</option><option>Card</option></select>
        </div>
        <div class="field"><label>Pickup Date</label><input id="ckLayPickup" class="input" type="date" value="${todayStr(7)}" /></div>
      </div>
      <div class="ckw-btn-row" style="margin-top:12px;">
        <button class="btn btn-primary" onclick="ChitKritiWave1.confirmSaveLayaway()">Confirm Token Layaway</button>
        <button class="btn" onclick="ChitKritiWave1.closeCustomModal()">Cancel</button>
      </div>
    `);
  }

  function confirmSaveLayaway() {
    const items = typeof window.collectCurrentItems === "function" ? window.collectCurrentItems() : [];
    const name = document.getElementById("ckLayName").value.trim();
    const phone = document.getElementById("ckLayPhone").value.replace(/\D/g, "").slice(-10);
    const tokenPaid = Math.max(0, Number(document.getElementById("ckLayToken").value || 0));
    const mode = document.getElementById("ckLayMode").value;
    const pickupDate = document.getElementById("ckLayPickup").value || todayStr(7);
    const total = items.reduce((s, i) => s + Number(i.mrp || 0) * Number(i.qty || 1), 0);
    if (!name || phone.length < 10 || tokenPaid <= 0) {
      showToast("Enter Name, 10-digit Phone, and Token Deposit > ₹0.", "warn");
      return;
    }
    const lay = {
      id: genId("LAY"),
      date: todayStr(0),
      ts: Date.now(),
      custName: name,
      custPhone: phone,
      items,
      total,
      tokenPaid,
      tokenMode: mode,
      balanceDue: Math.max(0, total - tokenPaid),
      pickupDate,
      status: "Reserved"
    };
    store.layaways.unshift(lay);
    syncWaveDoc("layaways", lay.id, lay);
    closeCustomModal();
    if (window.billCart) { window.billCart.length = 0; if (typeof window.renderBillCart === "function") window.renderBillCart(); }
    renderLayawaysTab(document.getElementById("ckWave1LayRoot"));
    showToast(`Layaway ${lay.id} saved (Token ${fmtInr(tokenPaid)}).`);
  }

  function convertLayawayToPos(id) {
    const lay = store.layaways.find(x => x.id === id);
    if (!lay) return;
    if (typeof window.showStaffTab === "function") {
      const sv = document.getElementById("staffView");
      const av = document.getElementById("adminView");
      if (av && !av.classList.contains("hidden") && sv) {
        av.classList.add("hidden");
        sv.classList.remove("hidden");
      }
      window.showStaffTab("bill");
    }
    if (document.getElementById("bName")) document.getElementById("bName").value = lay.custName;
    if (document.getElementById("bPhone")) document.getElementById("bPhone").value = lay.custPhone;
    if (document.getElementById("bExch")) document.getElementById("bExch").value = lay.tokenPaid;
    if (Array.isArray(window.billCart)) {
      window.billCart.length = 0;
      (lay.items || []).forEach(it => window.billCart.push({ ...it }));
      if (typeof window.renderBillCart === "function") window.renderBillCart();
    }
    lay.status = "Converted";
    lay.convertedAt = todayStr(0);
    syncWaveDoc("layaways", lay.id, lay);
    if (typeof window.recalcStaffBill === "function") window.recalcStaffBill();
    updateSplitTenderBar();
    showToast(`Layaway loaded into POS with ${fmtInr(lay.tokenPaid)} token deducted!`);
  }

  function shareLayawayWhatsApp(id) {
    const lay = store.layaways.find(x => x.id === id);
    if (!lay) return;
    const meta = getShopMeta();
    const msg = `Namaste ${lay.custName} ji! Your *Token Layaway Booking (${lay.id})* at *${meta.shopName}* is confirmed:\nItems: ${(lay.items || []).map(i => i.desc).join(", ")}\nTotal: ${fmtInr(lay.total)} | Token Paid (${lay.tokenMode}): *${fmtInr(lay.tokenPaid)}*\nBalance Due on Pickup (${lay.pickupDate}): *${fmtInr(lay.balanceDue)}*`;
    openWhatsAppMsg(lay.custPhone, msg);
  }

  function submitManualCreditNote() {
    const name = document.getElementById("ckCnName").value.trim();
    const phone = document.getElementById("ckCnPhone").value.trim();
    const amt = Number(document.getElementById("ckCnAmt").value || 0);
    if (!name || amt <= 0) {
      showToast("Enter Customer Name and Credit Amount > ₹0.", "warn");
      return;
    }
    const cn = issueStoreCreditNote({
      custName: name,
      custPhone: phone,
      originBill: document.getElementById("ckCnBill").value.trim(),
      amount: amt,
      notes: document.getElementById("ckCnNotes").value.trim() || "Store Credit Note"
    });
    renderLayawaysTab(document.getElementById("ckWave1LayRoot"));
    showToast(`Store Credit Note ${cn.code} issued for ${fmtInr(cn.amount)}.`);
  }

  function renderLayawaysTab(host) {
    if (!host) return;
    const activeLay = store.layaways.filter(x => x.status === "Reserved");
    const activeCn = store.creditNotes.filter(x => x.status === "Active" && x.remaining > 0);
    const totalTokens = activeLay.reduce((s, x) => s + Number(x.tokenPaid || 0), 0);
    const totalCnBal = activeCn.reduce((s, x) => s + Number(x.remaining || 0), 0);

    host.innerHTML = `
      <div class="ckw-grid">
        <div class="ckw-kpi"><div class="ckw-kpi-lbl">Active Layaways</div><div class="ckw-kpi-val">${activeLay.length}</div></div>
        <div class="ckw-kpi"><div class="ckw-kpi-lbl">Tokens Held</div><div class="ckw-kpi-val" style="color:#059669;">${fmtInr(totalTokens)}</div></div>
        <div class="ckw-kpi"><div class="ckw-kpi-lbl">Active Credit Notes</div><div class="ckw-kpi-val">${activeCn.length}</div></div>
        <div class="ckw-kpi"><div class="ckw-kpi-lbl">Unredeemed Credit</div><div class="ckw-kpi-val" style="color:#2563eb;">${fmtInr(totalCnBal)}</div></div>
      </div>

      <div class="card" style="margin-bottom:14px;">
        <h3 style="margin:0 0 10px 0;">🎟️ Issue Store Credit Note (Zero Cash Refund)</h3>
        <div class="row">
          <div class="field"><label>Customer Name *</label><input id="ckCnName" class="input" placeholder="Customer Name" /></div>
          <div class="field"><label>Phone</label><input id="ckCnPhone" class="input" type="tel" maxlength="10" placeholder="98XXXXXXXX" /></div>
          <div class="field"><label>Original Bill #</label><input id="ckCnBill" class="input" placeholder="e.g. 816" /></div>
          <div class="field"><label>Credit Amount ₹ *</label><input id="ckCnAmt" class="input" type="number" placeholder="1500" /></div>
          <div class="field"><label>Reason</label><input id="ckCnNotes" class="input" placeholder="Saree exchange credit" /></div>
        </div>
        <button class="btn btn-primary" onclick="ChitKritiWave1.submitManualCreditNote()">+ Issue Credit Note</button>

        <div class="ckw-table-wrap" style="margin-top:12px;">
          <table class="ckw-table">
            <thead><tr><th>Code</th><th>Customer</th><th>Balance</th><th>Valid Until</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${store.creditNotes.length ? store.creditNotes.map(cn => `
                <tr>
                  <td><strong>${esc(cn.code)}</strong></td>
                  <td>${esc(cn.custName)} ${cn.custPhone ? `(${esc(cn.custPhone)})` : ""}</td>
                  <td><strong>${fmtInr(cn.remaining)}</strong> <span style="font-size:11px;color:var(--muted);">/ ${fmtInr(cn.amount)}</span></td>
                  <td>${esc(cn.expiryDate)}</td>
                  <td><span class="ckw-pill ${cn.status === "Active" ? "ckw-pill-green" : "ckw-pill-blue"}">${esc(cn.status)}</span></td>
                  <td><button class="btn btn-sm btn-success" onclick="ChitKritiWave1.shareCreditNoteWhatsApp('${cn.code}')">WhatsApp Code</button></td>
                </tr>
              `).join("") : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:14px;">No Store Credit Notes issued yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3 style="margin:0 0 10px 0;">🔖 Token Layaways / Bridal Reservations (${store.layaways.length})</h3>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Customer</th><th>Reserved Items</th><th>Token / Balance</th><th>Pickup Date</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${store.layaways.length ? store.layaways.map(l => `
                <tr>
                  <td><strong>${esc(l.custName)}</strong><br/><span style="font-size:11px;color:var(--muted);">${esc(l.custPhone)}</span></td>
                  <td>${(l.items || []).map(i => esc(i.desc)).join(", ")}</td>
                  <td>Paid: <strong>${fmtInr(l.tokenPaid)}</strong> (${esc(l.tokenMode)})<br/><span style="color:#d97706;">Bal: ${fmtInr(l.balanceDue)}</span></td>
                  <td>${esc(l.pickupDate)}</td>
                  <td><span class="ckw-pill ${l.status === "Reserved" ? "ckw-pill-amber" : "ckw-pill-green"}">${esc(l.status)}</span></td>
                  <td>
                    <div class="ckw-btn-row">
                      ${l.status === "Reserved" ? `<button class="btn btn-sm btn-primary" onclick="ChitKritiWave1.convertLayawayToPos('${l.id}')">Complete Bill →</button>` : ""}
                      <button class="btn btn-sm btn-success" onclick="ChitKritiWave1.shareLayawayWhatsApp('${l.id}')">WhatsApp</button>
                    </div>
                  </td>
                </tr>
              `).join("") : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:14px;">No token layaways yet. Use "🔖 Token Layaway" right from the Counter POS!</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     FEATURE #6: "GHAR DIKHANE" (ON-APPROVAL / HOME-TRIAL) MEMO
     ======================================================================== */
  function isMemoOverdue(m) {
    if (m.status !== "Out for Trial") return false;
    const dueTs = new Date(m.dueDate + "T23:59:59").getTime();
    return Date.now() > dueTs || (Date.now() - Number(m.ts || 0)) > 48 * 3600 * 1000;
  }

  function openGharDikhaneFromPos() {
    const items = typeof window.collectCurrentItems === "function" ? window.collectCurrentItems() : [];
    const name = (document.getElementById("bName")?.value || "").trim();
    const phone = (document.getElementById("bPhone")?.value || "").trim();
    const area = (document.getElementById("bArea")?.value || "").trim();
    if (!items.length) {
      showToast("Add sarees to the cart first, or create a memo from the Ghar Dikhane tab.", "warn");
      return;
    }
    const memo = {
      id: genId("GD"),
      date: todayStr(0),
      dueDate: todayStr(2),
      ts: Date.now(),
      custName: name || "Regular Family",
      custPhone: phone.replace(/\D/g, "").slice(-10),
      area: area || "",
      items: items.map(it => ({ code: it.code || "", desc: it.desc || "Saree", qty: Number(it.qty || 1), mrp: Number(it.mrp || 0) })),
      status: "Out for Trial"
    };
    store.gharDikhane.unshift(memo);
    syncWaveDoc("ghar_dikhane", memo.id, memo);
    if (window.billCart) { window.billCart.length = 0; if (typeof window.renderBillCart === "function") window.renderBillCart(); }
    renderGharDikhaneTab(document.getElementById("ckWave1GdRoot"));
    showToast(`Ghar Dikhane Memo ${memo.id} saved (${memo.items.length} pcs, 48h follow-up set).`);
  }

  function submitGharDikhaneForm() {
    const custName = document.getElementById("ckGdName").value.trim();
    const custPhone = document.getElementById("ckGdPhone").value.replace(/\D/g, "").slice(-10);
    const itemsRaw = document.getElementById("ckGdItems").value.trim();
    const totalEst = Number(document.getElementById("ckGdMrp").value || 0);
    if (!custName || !itemsRaw) {
      showToast("Enter Customer Name and Saree items taken home.", "warn");
      return;
    }
    const parts = itemsRaw.split(",").map(s => s.trim()).filter(Boolean);
    const perItem = parts.length ? Math.round(totalEst / parts.length) : totalEst;
    const memo = {
      id: genId("GD"),
      date: todayStr(0),
      dueDate: document.getElementById("ckGdDue").value || todayStr(2),
      ts: Date.now(),
      custName,
      custPhone,
      area: document.getElementById("ckGdArea").value.trim(),
      items: parts.map((d, i) => ({ code: "GD-" + (i + 1), desc: d, qty: 1, mrp: perItem })),
      status: "Out for Trial"
    };
    store.gharDikhane.unshift(memo);
    syncWaveDoc("ghar_dikhane", memo.id, memo);
    renderGharDikhaneTab(document.getElementById("ckWave1GdRoot"));
    showToast(`Ghar Dikhane Memo ${memo.id} logged.`);
  }

  function openConvertGharDikhaneModal(id) {
    const m = store.gharDikhane.find(x => x.id === id);
    if (!m) return;
    openCustomModal(`🏠 Convert Kept Pieces to Final Bill (${m.custName})`, `
      <div style="font-size:12.5px; color:var(--muted); margin-bottom:10px;">Tick the sarees the family is <strong>keeping</strong>. Unticked pieces will be logged as returned.</div>
      <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;">
        ${(m.items || []).map((it, idx) => `
          <label style="display:flex; align-items:center; justify-content:space-between; padding:8px 10px; border:1px solid var(--border,#e2e8f0); border-radius:10px; cursor:pointer;">
            <span><input type="checkbox" class="ckGdKeepChk" data-idx="${idx}" checked style="margin-right:8px;" /><strong>${esc(it.desc)}</strong> ${it.code ? "(" + esc(it.code) + ")" : ""}</span>
            <strong>${fmtInr(it.mrp * (it.qty || 1))}</strong>
          </label>
        `).join("")}
      </div>
      <div class="ckw-btn-row">
        <button class="btn btn-primary" onclick="ChitKritiWave1.finalizeGharDikhaneToPos('${m.id}')">Load Kept Items into POS Bill →</button>
        <button class="btn" onclick="ChitKritiWave1.markAllReturnedGharDikhane('${m.id}')">All Returned (Close)</button>
        <button class="btn" onclick="ChitKritiWave1.closeCustomModal()">Cancel</button>
      </div>
    `);
  }

  function finalizeGharDikhaneToPos(id) {
    const m = store.gharDikhane.find(x => x.id === id);
    if (!m) return;
    const chks = Array.from(document.querySelectorAll(".ckGdKeepChk"));
    const kept = chks.filter(c => c.checked).map(c => m.items[Number(c.dataset.idx)]).filter(Boolean);
    if (!kept.length) {
      markAllReturnedGharDikhane(id);
      return;
    }
    m.status = "Billed";
    m.keptCount = kept.length;
    m.returnedCount = (m.items || []).length - kept.length;
    m.closedAt = todayStr(0);
    syncWaveDoc("ghar_dikhane", m.id, m);
    closeCustomModal();

    const av = document.getElementById("adminView");
    const sv = document.getElementById("staffView");
    if (av && !av.classList.contains("hidden") && sv) {
      av.classList.add("hidden");
      sv.classList.remove("hidden");
    }
    if (typeof window.showStaffTab === "function") window.showStaffTab("bill");
    if (document.getElementById("bName")) document.getElementById("bName").value = m.custName;
    if (document.getElementById("bPhone")) document.getElementById("bPhone").value = m.custPhone;
    if (document.getElementById("bArea")) document.getElementById("bArea").value = m.area || "";
    if (Array.isArray(window.billCart)) {
      window.billCart.length = 0;
      kept.forEach(it => window.billCart.push({ ...it }));
      if (typeof window.renderBillCart === "function") window.renderBillCart();
    }
    if (typeof window.recalcStaffBill === "function") window.recalcStaffBill();
    updateSplitTenderBar();
    showToast(`${kept.length} kept piece(s) loaded into POS bill! (${m.returnedCount} returned)`);
  }

  function markAllReturnedGharDikhane(id) {
    const m = store.gharDikhane.find(x => x.id === id);
    if (!m) return;
    m.status = "All Returned";
    m.keptCount = 0;
    m.returnedCount = (m.items || []).length;
    m.closedAt = todayStr(0);
    syncWaveDoc("ghar_dikhane", m.id, m);
    closeCustomModal();
    renderGharDikhaneTab(document.getElementById("ckWave1GdRoot"));
    showToast(`Memo ${m.id} closed (all items returned).`);
  }

  function followUpGharDikhaneWhatsApp(id) {
    const m = store.gharDikhane.find(x => x.id === id);
    if (!m) return;
    const meta = getShopMeta();
    const msg = `Namaste ${m.custName} ji! *${meta.shopName}* se polite reminder — aapne ${(m.items || []).length} piece(s) ghar par dikhane ke liye liye the (${m.date}). Ummeed hai sabko pasand aayi hongi! Final selection ya return ke liye please bata dijiye.`;
    openWhatsAppMsg(m.custPhone, msg);
  }

  function renderGharDikhaneTab(host) {
    if (!host) return;
    const outList = store.gharDikhane.filter(x => x.status === "Out for Trial");
    const overdueCount = outList.filter(isMemoOverdue).length;
    const outValue = outList.reduce((s, m) => s + (m.items || []).reduce((a, i) => a + Number(i.mrp || 0) * Number(i.qty || 1), 0), 0);

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h3 style="margin:0 0 10px 0;">🏠 "Ghar Dikhane" (On-Approval / Home-Trial) Memo</h3>
        <div class="ckw-grid">
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Out for Home Trial</div><div class="ckw-kpi-val">${outList.length}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Overdue (&gt;48h)</div><div class="ckw-kpi-val" style="color:#dc2626;">${overdueCount}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Stock Value Out</div><div class="ckw-kpi-val" style="color:#d97706;">${fmtInr(outValue)}</div></div>
        </div>
        <div class="row">
          <div class="field"><label>Customer / Family Name *</label><input id="ckGdName" class="input" placeholder="e.g. Sharma Family" /></div>
          <div class="field"><label>Phone *</label><input id="ckGdPhone" class="input" type="tel" maxlength="10" placeholder="98XXXXXXXX" /></div>
          <div class="field"><label>Area / Reference</label><input id="ckGdArea" class="input" placeholder="Main Road / Reference" /></div>
        </div>
        <div class="row">
          <div class="field" style="flex:2;"><label>Sarees Taken Home (comma-separated) *</label><input id="ckGdItems" class="input" placeholder="Red Banarasi, Green Kanjivaram, Pink Organza" /></div>
          <div class="field"><label>Total Est. MRP ₹</label><input id="ckGdMrp" class="input" type="number" placeholder="14500" /></div>
          <div class="field"><label>Return Due Date</label><input id="ckGdDue" class="input" type="date" value="${todayStr(2)}" /></div>
        </div>
        <button class="btn btn-primary" onclick="ChitKritiWave1.submitGharDikhaneForm()">+ Log Ghar Dikhane Memo</button>
      </div>

      <div class="card">
        <h4 style="margin:0 0 10px 0;">Home-Trial Register (${store.gharDikhane.length})</h4>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Family &amp; Date</th><th>Pieces Taken</th><th>Due / Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${store.gharDikhane.length ? store.gharDikhane.map(m => {
                const ov = isMemoOverdue(m);
                const val = (m.items || []).reduce((a, i) => a + Number(i.mrp || 0) * Number(i.qty || 1), 0);
                return `
                  <tr>
                    <td><strong>${esc(m.custName)}</strong> ${m.custPhone ? `(${esc(m.custPhone)})` : ""}<br/><span style="font-size:11px;color:var(--muted);">Taken: ${esc(m.date)} ${m.area ? "• " + esc(m.area) : ""}</span></td>
                    <td>${(m.items || []).map(i => esc(i.desc)).join(", ")}<br/><span style="font-size:11px;color:var(--muted);">${(m.items || []).length} pcs • Est. ${fmtInr(val)}</span></td>
                    <td>
                      ${ov ? `<span class="ckw-pill ckw-pill-red ckw-pill-pulse">⏰ Overdue (${esc(m.dueDate)})</span>`
                        : `<span class="ckw-pill ${m.status === "Out for Trial" ? "ckw-pill-amber" : "ckw-pill-green"}">${esc(m.status)} (${esc(m.dueDate)})</span>`}
                    </td>
                    <td>
                      <div class="ckw-btn-row">
                        ${m.status === "Out for Trial" ? `<button class="btn btn-sm btn-primary" onclick="ChitKritiWave1.openConvertGharDikhaneModal('${m.id}')">Convert to Bill →</button>` : ""}
                        ${m.status === "Out for Trial" ? `<button class="btn btn-sm btn-success" onclick="ChitKritiWave1.followUpGharDikhaneWhatsApp('${m.id}')">WhatsApp Reminder</button>` : ""}
                      </div>
                    </td>
                  </tr>
                `;
              }).join("") : `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:16px;">No home-trial memos logged yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     POS AUGMENTATIONS: SPLIT-TENDER BAR, CREDIT NOTE INPUT, LAYAWAY & GHAR DIKHANE
     ======================================================================== */
  function updateSplitTenderBar() {
    const bar = document.getElementById("ckWave1SplitStatus");
    if (!bar) return;
    const total = (typeof window.recalcStaffBill === "function")
      ? (function () {
          const mrp = typeof window.getBillSubtotalMrp === "function" ? window.getBillSubtotalMrp() : 0;
          const dVal = Number(document.getElementById("bDiscVal")?.value || 0);
          const dType = document.getElementById("bDiscType")?.value || "amt";
          const exch = Number(document.getElementById("bExch")?.value || 0);
          const disc = dType === "pct" ? Math.round(mrp * dVal / 100) : dVal;
          return Math.max(0, mrp - disc - exch);
        })()
      : 0;

    const cash = Number(document.getElementById("pCash")?.value || 0);
    const upi = Number(document.getElementById("pUpi")?.value || 0);
    const card = Number(document.getElementById("pCard")?.value || 0);
    const due = Number(document.getElementById("pDue")?.value || 0);
    const covered = cash + upi + card + due;
    const rem = total - covered;

    let badge = `<span class="ckw-pill ckw-pill-green">✓ Split Balanced (₹0 left)</span>`;
    if (total === 0) badge = `<span class="ckw-pill ckw-pill-blue">Add items to calculate split</span>`;
    else if (rem > 0) badge = `<span class="ckw-pill ckw-pill-amber">Remaining: ${fmtInr(rem)}</span>`;
    else if (rem < 0) badge = `<span class="ckw-pill ckw-pill-red">Overpaid by ${fmtInr(Math.abs(rem))}</span>`;

    const parkedCount = (window.state && Array.isArray(window.state.heldBills)) ? window.state.heldBills.length : 0;
    bar.innerHTML = `
      <span><strong>Split-Tender:</strong> Net ${fmtInr(total)} • Covered ${fmtInr(covered)}</span>
      <span>${badge} ${parkedCount ? `<span class="ckw-pill ckw-pill-blue">⏸ ${parkedCount} Parked</span>` : ""}</span>
    `;
  }

  function fillRemainderInto(fieldId) {
    const mrp = typeof window.getBillSubtotalMrp === "function" ? window.getBillSubtotalMrp() : 0;
    const dVal = Number(document.getElementById("bDiscVal")?.value || 0);
    const dType = document.getElementById("bDiscType")?.value || "amt";
    const exch = Number(document.getElementById("bExch")?.value || 0);
    const disc = dType === "pct" ? Math.round(mrp * dVal / 100) : dVal;
    const total = Math.max(0, mrp - disc - exch);
    const fields = ["pCash", "pUpi", "pCard", "pDue"];
    const others = fields.filter(f => f !== fieldId).reduce((s, f) => s + Number(document.getElementById(f)?.value || 0), 0);
    const rem = Math.max(0, total - others);
    const el = document.getElementById(fieldId);
    if (el) el.value = rem;
    if (fieldId === "pUpi" && typeof window.renderFatherUpiQr === "function") window.renderFatherUpiQr(false);
    if (fieldId === "pCard" && typeof window.togglePosSlipBox === "function") window.togglePosSlipBox();
    updateSplitTenderBar();
  }

  function splitHalfCashUpi() {
    const mrp = typeof window.getBillSubtotalMrp === "function" ? window.getBillSubtotalMrp() : 0;
    const dVal = Number(document.getElementById("bDiscVal")?.value || 0);
    const dType = document.getElementById("bDiscType")?.value || "amt";
    const exch = Number(document.getElementById("bExch")?.value || 0);
    const disc = dType === "pct" ? Math.round(mrp * dVal / 100) : dVal;
    const total = Math.max(0, mrp - disc - exch);
    const half = Math.floor(total / 2);
    if (document.getElementById("pCash")) document.getElementById("pCash").value = half;
    if (document.getElementById("pUpi")) document.getElementById("pUpi").value = total - half;
    if (document.getElementById("pCard")) document.getElementById("pCard").value = 0;
    if (document.getElementById("pDue")) document.getElementById("pDue").value = 0;
    if (typeof window.renderFatherUpiQr === "function") window.renderFatherUpiQr(false);
    updateSplitTenderBar();
  }

  function mountPosEnhancements() {
    const pCash = document.getElementById("pCash");
    if (!pCash || document.getElementById("ckWave1PosBar")) return;
    const payRow = pCash.closest(".row");
    if (!payRow || !payRow.parentNode) return;

    const bar = document.createElement("div");
    bar.id = "ckWave1PosBar";
    bar.className = "ckw-pos-bar";
    bar.innerHTML = `
      <div id="ckWave1SplitStatus" class="ckw-pos-bar-top"></div>
      <div class="ckw-btn-row" style="margin-bottom:8px;">
        <button type="button" class="btn btn-sm" onclick="ChitKritiWave1.fillRemainderInto('pCash')">Rem → Cash</button>
        <button type="button" class="btn btn-sm" onclick="ChitKritiWave1.fillRemainderInto('pUpi')">Rem → UPI</button>
        <button type="button" class="btn btn-sm" onclick="ChitKritiWave1.fillRemainderInto('pCard')">Rem → Card</button>
        <button type="button" class="btn btn-sm" onclick="ChitKritiWave1.fillRemainderInto('pDue')">Rem → Udhaar</button>
        <button type="button" class="btn btn-sm" onclick="ChitKritiWave1.splitHalfCashUpi()">50/50 Cash+UPI</button>
      </div>
      <div class="ckw-btn-row">
        <input id="ckPosCreditCode" class="input" style="max-width:170px; padding:6px 10px; font-size:12px;" placeholder="🎟️ Credit Note CN-..." />
        <button type="button" class="btn btn-sm btn-primary" onclick="ChitKritiWave1.applyCreditNoteInPos()">Apply Credit</button>
        <span id="ckPosCreditMsg" style="font-size:12px; font-weight:600;"></span>
      </div>
    `;
    payRow.parentNode.insertBefore(bar, payRow);

    ["pCash", "pUpi", "pCard", "pDue", "bDiscVal", "bExch"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", updateSplitTenderBar);
    });

    // Add Layaway & Ghar Dikhane quick pills next to Hold Bill
    const btnSave = document.getElementById("btnSaveBill");
    if (btnSave && btnSave.parentNode && !document.getElementById("ckBtnLayawayPos")) {
      const layBtn = document.createElement("button");
      layBtn.id = "ckBtnLayawayPos";
      layBtn.type = "button";
      layBtn.className = "btn";
      layBtn.textContent = "🔖 Token Layaway";
      layBtn.onclick = createLayawayFromPos;
      btnSave.parentNode.appendChild(layBtn);

      const gdBtn = document.createElement("button");
      gdBtn.id = "ckBtnGharDikhanePos";
      gdBtn.type = "button";
      gdBtn.className = "btn";
      gdBtn.textContent = "🏠 Ghar Dikhane";
      gdBtn.onclick = openGharDikhaneFromPos;
      btnSave.parentNode.appendChild(gdBtn);
    }

    updateSplitTenderBar();
  }

  /* ========================================================================
     PRICE-HIDDEN GIFT RECEIPT & EXCHANGE -> STORE CREDIT NOTE HOOKS
     ======================================================================== */
  function renderGiftReceiptIntoModal(bill) {
    const meta = getShopMeta();
    const items = (bill.items && bill.items.length) ? bill.items : [{ code: bill.code, desc: bill.desc, qty: 1, mrp: bill.mrp }];
    const qrPayload = `BSBILL|${bill.id}|${bill.serial}|${bill.custPhone}|GIFT|${bill.date}`;
    const body = document.getElementById("billReceiptBody");
    if (!body) return;
    body.innerHTML = `
      <div class="ckw-gift-banner">🎁 GIFT RECEIPT — PRICES HIDDEN (SHAGUN / WEDDING GIFT)</div>
      <div style="text-align:center; border-bottom:1px dashed #94a3b8; padding-bottom:8px; margin-bottom:8px;">
        <div style="font-size:18px; font-weight:800;">${esc(meta.shopName)}</div>
        <div style="font-size:12px;">${esc(meta.shopAddr)}</div>
        <div style="font-weight:700; margin-top:4px;">GIFT EXCHANGE SLIP #${esc(bill.serial)}</div>
      </div>
      <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:8px;">
        <div><strong>Recipient / Buyer:</strong> ${esc(bill.custName)}</div>
        <div><strong>Date:</strong> ${esc(bill.date)}</div>
      </div>
      <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:8px;">
        <thead><tr style="border-bottom:1px solid #cbd5e1; text-align:left;"><th>Item</th><th style="text-align:right;">Qty</th></tr></thead>
        <tbody>
          ${items.map(i => `<tr><td style="padding:4px 0;">${i.code ? esc(i.code) + " - " : ""}${esc(i.desc)}</td><td style="text-align:right;">${i.qty}</td></tr>`).join("")}
        </tbody>
      </table>
      <div style="text-align:center; font-size:12px; font-weight:700; color:#be185d; margin:8px 0;">Warmest Wishes from ${esc(meta.shopName)} ✨</div>
      <div style="text-align:center; margin-top:10px; padding-top:8px; border-top:1px dashed #94a3b8;">
        <canvas id="receiptQrCanvas" style="max-width:130px;"></canvas>
        <div style="font-size:10px; color:#475569;">Scan QR at counter for Exchange or Store Credit (${meta.exchangeDays}-day window with original tag, un-altered)</div>
      </div>
    `;
    if (typeof window.drawQrToCanvas === "function") {
      setTimeout(() => window.drawQrToCanvas("receiptQrCanvas", qrPayload, 130), 25);
    }
  }

  function toggleGiftReceiptMode() {
    if (!window.activeReceiptBill) return;
    giftReceiptMode = !giftReceiptMode;
    const btn = document.getElementById("ckBtnGiftToggle");
    if (btn) {
      btn.textContent = giftReceiptMode ? "🧾 Show Normal Bill (With Prices)" : "🎁 Gift Bill (Hide Prices)";
      btn.classList.toggle("btn-primary", giftReceiptMode);
    }
    if (giftReceiptMode) {
      renderGiftReceiptIntoModal(window.activeReceiptBill);
    } else if (typeof window.openComputerizedBillModal === "function") {
      window.openComputerizedBillModal(window.activeReceiptBill, true);
    }
  }

  function mountReceiptAndExchangeHooks() {
    // 1. Add Gift Receipt toggle button inside #billReceiptModal
    const modal = document.getElementById("billReceiptModal");
    if (modal && !document.getElementById("ckBtnGiftToggle")) {
      const btnRow = modal.querySelector(".row");
      if (btnRow) {
        const gBtn = document.createElement("button");
        gBtn.id = "ckBtnGiftToggle";
        gBtn.type = "button";
        gBtn.className = "btn";
        gBtn.textContent = "🎁 Gift Bill (Hide Prices)";
        gBtn.onclick = toggleGiftReceiptMode;
        btnRow.appendChild(gBtn);
      }
    }

    // 2. Wrap openComputerizedBillModal to reset Gift Mode on new bill open
    if (typeof window.openComputerizedBillModal === "function" && !window.openComputerizedBillModal.__ckWave1Hooked) {
      const origOpen = window.openComputerizedBillModal;
      window.openComputerizedBillModal = function (bill, keepGiftState) {
        if (!keepGiftState) {
          giftReceiptMode = false;
          const btn = document.getElementById("ckBtnGiftToggle");
          if (btn) {
            btn.textContent = "🎁 Gift Bill (Hide Prices)";
            btn.classList.remove("btn-primary");
          }
        }
        return origOpen.call(this, bill);
      };
      window.openComputerizedBillModal.__ckWave1Hooked = true;
    }

    // 3. Wrap shareBillWhatsApp to hide prices when Gift Mode is active
    if (typeof window.shareBillWhatsApp === "function" && !window.shareBillWhatsApp.__ckWave1Hooked) {
      const origWa = window.shareBillWhatsApp;
      window.shareBillWhatsApp = function () {
        if (giftReceiptMode && window.activeReceiptBill) {
          const b = window.activeReceiptBill;
          const meta = getShopMeta();
          const itemsText = (b.items && b.items.length)
            ? b.items.map((i, idx) => `${idx + 1}. ${i.desc} x${i.qty}`).join("\n")
            : `${b.desc}`;
          const msg = `🎁 *Gift Exchange Slip #${b.serial}* (${b.date})\nBest Wishes from *${meta.shopName}*!\n${itemsText}\n(Prices hidden for gifting. Exchange or Store Credit within ${meta.exchangeDays} days with original tag & un-altered.)`;
          openWhatsAppMsg(b.custPhone, msg);
          return;
        }
        return origWa.apply(this, arguments);
      };
      window.shareBillWhatsApp.__ckWave1Hooked = true;
    }

    // 4. Wrap saveStaffBill to:
    //    (a) auto-create Alteration slip when #bAlt is filled,
    //    (b) redeem applied Credit Note,
    //    (c) persist enhanced multi-item parked cart on hold=true
    if (typeof window.saveStaffBill === "function" && !window.saveStaffBill.__ckWave1Hooked) {
      const origSave = window.saveStaffBill;
      window.saveStaffBill = function (hold) {
        const altNote = (document.getElementById("bAlt")?.value || "").trim();
        const phone = (document.getElementById("bPhone")?.value || "").trim();
        const name = (document.getElementById("bName")?.value || "").trim();
        const serialBefore = (document.getElementById("bSerial")?.value || "").trim();
        const itemsSnap = typeof window.collectCurrentItems === "function" ? window.collectCurrentItems() : [];
        const prevBillCount = (window.state && Array.isArray(window.state.bills)) ? window.state.bills.length : 0;

        const res = origSave.call(this, hold);

        if (!hold && window.state && Array.isArray(window.state.bills) && window.state.bills.length > prevBillCount) {
          const latest = window.state.bills[0];
          consumeAppliedCreditNote(latest?.serial || serialBefore);
          if (altNote) {
            addAlterationSlip({
              custName: name || latest?.custName || "Customer",
              custPhone: phone || latest?.custPhone || "",
              billSerial: latest?.serial || serialBefore,
              itemDesc: itemsSnap.map(i => i.desc).join(", ") || latest?.desc || "Saree",
              workType: altNote.toLowerCase().includes("blouse") ? "Blouse Stitching" : "Fall-Pico",
              karigarName: "In-House Master",
              karigarCost: 0,
              customerCharge: 0,
              dueDate: todayStr(2),
              notes: altNote
            });
          }
        }
        updateSplitTenderBar();
        return res;
      };
      window.saveStaffBill.__ckWave1Hooked = true;
    }

    // 5. Enhance resumeHeld to restore full multi-item billCart
    if (typeof window.resumeHeld === "function" && !window.resumeHeld.__ckWave1Hooked) {
      const origResume = window.resumeHeld;
      window.resumeHeld = function (idx) {
        const h = (window.state && window.state.heldBills) ? window.state.heldBills[idx] : null;
        const res = origResume.call(this, idx);
        if (h && Array.isArray(h.items) && h.items.length && Array.isArray(window.billCart)) {
          window.billCart.length = 0;
          h.items.forEach(it => window.billCart.push({ ...it }));
          if (typeof window.renderBillCart === "function") window.renderBillCart();
          if (typeof window.recalcStaffBill === "function") window.recalcStaffBill();
        }
        updateSplitTenderBar();
        return res;
      };
      window.resumeHeld.__ckWave1Hooked = true;
    }

    // 6. Add "Issue Store Credit Note" button inside Exchange modal
    const exchModal = document.getElementById("exchangeScanModal");
    if (exchModal && !document.getElementById("ckBtnExchToCreditNote")) {
      const box = exchModal.querySelector(".modal");
      if (box) {
        const wrap = document.createElement("div");
        wrap.style.cssText = "margin-top:10px; padding-top:10px; border-top:1px dashed var(--border,#cbd5e1); display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;";
        wrap.innerHTML = `
          <span style="font-size:12px; color:var(--muted);">Customer not buying today? Keep cash in showroom:</span>
          <button id="ckBtnExchToCreditNote" type="button" class="btn btn-sm btn-primary" onclick="ChitKritiWave1.issueCreditFromExchangeModal()">🎟️ Issue Store Credit Note</button>
        `;
        box.appendChild(wrap);
      }
    }
  }

  function issueCreditFromExchangeModal() {
    const q = (document.getElementById("exchLookupInput")?.value || "").trim();
    const bills = (window.state && Array.isArray(window.state.bills)) ? window.state.bills : [];
    const matched = bills.find(b => String(b.serial) === q || String(b.id) === q || (q.includes("|") && q.includes(String(b.id))));
    const cn = issueStoreCreditNote({
      custName: matched ? matched.custName : "Exchange Customer",
      custPhone: matched ? matched.custPhone : "",
      originBill: matched ? matched.serial : q,
      amount: matched ? matched.total : 1000,
      notes: "Issued via Exchange Lookup"
    });
    if (typeof window.closeModal === "function") window.closeModal("exchangeScanModal");
    showToast(`Store Credit Note ${cn.code} issued for ${fmtInr(cn.amount)}!`);
    if (cn.custPhone) shareCreditNoteWhatsApp(cn.code);
  }

  /* ========================================================================
     GENERIC IN-PAGE MODAL HELPER (ZERO alert/prompt)
     ======================================================================== */
  function openCustomModal(title, bodyHtml) {
    closeCustomModal();
    const ov = document.createElement("div");
    ov.id = "ckWave1CustomModal";
    ov.className = "ckw-modal-overlay";
    ov.innerHTML = `
      <div class="ckw-modal-box">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h3 style="margin:0; font-size:16px;">${title}</h3>
          <button type="button" class="btn btn-sm" onclick="ChitKritiWave1.closeCustomModal()">✕</button>
        </div>
        ${bodyHtml}
      </div>
    `;
    document.body.appendChild(ov);
  }

  function closeCustomModal() {
    const el = document.getElementById("ckWave1CustomModal");
    if (el) el.remove();
  }

  /* ========================================================================
     INIT & PUBLIC API
     ======================================================================== */
  function init() {
    injectStyles();
    loadStore();
    mountPosEnhancements();
    mountReceiptAndExchangeHooks();
  }

  window.ChitKritiWave1 = {
    init,
    getStore: () => store,
    // Feature #1: CA GST & Tally
    detectTextileHsn,
    computeGstForBill,
    buildGstAggregate,
    renderGstTab,
    exportGstr1Csv,
    exportGstr1Json,
    exportGstr3bCsv,
    exportTallyXml,
    // Feature #2: Alterations & Karigar
    addAlterationSlip,
    submitAlterationForm,
    advanceAlterationStatus,
    toggleKarigarPaid,
    notifyAlterationReady,
    deleteAlteration,
    renderAlterationsTab,
    // Feature #3 & #4: Split-Tender, Layaway, Credit Notes, Gift Receipt
    updateSplitTenderBar,
    fillRemainderInto,
    splitHalfCashUpi,
    issueStoreCreditNote,
    shareCreditNoteWhatsApp,
    applyCreditNoteInPos,
    submitManualCreditNote,
    createLayawayFromPos,
    confirmSaveLayaway,
    convertLayawayToPos,
    shareLayawayWhatsApp,
    renderLayawaysTab,
    toggleGiftReceiptMode,
    issueCreditFromExchangeModal,
    // Feature #6: Ghar Dikhane
    openGharDikhaneFromPos,
    submitGharDikhaneForm,
    openConvertGharDikhaneModal,
    finalizeGharDikhaneToPos,
    markAllReturnedGharDikhane,
    followUpGharDikhaneWhatsApp,
    renderGharDikhaneTab,
    // Modal
    openCustomModal,
    closeCustomModal
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
