/**
 * ChitKriti — Multi-Shop Switcher, Dynamic Shop Branding & Unslop Motion (V2.2.0)
 * ₹0/month, zero external dependencies, strict XSS escaping, 144Hz GPU-composited.
 */
(function () {
  "use strict";

  const BRAND_PORTAL = "चित्कृति · ChitKriti";
  const CACHE_ACTIVE_KEY = "ck_active_shop_meta_v1";
  const CACHE_SHOPS_KEY = "ck_known_shops_v1";
  const SEEDED_SHOPS = [
    {
      shopId: "bhabhi-sarees",
      shopName: "Bhabhi Sarees",
      city: "Ramgarh Cantonment, Jharkhand",
      planType: "LIFETIME_FREE",
      status: "ACTIVE",
      phone: "8797985306"
    }
  ];

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw) || fallback; } catch (_) { return fallback; }
  }

  function getQueryShopId() {
    try {
      return (new URLSearchParams(window.location.search).get("shop") || "").trim();
    } catch (_) {
      return "";
    }
  }

  function getCachedShops() {
    const saved = safeJsonParse(localStorage.getItem(CACHE_SHOPS_KEY) || "[]", []);
    const map = new Map();
    SEEDED_SHOPS.forEach(s => map.set(s.shopId, s));
    if (Array.isArray(saved)) {
      saved.forEach(s => {
        if (s && s.shopId) map.set(String(s.shopId), Object.assign({}, map.get(String(s.shopId)) || {}, s));
      });
    }
    return Array.from(map.values());
  }

  function saveCachedShops(list) {
    try {
      localStorage.setItem(CACHE_SHOPS_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function getActiveShopMeta() {
    const qShop = getQueryShopId();
    const user = (window.currentUser && window.currentUser.uid) ? window.currentUser : null;
    const settings = (window.state && window.state.settings) ? window.state.settings : {};
    const cached = safeJsonParse(localStorage.getItem(CACHE_ACTIVE_KEY) || "null", null);

    // Priority: URL ?shop= match > logged-in user's shop settings > cached active shop > neutral portal
    if (qShop) {
      const known = getCachedShops().find(s => s.shopId === qShop);
      if (known) return {
        shopId: known.shopId,
        shopName: settings.shopName && settings.shopId === qShop ? settings.shopName : known.shopName,
        shopAddr: known.city || settings.shopAddr || "",
        phone: known.phone || settings.waNum || ""
      };
      if (settings.shopName && settings.shopName !== "Bhabhi Sarees") {
        return { shopId: qShop, shopName: settings.shopName, shopAddr: settings.shopAddr || "", phone: settings.waNum || "" };
      }
      if (cached && cached.shopId === qShop) return cached;
      return { shopId: qShop, shopName: qShop.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()), shopAddr: "", phone: "" };
    }

    if (user && user.uid) {
      if (settings.shopName) {
        return {
          shopId: user.shopId || settings.shopId || "bhabhi-sarees",
          shopName: settings.shopName,
          shopAddr: settings.shopAddr || "",
          phone: settings.waNum || ""
        };
      }
      if (cached && cached.shopName) return cached;
    }

    return { shopId: "", shopName: "", shopAddr: "", phone: "" };
  }

  function ckApplyShopBranding(override) {
    const meta = override || getActiveShopMeta();
    const isNamedShop = Boolean(meta && meta.shopName);
    const displayName = isNamedShop ? meta.shopName : BRAND_PORTAL;

    if (isNamedShop) {
      try { localStorage.setItem(CACHE_ACTIVE_KEY, JSON.stringify(meta)); } catch (_) {}
      document.title = displayName + " — Retail Sync & Billing";
    } else {
      document.title = BRAND_PORTAL + " — Retail Sync & Billing Portal";
    }

    const hdr = document.getElementById("hdrShopName");
    if (hdr) hdr.textContent = displayName;

    const mark = document.getElementById("hdrBrandMark");
    if (mark) {
      if (isNamedShop) {
        const initials = meta.shopName.trim().split(/\s+/).map(w => w[0] || "").join("").toUpperCase().slice(0, 2) || "CK";
        mark.textContent = initials;
      } else {
        mark.textContent = "चि";
      }
    }

    const hdrSub = document.getElementById("hdrShopSub");
    if (hdrSub) {
      hdrSub.textContent = isNamedShop
        ? (meta.shopAddr || "Active Retail Workspace")
        : "Multi-Retail Sync & Billing Portal";
    }

    const eyebrow = document.getElementById("heroEyebrow");
    if (eyebrow) {
      eyebrow.textContent = isNamedShop
        ? (meta.shopAddr ? meta.shopAddr + " • Verified Shop" : "Verified Retail Showroom")
        : "Smart Retail • Offline-First Web + Android";
    }

    const storeTitle = document.getElementById("heroStoreTitle");
    if (storeTitle) {
      storeTitle.textContent = isNamedShop ? ("Visit " + meta.shopName) : "ChitKriti Retail Portal";
    }

    const storeAddr = document.getElementById("heroStoreAddr");
    if (storeAddr) {
      storeAddr.innerHTML = isNamedShop
        ? ("<strong>Address:</strong> " + esc(meta.shopAddr || "Configured inside Shop Settings"))
        : ("<strong>Platform:</strong> चित्कृति · ChitKriti Multi-Shop SaaS");
    }

    const heroH1 = document.querySelector("#publicView h1, .hero h1");
    if (heroH1 && !heroH1.dataset.ckKeepCustom) {
      heroH1.textContent = isNamedShop
        ? displayName + (meta.shopAddr ? " — " + meta.shopAddr : " — Digital Showroom")
        : BRAND_PORTAL + " — Smart Multi-Retail Billing & Sync";
    }

    const loginH3 = document.querySelector("#loginModal h3");
    if (loginH3) {
      loginH3.textContent = isNamedShop
        ? displayName + " — Portal Login"
        : BRAND_PORTAL + " — Retail Login";
    }

    document.querySelectorAll("[data-ck-shop-name]").forEach(el => {
      el.textContent = displayName;
    });
    document.querySelectorAll("[data-ck-shop-addr]").forEach(el => {
      el.textContent = (meta && meta.shopAddr) ? meta.shopAddr : "";
    });
    document.querySelectorAll("[data-ck-shop-phone]").forEach(el => {
      el.textContent = (meta && meta.phone) ? meta.phone : "";
    });

    ensureSwitchShopButton();
  }

  function isSuperAdmin() {
    const u = window.currentUser;
    return Boolean(u && u.uid && String(u.role || "").toLowerCase() === "superadmin");
  }

  function ensureSwitchShopButton() {
    let btn = document.getElementById("ckSwitchShopBtn");
    if (!isSuperAdmin()) {
      if (btn) btn.classList.add("hidden");
      return;
    }
    if (!btn) {
      const host = document.getElementById("syncBadge")?.parentElement
        || document.getElementById("logoutBtn")?.parentElement
        || document.querySelector("header .top-actions, header");
      if (!host) return;
      btn = document.createElement("button");
      btn.id = "ckSwitchShopBtn";
      btn.type = "button";
      btn.className = "ck-switch-shop-btn";
      btn.title = "Switch onboarded shop (Superadmin)";
      btn.addEventListener("click", () => openCkShopPicker());
      host.insertBefore(btn, document.getElementById("logoutBtn") || null);
    }
    const meta = getActiveShopMeta();
    btn.textContent = "⇄ " + (meta.shopName ? meta.shopName : "Select Shop");
    btn.classList.remove("hidden");
  }

  function ensureShopPickerModal() {
    let modal = document.getElementById("ckShopPickerModal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "ckShopPickerModal";
    modal.className = "ck-picker-overlay hidden";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Select Onboarded Shop");

    modal.innerHTML = [
      '<div class="ck-picker-card ck-grain-surface">',
      '  <div class="ck-picker-head">',
      '    <div>',
      '      <h2 class="ck-picker-title">Select Onboarded Shop</h2>',
      '      <p class="ck-picker-sub">Superadmin workspace switcher — choose a registered shop to open.</p>',
      '    </div>',
      '    <button type="button" class="ck-picker-close" id="ckPickerCloseBtn" aria-label="Close">×</button>',
      '  </div>',
      '  <div id="ckSaasCmdStrip" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-bottom:10px;"></div>',
      '  <div class="ck-picker-controls">',
      '    <input type="search" id="ckPickerSearch" class="ck-picker-search" placeholder="Search shop name, city, or plan..." autocomplete="off" />',
      '    <button type="button" id="ckPickerPlanMgrBtn" class="ck-picker-refresh" title="Edit Live Website & Plan Prices">👑 Prices</button>',
      '    <button type="button" id="ckPickerExportCsvBtn" class="ck-picker-refresh" title="Export All Verified Shop Leads as CSV">📥 Leads CSV</button>',
      '    <button type="button" id="ckPickerRefreshBtn" class="ck-picker-refresh">Refresh</button>',
      '  </div>',
      '  <div id="ckPickerStatus" class="ck-picker-status"></div>',
      '  <div id="ckPickerList" class="ck-picker-list"></div>',
      '</div>'
    ].join("");

    document.body.appendChild(modal);

    modal.addEventListener("click", e => {
      if (e.target === modal) closeCkShopPicker();
    });
    modal.querySelector("#ckPickerCloseBtn").addEventListener("click", closeCkShopPicker);
    modal.querySelector("#ckPickerSearch").addEventListener("input", () => renderCkShopPicker(currentPickerShops));
    modal.querySelector("#ckPickerRefreshBtn").addEventListener("click", () => loadShopsFromRegistry(true));
    const pmBtn = modal.querySelector("#ckPickerPlanMgrBtn");
    if (pmBtn) pmBtn.addEventListener("click", () => {
      closeCkShopPicker();
      if (typeof window.openCkPlanManager === "function") window.openCkPlanManager();
    });
    const csvBtn = modal.querySelector("#ckPickerExportCsvBtn");
    if (csvBtn) csvBtn.addEventListener("click", () => exportShopLeadsCsv(currentPickerShops));
    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) closeCkShopPicker();
    });

    return modal;
  }

  let currentPickerShops = getCachedShops();

  function exportShopLeadsCsv(shops) {
    const header = ["Shop Name", "Shop ID", "City", "Owner Email", "Owner Phone", "Email Verified", "WhatsApp Verified", "Plan", "Status", "Referred By", "Expires At"];
    const cell = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const rows = [header.map(cell).join(",")];
    (shops || []).forEach(s => {
      rows.push([
        s.shopName || "", s.shopId || "", s.city || "", s.ownerEmail || "", s.ownerPhone || "",
        s.emailVerified ? "YES" : "NO", s.whatsappVerified ? "YES" : "NO",
        s.planType || "", s.status || "", s.referredBy || "",
        s.expiresAt ? new Date(Number(s.expiresAt)).toISOString().slice(0, 10) : ""
      ].map(cell).join(","));
    });
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chitkriti_shop_leads_" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (typeof window.showCkToast === "function") window.showCkToast("Exported " + (shops || []).length + " shop lead(s) to CSV!");
  }

  function renderSaasCommandStrip(shops) {
    const strip = document.getElementById("ckSaasCmdStrip");
    if (!strip) return;
    const cfg = (typeof window.ckGetSaasConfig === "function") ? window.ckGetSaasConfig() : { monthlyPrice: 700, annualPrice: 6000 };
    const now = Date.now();
    let paid = 0, trials = 0, expiring = 0, estMrr = 0;
    (shops || []).forEach(s => {
      const plan = String(s.planType || "TRIAL_14").toUpperCase();
      const status = String(s.status || "ACTIVE").toUpperCase();
      const exp = Number(s.expiresAt || 0);
      if (status !== "ACTIVE") return;
      if (plan === "MONTHLY") { paid++; estMrr += (Number(cfg.monthlyPrice) || 700); }
      else if (plan === "ANNUAL") { paid++; estMrr += Math.round((Number(cfg.annualPrice) || 6000) / 12); }
      else if (plan === "TRIAL_14") { trials++; }
      if (plan !== "LIFETIME_FREE" && exp > now && (exp - now) <= 7 * 86400000) expiring++;
    });
    const card = (lbl, val, color) =>
      '<div style="padding:8px 10px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:var(--surface-2,#f8fafc);">' +
      '<div style="font-size:10px;font-weight:700;color:var(--muted,#64748b);text-transform:uppercase;">' + lbl + '</div>' +
      '<div style="font-size:18px;font-weight:900;color:' + color + ';">' + val + '</div></div>';
    strip.innerHTML = [
      card("Active Paid", paid, "#16a34a"),
      card("Active Trials", trials, "#2563eb"),
      card("Expiring ≤ 7d", expiring, expiring > 0 ? "#d97706" : "var(--text,#0f172a)"),
      card("Est. MRR", "₹" + estMrr.toLocaleString("en-IN"), "#7c3aed")
    ].join("");
  }

  async function updateShopSubscription(shopId, action) {
    if (!isSuperAdmin() || !shopId) return;
    const statusEl = document.getElementById("ckPickerStatus");
    const now = Date.now();
    let patch = { updatedAt: now };
    if (action === "trial14") {
      patch = { planType: "TRIAL_14", status: "ACTIVE", expiresAt: now + 14 * 86400000, updatedAt: now };
    } else if (action === "monthly") {
      patch = { planType: "MONTHLY", status: "ACTIVE", expiresAt: now + 30 * 86400000, updatedAt: now };
    } else if (action === "annual") {
      patch = { planType: "ANNUAL", status: "ACTIVE", expiresAt: now + 365 * 86400000, updatedAt: now };
    } else if (action === "pause") {
      patch = { status: "PAUSED", updatedAt: now };
    } else if (action === "lifetime") {
      patch = { planType: "LIFETIME_FREE", status: "ACTIVE", expiresAt: null, updatedAt: now };
    } else if (action === "verify_wa") {
      patch = { whatsappVerified: true, updatedAt: now };
    }
    if (statusEl) statusEl.textContent = "Updating " + shopId + " → " + (patch.planType || patch.status) + "...";
    try {
      if (window.fbDb && navigator.onLine) {
        await window.fbDb.collection("saas_registry").doc(shopId).set(patch, { merge: true });
        await window.fbDb.collection("shops").doc(shopId).set(patch, { merge: true });
      }
      currentPickerShops = currentPickerShops.map(s => s.shopId === shopId ? Object.assign({}, s, patch) : s);
      saveCachedShops(currentPickerShops);
      renderCkShopPicker(currentPickerShops);
      if (typeof window.showCkToast === "function") {
        window.showCkToast("Updated " + shopId + " → " + (patch.planType || patch.status));
      }
      if (statusEl) statusEl.textContent = "✅ Updated " + shopId + " live.";
    } catch (e) {
      if (statusEl) statusEl.textContent = "Cloud update failed: " + (e.message || e);
    }
  }

  function renderCkShopPicker(shops) {
    renderSaasCommandStrip(shops);
    const listEl = document.getElementById("ckPickerList");
    const searchEl = document.getElementById("ckPickerSearch");
    if (!listEl) return;

    const q = (searchEl ? searchEl.value : "").trim().toLowerCase();
    const activeId = getActiveShopMeta().shopId;
    const filtered = (shops || []).filter(s => {
      if (!q) return true;
      return [s.shopName, s.city, s.planType, s.shopId, s.status, s.referredBy]
        .some(v => String(v || "").toLowerCase().includes(q));
    });

    if (!filtered.length) {
      listEl.innerHTML = '<div class="ck-picker-empty">No matching onboarded shops found.</div>';
      return;
    }

    listEl.innerHTML = filtered.map(s => {
      const id = String(s.shopId || "");
      const name = String(s.shopName || id);
      const city = String(s.city || "Location not set");
      const plan = String(s.planType || "TRIAL_14");
      const status = String(s.status || "ACTIVE").toUpperCase();
      const exp = Number(s.expiresAt || 0);
      const expTxt = plan === "LIFETIME_FREE" ? "Never expires" : (exp ? ("Exp: " + new Date(exp).toLocaleDateString("en-IN")) : "No expiry");
      const refTxt = s.referredBy ? (" · Ref: " + esc(s.referredBy)) : "";
      const isCurrent = activeId && activeId === id;
      const statusClass = status === "ACTIVE" ? "is-active" : "is-paused";

      return [
        '<div class="ck-shop-row' + (isCurrent ? ' is-current' : '') + '" style="flex-direction:column;align-items:stretch;gap:8px;">',
        '  <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">',
        '    <div class="ck-shop-info">',
        '      <div class="ck-shop-name-line">',
        '        <span class="ck-status-dot ' + statusClass + '" aria-hidden="true"></span>',
        '        <strong class="ck-shop-name">' + esc(name) + '</strong>',
        '        <span class="ck-plan-chip">' + esc(plan) + '</span>',
        '        <span class="ck-plan-chip" style="opacity:0.8;">' + esc(status) + '</span>',
        (isCurrent ? '        <span class="ck-current-chip">Open</span>' : ''),
        '      </div>',
        '      <div class="ck-shop-meta">' + esc(city) + ' · ID: ' + esc(id) + ' · ' + esc(expTxt) + refTxt +
        (s.ownerPhone ? (' · 📱 ' + esc(s.ownerPhone) + (s.whatsappVerified ? ' ✅' : ' (WA Pending)')) : '') +
        (s.ownerEmail ? (' · ✉️ ' + esc(s.ownerEmail)) : '') + '</div>',
        '    </div>',
        '    <button type="button" class="ck-enter-shop-btn" data-shop-id="' + esc(id) + '" data-shop-name="' + esc(name) + '" data-shop-city="' + esc(city) + '">Enter Shop →</button>',
        '  </div>',
        '  <div style="display:flex;gap:5px;flex-wrap:wrap;padding-top:6px;border-top:1px dashed var(--border,#e2e8f0);">',
        '    <button type="button" class="ck-sub-act-btn" data-sub-id="' + esc(id) + '" data-sub-act="trial14" style="font-size:11px;padding:4px 8px;border-radius:6px;border:1px solid var(--border,#cbd5e1);background:var(--surface,#fff);color:var(--text,#0f172a);cursor:pointer;">+14d Trial</button>',
        '    <button type="button" class="ck-sub-act-btn" data-sub-id="' + esc(id) + '" data-sub-act="monthly" style="font-size:11px;padding:4px 8px;border-radius:6px;border:1px solid #2563eb;background:rgba(37,99,235,0.08);color:#2563eb;font-weight:700;cursor:pointer;">Activate Monthly</button>',
        '    <button type="button" class="ck-sub-act-btn" data-sub-id="' + esc(id) + '" data-sub-act="annual" style="font-size:11px;padding:4px 8px;border-radius:6px;border:1px solid #16a34a;background:rgba(22,163,74,0.08);color:#16a34a;font-weight:700;cursor:pointer;">Activate Annual</button>',
        '    <button type="button" class="ck-sub-act-btn" data-sub-id="' + esc(id) + '" data-sub-act="pause" style="font-size:11px;padding:4px 8px;border-radius:6px;border:1px solid #dc2626;background:rgba(220,38,38,0.08);color:#dc2626;cursor:pointer;">Pause</button>',
        '    <button type="button" class="ck-sub-act-btn" data-sub-id="' + esc(id) + '" data-sub-act="lifetime" style="font-size:11px;padding:4px 8px;border-radius:6px;border:1px solid #7c3aed;background:rgba(124,58,237,0.08);color:#7c3aed;cursor:pointer;">Lifetime Free</button>',
        (!s.whatsappVerified ? '    <button type="button" class="ck-sub-act-btn" data-sub-id="' + esc(id) + '" data-sub-act="verify_wa" style="font-size:11px;padding:4px 8px;border-radius:6px;border:1px solid #059669;background:rgba(5,150,105,0.08);color:#059669;font-weight:700;cursor:pointer;">✅ Verify WA</button>' : ''),
        '  </div>',
        '</div>'
      ].join("");
    }).join("");

    listEl.querySelectorAll(".ck-enter-shop-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const shopId = btn.getAttribute("data-shop-id") || "";
        const shopName = btn.getAttribute("data-shop-name") || shopId;
        const shopCity = btn.getAttribute("data-shop-city") || "";
        selectShop(shopId, shopName, shopCity);
      });
    });

    listEl.querySelectorAll(".ck-sub-act-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        updateShopSubscription(btn.getAttribute("data-sub-id"), btn.getAttribute("data-sub-act"));
      });
    });
  }

  function selectShop(shopId, shopName, shopCity) {
    if (!shopId) return;
    try {
      localStorage.setItem(CACHE_ACTIVE_KEY, JSON.stringify({
        shopId, shopName, shopAddr: shopCity, phone: ""
      }));
      sessionStorage.setItem("ck_shop_chosen_once", "1");
    } catch (_) {}

    if (window.state && window.state.settings) {
      window.state.settings.shopId = shopId;
      window.state.settings.shopName = shopName;
      if (shopCity) window.state.settings.shopAddr = shopCity;
    }

    ckApplyShopBranding({ shopId, shopName, shopAddr: shopCity, phone: "" });
    closeCkShopPicker();

    if (typeof window.openShopAsSuperAdmin === "function" && isSuperAdmin()) {
      window.openShopAsSuperAdmin(shopId);
    } else {
      window.location.href = window.location.pathname + "?shop=" + encodeURIComponent(shopId);
    }
  }

  async function loadShopsFromRegistry(forceMsg) {
    const statusEl = document.getElementById("ckPickerStatus");
    currentPickerShops = getCachedShops();
    renderCkShopPicker(currentPickerShops);

    if (!window.fbDb || !navigator.onLine) {
      if (statusEl) statusEl.textContent = "Offline mode — showing saved shops.";
      return;
    }

    if (statusEl) statusEl.textContent = "Syncing onboarded shops...";
    try {
      const snap = await window.fbDb.collection("saas_registry").get();
      const map = new Map();
      SEEDED_SHOPS.forEach(s => map.set(s.shopId, s));
      snap.forEach(doc => {
        const d = doc.data() || {};
        const id = d.shopId || doc.id;
        if (id) map.set(id, Object.assign({ shopId: id }, map.get(id) || {}, d));
      });
      currentPickerShops = Array.from(map.values()).sort((a, b) =>
        String(a.shopName || "").localeCompare(String(b.shopName || ""))
      );
      saveCachedShops(currentPickerShops);
      renderCkShopPicker(currentPickerShops);
      if (statusEl) statusEl.textContent = currentPickerShops.length + " onboarded shop(s) ready" + (forceMsg ? " — refreshed." : ".");
    } catch (_) {
      if (statusEl) statusEl.textContent = "Showing cached shops (cloud registry unavailable right now).";
    }
  }

  function openCkShopPicker() {
    if (!isSuperAdmin()) return;
    const modal = ensureShopPickerModal();
    modal.classList.remove("hidden");
    const search = document.getElementById("ckPickerSearch");
    if (search) { search.value = ""; setTimeout(() => search.focus(), 60); }
    loadShopsFromRegistry(false);
  }

  function closeCkShopPicker() {
    const modal = document.getElementById("ckShopPickerModal");
    if (modal) modal.classList.add("hidden");
  }

  // Subtle Unslop Motion: Desktop-only 3D Hero Parallax + KPI Count-Up
  function initUnslopMotion() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    document.documentElement.classList.add("ck-unslop-ready");

    // 3D Parallax on hero (desktop pointer only — zero impact on mobile billing)
    if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) {
      const hero = document.querySelector("#publicView .hero, .ck-hero, .hero-stage");
      if (hero) {
        let raf = null;
        hero.style.transformStyle = "preserve-3d";
        hero.style.willChange = "transform";
        hero.addEventListener("mousemove", e => {
          const r = hero.getBoundingClientRect();
          if (!r.width || !r.height) return;
          const nx = ((e.clientX - r.left) / r.width) - 0.5;
          const ny = ((e.clientY - r.top) / r.height) - 0.5;
          if (raf) cancelAnimationFrame(raf);
          raf = requestAnimationFrame(() => {
            hero.style.transform = `perspective(1200px) rotateY(${(nx * 4.5).toFixed(2)}deg) rotateX(${(-ny * 3.5).toFixed(2)}deg)`;
          });
        });
        hero.addEventListener("mouseleave", () => {
          if (raf) cancelAnimationFrame(raf);
          hero.style.transform = "perspective(1200px) rotateY(0deg) rotateX(0deg)";
        });
      }
    }

    // Subtle KPI count-up for marked elements
    document.querySelectorAll("[data-ck-countup]").forEach(el => {
      const target = parseFloat(el.getAttribute("data-ck-countup"));
      if (!isFinite(target)) return;
      const prefix = el.getAttribute("data-ck-prefix") || "";
      const suffix = el.getAttribute("data-ck-suffix") || "";
      const dur = 520;
      const start = performance.now();
      function step(now) {
        const t = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - t, 3);
        const val = Math.round(target * eased);
        el.textContent = prefix + val.toLocaleString("en-IN") + suffix;
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }

  // Expose public API
  window.ckApplyShopBranding = ckApplyShopBranding;
  window.openCkShopPicker = openCkShopPicker;
  window.closeCkShopPicker = closeCkShopPicker;
  window.ensureSwitchShopButton = ensureSwitchShopButton;

  // Dynamic WhatsApp helper used instead of hardcoded "Bhabhi Sarees"
  window.getCkWhatsappMsg = function (topic) {
    const meta = getActiveShopMeta();
    const label = meta.shopName || BRAND_PORTAL;
    const place = meta.shopAddr ? " (" + meta.shopAddr + ")" : "";
    return "Namaste " + label + place + ", I would like to enquire about: " + String(topic || "");
  };

  function boot() {
    ckApplyShopBranding();
    initUnslopMotion();
    // Auto-open Shop Picker right after a Superadmin login if no shop was explicitly chosen yet
    if (isSuperAdmin() && !getQueryShopId()) {
      try {
        if (!sessionStorage.getItem("ck_shop_chosen_once")) {
          setTimeout(() => openCkShopPicker(), 240);
        }
      } catch (_) {}
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
