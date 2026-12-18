/* ==========================================================================
   ChitKriti V2.8.0 — Wave 2 Scale & Profit Engine (₹0/Month Infra · Zero-Barcode)
   5. U-Loop Short-Code Tag Studio (15/page A4 B&W + Thermal) + Owner Secret Cost Cipher + Fast Short-Code POS Lookup (ZERO Barcodes)
   7. Dead-Stock ("Dusty Saree" >60/90/180d) & Low-Stock Alerts + Category Margin Analytics
   8. Salesman & Karigar Commission Tracker + Staff Leaderboard + Assisted-By Picker
   9. Garment Variant Matrix (Fabric × Work × Color/Size) + Bulk CSV + Lot Landed Costing
   10. Phone-Number VIP Tiers / Loyalty Points + Zero-API WhatsApp Win-Back Queue
   ========================================================================== */
(function () {
  if (window.ChitKritiWave2) return;

  const STORAGE_KEY = "ck_wave2_v28_store";

  let store = {
    cipherWord: "CHITKRLAPN", // 10 unique letters for digits 0..9
    lowStockThreshold: 3,
    commissionBasePct: 2,
    commissionBonusPct: 1,
    commissionTarget: 100000,
    pointsPer100: 1,
    variants: [],
    vipMeta: {},      // phone -> { birthday, anniversary, redeemedPts, lastCampaignDate }
    tagQueue: [],     // { sku, desc, fabric, mrp, cost, copies }
    stockMovements: [] // { id, date, ts, type:'IN'|'OUT', sku, desc, qty, reason, ref }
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
        if (p.cipherWord && p.cipherWord.length === 10) store.cipherWord = p.cipherWord.toUpperCase();
        if (Number.isFinite(Number(p.lowStockThreshold))) store.lowStockThreshold = Math.max(1, Number(p.lowStockThreshold));
        if (Number.isFinite(Number(p.commissionBasePct))) store.commissionBasePct = Math.max(0, Number(p.commissionBasePct));
        if (Number.isFinite(Number(p.commissionBonusPct))) store.commissionBonusPct = Math.max(0, Number(p.commissionBonusPct));
        if (Number.isFinite(Number(p.commissionTarget))) store.commissionTarget = Math.max(0, Number(p.commissionTarget));
        if (Number.isFinite(Number(p.pointsPer100))) store.pointsPer100 = Math.max(0, Number(p.pointsPer100));
        store.variants = Array.isArray(p.variants) ? p.variants : [];
        store.vipMeta = (p.vipMeta && typeof p.vipMeta === "object") ? p.vipMeta : {};
        store.tagQueue = Array.isArray(p.tagQueue) ? p.tagQueue : [];
        store.stockMovements = Array.isArray(p.stockMovements) ? p.stockMovements : [];
      }
    } catch (_) {}
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY + "_" + getShopKey(), JSON.stringify(store));
    } catch (_) {}
  }

  function syncWave2Doc(col, id, doc) {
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

  function getShopName() {
    return (window.state && window.state.settings && window.state.settings.shopName) || "Bhabhi Sarees";
  }

  function showToast(msg, tone) {
    let el = document.getElementById("ckWave2Toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "ckWave2Toast";
      el.style.cssText = "position:fixed;bottom:22px;right:18px;z-index:99999;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:700;color:#fff;box-shadow:0 10px 28px rgba(0,0,0,.28);transition:opacity .25s;max-width:350px;";
      document.body.appendChild(el);
    }
    el.style.background = tone === "err" ? "#dc2626" : tone === "warn" ? "#d97706" : "#059669";
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = "0"; }, 3200);
  }

  function openWhatsAppMsg(phone, msg) {
    const clean = String(phone || "").replace(/\D/g, "").slice(-10);
    if (clean.length < 10) {
      showToast("Valid 10-digit customer phone required.", "warn");
      return;
    }
    if (window.AndroidBridge && typeof window.AndroidBridge.openWhatsApp === "function") {
      window.AndroidBridge.openWhatsApp(clean, msg);
    } else {
      window.open("https://wa.me/91" + clean + "?text=" + encodeURIComponent(msg), "_blank");
    }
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

  function injectStyles() {
    if (document.getElementById("ckWave2Styles")) return;
    const st = document.createElement("style");
    st.id = "ckWave2Styles";
    st.textContent = `
      .ck2-bar-bg { height:8px; border-radius:999px; background:var(--border,#e2e8f0); overflow:hidden; margin-top:4px; }
      .ck2-bar-fill { height:100%; border-radius:999px; background:linear-gradient(90deg,#059669,#10b981); }
      .ck2-tag-preview-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(180px,1fr)); gap:10px; margin-top:12px; }
      .ck2-tag-card { background:#fff; color:#0f172a; border:1.5px solid #1e293b; border-radius:8px; overflow:hidden; text-align:center; font-family:system-ui,sans-serif; }
      .ck2-uloop-band { background:#f1f5f9; border-bottom:1px dashed #64748b; font-size:9px; font-weight:700; color:#475569; padding:5px 4px; letter-spacing:.08em; text-transform:uppercase; }
      .ck2-tag-body { padding:9px 8px; }
      .ck2-tag-shop { font-size:10px; font-weight:800; letter-spacing:.06em; text-transform:uppercase; color:#7c2d12; }
      .ck2-tag-code { display:inline-block; background:#0f172a; color:#fff; font-size:13px; font-weight:900; padding:2px 10px; border-radius:4px; margin:4px 0; letter-spacing:.08em; }
      .ck2-tag-mrp { font-size:18px; font-weight:900; margin:2px 0; }
      .ck2-tag-cipher { font-size:10px; font-weight:700; color:#475569; letter-spacing:.14em; }
      .ck2-vip-plat { background:linear-gradient(135deg,#6d28d9,#9333ea); color:#fff; }
      .ck2-vip-gold { background:linear-gradient(135deg,#b45309,#f59e0b); color:#fff; }
      .ck2-vip-silv { background:linear-gradient(135deg,#475569,#94a3b8); color:#fff; }
      .ck2-vip-reg { background:rgba(100,116,139,.15); color:#334155; }
    `;
    document.head.appendChild(st);
  }

  /* ========================================================================
     FEATURE #5: ZERO-BARCODE U-LOOP SHORT-CODE TAG STUDIO + SECRET COST CIPHER
     ======================================================================== */
  function encodeCostCipher(costAmount, customWord) {
    const word = String(customWord || store.cipherWord || "CHITKRLAPN").toUpperCase().replace(/[^A-Z]/g, "");
    const key = word.length === 10 ? word : "CHITKRLAPN";
    const digits = String(Math.max(0, Math.round(Number(costAmount || 0))));
    return digits.split("").map(d => key[Number(d)] || "X").join("");
  }

  function decodeCostCipher(cipherStr, customWord) {
    const word = String(customWord || store.cipherWord || "CHITKRLAPN").toUpperCase().replace(/[^A-Z]/g, "");
    const key = word.length === 10 ? word : "CHITKRLAPN";
    const clean = String(cipherStr || "").toUpperCase().trim();
    let out = "";
    for (const ch of clean) {
      const idx = key.indexOf(ch);
      if (idx < 0) return null;
      out += String(idx);
    }
    return out ? Number(out) : 0;
  }

  function updateCipherWord() {
    const inp = document.getElementById("ck2CipherInput");
    if (!inp) return;
    const val = inp.value.toUpperCase().replace(/[^A-Z]/g, "");
    const unique = new Set(val.split(""));
    if (val.length !== 10 || unique.size !== 10) {
      showToast("Cipher word must be exactly 10 UNIQUE letters (e.g. CHITKRLAPN).", "warn");
      return;
    }
    store.cipherWord = val;
    saveStore();
    renderTagStudioTab(document.getElementById("ckWave2TagsRoot"));
    showToast(`Owner Secret Cost Cipher updated to ${val}.`);
  }

  function addTagToQueue() {
    const sku = (document.getElementById("ck2TagSku")?.value || "").trim().toUpperCase() || ("SR-" + Math.floor(100 + Math.random() * 900));
    const desc = (document.getElementById("ck2TagDesc")?.value || "").trim();
    const fabric = (document.getElementById("ck2TagFabric")?.value || "").trim();
    const mrp = Math.max(0, Number(document.getElementById("ck2TagMrp")?.value || 0));
    const cost = Math.max(0, Number(document.getElementById("ck2TagCost")?.value || 0));
    const copies = Math.max(1, Math.min(60, Number(document.getElementById("ck2TagCopies")?.value || 1)));
    if (!desc || mrp <= 0) {
      showToast("Enter Item Name and MRP > ₹0.", "warn");
      return;
    }
    store.tagQueue.unshift({ id: genId("TAG"), sku, desc, fabric, mrp, cost, copies });
    saveStore();
    renderTagStudioTab(document.getElementById("ckWave2TagsRoot"));
    showToast(`Added ${copies} zero-barcode U-Loop tag(s) for ${sku}.`);
  }

  function removeTagFromQueue(id) {
    store.tagQueue = store.tagQueue.filter(t => t.id !== id);
    saveStore();
    renderTagStudioTab(document.getElementById("ckWave2TagsRoot"));
  }

  function clearTagQueue() {
    store.tagQueue = [];
    saveStore();
    renderTagStudioTab(document.getElementById("ckWave2TagsRoot"));
  }

  function printTagSheet(format) {
    if (!store.tagQueue.length) {
      showToast("Add at least one Short-Code tag to the print queue first.", "warn");
      return;
    }
    const shop = getShopName();
    const expanded = [];
    store.tagQueue.forEach(t => {
      for (let i = 0; i < (t.copies || 1); i++) expanded.push(t);
    });
    const isThermal = format === "thermal";
    const cardsHtml = expanded.map(t => {
      const cipher = t.cost > 0 ? encodeCostCipher(t.cost) : "";
      return `
        <div class="tag-cell">
          <div class="uloop-band">━━ 12mm STAPLE / U-LOOP FOLD ━━</div>
          <div class="t-inner">
            <div class="t-shop">${esc(shop)}</div>
            <div class="t-code">${esc(t.sku)}</div>
            <div class="t-desc">${esc(t.desc)}</div>
            ${t.fabric ? `<div class="t-meta">${esc(t.fabric)}</div>` : ""}
            <div class="t-mrp">MRP ₹${Number(t.mrp).toLocaleString("en-IN")}</div>
            ${cipher ? `<div class="t-cipher">REF: ${esc(cipher)}</div>` : ""}
          </div>
        </div>
      `;
    }).join("");

    const win = window.open("", "_blank", "width=860,height=720");
    if (!win) {
      showToast("Popup blocked — allow popups to print U-Loop tag sheet.", "warn");
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><title>ChitKriti Zero-Barcode U-Loop Tags (${isThermal ? "Thermal 58mm" : "A4 15/page B&W"})</title>
      <style>
        body{margin:8px;font-family:Arial,sans-serif;color:#000;}
        .sheet{display:grid;grid-template-columns:${isThermal ? "1fr" : "repeat(3,1fr)"};gap:${isThermal ? "8px" : "8px"};max-width:${isThermal ? "58mm" : "195mm"};margin:auto;}
        .tag-cell{border:1.5px solid #000;border-radius:4px;text-align:center;page-break-inside:avoid;overflow:hidden;}
        .uloop-band{height:12mm;display:flex;align-items:center;justify-content:center;border-bottom:1px dashed #000;font-size:8px;font-weight:700;letter-spacing:.06em;}
        .t-inner{padding:6px 5px;}
        .t-shop{font-size:9.5px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;}
        .t-code{display:inline-block;border:1.5px solid #000;padding:1px 8px;font-size:13px;font-weight:900;margin:4px 0;letter-spacing:.08em;}
        .t-desc{font-size:10.5px;font-weight:700;margin:2px 0;}
        .t-meta{font-size:9px;margin-bottom:3px;}
        .t-mrp{font-size:16px;font-weight:900;margin-top:3px;}
        .t-cipher{font-size:9px;letter-spacing:.16em;margin-top:3px;font-weight:700;}
        @media print { .no-print{display:none;} body{margin:2mm;} }
      </style>
    </head><body>
      <div class="no-print" style="text-align:center;margin-bottom:12px;">
        <button onclick="window.print()" style="padding:8px 18px;font-weight:700;cursor:pointer;">🖨️ Print Zero-Barcode U-Loop Sheet (${expanded.length} Tags)</button>
      </div>
      <div class="sheet">${cardsHtml}</div>
    </body></html>`);
    win.document.close();
  }

  function lookupShortCode(rawCode) {
    const code = String(rawCode || "").trim();
    if (!code) return null;
    const low = code.toLowerCase();
    const vMatch = store.variants.find(v => String(v.sku || "").toLowerCase() === low);
    if (vMatch) return { code: vMatch.sku, desc: `${vMatch.fabric} ${vMatch.work} (${vMatch.color})`.trim(), qty: 1, mrp: Number(vMatch.mrp || 0) };
    const lots = (window.state && Array.isArray(window.state.stockLots)) ? window.state.stockLots : [];
    const lMatch = lots.find(l => String(l.code || l.shortCode || "").toLowerCase() === low);
    if (lMatch) return { code: lMatch.code || lMatch.shortCode, desc: lMatch.desc || lMatch.name || "Saree", qty: 1, mrp: Number(lMatch.mrp || lMatch.sellPrice || 0) };
    const tMatch = store.tagQueue.find(t => String(t.sku || "").toLowerCase() === low);
    if (tMatch) return { code: tMatch.sku, desc: tMatch.desc, qty: 1, mrp: Number(tMatch.mrp || 0) };
    return null;
  }

  function quickFillShortCodeInPos() {
    const codeEl = document.getElementById("bCode");
    const raw = (codeEl?.value || "").trim();
    const item = lookupShortCode(raw);
    if (!item || item.mrp <= 0) {
      showToast(`Short Code "${raw || "(blank)"}" not found in Stock Lots or Variant Matrix.`, "warn");
      return false;
    }
    if (document.getElementById("bDesc")) document.getElementById("bDesc").value = item.desc;
    if (document.getElementById("bMrp")) document.getElementById("bMrp").value = item.mrp;
    if (typeof window.recalcStaffBill === "function") window.recalcStaffBill();
    if (window.ChitKritiWave1 && typeof window.ChitKritiWave1.updateSplitTenderBar === "function") {
      window.ChitKritiWave1.updateSplitTenderBar();
    }
    showToast(`Auto-filled ${item.code} → ${item.desc} (${fmtInr(item.mrp)}) ✓`);
    return true;
  }

  function renderTagStudioTab(host) {
    if (!host) return;
    const sampleCipher = encodeCostCipher(1450);
    host.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h3 style="margin:0 0 8px 0;">🏷️ Zero-Barcode U-Loop Short-Code Tag Studio &amp; Secret Cost Cipher</h3>
        <div style="font-size:12.5px; color:var(--muted); margin-bottom:12px;">
          Built strictly for ChitKriti's <strong>No-Barcode Short-Code</strong> workflow: print crisp A4 B&amp;W U-Loop staple tags (15/page, 12mm fold band) with bold Short Codes and your Owner-Only 10-letter Secret Cost Cipher. Zero barcode guns needed.
        </div>
        <div class="row" style="align-items:flex-end;">
          <div class="field">
            <label>Owner 10-Letter Secret Cost Cipher (0–9)</label>
            <input id="ck2CipherInput" class="input" maxlength="10" value="${esc(store.cipherWord)}" style="text-transform:uppercase;letter-spacing:.15em;font-weight:800;" />
          </div>
          <div class="field">
            <label>Live Preview (₹1,450 Cost →)</label>
            <div class="input" style="background:var(--surface-2);font-weight:800;letter-spacing:.16em;">REF: ${esc(sampleCipher)}</div>
          </div>
          <div class="ckw-btn-row" style="padding-bottom:10px;">
            <button class="btn btn-primary" onclick="ChitKritiWave2.updateCipherWord()">Save Cipher</button>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px;">
        <h4 style="margin:0 0 10px 0;">Add Short-Code U-Loop Tags to Print Queue</h4>
        <div class="row">
          <div class="field"><label>Short Code *</label><input id="ck2TagSku" class="input" placeholder="SR-205" /></div>
          <div class="field"><label>Item Name *</label><input id="ck2TagDesc" class="input" placeholder="Red Banarasi Silk" /></div>
          <div class="field"><label>Fabric / Cut</label><input id="ck2TagFabric" class="input" placeholder="Pure Silk • 6.3m" /></div>
        </div>
        <div class="row">
          <div class="field"><label>Charm MRP ₹ *</label><input id="ck2TagMrp" class="input" type="number" placeholder="2995" /></div>
          <div class="field"><label>Secret Wholesale Cost ₹</label><input id="ck2TagCost" class="input" type="number" placeholder="1450" /></div>
          <div class="field"><label>Copies</label><input id="ck2TagCopies" class="input" type="number" value="3" min="1" max="60" /></div>
        </div>
        <div class="ckw-btn-row">
          <button class="btn btn-primary" onclick="ChitKritiWave2.addTagToQueue()">+ Add to U-Loop Queue</button>
          <button class="btn btn-success" onclick="ChitKritiWave2.printTagSheet('a4')">🖨️ Print A4 B&amp;W U-Loop (15/page)</button>
          <button class="btn" onclick="ChitKritiWave2.printTagSheet('thermal')">🖨️ Print Thermal 58mm</button>
          ${store.tagQueue.length ? `<button class="btn" onclick="ChitKritiWave2.clearTagQueue()">Clear Queue</button>` : ""}
        </div>

        <div class="ck2-tag-preview-grid">
          ${store.tagQueue.length ? store.tagQueue.map(t => `
            <div class="ck2-tag-card">
              <div class="ck2-uloop-band">━━ 12mm STAPLE FOLD ━━</div>
              <div class="ck2-tag-body">
                <div class="ck2-tag-shop">${esc(getShopName())}</div>
                <div class="ck2-tag-code">${esc(t.sku)}</div>
                <div style="font-size:12px;font-weight:700;">${esc(t.desc)}</div>
                ${t.fabric ? `<div style="font-size:10.5px;color:#64748b;">${esc(t.fabric)}</div>` : ""}
                <div class="ck2-tag-mrp">${fmtInr(t.mrp)}</div>
                ${t.cost > 0 ? `<div class="ck2-tag-cipher">REF: ${esc(encodeCostCipher(t.cost))}</div>` : ""}
                <div style="font-size:10.5px;margin-top:6px;display:flex;justify-content:space-between;align-items:center;">
                  <span>×${t.copies} copies</span>
                  <button class="btn btn-sm" style="padding:2px 6px;font-size:10px;" onclick="ChitKritiWave2.removeTagFromQueue('${t.id}')">✕</button>
                </div>
              </div>
            </div>
          `).join("") : `<div style="grid-column:1/-1;color:var(--muted);font-size:12.5px;padding:12px 0;">Queue is empty. Add Short-Code items above to preview &amp; print B&amp;W U-Loop tags.</div>`}
        </div>
      </div>
    `;
  }

  /* ========================================================================
     FEATURE #7: DEAD-STOCK ("DUSTY SAREE" >60/90/180d) & CATEGORY MARGINS
     ======================================================================== */
  function getUnifiedInventory() {
    const out = [];
    const lots = (window.state && Array.isArray(window.state.stockLots)) ? window.state.stockLots : [];
    lots.forEach(l => {
      out.push({
        source: "Stock Lot",
        sku: l.code || l.shortCode || l.id || "LOT",
        name: l.desc || l.name || "Saree Lot",
        category: l.category || l.fabric || detectCategory(l.desc || l.name),
        qty: Number(l.qty ?? l.pieces ?? 1),
        cost: Number(l.cost ?? l.wholesale ?? l.buyPrice ?? 0),
        mrp: Number(l.mrp ?? l.sellPrice ?? 0),
        addedDate: l.date || l.addedDate || todayStr(0)
      });
    });
    store.variants.forEach(v => {
      out.push({
        source: "Matrix",
        sku: v.sku,
        name: `${v.fabric} ${v.work} (${v.color})`.trim(),
        category: v.fabric || detectCategory(v.fabric + " " + v.work),
        qty: Number(v.qty || 0),
        cost: Number(v.landedCost || v.baseCost || 0),
        mrp: Number(v.mrp || 0),
        addedDate: v.addedDate || todayStr(0)
      });
    });
    return out;
  }

  function detectCategory(text) {
    const low = String(text || "").toLowerCase();
    if (/silk|banarasi|kanjivaram|tussar|katan|organza|paithani/.test(low)) return "Silk & Banarasi";
    if (/cotton|tant|khadi|mulmul|handloom|bandhani|kota/.test(low)) return "Cotton & Handloom";
    if (/lehenga|bridal|gown|sharara/.test(low)) return "Bridal & Lehengas";
    if (/suit|kurti|salwar|blouse/.test(low)) return "Suits & Blouses";
    if (/georgette|chiffon|crepe|satin|printed|daily|fancy/.test(low)) return "Georgette & Daily";
    return "Other Ethnic";
  }

  function computeDeadStockAndMargins() {
    const inv = getUnifiedInventory();
    const now = Date.now();
    const dusty60 = [], dusty90 = [], dusty180 = [], lowStock = [];

    inv.forEach(it => {
      if (it.qty <= store.lowStockThreshold) lowStock.push(it);
      if (it.qty <= 0) return;
      const addedTs = new Date(it.addedDate + "T00:00:00").getTime();
      const ageDays = Number.isFinite(addedTs) ? Math.floor((now - addedTs) / 86400000) : 0;
      const enriched = { ...it, ageDays, lockedCost: it.cost * it.qty, lockedMrp: it.mrp * it.qty };
      if (ageDays >= 180) dusty180.push(enriched);
      else if (ageDays >= 90) dusty90.push(enriched);
      else if (ageDays >= 60) dusty60.push(enriched);
    });

    const bills = (window.state && Array.isArray(window.state.bills)) ? window.state.bills : [];
    const catMap = {};
    bills.forEach(b => {
      if (b.status === "cancelled" || b.status === "rejected") return;
      const items = (b.items && b.items.length) ? b.items : [{ desc: b.desc, qty: 1, mrp: Number(b.total || b.mrp || 0) }];
      const gross = items.reduce((s, i) => s + Number(i.mrp || 0) * Number(i.qty || 1), 0) || 1;
      const ratio = Number(b.total || 0) / gross;
      items.forEach(it => {
        const cat = detectCategory(it.desc);
        const qty = Math.max(1, Number(it.qty || 1));
        const rev = Number(it.mrp || 0) * qty * ratio;
        const matchedInv = inv.find(x => x.sku && it.code && x.sku.toLowerCase() === String(it.code).toLowerCase());
        const estCost = matchedInv && matchedInv.cost > 0 ? matchedInv.cost * qty : rev * 0.62;
        if (!catMap[cat]) catMap[cat] = { category: cat, units: 0, revenue: 0, cogs: 0 };
        catMap[cat].units += qty;
        catMap[cat].revenue += rev;
        catMap[cat].cogs += estCost;
      });
    });

    const categories = Object.values(catMap).map(c => {
      const profit = c.revenue - c.cogs;
      const marginPct = c.revenue > 0 ? (profit / c.revenue) * 100 : 0;
      return { ...c, profit, marginPct: +marginPct.toFixed(1) };
    }).sort((a, b) => b.revenue - a.revenue);

    const allDusty = [...dusty180, ...dusty90, ...dusty60];
    const lockedWholesale = allDusty.reduce((s, x) => s + x.lockedCost, 0);

    return { dusty60, dusty90, dusty180, allDusty, lowStock, lockedWholesale, categories };
  }

  function renderProfitAnalyticsTab(host) {
    if (!host) return;
    const data = computeDeadStockAndMargins();
    host.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h3 style="margin:0 0 10px 0;">📊 Dead-Stock ("Dusty Saree") &amp; Category Margin Analytics</h3>
        <div class="ckw-grid">
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Dusty &gt;60 Days</div><div class="ckw-kpi-val" style="color:#d97706;">${data.dusty60.length} Codes</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Dusty &gt;90 Days</div><div class="ckw-kpi-val" style="color:#ea580c;">${data.dusty90.length} Codes</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Critical &gt;180 Days</div><div class="ckw-kpi-val" style="color:#dc2626;">${data.dusty180.length} Codes</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Locked Wholesale Cash</div><div class="ckw-kpi-val" style="color:#dc2626;">${fmtInr(data.lockedWholesale)}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Low-Stock Alerts (≤${store.lowStockThreshold})</div><div class="ckw-kpi-val">${data.lowStock.length}</div></div>
        </div>

        <h4 style="margin:12px 0 8px 0;">Aging ("Dusty") Inventory Report</h4>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Short Code &amp; Item</th><th>Age</th><th>Qty</th><th>Locked Wholesale ₹</th><th>Clearance MRP (-20%)</th></tr></thead>
            <tbody>
              ${data.allDusty.length ? data.allDusty.map(d => `
                <tr>
                  <td><strong>${esc(d.sku)}</strong> — ${esc(d.name)}</td>
                  <td><span class="ckw-pill ${d.ageDays >= 180 ? "ckw-pill-red" : d.ageDays >= 90 ? "ckw-pill-amber" : "ckw-pill-blue"}">${d.ageDays} days</span></td>
                  <td>${d.qty}</td>
                  <td><strong>${fmtInr(d.lockedCost)}</strong></td>
                  <td>${fmtInr(Math.round(d.mrp * 0.8))} <span style="font-size:11px;color:var(--muted);">(was ${fmtInr(d.mrp)})</span></td>
                </tr>
              `).join("") : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:14px;">Zero aging stock over 60 days! Inventory is moving cleanly.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h4 style="margin:0 0 10px 0;">Category-Wise Profit &amp; Margin Breakdown</h4>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Fabric / Category</th><th>Units Sold</th><th>Revenue</th><th>Est. Profit</th><th>Margin %</th></tr></thead>
            <tbody>
              ${data.categories.length ? data.categories.map(c => `
                <tr>
                  <td><strong>${esc(c.category)}</strong></td>
                  <td>${c.units}</td>
                  <td>${fmtInr(c.revenue)}</td>
                  <td style="color:#059669;font-weight:700;">${fmtInr(c.profit)}</td>
                  <td style="min-width:130px;">
                    <strong>${c.marginPct}%</strong>
                    <div class="ck2-bar-bg"><div class="ck2-bar-fill" style="width:${Math.min(100, Math.max(0, c.marginPct))}%;"></div></div>
                  </td>
                </tr>
              `).join("") : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:14px;">Record bills to see live category margin analytics.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     FEATURE #8: SALESMAN & KARIGAR COMMISSION TRACKER + STAFF LEADERBOARD
     ======================================================================== */
  function computeStaffLeaderboard() {
    const bills = (window.state && Array.isArray(window.state.bills)) ? window.state.bills : [];
    const map = {};
    bills.forEach(b => {
      if (b.status === "cancelled" || b.status === "rejected") return;
      const name = (b.assistedBy || b.staffName || "Counter Staff").trim();
      if (!map[name]) map[name] = { name, bills: 0, sales: 0, totalMrp: 0, totalDisc: 0 };
      map[name].bills += 1;
      map[name].sales += Number(b.total || 0);
      map[name].totalMrp += Number(b.mrp || b.total || 0);
      map[name].totalDisc += Number(b.discAmt || 0);
    });

    return Object.values(map).map(s => {
      const avgBill = s.bills ? Math.round(s.sales / s.bills) : 0;
      const avgDiscPct = s.totalMrp > 0 ? +((s.totalDisc / s.totalMrp) * 100).toFixed(1) : 0;
      const baseComm = s.sales * (store.commissionBasePct / 100);
      const bonusComm = s.sales > store.commissionTarget
        ? (s.sales - store.commissionTarget) * (store.commissionBonusPct / 100)
        : 0;
      return {
        ...s,
        avgBill,
        avgDiscPct,
        commission: Math.round(baseComm + bonusComm),
        hitTarget: s.sales >= store.commissionTarget
      };
    }).sort((a, b) => b.sales - a.sales);
  }

  function saveCommissionSettings() {
    store.commissionBasePct = Math.max(0, Number(document.getElementById("ck2CommBase")?.value || 0));
    store.commissionBonusPct = Math.max(0, Number(document.getElementById("ck2CommBonus")?.value || 0));
    store.commissionTarget = Math.max(0, Number(document.getElementById("ck2CommTarget")?.value || 0));
    saveStore();
    renderCommissionsTab(document.getElementById("ckWave2CommRoot"));
    showToast("Commission slabs updated.");
  }

  function exportCommissionsCsv() {
    const rows = computeStaffLeaderboard();
    const lines = ["Rank,Salesman,Bills,Total Sales,Avg Bill,Avg Discount %,Target Hit,Commission Payable"];
    rows.forEach((r, i) => {
      lines.push([i + 1, `"${r.name.replace(/"/g, '""')}"`, r.bills, r.sales, r.avgBill, r.avgDiscPct, r.hitTarget ? "YES" : "NO", r.commission].join(","));
    });
    triggerDownload(`ChitKriti_Staff_Commissions_${todayStr(0)}.csv`, lines.join("\n"), "text/csv;charset=utf-8");
    showToast("Commission payout CSV downloaded.");
  }

  function renderCommissionsTab(host) {
    if (!host) return;
    const rows = computeStaffLeaderboard();
    const totalComm = rows.reduce((s, r) => s + r.commission, 0);
    const alts = (window.ChitKritiWave1 && typeof window.ChitKritiWave1.getStore === "function")
      ? (window.ChitKritiWave1.getStore().alterations || [])
      : [];
    const karigarDue = alts.filter(a => !a.karigarPaid).reduce((s, a) => s + Number(a.karigarCost || 0), 0);

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h3 style="margin:0 0 10px 0;">🏆 Salesman &amp; Karigar Commission Tracker</h3>
        <div class="ckw-grid">
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Active Sales Staff</div><div class="ckw-kpi-val">${rows.length}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Total Salesman Commission</div><div class="ckw-kpi-val" style="color:#059669;">${fmtInr(totalComm)}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Unpaid Karigar Payouts</div><div class="ckw-kpi-val" style="color:#d97706;">${fmtInr(karigarDue)}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Combined Payout Due</div><div class="ckw-kpi-val">${fmtInr(totalComm + karigarDue)}</div></div>
        </div>

        <div class="row" style="align-items:flex-end;">
          <div class="field"><label>Base Commission %</label><input id="ck2CommBase" class="input" type="number" step="0.25" value="${store.commissionBasePct}" /></div>
          <div class="field"><label>Bonus % Above Target</label><input id="ck2CommBonus" class="input" type="number" step="0.25" value="${store.commissionBonusPct}" /></div>
          <div class="field"><label>Sales Target ₹</label><input id="ck2CommTarget" class="input" type="number" value="${store.commissionTarget}" /></div>
          <div class="ckw-btn-row" style="padding-bottom:10px;">
            <button class="btn btn-primary" onclick="ChitKritiWave2.saveCommissionSettings()">Save Slabs</button>
            <button class="btn btn-success" onclick="ChitKritiWave2.exportCommissionsCsv()">⬇ Export Payout CSV</button>
          </div>
        </div>
      </div>

      <div class="card">
        <h4 style="margin:0 0 10px 0;">Staff Performance Leaderboard</h4>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Rank</th><th>Salesman</th><th>Bills</th><th>Total Sales</th><th>Avg Disc %</th><th>Commission ₹</th></tr></thead>
            <tbody>
              ${rows.length ? rows.map((r, i) => `
                <tr>
                  <td><strong>#${i + 1}</strong></td>
                  <td><strong>${esc(r.name)}</strong> ${r.hitTarget ? `<span class="ckw-pill ckw-pill-green">🎯 Target Hit</span>` : ""}</td>
                  <td>${r.bills}</td>
                  <td><strong>${fmtInr(r.sales)}</strong> <span style="font-size:11px;color:var(--muted);">(Avg ${fmtInr(r.avgBill)})</span></td>
                  <td>${r.avgDiscPct}%</td>
                  <td style="color:#059669;font-weight:800;">${fmtInr(r.commission)}</td>
                </tr>
              `).join("") : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:14px;">No billed sales yet. Staff are auto-attributed on every bill!</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     FEATURE #9: GARMENT VARIANT MATRIX + BULK CSV + LOT LANDED COSTING
     ======================================================================== */
  function roundCharmMrp(rawMrp) {
    const base = Math.ceil(rawMrp / 100) * 100;
    return Math.max(99, base - 5); // Charm pricing ending in 95
  }

  function calcLotLandedCost(lotCost, qty, transport, hamali, gstPct, targetMarginPct) {
    const q = Math.max(1, Number(qty || 1));
    const baseTotal = Math.max(0, Number(lotCost || 0));
    const gstAmt = baseTotal * (Math.max(0, Number(gstPct || 0)) / 100);
    const totalLanded = baseTotal + gstAmt + Math.max(0, Number(transport || 0)) + Math.max(0, Number(hamali || 0));
    const unitLanded = +(totalLanded / q).toFixed(2);
    const m = Math.min(85, Math.max(5, Number(targetMarginPct || 35))) / 100;
    const suggestedMrp = roundCharmMrp(unitLanded / (1 - m));
    return { totalLanded: +totalLanded.toFixed(2), unitLanded, suggestedMrp };
  }

  function addVariantEntry(v) {
    const entry = {
      id: genId("VAR"),
      sku: (v.sku || ("SR-" + Math.floor(100 + Math.random() * 900))).trim().toUpperCase(),
      fabric: (v.fabric || "Silk").trim(),
      work: (v.work || "Zari").trim(),
      color: (v.color || "Red").trim(),
      size: (v.size || "6.3m + Blouse").trim(),
      qty: Math.max(0, Number(v.qty || 1)),
      baseCost: Math.max(0, Number(v.baseCost || 0)),
      landedCost: Math.max(0, Number(v.landedCost || v.baseCost || 0)),
      mrp: Math.max(0, Number(v.mrp || 0)),
      addedDate: v.addedDate || todayStr(0)
    };
    store.variants.unshift(entry);
    syncWave2Doc("variant_matrix", entry.id, entry);
    return entry;
  }

  function submitVariantForm() {
    const fabric = document.getElementById("ck2VarFabric").value.trim();
    const work = document.getElementById("ck2VarWork").value.trim();
    const color = document.getElementById("ck2VarColor").value.trim();
    const qty = Number(document.getElementById("ck2VarQty").value || 1);
    const lotCost = Number(document.getElementById("ck2VarLotCost").value || 0);
    const transport = Number(document.getElementById("ck2VarTrans").value || 0);
    const hamali = Number(document.getElementById("ck2VarHamali").value || 0);
    const gstPct = Number(document.getElementById("ck2VarGst").value || 5);
    const marginPct = Number(document.getElementById("ck2VarMargin").value || 40);
    const calc = calcLotLandedCost(lotCost, qty, transport, hamali, gstPct, marginPct);
    const customMrp = Number(document.getElementById("ck2VarMrp").value || 0) || calc.suggestedMrp;

    const entry = addVariantEntry({
      sku: document.getElementById("ck2VarSku").value.trim(),
      fabric, work, color,
      size: document.getElementById("ck2VarSize").value.trim() || "6.3m + Blouse",
      qty,
      baseCost: +(lotCost / Math.max(1, qty)).toFixed(2),
      landedCost: calc.unitLanded,
      mrp: customMrp
    });
    renderMatrixTab(document.getElementById("ckWave2MatrixRoot"));
    showToast(`Added ${entry.sku} (Landed ${fmtInr(entry.landedCost)} → MRP ${fmtInr(entry.mrp)}).`);
  }

  function downloadCsvTemplate() {
    const sample = [
      "ShortCode,Fabric,Work,Color,Size,Qty,BaseCost,TransportHamali,MRP,AddedDate",
      `SR-501,Banarasi Silk,Zari Brocade,Maroon,6.3m + Blouse,5,1400,60,2995,${todayStr(0)}`,
      `SR-502,Handloom Cotton,Temple Border,Mustard,6.3m + Blouse,8,550,25,1195,${todayStr(0)}`
    ].join("\n");
    triggerDownload("ChitKriti_Bulk_Inventory_Template.csv", sample, "text/csv;charset=utf-8");
    showToast("Sample CSV template downloaded.");
  }

  function parseBulkCsv(csvText) {
    const lines = String(csvText || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const imported = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map(c => c.replace(/^"|"$/g, "").trim());
      if (cols.length < 6) continue;
      const baseCost = Number(cols[6] || 0);
      const extra = Number(cols[7] || 0);
      const mrp = Number(cols[8] || 0) || roundCharmMrp((baseCost + extra) * 1.65);
      imported.push(addVariantEntry({
        sku: cols[0],
        fabric: cols[1],
        work: cols[2],
        color: cols[3],
        size: cols[4] || "6.3m + Blouse",
        qty: Number(cols[5] || 1),
        baseCost,
        landedCost: baseCost + extra,
        mrp,
        addedDate: cols[9] || todayStr(0)
      }));
    }
    return imported;
  }

  function handleCsvFileUpload(inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      const imported = parseBulkCsv(reader.result);
      renderMatrixTab(document.getElementById("ckWave2MatrixRoot"));
      showToast(`Imported ${imported.length} saree variant(s) from CSV ✓`);
    };
    reader.readAsText(file);
  }

  function sendVariantToTagQueue(id) {
    const v = store.variants.find(x => x.id === id);
    if (!v) return;
    store.tagQueue.unshift({
      id: genId("TAG"),
      sku: v.sku,
      desc: `${v.fabric} ${v.work} (${v.color})`.trim(),
      fabric: v.size,
      mrp: v.mrp,
      cost: v.landedCost,
      copies: Math.min(20, Math.max(1, v.qty || 1))
    });
    saveStore();
    showToast(`Queued ${v.sku} for U-Loop Tag printing!`);
  }


  function recordStockMovement(type, sku, qty, reason, ref, descOverride) {
    const cleanSku = String(sku || "").trim().toUpperCase();
    const q = Math.max(1, Math.round(Number(qty || 1)));
    const dir = type === "IN" ? "IN" : "OUT";
    const delta = dir === "IN" ? q : -q;
    let desc = descOverride || "";

    // Update Variant Matrix if matched
    let matched = store.variants.find(v => String(v.sku || "").toUpperCase() === cleanSku);
    if (matched) {
      matched.qty = Math.max(0, Number(matched.qty || 0) + delta);
      desc = desc || `${matched.fabric} ${matched.work} (${matched.color})`.trim();
      syncWave2Doc("variant_matrix", matched.id, matched);
    } else if (window.state && Array.isArray(window.state.stockLots)) {
      const lot = window.state.stockLots.find(l => String(l.code || l.shortCode || "").toUpperCase() === cleanSku);
      if (lot) {
        if (typeof lot.qty === "number") lot.qty = Math.max(0, lot.qty + delta);
        else if (typeof lot.pieces === "number") lot.pieces = Math.max(0, lot.pieces + delta);
        desc = desc || lot.desc || lot.name || cleanSku;
      }
    }

    const mv = {
      id: genId("STM"),
      date: todayStr(0),
      ts: Date.now(),
      type: dir,
      sku: cleanSku || "GENERAL",
      desc: desc || cleanSku || "Saree Piece",
      qty: q,
      reason: (reason || (dir === "IN" ? "New Stock Received" : "Counter Sale / Out")).trim(),
      ref: (ref || "").trim()
    };
    store.stockMovements.unshift(mv);
    syncWave2Doc("stock_movements", mv.id, mv);
    return mv;
  }

  function submitQuickStockInOut(dir) {
    const sku = (document.getElementById("ck2IoSku")?.value || "").trim().toUpperCase();
    const qty = Number(document.getElementById("ck2IoQty")?.value || 1);
    const reason = (document.getElementById("ck2IoReason")?.value || "").trim();
    if (!sku || qty <= 0) {
      showToast("Enter Short Code and Qty > 0.", "warn");
      return;
    }
    const mv = recordStockMovement(dir, sku, qty, reason || (dir === "IN" ? "Wholesaler Lot Received" : "Manual Stock Out"), "Manual");
    renderMatrixTab(document.getElementById("ckWave2MatrixRoot"));
    showToast(`Stock ${mv.type}: ${mv.type === "IN" ? "+" : "-"}${mv.qty} pcs for ${mv.sku} ✓`);
  }

  function renderMatrixTab(host) {
    if (!host) return;
    const totalPcs = store.variants.reduce((s, v) => s + Number(v.qty || 0), 0);
    const totalCostVal = store.variants.reduce((s, v) => s + Number(v.landedCost || 0) * Number(v.qty || 0), 0);

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h3 style="margin:0 0 8px 0;">🧩 Garment Variant Matrix, Lot Landed Costing &amp; Bulk CSV</h3>
        <div class="ckw-grid">
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Short-Code Variants</div><div class="ckw-kpi-val">${store.variants.length}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Total Pieces</div><div class="ckw-kpi-val">${totalPcs}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Landed Stock Value</div><div class="ckw-kpi-val" style="color:#059669;">${fmtInr(totalCostVal)}</div></div>
        </div>

        <div class="row">
          <div class="field"><label>Short Code</label><input id="ck2VarSku" class="input" placeholder="Auto or SR-501" /></div>
          <div class="field"><label>Fabric</label><input id="ck2VarFabric" class="input" value="Banarasi Silk" /></div>
          <div class="field"><label>Work / Pattern</label><input id="ck2VarWork" class="input" value="Zari Border" /></div>
          <div class="field"><label>Color</label><input id="ck2VarColor" class="input" value="Red" /></div>
          <div class="field"><label>Size / Cut</label><input id="ck2VarSize" class="input" value="6.3m + Blouse" /></div>
        </div>
        <div class="row">
          <div class="field"><label>Lot Pieces *</label><input id="ck2VarQty" class="input" type="number" value="6" /></div>
          <div class="field"><label>Total Lot Bill ₹ *</label><input id="ck2VarLotCost" class="input" type="number" value="7200" /></div>
          <div class="field"><label>Transport ₹</label><input id="ck2VarTrans" class="input" type="number" value="250" /></div>
          <div class="field"><label>Hamali / Packing ₹</label><input id="ck2VarHamali" class="input" type="number" value="100" /></div>
          <div class="field"><label>Purchase GST %</label><input id="ck2VarGst" class="input" type="number" value="5" /></div>
          <div class="field"><label>Target Margin %</label><input id="ck2VarMargin" class="input" type="number" value="42" /></div>
          <div class="field"><label>MRP ₹ (0 = Auto Charm)</label><input id="ck2VarMrp" class="input" type="number" value="0" /></div>
        </div>
        <div class="ckw-btn-row">
          <button class="btn btn-primary" onclick="ChitKritiWave2.submitVariantForm()">+ Add Lot with Landed Cost</button>
          <button class="btn" onclick="ChitKritiWave2.downloadCsvTemplate()">⬇ Sample CSV Template</button>
          <label class="btn btn-success" style="cursor:pointer;">⬆ Bulk Import CSV <input type="file" accept=".csv,text/csv" style="display:none;" onchange="ChitKritiWave2.handleCsvFileUpload(this)" /></label>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px;">
        <h4 style="margin:0 0 8px 0;">📦 Fast Mobile Stock-In &amp; Stock-Out (Handwritten Short Codes)</h4>
        <div style="font-size:12px;color:var(--muted);margin-bottom:10px;">Zero barcode needed — type your handwritten Short Code to add incoming lots or log stock out (counter bills auto-log Stock Out automatically).</div>
        <div class="row" style="align-items:flex-end;">
          <div class="field"><label>Short Code *</label><input id="ck2IoSku" class="input" placeholder="e.g. SR-501" /></div>
          <div class="field"><label>Qty *</label><input id="ck2IoQty" class="input" type="number" value="1" min="1" /></div>
          <div class="field" style="flex:2;"><label>Reason / Wholesaler Note</label><input id="ck2IoReason" class="input" placeholder="e.g. Surat Lot Received / Damaged / Display" /></div>
          <div class="ckw-btn-row" style="padding-bottom:10px;">
            <button class="btn btn-success" onclick="ChitKritiWave2.submitQuickStockInOut('IN')">➕ Stock In</button>
            <button class="btn btn-primary" onclick="ChitKritiWave2.submitQuickStockInOut('OUT')">➖ Stock Out</button>
          </div>
        </div>
        <div class="ckw-table-wrap" style="margin-top:8px;">
          <table class="ckw-table">
            <thead><tr><th>Date</th><th>Type</th><th>Short Code</th><th>Qty</th><th>Reason / Ref</th></tr></thead>
            <tbody>
              ${store.stockMovements.length ? store.stockMovements.slice(0, 20).map(m => `
                <tr>
                  <td>${esc(m.date)}</td>
                  <td><span class="ckw-pill ${m.type === "IN" ? "ckw-pill-green" : "ckw-pill-red"}">${m.type === "IN" ? "➕ IN" : "➖ OUT"}</span></td>
                  <td><strong>${esc(m.sku)}</strong> <span style="font-size:11px;color:var(--muted);">${esc(m.desc)}</span></td>
                  <td><strong>${m.type === "IN" ? "+" : "-"}${m.qty}</strong></td>
                  <td>${esc(m.reason)} ${m.ref ? "• " + esc(m.ref) : ""}</td>
                </tr>
              `).join("") : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:12px;">No stock movements yet. Log Stock In/Out above or save a bill to auto-deduct!</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h4 style="margin:0 0 10px 0;">Short-Code Variant Matrix (${store.variants.length})</h4>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Short Code</th><th>Fabric × Work × Color</th><th>Qty</th><th>Landed Cost</th><th>Charm MRP</th><th>Action</th></tr></thead>
            <tbody>
              ${store.variants.length ? store.variants.map(v => `
                <tr>
                  <td><strong>${esc(v.sku)}</strong></td>
                  <td>${esc(v.fabric)} • ${esc(v.work)} • ${esc(v.color)} <span style="font-size:11px;color:var(--muted);">(${esc(v.size)})</span></td>
                  <td>${v.qty}</td>
                  <td>${fmtInr(v.landedCost)}</td>
                  <td><strong>${fmtInr(v.mrp)}</strong></td>
                  <td><button class="btn btn-sm btn-primary" onclick="ChitKritiWave2.sendVariantToTagQueue('${v.id}')">🏷️ Queue U-Loop Tags</button></td>
                </tr>
              `).join("") : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:14px;">No variants yet. Add a wholesaler lot above or upload a CSV!</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     FEATURE #10: PHONE-NUMBER VIP TIERS / LOYALTY + ZERO-API WHATSAPP QUEUE
     ======================================================================== */
  function getVipTier(lifetimeSpend) {
    if (lifetimeSpend >= 50000) return { name: "Bridal VIP", cls: "ck2-vip-plat" };
    if (lifetimeSpend >= 20000) return { name: "Gold VIP", cls: "ck2-vip-gold" };
    if (lifetimeSpend >= 5000) return { name: "Silver VIP", cls: "ck2-vip-silv" };
    return { name: "Regular", cls: "ck2-vip-reg" };
  }

  function buildVipProfiles() {
    const bills = (window.state && Array.isArray(window.state.bills)) ? window.state.bills : [];
    const map = {};
    bills.forEach(b => {
      if (b.status === "cancelled" || b.status === "rejected") return;
      const phone = String(b.custPhone || "").replace(/\D/g, "").slice(-10);
      if (phone.length < 10) return;
      if (!map[phone]) map[phone] = { phone, name: b.custName || "Customer", spend: 0, visits: 0, lastDate: b.date || todayStr(0) };
      map[phone].spend += Number(b.total || 0);
      map[phone].visits += 1;
      if ((b.date || "") > map[phone].lastDate) map[phone].lastDate = b.date;
      if (b.custName) map[phone].name = b.custName;
    });

    const now = Date.now();
    return Object.values(map).map(c => {
      const meta = store.vipMeta[c.phone] || {};
      const earnedPts = Math.floor((c.spend / 100) * store.pointsPer100);
      const balancePts = Math.max(0, earnedPts - Number(meta.redeemedPts || 0));
      const lastTs = new Date(c.lastDate + "T00:00:00").getTime();
      const daysSince = Number.isFinite(lastTs) ? Math.floor((now - lastTs) / 86400000) : 0;
      return {
        ...c,
        tier: getVipTier(c.spend),
        balancePts,
        daysSince,
        isLapsed90: daysSince >= 90,
        lastCampaignDate: meta.lastCampaignDate || ""
      };
    }).sort((a, b) => b.spend - a.spend);
  }

  function sendVipCampaignWhatsApp(phone, mode) {
    const profiles = buildVipProfiles();
    const c = profiles.find(x => x.phone === phone);
    if (!c) return;
    const shop = getShopName();
    const customTpl = (document.getElementById("ck2FestivalTpl")?.value || "").trim();
    let msg = "";
    if (mode === "lapsed") {
      msg = `Namaste ${c.name} ji! *${shop}* par naya Wedding & Festive Saree Collection aa gaya hai. Aapke paas *${c.balancePts} VIP Loyalty Points* (₹${c.balancePts}) ready hain—is hafte zaroor padharein!`;
    } else {
      msg = (customTpl || `Namaste {name} ji! *${shop}* ki taraf se shubhkamnayein! Naye festive & bridal collection par aapke *${c.tier.name}* benefits (${c.balancePts} pts) active hain. Zaroor aayein!`)
        .replace(/\{name\}/gi, c.name)
        .replace(/\{points\}/gi, String(c.balancePts))
        .replace(/\{tier\}/gi, c.tier.name);
    }
    if (!store.vipMeta[phone]) store.vipMeta[phone] = {};
    store.vipMeta[phone].lastCampaignDate = todayStr(0);
    saveStore();
    renderVipTab(document.getElementById("ckWave2VipRoot"));
    openWhatsAppMsg(phone, msg);
  }

  function renderVipTab(host) {
    if (!host) return;
    const list = buildVipProfiles();
    const vipCount = list.filter(c => c.tier.name !== "Regular").length;
    const lapsedList = list.filter(c => c.isLapsed90);
    const totalPts = list.reduce((s, c) => s + c.balancePts, 0);

    host.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <h3 style="margin:0 0 8px 0;">👑 VIP Loyalty Tiers &amp; Zero-API WhatsApp Win-Back Queue</h3>
        <div class="ckw-grid">
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Tracked Buyers</div><div class="ckw-kpi-val">${list.length}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">VIP Members (Silver+)</div><div class="ckw-kpi-val" style="color:#7c3aed;">${vipCount}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Lapsed &gt;90 Days</div><div class="ckw-kpi-val" style="color:#d97706;">${lapsedList.length}</div></div>
          <div class="ckw-kpi"><div class="ckw-kpi-lbl">Active Loyalty Points</div><div class="ckw-kpi-val" style="color:#059669;">${totalPts} pts</div></div>
        </div>
        <div class="field">
          <label>Festival / Wedding Broadcast Message Template (uses {name}, {tier}, {points} — ₹0 Meta API cost)</label>
          <input id="ck2FestivalTpl" class="input" value="Namaste {name} ji! ${esc(getShopName())} par naya Festive & Bridal Saree Collection aa gaya hai. Aapke {tier} account mein {points} VIP points ready hain!" />
        </div>
      </div>

      <div class="card">
        <h4 style="margin:0 0 10px 0;">VIP Customer Directory &amp; 1-Tap WhatsApp Queue</h4>
        <div class="ckw-table-wrap">
          <table class="ckw-table">
            <thead><tr><th>Customer</th><th>Tier &amp; Spend</th><th>Loyalty Pts</th><th>Last Visit</th><th>1-Tap WhatsApp</th></tr></thead>
            <tbody>
              ${list.length ? list.map(c => `
                <tr>
                  <td><strong>${esc(c.name)}</strong><br/><span style="font-size:11px;color:var(--muted);">${esc(c.phone)} • ${c.visits} visit(s)</span></td>
                  <td><span class="ckw-pill ${c.tier.cls}">${esc(c.tier.name)}</span><br/><strong style="font-size:12px;">${fmtInr(c.spend)}</strong></td>
                  <td><strong>${c.balancePts} pts</strong></td>
                  <td>${esc(c.lastDate)} ${c.isLapsed90 ? `<br/><span class="ckw-pill ckw-pill-amber">${c.daysSince}d ago</span>` : ""}</td>
                  <td>
                    <div class="ckw-btn-row">
                      <button class="btn btn-sm btn-success" onclick="ChitKritiWave2.sendVipCampaignWhatsApp('${c.phone}','festival')">${c.lastCampaignDate === todayStr(0) ? "✓ Sent Today" : "🎉 Festival WA"}</button>
                      ${c.isLapsed90 ? `<button class="btn btn-sm btn-primary" onclick="ChitKritiWave2.sendVipCampaignWhatsApp('${c.phone}','lapsed')">Win-Back WA</button>` : ""}
                    </div>
                  </td>
                </tr>
              `).join("") : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:14px;">Bills with 10-digit customer phone numbers automatically populate VIP tiers here.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ========================================================================
     POS AUGMENTATIONS: ZERO-BARCODE SHORT-CODE AUTO-FILL & "ASSISTED BY"
     ======================================================================== */
  function mountWave2PosTools() {
    const bCode = document.getElementById("bCode");
    if (bCode && bCode.parentNode && !document.getElementById("ck2PosLookupBtn")) {
      const btn = document.createElement("button");
      btn.id = "ck2PosLookupBtn";
      btn.type = "button";
      btn.className = "btn btn-sm btn-primary";
      btn.style.marginTop = "4px";
      btn.textContent = "⚡ Fill Short Code";
      btn.onclick = quickFillShortCodeInPos;
      bCode.parentNode.appendChild(btn);
    }

    const bAlt = document.getElementById("bAlt");
    if (bAlt && bAlt.closest(".row") && !document.getElementById("ck2AssistedBy")) {
      const fld = document.createElement("div");
      fld.className = "field";
      fld.innerHTML = `<label>Assisted By (Commission)</label><input id="ck2AssistedBy" class="input" placeholder="Default: Logged-in Staff" />`;
      bAlt.closest(".row").appendChild(fld);
    }

    if (typeof window.saveStaffBill === "function" && !window.saveStaffBill.__ckWave2Hooked) {
      const origSave = window.saveStaffBill;
      window.saveStaffBill = function (hold) {
        const assisted = (document.getElementById("ck2AssistedBy")?.value || "").trim();
        const prevLen = (window.state && Array.isArray(window.state.bills)) ? window.state.bills.length : 0;
        const res = origSave.call(this, hold);
        if (!hold && window.state && Array.isArray(window.state.bills) && window.state.bills.length > prevLen) {
          const latest = window.state.bills[0];
          if (latest && assisted) {
            latest.assistedBy = assisted;
            if (typeof window.syncBillToCloud === "function") window.syncBillToCloud(latest);
          }
          if (latest) {
            const bItems = (latest.items && latest.items.length) ? latest.items : [{ code: latest.code, desc: latest.desc, qty: 1 }];
            bItems.forEach(it => {
              if (it.code || it.desc) {
                recordStockMovement("OUT", it.code || "COUNTER", Number(it.qty || 1), "Sold on Bill #" + (latest.serial || latest.id), "Bill #" + (latest.serial || ""), it.desc);
              }
            });
          }
        }
        return res;
      };
      window.saveStaffBill.__ckWave2Hooked = true;
    }
  }

  function init() {
    injectStyles();
    loadStore();
    mountWave2PosTools();
  }

  window.ChitKritiWave2 = {
    init,
    getStore: () => store,
    // Feature #5: Zero-Barcode U-Loop Tag Studio & Secret Cost Cipher
    encodeCostCipher,
    decodeCostCipher,
    updateCipherWord,
    addTagToQueue,
    removeTagFromQueue,
    clearTagQueue,
    printTagSheet,
    lookupShortCode,
    quickFillShortCodeInPos,
    renderTagStudioTab,
    // Feature #7: Dead-Stock & Margins
    computeDeadStockAndMargins,
    renderProfitAnalyticsTab,
    // Feature #8: Commissions
    computeStaffLeaderboard,
    saveCommissionSettings,
    exportCommissionsCsv,
    renderCommissionsTab,
    // Feature #9: Variant Matrix & Landed Costing
    roundCharmMrp,
    calcLotLandedCost,
    addVariantEntry,
    submitVariantForm,
    downloadCsvTemplate,
    parseBulkCsv,
    handleCsvFileUpload,
    sendVariantToTagQueue,
    recordStockMovement,
    submitQuickStockInOut,
    renderMatrixTab,
    // Feature #10: VIP Loyalty & Win-Back
    getVipTier,
    buildVipProfiles,
    sendVipCampaignWhatsApp,
    renderVipTab
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
