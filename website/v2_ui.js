/**
 * VastraSync V2 UI & Real-Time Cloud Sync Layer
 * Integrates seamlessly with website/index.html & android-app/assets/www/index.html
 */
(function () {
  "use strict";

  const VE = window.VastraEngine;
  if (!VE) return;

  const urlParams = new URLSearchParams(window.location.search);
  const ACTIVE_SHOP_ID = (urlParams.get("shop") || localStorage.getItem("vs_active_shop") || "bhabhi_sarees")
    .toLowerCase().replace(/[^a-z0-9_]/g, "_");
  localStorage.setItem("vs_active_shop", ACTIVE_SHOP_ID);

  const DEFAULT_V2 = {
    shop: {
      shopId: ACTIVE_SHOP_ID,
      name: ACTIVE_SHOP_ID === "bhabhi_sarees" ? "Bhabhi Sarees" : "My Saree Shop",
      address: "Satkodi Complex 2, Ramgarh Thana Chowk, Ramgarh Cantonment, Jharkhand 829122",
      whatsapp: "918797985306",
      gstin: "",
      gstMode: "UNREGISTERED",
      planType: ACTIVE_SHOP_ID === "bhabhi_sarees" ? "LIFETIME_FREE" : "ANNUAL_365",
      expiresAtMs: Date.now() + 365 * 86400000,
      earnPct: 10,
      creditWorth: 0.25,
      staffDiscountCapPct: 0,
      waBridgeUrl: "",
      driveFolderLink: "",
      dailyAutoErase: true,
      printerMac: ""
    },
    customers: {},
    purchases: [],
    v2Bills: [],
    saasShops: [
      {
        shopId: "bhabhi_sarees",
        name: "Bhabhi Sarees",
        planType: "LIFETIME_FREE",
        expiresAtMs: null
      }
    ],
    lastImagePurgeDay: ""
  };

  function loadV2() {
    try {
      const raw = localStorage.getItem("vs_v2_state_" + ACTIVE_SHOP_ID);
      if (raw) {
        const parsed = JSON.parse(raw);
        return Object.assign({}, DEFAULT_V2, parsed, {
          shop: Object.assign({}, DEFAULT_V2.shop, parsed.shop || {})
        });
      }
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_V2));
  }

  let v2 = loadV2();

  function saveV2(syncCloud) {
    try {
      localStorage.setItem("vs_v2_state_" + ACTIVE_SHOP_ID, JSON.stringify(v2));
    } catch (_) {}
    applyDynamicShopBranding();
    if (syncCloud !== false && typeof fbDb !== "undefined" && fbDb) {
      try {
        fbDb.collection("shops").doc(ACTIVE_SHOP_ID).collection("meta").doc("v2_config")
          .set({ shop: v2.shop, updatedAt: Date.now() }, { merge: true }).catch(() => {});
      } catch (_) {}
    }
  }

  // Daily midnight auto-erase of local cropped tag + bill images
  function runDailyLocalImagePurge() {
    if (!v2.shop.dailyAutoErase) return;
    const today = new Date().toISOString().slice(0, 10);
    if (v2.lastImagePurgeDay && v2.lastImagePurgeDay !== today) {
      try {
        localStorage.removeItem("vs_daily_bill_images_" + ACTIVE_SHOP_ID);
        localStorage.removeItem("vs_daily_cropped_tags_" + ACTIVE_SHOP_ID);
      } catch (_) {}
    }
    v2.lastImagePurgeDay = today;
    saveV2(false);
  }

  // Dynamic Business Name + Logo Branding (Website PWA & Title)
  function applyDynamicShopBranding() {
    const title = v2.shop.name || "Bhabhi Sarees";
    document.title = title + " — Smart Shop Sync";
    const icon = document.querySelector('link[rel="icon"]');
    if (icon && v2.shop.customLogoDataUrl) {
      icon.href = v2.shop.customLogoDataUrl;
    }
    const brandEls = document.querySelectorAll(".brand-title, .shop-brand-name");
    brandEls.forEach(el => { el.textContent = title; });
  }

  // Real-time bidirectional sync (Website <-> Android App) via Firestore onSnapshot
  function startV2RealtimeSync() {
    if (typeof fbDb === "undefined" || !fbDb) return;
    try {
      fbDb.collection("shops").doc(ACTIVE_SHOP_ID).collection("meta").doc("v2_config")
        .onSnapshot(doc => {
          if (!doc.exists) return;
          const data = doc.data();
          if (data && data.shop) {
            v2.shop = Object.assign({}, v2.shop, data.shop);
            saveV2(false);
            if (typeof renderV2Panel === "function") renderV2Panel();
          }
        }, () => {});
    } catch (_) {}
  }

  // In-App Auto-Updater (Settings -> Check for Updates)
  async function checkForAppUpdates(silent) {
    const currentCode = window.AndroidBridge?.getAppVersionCode?.() || 2;
    const statusEl = document.getElementById("v2-update-status");
    try {
      const resp = await fetch("./version.json?t=" + Date.now(), { cache: "no-store" });
      const manifest = await resp.json();
      const res = VE.compareVersions(currentCode, manifest);
      if (res.updateAvailable) {
        const msg = `Update v${res.versionName} available: ${res.notes}`;
        const safeMsg = String(msg || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
        const isFatherFlavor = Boolean(window.currentUser?.role === "owner" && /father/i.test(window.AndroidBridge?.getAppVersionName?.() || ""));
        const chosenApk = (isFatherFlavor && manifest.fatherApkUrl) ? manifest.fatherApkUrl : res.apkUrl;
        const safeApk = /^https:\/\/github\.com\/n4492223-web\//.test(String(chosenApk || "")) ? String(chosenApk).replace(/'/g, "") : "";
        if (statusEl) statusEl.innerHTML = `<span style="color:#15803d;font-weight:700;">${safeMsg}</span> ${safeApk ? `<button onclick="window.V2App.installUpdate('${safeApk}')" style="margin-left:8px;padding:6px 12px;border-radius:8px;border:none;background:#7f1d1d;color:#fff;font-weight:700;cursor:pointer;">Install Update</button>` : ""}`;
      } else if (!silent && statusEl) {
        statusEl.innerHTML = `<span style="color:#15803d;">You are on the latest version (v${res.versionName}). All logins &amp; data preserved.</span>`;
      }
    } catch (_) {
      if (!silent && statusEl) {
        statusEl.innerHTML = `<span style="color:#64748b;">Offline — update check will run automatically when online.</span>`;
      }
    }
  }

  function installUpdate(apkUrl) {
    if (window.AndroidBridge?.downloadAndInstallUpdate && apkUrl) {
      const res = window.AndroidBridge.downloadAndInstallUpdate(apkUrl);
      const statusEl = document.getElementById("v2-update-status");
      if (statusEl) {
        statusEl.textContent = res === "DOWNLOADING"
          ? "Downloading APK update in background... Android will prompt to upgrade in-place (logins retained)."
          : res === "PERMISSION_NEEDED"
          ? "Please allow 'Install Unknown Apps' permission, then tap Install Update again."
          : res;
      }
    } else {
      window.location.reload(true);
    }
  }

  // Two Separate Buttons: 1) Send to Customer (WhatsApp)  2) Print (Wireless / Wired B&W)
  function sendBillToCustomer(bill) {
    const clean = VE.sanitizeCustomerBill(bill, v2.shop);
    const msg = `Namaste ${clean.customerName}!\nThank you for shopping at ${clean.shopName}.\nBill ID: ${clean.billId}\nPaid: ₹${clean.netPayable} | You Saved: ₹${clean.totalSaved}\nLoyalty Credits Earned: +${clean.earnedCredits} (Worth ₹${clean.earnedWorth})\n${clean.utrId ? "UPI UTR: " + clean.utrId + "\n" : ""}7-Day Exchange with intact tag.`;

    if (v2.shop.waBridgeUrl) {
      fetch(v2.shop.waBridgeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: clean.customerPhone, message: msg, bill: clean })
      }).then(() => {
        bill.whatsappSent = true;
        saveV2(true);
        alert("Sent 1080p Animated Bill to customer's WhatsApp!");
      }).catch(() => fallbackNativeShare(clean.customerPhone, msg));
    } else {
      fallbackNativeShare(clean.customerPhone, msg);
    }
  }

  function fallbackNativeShare(phone, msg) {
    if (window.AndroidBridge?.openWhatsApp) {
      window.AndroidBridge.openWhatsApp(phone || "", msg);
    } else {
      const cleanPhone = VE.sanitizePhone(phone);
      const target = cleanPhone ? `https://wa.me/91${cleanPhone}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
      window.open(target, "_blank");
    }
  }

  function printBillBW(bill) {
    const clean = VE.sanitizeCustomerBill(bill, v2.shop);
    const escPos = [
      "================================",
      `        ${clean.shopName.toUpperCase()}`,
      "  Ramgarh Thana Chowk, 829122",
      "--------------------------------",
      `Bill: ${clean.billId}`,
      `Date: ${new Date(clean.billCreatedAt || Date.now()).toLocaleString("en-IN")}`,
      `Cust: ${clean.customerName} ${clean.customerPhone}`,
      "--------------------------------",
      ...clean.items.map(it => `${it.name.slice(0, 18)} x${it.qty}  Rs.${it.price}`),
      "--------------------------------",
      `NET PAID: Rs.${clean.netPayable} (${clean.paymentMode})`,
      `YOU SAVED: Rs.${clean.totalSaved}`,
      `LOYALTY CREDITS: +${clean.earnedCredits}`,
      clean.utrId ? `UTR: ${clean.utrId}` : `Status: ${clean.paymentStatus}`,
      "7-Day Exchange with intact tag.",
      "================================\n"
    ].join("\n");

    if (v2.shop.printerMac && window.AndroidBridge?.sendBluetoothEscPos) {
      const res = window.AndroidBridge.sendBluetoothEscPos(v2.shop.printerMac, escPos);
      if (res === "PRINTED") return;
    }
    if (window.AndroidBridge?.printCurrentPage) {
      window.AndroidBridge.printCurrentPage(clean.billId);
    } else {
      window.print();
    }
  }

  // Inject compact V2 Suite Launcher Pill + Modal so V1 UI remains clean & undisturbed
  function mountV2Launcher() {
    if (document.getElementById("vs-v2-dock")) return;
    const dock = document.createElement("div");
    dock.id = "vs-v2-dock";
    dock.innerHTML = `
      <style>
        #vs-v2-fab {
          position: fixed; right: 16px; bottom: 18px; z-index: 9998;
          display: flex; align-items: center; gap: 8px;
          background: linear-gradient(135deg, #7f1d1d, #991b1b);
          color: #fff; border: 2px solid #fde68a; border-radius: 999px;
          padding: 10px 16px; font-weight: 800; font-size: 13px;
          box-shadow: 0 8px 24px rgba(127, 29, 29, 0.35); cursor: pointer;
        }
        #vs-v2-fab img { width: 22px; height: 22px; border-radius: 50%; object-fit: cover; }
        #vs-v2-modal {
          display: none; position: fixed; inset: 0; z-index: 9999;
          background: rgba(15, 23, 42, 0.65); padding: 14px; overflow-y: auto;
        }
        #vs-v2-box {
          max-width: 780px; margin: 20px auto; background: #fff; color: #0f172a;
          border-radius: 16px; padding: 20px; box-shadow: 0 16px 40px rgba(0,0,0,0.25);
        }
        .v2-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0; }
        .v2-tab {
          padding: 7px 12px; border-radius: 8px; border: 1px solid #cbd5e1;
          background: #f8fafc; font-size: 12px; font-weight: 700; cursor: pointer;
        }
        .v2-tab.active { background: #7f1d1d; color: #fff; border-color: #7f1d1d; }
        .v2-btn {
          padding: 8px 14px; border-radius: 8px; border: none; font-weight: 700;
          font-size: 12.5px; cursor: pointer; background: #7f1d1d; color: #fff;
        }
        .v2-btn.sec { background: #0f172a; }
        .v2-btn.wa { background: #15803d; }
        .v2-input {
          width: 100%; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px;
          font-size: 13px; margin-top: 4px; margin-bottom: 10px;
        }
      </style>
      <button id="vs-v2-fab" title="Open V2 Smart Tag, Billing & SaaS Suite">
        <img src="logo.png" alt="Logo" onerror="this.style.display='none'"/>
        <span>V2 Smart Suite</span>
      </button>
      <div id="vs-v2-modal">
        <div id="vs-v2-box">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div style="display:flex;align-items:center;gap:10px;">
              <img src="logo.png" style="width:36px;height:36px;border-radius:8px;" onerror="this.style.display='none'"/>
              <div>
                <div style="font-weight:800;font-size:16px;" class="shop-brand-name">${v2.shop.name}</div>
                <div style="font-size:11.5px;color:#64748b;">Shop ID: <code>${ACTIVE_SHOP_ID}</code> · Plan: <b>${v2.shop.planType}</b></div>
              </div>
            </div>
            <button id="vs-v2-close" style="background:#e2e8f0;border:none;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer;">Close ✕</button>
          </div>
          <div class="v2-tabs">
            <button class="v2-tab active" data-v2tab="tags">1. Part Code &amp; U-Tags</button>
            <button class="v2-tab" data-v2tab="billing">2. Tag-Scan &amp; UPI</button>
            <button class="v2-tab" data-v2tab="loyalty">3. Loyalty &amp; Tax</button>
            <button class="v2-tab" data-v2tab="settings">4. Sync, Updates &amp; SaaS</button>
          </div>
          <div id="vs-v2-body"></div>
        </div>
      </div>
    `;
    document.body.appendChild(dock);

    document.getElementById("vs-v2-fab").onclick = () => {
      document.getElementById("vs-v2-modal").style.display = "block";
      renderV2Panel("tags");
    };
    document.getElementById("vs-v2-close").onclick = () => {
      document.getElementById("vs-v2-modal").style.display = "none";
    };
    dock.querySelectorAll(".v2-tab").forEach(btn => {
      btn.onclick = () => {
        dock.querySelectorAll(".v2-tab").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        renderV2Panel(btn.getAttribute("data-v2tab"));
      };
    });
  }

  let activeTab = "tags";
  let lastGeneratedBill = null;

  function renderV2Panel(tab) {
    if (tab) activeTab = tab;
    const body = document.getElementById("vs-v2-body");
    if (!body) return;

    if (activeTab === "tags") {
      body.innerHTML = `
        <h3 style="font-size:14px;margin-bottom:8px;">Wholesaler → Secret Part Code → Charm MRP → U-Loop Tag</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div><label style="font-size:11.5px;font-weight:700;">Item Name</label><input id="v2-it-name" class="v2-input" value="Banarasi Silk Saree"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Category</label><select id="v2-it-cat" class="v2-input"><option value="saree">Saree</option><option value="lehenga">Lehenga</option><option value="kurti">Kurti</option><option value="suit">Suit</option></select></div>
          <div><label style="font-size:11.5px;font-weight:700;">Wholesaler Secret Code</label><input id="v2-it-ws" class="v2-input" value="M4" maxlength="2"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Purchase Date</label><input id="v2-it-date" type="date" class="v2-input" value="2026-12-14"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Cost Price (₹)</label><input id="v2-it-cost" type="number" class="v2-input" value="950"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Margin % (Auto Charm MRP)</label><input id="v2-it-margin" type="number" class="v2-input" value="55"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Tag Qty to Print</label><input id="v2-it-qty" type="number" class="v2-input" value="15" min="0"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Printer Format</label><select id="v2-it-mode" class="v2-input"><option value="a4_15">A4 Sheet (15 Tags/Page)</option><option value="a4_12">A4 Sheet (12 Tags/Page)</option><option value="thermal_58">58mm Thermal Roll</option><option value="thermal_80">80mm Thermal Roll</option></select></div>
        </div>
        <button class="v2-btn" id="v2-gen-tags-btn">Generate Part Code &amp; U-Loop Tags</button>
        <div id="v2-tag-preview" style="margin-top:12px;font-size:12.5px;"></div>
      `;
      document.getElementById("v2-gen-tags-btn").onclick = () => {
        const partCode = VE.encodePartCode({
          category: document.getElementById("v2-it-cat").value,
          wholesalerCode: document.getElementById("v2-it-ws").value,
          purchaseDate: document.getElementById("v2-it-date").value,
          lotSeq: 1
        });
        const mrp = VE.computeCharmPrice(
          Number(document.getElementById("v2-it-cost").value),
          Number(document.getElementById("v2-it-margin").value)
        );
        const payload = VE.buildTagPrintPayload([{
          name: document.getElementById("v2-it-name").value,
          partCode,
          mrp,
          tagQty: Number(document.getElementById("v2-it-qty").value)
        }], document.getElementById("v2-it-mode").value, v2.shop);
        document.getElementById("v2-tag-preview").innerHTML =
          `<div style="padding:10px;background:#f1f5f9;border-radius:10px;">
            <b>Secret Part Code:</b> <code>${partCode}</code> · <b>Charm MRP:</b> ₹${mrp} · <b>Tags Ready:</b> ${payload.totalTags} (${payload.totalPages} page/strip)<br>
            <span style="color:#475569;">12 mm blank staple ends overlap 1:1 on fold; Back flap auto-rotated 180°.</span>
          </div>`;
      };
    } else if (activeTab === "billing") {
      body.innerHTML = `
        <h3 style="font-size:14px;margin-bottom:8px;">Counter Tag-Scan Checkout &amp; 15–20s Non-Blocking UPI</h3>
        <label style="font-size:11.5px;font-weight:700;">Scanned Tag Text / QR</label>
        <input id="v2-scan-txt" class="v2-input" value="S-M4-2K901 MRP Rs. 1499"/>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div><label style="font-size:11.5px;font-weight:700;">Customer Name</label><input id="v2-c-name" class="v2-input" value="Priya Sharma"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Customer Phone</label><input id="v2-c-phone" class="v2-input" value="9876543210"/></div>
        </div>
        <button class="v2-btn" id="v2-create-bill-btn">Preview &amp; Create Bill (UPI 20s Verify)</button>
        <div id="v2-bill-actions" style="margin-top:12px;"></div>
      `;
      document.getElementById("v2-create-bill-btn").onclick = () => {
        const parsed = VE.parseTagText(document.getElementById("v2-scan-txt").value);
        const bill = VE.createBillRecord({
          shopId: ACTIVE_SHOP_ID,
          customerName: document.getElementById("v2-c-name").value,
          customerPhone: document.getElementById("v2-c-phone").value,
          items: [{ partCode: parsed.partCode || "S-M4-001", name: "Saree", qty: 1, mrp: parsed.mrp || 1499, price: parsed.mrp || 1499 }],
          earnPct: v2.shop.earnPct,
          creditWorth: v2.shop.creditWorth,
          paymentMode: "UPI"
        });
        lastGeneratedBill = bill;
        v2.v2Bills.unshift(bill);
        saveV2(true);
        document.getElementById("v2-bill-actions").innerHTML = `
          <div style="padding:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;font-size:12.5px;">
            <b>Bill:</b> ${bill.billId} · <b>Payable:</b> ₹${bill.netPayable} · <b>Credits Earned:</b> +${bill.earnedCredits} (₹${bill.earnedWorth})<br>
            <b>Status:</b> <span id="v2-upi-stat">${bill.paymentStatus} (waiting up to 20s...)</span>
            <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
              <button class="v2-btn wa" id="v2-btn-wa">Send to Customer (WhatsApp)</button>
              <button class="v2-btn sec" id="v2-btn-print">Print (Wireless / Wired B&amp;W)</button>
            </div>
          </div>
        `;
        document.getElementById("v2-btn-wa").onclick = () => sendBillToCustomer(lastGeneratedBill);
        document.getElementById("v2-btn-print").onclick = () => printBillBW(lastGeneratedBill);
        setTimeout(() => {
          lastGeneratedBill = VE.checkVerificationTimeout(lastGeneratedBill, Date.now() + 21000);
          const st = document.getElementById("v2-upi-stat");
          if (st && lastGeneratedBill.paymentStatus === "PENDING_VERIFICATION") {
            st.textContent = "PENDING_VERIFICATION (Unlocked for Print & Share — Owner Alerted)";
          }
        }, 20000);
      };
    } else if (activeTab === "loyalty") {
      const tax = VE.estimateTaxAndItr(v2.v2Bills, [], v2.shop.gstMode);
      body.innerHTML = `
        <h3 style="font-size:14px;margin-bottom:8px;">Loyalty Credits &amp; Section 44AD / GST Estimator</h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div><label style="font-size:11.5px;font-weight:700;">Earn Rate (%)</label><input id="v2-loy-pct" type="number" class="v2-input" value="${v2.shop.earnPct}"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">₹ Worth per Credit</label><input id="v2-loy-worth" type="number" step="0.05" class="v2-input" value="${v2.shop.creditWorth}"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">GST Mode</label><select id="v2-gst-mode" class="v2-input"><option value="UNREGISTERED">Unregistered</option><option value="COMPOSITION">Composition (1%)</option><option value="REGULAR">Regular GST</option></select></div>
        </div>
        <button class="v2-btn" id="v2-save-loy">Save &amp; Sync Simultaneously</button>
        <div style="margin-top:12px;padding:10px;background:#f8fafc;border-radius:10px;font-size:12.5px;">
          <b>V2 Turnover:</b> ₹${tax.grossSales} · <b>Est. GST:</b> ₹${tax.gstPayable} · <b>Sec 44AD Presumptive Income:</b> ₹${tax.sec44adIncome}
        </div>
      `;
      document.getElementById("v2-gst-mode").value = v2.shop.gstMode;
      document.getElementById("v2-save-loy").onclick = () => {
        v2.shop.earnPct = Number(document.getElementById("v2-loy-pct").value || 10);
        v2.shop.creditWorth = Number(document.getElementById("v2-loy-worth").value || 0.25);
        v2.shop.gstMode = document.getElementById("v2-gst-mode").value;
        saveV2(true);
        alert("Saved & synced across Website and Android App!");
      };
    } else if (activeTab === "settings") {
      const plan = VE.evaluateShopPlan(v2.shop, Date.now());
      body.innerHTML = `
        <h3 style="font-size:14px;margin-bottom:8px;">App Updates, WhatsApp Link, Branding &amp; SaaS Plan</h3>
        <div style="padding:10px;background:#fef2f2;border:1px solid #fecaca;border-radius:10px;margin-bottom:12px;font-size:12.5px;">
          <b>App Version:</b> v${window.AndroidBridge?.getAppVersionName?.() || "2.0.0"} ·
          <button class="v2-btn" id="v2-check-upd" style="padding:4px 10px;margin-left:6px;">Check for Updates</button>
          <div id="v2-update-status" style="margin-top:6px;"></div><div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;"><a href="https://github.com/n4492223-web/bhabhi-saree-sync/releases/latest/download/BhabhiSarees-Staff-APK.apk" class="v2-btn" style="text-decoration:none;font-size:11.5px;">⬇ Download Shop APK</a><a href="./saas.html" target="_blank" class="v2-btn sec" style="text-decoration:none;font-size:11.5px;">🚀 Open SaaS Landing Page</a></div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div><label style="font-size:11.5px;font-weight:700;">Business / App Name</label><input id="v2-s-name" class="v2-input" value="${v2.shop.name}"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">1-Time Linked WhatsApp Bridge URL</label><input id="v2-s-wa" class="v2-input" placeholder="https://your-bridge/send" value="${v2.shop.waBridgeUrl || ""}"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Bluetooth Printer MAC (Optional)</label><input id="v2-s-mac" class="v2-input" placeholder="00:11:22:33:44:55" value="${v2.shop.printerMac || ""}"/></div>
          <div><label style="font-size:11.5px;font-weight:700;">Swappable Google Drive Link</label><input id="v2-s-drv" class="v2-input" placeholder="https://drive.google.com/..." value="${v2.shop.driveFolderLink || ""}"/></div>
        </div>
        <button class="v2-btn" id="v2-save-set">Save &amp; Sync Website ↔ App</button>
        <div style="margin-top:10px;font-size:12px;color:#475569;">
          <b>SaaS Plan Status:</b> ${plan.status} (${plan.daysLeft === Infinity ? "Lifetime Free" : plan.daysLeft + " days left"}) ·
          <b>Image Privacy:</b> Cropped Tag + Bill Image only (Daily Midnight Auto-Erase: ${v2.shop.dailyAutoErase ? "ON" : "OFF"}).
        </div>
      `;
      document.getElementById("v2-check-upd").onclick = () => checkForAppUpdates(false);
      document.getElementById("v2-save-set").onclick = () => {
        v2.shop.name = document.getElementById("v2-s-name").value.trim() || "Bhabhi Sarees";
        v2.shop.waBridgeUrl = document.getElementById("v2-s-wa").value.trim();
        v2.shop.printerMac = document.getElementById("v2-s-mac").value.trim();
        v2.shop.driveFolderLink = document.getElementById("v2-s-drv").value.trim();
        saveV2(true);
        alert("Settings saved & synced simultaneously across Website & App!");
      };
    }
  }

  window.V2App = {
    getState: () => v2,
    saveState: saveV2,
    checkForAppUpdates,
    installUpdate,
    sendBillToCustomer,
    printBillBW
  };

  window.addEventListener("DOMContentLoaded", () => {
    runDailyLocalImagePurge();
    applyDynamicShopBranding();
    mountV2Launcher();
    startV2RealtimeSync();
    setTimeout(() => checkForAppUpdates(true), 2500);
  });
})();
