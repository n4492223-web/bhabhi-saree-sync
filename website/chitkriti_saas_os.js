/* ==========================================================================
   ChitKriti SaaS OS V2.4.0 (website/chitkriti_saas_os.js)
   - Collapsible Left Sidebar (Desktop Rail + Mobile Slide-Over Drawer)
   - No-Code Superadmin Website & Plan Manager (Firestore live config)
   - Direct Zero-Gateway-Cut UPI QR Subscription Modal (cprajwal5@oksbi)
   - Auto-Trial Countdown Banner + Soft Read-Only Renewal Lock
   - 3-Step First-Time Owner Welcome Bar
   - Customer Udhaar / Credit Khata + 1-Tap WhatsApp Payment Reminder
   - 1-Tap Daily Galla / Closing Report on WhatsApp
   - 1-Tap "Refer a Shop -> Get 1 Month Free" Referral Engine
   Zero theme overrides: inherits index.html --surface, --border, --blue, --text.
   ========================================================================== */
(function () {
  "use strict";

  const CFG_CACHE_KEY = "ck_saas_config_v1";
  const SIDEBAR_COLLAPSE_KEY = "ck_sidebar_collapsed_v1";
  const WELCOME_DISMISS_KEY = "ck_welcome_dismissed_v1";
  const SHOP_LICENSE_CACHE_PREFIX = "ck_shop_license_v1_";

  const DEFAULT_CONFIG = {
    monthlyPrice: 700,
    annualPrice: 6000,
    trialDays: 14,
    upiId: "cprajwal5@oksbi",
    payeeName: "ChitKriti",
    salesWhatsapp: "916204003259",
    promoEnabled: false,
    promoText: "Launch Offer: 14-Day Free Trial — Zero Hardware Required",
    heroSub: "Run your entire saree & garment showroom from one phone—from secret cost tags to sparkling WhatsApp bills.",
    brochureUrl: "",
    updatedAt: 0
  };

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeJson(raw, fallback) {
    try { return raw ? JSON.parse(raw) : fallback; } catch (_) { return fallback; }
  }

  function fmtInr(n) {
    const num = Math.round(Number(n) || 0);
    try { return "₹" + num.toLocaleString("en-IN"); } catch (_) { return "₹" + num; }
  }

  function toast(msg, type) {
    if (typeof window.showCkToast === "function") {
      window.showCkToast(msg, type);
    } else {
      console.log("[ChitKriti]", msg);
    }
  }

  function getConfig() {
    const cached = safeJson(localStorage.getItem(CFG_CACHE_KEY), {});
    return Object.assign({}, DEFAULT_CONFIG, cached || {});
  }

  function setLocalConfig(cfg) {
    const merged = Object.assign({}, DEFAULT_CONFIG, cfg || {});
    merged.monthlyPrice = Math.max(1, Number(merged.monthlyPrice) || 700);
    merged.annualPrice = Math.max(1, Number(merged.annualPrice) || 6000);
    merged.trialDays = Math.max(1, Math.min(90, Number(merged.trialDays) || 14));
    merged.upiId = String(merged.upiId || "cprajwal5@oksbi").trim();
    merged.payeeName = String(merged.payeeName || "ChitKriti").trim();
    merged.salesWhatsapp = String(merged.salesWhatsapp || "916204003259").replace(/\D/g, "") || "916204003259";
    merged.promoEnabled = !!merged.promoEnabled;
    merged.promoText = String(merged.promoText || "").trim();
    merged.heroSub = String(merged.heroSub || "").trim();
    merged.brochureUrl = String(merged.brochureUrl || "").trim();
    try { localStorage.setItem(CFG_CACHE_KEY, JSON.stringify(merged)); } catch (_) {}
    window.CK_SAAS_CONFIG = merged;
    return merged;
  }

  window.CK_SAAS_CONFIG = getConfig();

  function getActiveShopId() {
    const q = new URLSearchParams(window.location.search).get("shop");
    if (q && q.trim()) return q.trim();
    if (window.currentUser && window.currentUser.shopId) return window.currentUser.shopId;
    if (window.state && window.state.settings && window.state.settings.shopId) return window.state.settings.shopId;
    return "bhabhi-sarees";
  }

  function getActiveShopName() {
    if (window.state && window.state.settings && window.state.settings.shopName) {
      return window.state.settings.shopName;
    }
    return "Bhabhi Sarees";
  }

  function isSuperAdmin() {
    return !!(window.currentUser && window.currentUser.role === "superadmin");
  }

  function isOwnerOrAdmin() {
    return !!(window.currentUser && (window.currentUser.role === "owner" || window.currentUser.role === "superadmin"));
  }

  function isStaff() {
    return !!(window.currentUser && window.currentUser.role === "staff");
  }

  /* ------------------------------------------------------------------------
     Capture ?ref= referral code on landing so signup records referredBy
     ------------------------------------------------------------------------ */
  (function captureReferral() {
    try {
      const ref = (new URLSearchParams(window.location.search).get("ref") || "").trim();
      if (ref) sessionStorage.setItem("ck_ref_by", ref.slice(0, 60));
    } catch (_) {}
  })();

  /* ------------------------------------------------------------------------
     Sync Global SaaS Config from Firestore (settings/public_shop + saas_config/global)
     ------------------------------------------------------------------------ */
  async function loadCloudSaasConfig() {
    if (!window.fbDb || !navigator.onLine) return window.CK_SAAS_CONFIG;
    let best = getConfig();
    try {
      const pubDoc = await window.fbDb.collection("settings").doc("public_shop").get();
      if (pubDoc.exists && pubDoc.data() && pubDoc.data().saasConfig) {
        const sc = pubDoc.data().saasConfig;
        if ((sc.updatedAt || 0) >= (best.updatedAt || 0)) best = setLocalConfig(sc);
      }
    } catch (_) {}
    try {
      const cfgDoc = await window.fbDb.collection("saas_config").doc("global").get();
      if (cfgDoc.exists && cfgDoc.data()) {
        const sc = cfgDoc.data();
        if ((sc.updatedAt || 0) >= (best.updatedAt || 0)) best = setLocalConfig(sc);
      }
    } catch (_) {}
    return best;
  }

  async function saveCloudSaasConfig(nextCfg) {
    const clean = setLocalConfig(Object.assign({}, nextCfg, { updatedAt: Date.now() }));
    if (!window.fbDb) {
      toast("Saved locally (offline mode). Connect internet to publish live.", "info");
      return { ok: true, localOnly: true, config: clean };
    }
    let savedPublic = false;
    let savedGlobal = false;
    let lastErr = null;
    try {
      await window.fbDb.collection("settings").doc("public_shop").set({ saasConfig: clean }, { merge: true });
      savedPublic = true;
    } catch (e) { lastErr = e; }
    try {
      await window.fbDb.collection("saas_config").doc("global").set(clean, { merge: true });
      savedGlobal = true;
    } catch (e) { if (!savedPublic) lastErr = e; }

    if (savedPublic || savedGlobal) {
      return { ok: true, savedPublic, savedGlobal, config: clean };
    }
    return { ok: false, error: lastErr ? (lastErr.message || String(lastErr)) : "Permission denied", config: clean };
  }

  /* ------------------------------------------------------------------------
     CSS Injection (Inherits native Light/Dark tokens, zero theme overrides)
     ------------------------------------------------------------------------ */
  function injectStyles() {
    if (document.getElementById("ckSaasOsStyles")) return;
    const st = document.createElement("style");
    st.id = "ckSaasOsStyles";
    st.textContent = `
      /* Collapsible Left Sidebar (Always Available via Top-Left ☰) */
      #ckGlobalHamburgerBtn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        border-radius: 10px;
        border: 1px solid var(--border, #e2e8f0);
        background: var(--surface-2, #f8fafc);
        color: var(--text, #0f172a);
        cursor: pointer;
        flex-shrink: 0;
        margin-right: 10px;
        transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
      }
      #ckGlobalHamburgerBtn:hover {
        border-color: var(--blue, #1d4ed8);
        background: var(--surface, #ffffff);
      }
      #ckGlobalHamburgerBtn svg { width: 20px; height: 20px; display: block; }
      #ckSidebar {
        position: fixed;
        top: 0;
        left: 0;
        bottom: 0;
        width: 268px;
        background: var(--surface, #ffffff);
        border-right: 1px solid var(--border, #e2e8f0);
        z-index: 1120;
        display: flex;
        flex-direction: column;
        transform: translateX(-105%);
        transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), width 0.2s ease;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.22);
        overflow: hidden;
      }
      body.ck-sb-open #ckSidebar {
        transform: translateX(0);
      }
      #ckSidebarBackdrop {
        display: none;
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.48);
        backdrop-filter: blur(2px);
        z-index: 1110;
      }
      body.ck-sb-open #ckSidebarBackdrop { display: block; }

      /* Desktop docked rail when logged in & pinned open */
      @media (min-width: 960px) {
        body.ck-sidebar-docked #ckSidebar {
          top: 60px;
          transform: translateX(0);
          box-shadow: none;
          z-index: 950;
        }
        body.ck-sidebar-docked #ckSidebarBackdrop { display: none !important; }
        body.ck-sidebar-docked.ck-sidebar-collapsed #ckSidebar { width: 68px; }
        body.ck-sidebar-docked #adminView,
        body.ck-sidebar-docked #staffView {
          margin-left: 268px;
          max-width: calc(100% - 268px);
          transition: margin-left 0.2s ease, max-width 0.2s ease;
        }
        body.ck-sidebar-docked.ck-sidebar-collapsed #adminView,
        body.ck-sidebar-docked.ck-sidebar-collapsed #staffView {
          margin-left: 68px;
          max-width: calc(100% - 68px);
        }
        body.ck-sidebar-docked #adminView > .tabs { display: none !important; }
      }
      @media (max-width: 959px) {
        body.ck-sidebar-docked #adminView > .tabs { display: none !important; }
      }
      .ck-sb-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 12px 14px;
        border-bottom: 1px solid var(--border, #e2e8f0);
        gap: 8px;
        min-height: 54px;
      }
      .ck-sb-title {
        font-size: 13px;
        font-weight: 800;
        color: var(--text, #0f172a);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ck-sb-me-card {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        margin: 8px 10px 4px 10px;
        border-radius: 12px;
        border: 1px solid var(--border, #e2e8f0);
        background: var(--surface-2, #f8fafc);
        cursor: pointer;
        text-align: left;
        transition: border-color 0.15s ease;
      }
      .ck-sb-me-card:hover { border-color: var(--blue, #1d4ed8); }
      .ck-sb-me-avatar {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: var(--blue, #1d4ed8);
        color: #fff;
        font-weight: 800;
        font-size: 14px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        flex-shrink: 0;
      }
      .ck-sb-me-info { min-width: 0; flex: 1; }
      .ck-sb-me-name { font-size: 12.5px; font-weight: 800; color: var(--text, #0f172a); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ck-sb-me-sub { font-size: 10.5px; color: var(--muted, #64748b); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ck-sb-collapse-btn {
        background: var(--surface-2, #f8fafc);
        border: 1px solid var(--border, #e2e8f0);
        color: var(--text, #0f172a);
        border-radius: 8px;
        width: 30px;
        height: 30px;
        cursor: pointer;
        font-size: 14px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .ck-sb-scroll {
        flex: 1;
        overflow-y: auto;
        padding: 6px 10px 16px 10px;
      }
      .ck-sb-footer {
        border-top: 1px solid var(--border, #e2e8f0);
        padding: 8px 10px;
        background: var(--surface, #ffffff);
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .ck-sb-group-lbl {
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--muted, #64748b);
        padding: 10px 8px 4px 8px;
        white-space: nowrap;
        overflow: hidden;
      }
      body.ck-sidebar-docked.ck-sidebar-collapsed .ck-sb-group-lbl,
      body.ck-sidebar-docked.ck-sidebar-collapsed .ck-sb-lbl,
      body.ck-sidebar-docked.ck-sidebar-collapsed .ck-sb-title,
      body.ck-sidebar-docked.ck-sidebar-collapsed .ck-sb-badge,
      body.ck-sidebar-docked.ck-sidebar-collapsed .ck-sb-me-info {
        display: none;
      }
      .ck-sb-item {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 10px;
        margin-bottom: 2px;
        border: 1px solid transparent;
        border-radius: 10px;
        background: transparent;
        color: var(--text, #0f172a);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        text-align: left;
        transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
      }
      .ck-sb-item:hover {
        background: var(--surface-2, #f8fafc);
        border-color: var(--border, #e2e8f0);
      }
      .ck-sb-item.active {
        background: var(--blue, #1d4ed8);
        color: #ffffff;
        border-color: var(--blue, #1d4ed8);
      }
      .ck-sb-item.ck-sb-accent { border: 1px dashed var(--blue, #1d4ed8); }
      .ck-sb-item.ck-sb-danger { color: #dc2626; }
      .ck-sb-icon { font-size: 16px; width: 22px; text-align: center; flex-shrink: 0; }
      .ck-sb-lbl { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; }
      .ck-sb-badge {
        font-size: 10px;
        font-weight: 800;
        padding: 2px 6px;
        border-radius: 999px;
        background: rgba(29, 78, 216, 0.12);
        color: var(--blue, #1d4ed8);
      }
      .ck-sb-item.active .ck-sb-badge { background: rgba(255,255,255,0.22); color: #fff; }

      /* Trial / License Banner & Welcome Bar */
      .ck-os-banner {
        border-radius: 12px;
        padding: 12px 14px;
        margin-bottom: 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        font-size: 13px;
        border: 1px solid var(--border, #e2e8f0);
        background: var(--surface, #ffffff);
      }
      .ck-os-banner.warn {
        border-left: 4px solid #d97706;
        background: rgba(245, 158, 11, 0.1);
      }
      .ck-os-banner.locked {
        border-left: 4px solid #dc2626;
        background: rgba(220, 38, 38, 0.1);
      }
      .ck-welcome-steps {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
        gap: 8px;
        width: 100%;
        margin-top: 8px;
      }
      .ck-w-step {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 9px 11px;
        border-radius: 10px;
        border: 1px solid var(--border, #e2e8f0);
        background: var(--surface-2, #f8fafc);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .ck-w-step.done {
        opacity: 0.72;
        border-color: #16a34a;
      }

      /* Shared SaaS OS Modals */
      .ck-os-modal-bg {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.65);
        z-index: 1200;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 14px;
      }
      .ck-os-modal-bg.open { display: flex; }
      .ck-os-modal {
        background: var(--surface, #ffffff);
        color: var(--text, #0f172a);
        border: 1px solid var(--border, #e2e8f0);
        border-radius: 16px;
        width: 100%;
        max-width: 620px;
        max-height: 90vh;
        overflow-y: auto;
        padding: 18px 20px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
      }
      .ck-os-modal-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-bottom: 10px;
        margin-bottom: 14px;
        border-bottom: 1px solid var(--border, #e2e8f0);
      }
      .ck-os-modal-hdr h3 { margin: 0; font-size: 17px; }
      .ck-os-grid2 {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        gap: 10px;
        margin-bottom: 12px;
      }
      .ck-plan-card {
        border: 2px solid var(--border, #e2e8f0);
        border-radius: 12px;
        padding: 12px;
        cursor: pointer;
        background: var(--surface-2, #f8fafc);
        transition: border-color 0.15s ease, transform 0.15s ease;
      }
      .ck-plan-card.selected {
        border-color: var(--blue, #1d4ed8);
        box-shadow: 0 0 0 3px rgba(29, 78, 216, 0.16);
      }
      .ck-qr-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        padding: 14px;
        border-radius: 12px;
        background: #ffffff;
        color: #0f172a;
        border: 1px solid var(--border, #e2e8f0);
        margin: 10px 0;
      }
      .ck-udhaar-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid var(--border, #e2e8f0);
        background: var(--surface-2, #f8fafc);
        margin-bottom: 8px;
      }
      .ck-galla-box {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 12.5px;
        white-space: pre-wrap;
        background: var(--surface-2, #f8fafc);
        border: 1px solid var(--border, #e2e8f0);
        border-radius: 10px;
        padding: 12px;
        line-height: 1.55;
      }
    `;
    document.head.appendChild(st);
  }

  /* ------------------------------------------------------------------------
     1. COLLAPSIBLE LEFT SIDEBAR
     ------------------------------------------------------------------------ */
  let currentAdminTab = "audit";
  let currentStaffTab = "bill";

  function toggleGlobalSidebar() {
    const isDesktop = window.innerWidth >= 960;
    const isDocked = document.body.classList.contains("ck-sidebar-docked");
    if (isDesktop && isDocked) {
      toggleSidebarCollapse();
    } else {
      document.body.classList.toggle("ck-sb-open");
    }
  }

  function closeMobileSidebar() {
    document.body.classList.remove("ck-sb-open");
  }

  function ensureSidebarDom() {
    if (!document.getElementById("ckSidebarBackdrop")) {
      const bd = document.createElement("div");
      bd.id = "ckSidebarBackdrop";
      bd.onclick = closeMobileSidebar;
      document.body.appendChild(bd);
    }
    if (!document.getElementById("ckSidebar")) {
      const aside = document.createElement("aside");
      aside.id = "ckSidebar";
      aside.setAttribute("aria-label", "Main Navigation Sidebar");
      document.body.appendChild(aside);
    }
    // Always inject the 3-line hamburger button at the very top-left of header .brand
    const brandEl = document.querySelector("header.topbar .brand") || document.querySelector("header");
    if (brandEl && !document.getElementById("ckGlobalHamburgerBtn")) {
      const btn = document.createElement("button");
      btn.id = "ckGlobalHamburgerBtn";
      btn.type = "button";
      btn.setAttribute("aria-label", "Toggle Side Panel");
      btn.title = "Open / Collapse Menu";
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>';
      btn.onclick = toggleGlobalSidebar;
      brandEl.insertBefore(btn, brandEl.firstChild);
    }
  }

  function triggerAdminTab(tabKey) {
    currentAdminTab = tabKey;
    const tabs = document.querySelectorAll("#adminView > .tabs .tab");
    let matchedBtn = null;
    tabs.forEach((b) => {
      const oc = b.getAttribute("onclick") || "";
      if (oc.indexOf("'" + tabKey + "'") !== -1 || oc.indexOf('"' + tabKey + '"') !== -1) matchedBtn = b;
    });
    if (typeof window.showAdminTab === "function") window.showAdminTab(tabKey, matchedBtn || undefined);
    else if (matchedBtn) matchedBtn.click();
    closeMobileSidebar();
    renderSidebar();
  }

  function triggerStaffTab(tabKey) {
    currentStaffTab = tabKey;
    if (typeof window.showStaffTab === "function") window.showStaffTab(tabKey);
    closeMobileSidebar();
    renderSidebar();
  }

  function toggleSidebarCollapse() {
    const collapsed = document.body.classList.toggle("ck-sidebar-collapsed");
    try { localStorage.setItem(SIDEBAR_COLLAPSE_KEY, collapsed ? "1" : "0"); } catch (_) {}
  }

  function renderSidebar() {
    ensureSidebarDom();
    const aside = document.getElementById("ckSidebar");
    if (!aside) return;

    const adminVis = document.getElementById("adminView") && !document.getElementById("adminView").classList.contains("hidden");
    const staffVis = document.getElementById("staffView") && !document.getElementById("staffView").classList.contains("hidden");
    const loggedIn = !!(window.currentUser && (adminVis || staffVis));

    document.body.classList.toggle("ck-sidebar-docked", loggedIn);
    if (loggedIn && localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "1") {
      document.body.classList.add("ck-sidebar-collapsed");
    } else if (!loggedIn) {
      document.body.classList.remove("ck-sidebar-collapsed");
    }

    const u = window.currentUser || null;
    const prof = loadOwnerProfile();
    const initials = (u && u.name ? u.name : "CK").trim().split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
    const meAvatar = (prof && prof.photoDataUrl)
      ? `<img src="${esc(prof.photoDataUrl)}" alt="Me" style="width:100%;height:100%;object-fit:cover;" />`
      : esc(initials);

    let meCardHtml = "";
    if (u) {
      meCardHtml = `
        <button type="button" class="ck-sb-me-card" data-sb-act="me_account" title="My Account &amp; Password">
          <div class="ck-sb-me-avatar">${meAvatar}</div>
          <div class="ck-sb-me-info">
            <div class="ck-sb-me-name">${esc(u.name || "Account")}</div>
            <div class="ck-sb-me-sub">${esc((u.role || "owner").toUpperCase())} · ${esc(u.email || u.phone || getActiveShopName())}</div>
          </div>
        </button>
      `;
    }

    let itemsHtml = "";
    let footerHtml = "";

    if (!loggedIn) {
      itemsHtml = `
        <div class="ck-sb-group-lbl">Explore ChitKriti</div>
        <button class="ck-sb-item active" data-sb-act="close_only"><span class="ck-sb-icon">🏠</span><span class="ck-sb-lbl">Portal Home</span></button>
        <button class="ck-sb-item" data-sb-act="go_showcase"><span class="ck-sb-icon">✨</span><span class="ck-sb-lbl">Showcase &amp; Pricing</span></button>
        <div class="ck-sb-group-lbl">Account</div>
        <button class="ck-sb-item ck-sb-accent" data-sb-act="open_signup"><span class="ck-sb-icon">🚀</span><span class="ck-sb-lbl">Start Free 14-Day Trial</span></button>
        <button class="ck-sb-item" data-sb-act="open_signin"><span class="ck-sb-icon">🔐</span><span class="ck-sb-lbl">Sign In</span></button>
        <div class="ck-sb-group-lbl">Contact Us</div>
        <button class="ck-sb-item" data-sb-act="contact_wa"><span class="ck-sb-icon">💬</span><span class="ck-sb-lbl">WhatsApp (+91 62040 03259)</span></button>
        <button class="ck-sb-item" data-sb-act="contact_email"><span class="ck-sb-icon">✉️</span><span class="ck-sb-lbl">Email Support</span></button>
      `;
      footerHtml = `
        <button class="ck-sb-item" data-sb-act="app_settings"><span class="ck-sb-icon">⚙️</span><span class="ck-sb-lbl">Settings (Theme &amp; Language)</span></button>
      `;
    } else if (staffVis && isStaff()) {
      itemsHtml = `
        <div class="ck-sb-group-lbl">Counter POS</div>
        <button class="ck-sb-item ${currentStaffTab === "bill" ? "active" : ""}" data-sb-staff="bill"><span class="ck-sb-icon">🧾</span><span class="ck-sb-lbl">New Bill</span></button>
        <button class="ck-sb-item ${currentStaffTab === "photo" ? "active" : ""}" data-sb-staff="photo"><span class="ck-sb-icon">📷</span><span class="ck-sb-lbl">Bill Photo</span></button>
        <button class="ck-sb-item ${currentStaffTab === "expense" ? "active" : ""}" data-sb-staff="expense"><span class="ck-sb-icon">☕</span><span class="ck-sb-lbl">Chai / Expense</span></button>
        <button class="ck-sb-item ${currentStaffTab === "galla" ? "active" : ""}" data-sb-staff="galla"><span class="ck-sb-icon">💵</span><span class="ck-sb-lbl">Close Cash Count</span></button>
      `;
      footerHtml = `
        <button class="ck-sb-item" data-sb-act="me_account"><span class="ck-sb-icon">👤</span><span class="ck-sb-lbl">Me &amp; Password</span></button>
        <button class="ck-sb-item" data-sb-act="app_settings"><span class="ck-sb-icon">⚙️</span><span class="ck-sb-lbl">Settings</span></button>
        <button class="ck-sb-item ck-sb-danger" data-sb-act="sign_out"><span class="ck-sb-icon">🚪</span><span class="ck-sb-lbl">Sign Out</span></button>
      `;
    } else {
      const udhaarDue = getTotalPendingUdhaar();
      const udhaarBadge = udhaarDue > 0 ? `<span class="ck-sb-badge">${esc(fmtInr(udhaarDue))}</span>` : "";
      const btn = (key, icon, label) =>
        `<button class="ck-sb-item ${currentAdminTab === key ? "active" : ""}" data-sb-admin="${key}" title="${esc(label)}">
          <span class="ck-sb-icon">${icon}</span><span class="ck-sb-lbl">${esc(label)}</span>
        </button>`;
      itemsHtml = `
        <div class="ck-sb-group-lbl">Daily Ops</div>
        ${btn("audit", "📊", "Bill Audit & Insights")}
        ${btn("gst", "🧾", "CA GST & Tally Pack")}
        ${btn("alterations", "✂️", "Alterations & Karigar")}
        ${btn("layaways", "🔖", "Layaways & Credit Notes")}
        ${btn("ghardikhane", "🏠", "Ghar Dikhane Memo")}
        ${btn("stock", "📦", "Stock & Short Codes")}
        ${btn("ratecalc", "🧮", "Silent Rate & Break-Even")}
        <button class="ck-sb-item" data-sb-act="udhaar"><span class="ck-sb-icon">📒</span><span class="ck-sb-lbl">Udhaar / Credit Khata</span>${udhaarBadge}</button>
        <button class="ck-sb-item" data-sb-act="galla_wa"><span class="ck-sb-icon">📲</span><span class="ck-sb-lbl">Daily Galla Report</span></button>

        <div class="ck-sb-group-lbl">Team &amp; Customers</div>
        ${btn("crm", "💌", "Customer CRM & Promos")}
        ${btn("staff", "👥", "Staff & Shop Config")}
        ${btn("staffops", "🛡️", "Staff Monitor & 2FA")}
        ${btn("wholesalers", "🏭", "Wholesalers & Cheques")}
        ${btn("banks", "🏦", "Banks & Cash Out")}

        <div class="ck-sb-group-lbl">Growth &amp; Smart Tools</div>
        ${btn("pricing", "📈", "Marketplace Pricing")}
        ${btn("tags", "🏷️", "U-Loop Tags & Cipher")}
        ${btn("profit", "📊", "Dead-Stock & Margins")}
        ${btn("commissions", "🏆", "Staff Commissions")}
        ${btn("matrix", "🧩", "Variant Matrix & CSV")}
        ${btn("vip", "👑", "VIP Loyalty & WA")}
        ${btn("ocr", "📸", "AI Bill OCR Stock-In")}
        ${btn("cavault", "🏛️", "CA & Audit Vault")}
        ${btn("extras", "🏛️", "Shop Types & Tax AI")}
        ${btn("help", "🤖", "Help & AI Agent")}

        <div class="ck-sb-group-lbl">Account, Plan &amp; Referrals</div>
        <button class="ck-sb-item" data-sb-act="me_account"><span class="ck-sb-icon">👤</span><span class="ck-sb-lbl">Me &amp; Security</span>${getProfileCompletenessBadge()}</button>
        <button class="ck-sb-item ck-sb-accent" data-sb-act="upgrade"><span class="ck-sb-icon">💳</span><span class="ck-sb-lbl">Plan &amp; UPI Renewal</span></button>
        <button class="ck-sb-item" data-sb-act="refer"><span class="ck-sb-icon">🎁</span><span class="ck-sb-lbl">Refer Shop (+1 Mo Free)</span></button>
      `;
      if (isSuperAdmin()) {
        itemsHtml += `
          <div class="ck-sb-group-lbl">Superadmin Only</div>
          <button class="ck-sb-item ck-sb-accent" data-sb-act="visitors_leads"><span class="ck-sb-icon">📋</span><span class="ck-sb-lbl">Visitors &amp; Enrollments</span></button>
          <button class="ck-sb-item" data-sb-act="plan_mgr"><span class="ck-sb-icon">👑</span><span class="ck-sb-lbl">Website &amp; Plan Manager</span></button>
          <button class="ck-sb-item" data-sb-act="switch_shop"><span class="ck-sb-icon">🏬</span><span class="ck-sb-lbl">Manage All Shops</span></button>
        `;
      }
      footerHtml = `
        <button class="ck-sb-item" data-sb-act="app_settings"><span class="ck-sb-icon">⚙️</span><span class="ck-sb-lbl">App Settings</span></button>
        <button class="ck-sb-item ck-sb-danger" data-sb-act="sign_out"><span class="ck-sb-icon">🚪</span><span class="ck-sb-lbl">Sign Out</span></button>
      `;
    }

    aside.innerHTML = `
      <div class="ck-sb-top">
        <div class="ck-sb-title">${esc(loggedIn ? getActiveShopName() : "चित्कृति · ChitKriti")}</div>
        <button type="button" class="ck-sb-collapse-btn" id="ckSbCollapseBtn" title="Close / Collapse">${loggedIn && window.innerWidth >= 960 ? "⇄" : "✕"}</button>
      </div>
      ${meCardHtml}
      <div class="ck-sb-scroll">${itemsHtml}</div>
      <div class="ck-sb-footer">${footerHtml}</div>
    `;

    const cBtn = aside.querySelector("#ckSbCollapseBtn");
    if (cBtn) cBtn.onclick = toggleGlobalSidebar;

    aside.querySelectorAll("[data-sb-admin]").forEach((el) => {
      el.onclick = () => triggerAdminTab(el.getAttribute("data-sb-admin"));
    });
    aside.querySelectorAll("[data-sb-staff]").forEach((el) => {
      el.onclick = () => triggerStaffTab(el.getAttribute("data-sb-staff"));
    });
    aside.querySelectorAll("[data-sb-act]").forEach((el) => {
      el.onclick = () => {
        const act = el.getAttribute("data-sb-act");
        closeMobileSidebar();
        if (act === "udhaar") openCkUdhaarModal();
        else if (act === "me_account" || act === "profile") openCkMeAccountModal();
        else if (act === "app_settings") openCkAppSettingsModal();
        else if (act === "galla_wa") openCkDailyGallaReport();
        else if (act === "upgrade") openCkUpgradeModal("annual");
        else if (act === "refer") openCkReferralModal();
        else if (act === "plan_mgr") openCkPlanManager();
        else if (act === "visitors_leads") openCkVisitorsAndEnrollments();
        else if (act === "switch_shop" && typeof window.openCkShopPicker === "function") window.openCkShopPicker();
        else if (act === "open_signup" && typeof window.openSignupModal === "function") window.openSignupModal();
        else if (act === "open_signin" && typeof window.openLoginModal === "function") window.openLoginModal();
        else if (act === "go_showcase") window.location.href = "./saas.html";
        else if (act === "contact_wa") window.open("https://wa.me/916204003259", "_blank", "noopener");
        else if (act === "contact_email") window.location.href = "mailto:cheragstudent@gmail.com";
        else if (act === "sign_out" && typeof window.logoutUser === "function") window.logoutUser();
      };
    });
  }

  /* ------------------------------------------------------------------------
     ME / MY ACCOUNT & CHANGE PASSWORD MODAL + APP SETTINGS MODAL (V2.5.0)
     ------------------------------------------------------------------------ */
  function openCkMeAccountModal() {
    const u = window.currentUser;
    if (!u) {
      if (typeof window.openLoginModal === "function") window.openLoginModal();
      return;
    }
    const prof = loadOwnerProfile();
    const modal = ensureModal("ckMeAccountModal", "👤 Me — Account &amp; Security");
    const body = modal.querySelector(".ck-os-modal-body");
    let tab = "details";

    function renderMe() {
      const pct = getProfileCompleteness();
      const initials = (u.name || "CK").trim().split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase();
      body.innerHTML = `
        <div style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;border:1px solid var(--border);background:var(--surface-2);margin-bottom:12px;">
          <div style="width:52px;height:52px;border-radius:50%;background:var(--blue,#1d4ed8);color:#fff;font-weight:800;font-size:18px;display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">
            ${prof.photoDataUrl ? `<img src="${esc(prof.photoDataUrl)}" style="width:100%;height:100%;object-fit:cover;" />` : esc(initials)}
          </div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:15px;font-weight:800;">${esc(u.name || "Owner")} <span class="pill pill-blue" style="font-size:10px;margin-left:4px;">${esc((u.role || "owner").toUpperCase())}</span></div>
            <div style="font-size:12px;color:var(--muted);">${esc(u.email || "Offline Session")} ${u.phone ? (" · 📱 " + esc(u.phone)) : ""}</div>
            <div style="font-size:11.5px;color:var(--muted);">Shop: <strong>${esc(getActiveShopName())}</strong> (${esc(getActiveShopId())}) · Profile ${pct}% complete</div>
          </div>
        </div>

        <div style="display:flex;gap:6px;margin-bottom:12px;">
          <button type="button" class="btn btn-sm ${tab === "details" ? "btn-primary" : ""}" id="meTabDetails">Personal Details &amp; PAN</button>
          <button type="button" class="btn btn-sm ${tab === "password" ? "btn-primary" : ""}" id="meTabPass">🔑 Change Password</button>
        </div>

        <div id="meTabBody"></div>

        <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <button type="button" class="btn btn-sm" style="color:#dc2626;border-color:#dc2626;" id="meSignOutBtn">🚪 Sign Out</button>
          <button type="button" class="btn btn-sm" id="meCloseBtn">Close</button>
        </div>
      `;

      body.querySelector("#meTabDetails").onclick = () => { tab = "details"; renderMe(); };
      body.querySelector("#meTabPass").onclick = () => { tab = "password"; renderMe(); };
      body.querySelector("#meCloseBtn").onclick = () => closeModalEl("ckMeAccountModal");
      body.querySelector("#meSignOutBtn").onclick = () => {
        closeModalEl("ckMeAccountModal");
        if (typeof window.logoutUser === "function") window.logoutUser();
      };

      const tb = body.querySelector("#meTabBody");
      if (tab === "details") {
        tb.innerHTML = `
          <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">
            Manage your optional profile photo and PAN details to reach 100% profile completeness.
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="meEditKycBtn">🪪 Edit Profile Photo &amp; PAN</button>
        `;
        tb.querySelector("#meEditKycBtn").onclick = () => {
          closeModalEl("ckMeAccountModal");
          openCkOwnerProfileModal();
        };
      } else {
        tb.innerHTML = `
          <div class="field" style="margin-bottom:8px;">
            <label>Current Password *</label>
            <input id="meCurPass" class="input" type="password" placeholder="••••••••" autocomplete="current-password" />
          </div>
          <div class="ck-os-grid2">
            <div class="field">
              <label>New Password (min 6 chars) *</label>
              <input id="meNewPass" class="input" type="password" placeholder="••••••••" autocomplete="new-password" />
            </div>
            <div class="field">
              <label>Confirm New Password *</label>
              <input id="meNewPass2" class="input" type="password" placeholder="••••••••" autocomplete="new-password" />
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="meUpdatePassBtn">🔑 Update Password</button>
          <div id="mePassStatus" style="font-size:12px;margin-top:8px;color:var(--muted);"></div>
        `;
        tb.querySelector("#meUpdatePassBtn").onclick = async () => {
          const curP = tb.querySelector("#meCurPass").value || "";
          const newP = tb.querySelector("#meNewPass").value || "";
          const newP2 = tb.querySelector("#meNewPass2").value || "";
          const st = tb.querySelector("#mePassStatus");
          if (!curP || newP.length < 6) {
            st.style.color = "#dc2626"; st.textContent = "Enter current password and a new password (min 6 chars)."; return;
          }
          if (newP !== newP2) {
            st.style.color = "#dc2626"; st.textContent = "New password and Confirm Password do not match."; return;
          }
          if (typeof firebase === "undefined" || !firebase.auth || !firebase.auth().currentUser) {
            st.style.color = "#dc2626"; st.textContent = "Sign in with Cloud Email & Password first to update your password."; return;
          }
          st.style.color = "var(--muted)"; st.textContent = "Updating password...";
          try {
            const fbU = firebase.auth().currentUser;
            const cred = firebase.auth.EmailAuthProvider.credential(fbU.email, curP);
            await fbU.reauthenticateWithCredential(cred);
            await fbU.updatePassword(newP);
            st.style.color = "#16a34a"; st.textContent = "✅ Password updated successfully!";
            toast("Password changed!");
            tb.querySelector("#meCurPass").value = "";
            tb.querySelector("#meNewPass").value = "";
            tb.querySelector("#meNewPass2").value = "";
          } catch (e) {
            st.style.color = "#dc2626"; st.textContent = e.message || "Could not update password. Check your current password.";
          }
        };
      }
    }
    renderMe();
  }

  function openCkAppSettingsModal() {
    const modal = ensureModal("ckAppSettingsModal", "⚙️ Settings &amp; Preferences");
    const body = modal.querySelector(".ck-os-modal-body");
    const isLoggedIn = !!window.currentUser;
    body.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="ck-udhaar-row">
          <div><strong>Appearance / Theme</strong><div style="font-size:11.5px;color:var(--muted);">Switch between Light and Dark mode</div></div>
          <button type="button" class="btn btn-sm" id="setThemeBtn">Toggle Theme</button>
        </div>
        <div class="ck-udhaar-row">
          <div><strong>Language (English / हिंदी)</strong><div style="font-size:11.5px;color:var(--muted);">Switch interface language</div></div>
          <button type="button" class="btn btn-sm" id="setLangBtn">EN / हिंदी</button>
        </div>
        ${isLoggedIn ? `
          <div class="ck-udhaar-row">
            <div>
              <strong>Stay Signed In on This Device</strong>
              <div style="font-size:11.5px;color:var(--muted);" id="setKeepSignedInDesc">${(typeof window.getKeepSignedInPref === "function" && window.getKeepSignedInPref() === "1") ? "ON — Reloads &amp; restarts open your workspace directly" : "OFF — Signs out when you close this browser/app"}</div>
            </div>
            <button type="button" class="btn btn-sm" id="setKeepSignedInBtn">${(typeof window.getKeepSignedInPref === "function" && window.getKeepSignedInPref() === "1") ? "✅ ON (Turn Off)" : "Turn ON"}</button>
          </div>
          <div class="ck-udhaar-row">
            <div><strong>My Account &amp; Password</strong><div style="font-size:11.5px;color:var(--muted);">View signed-in profile, PAN, photo &amp; change password</div></div>
            <button type="button" class="btn btn-primary btn-sm" id="setMeBtn">Open Me →</button>
          </div>
          ${isOwnerOrAdmin() ? `
            <div class="ck-udhaar-row">
              <div><strong>Showroom &amp; Staff Settings</strong><div style="font-size:11.5px;color:var(--muted);">Edit shop address, UPI ID, and counter staff</div></div>
              <button type="button" class="btn btn-sm" id="setShopCfgBtn">Open Shop Config →</button>
            </div>
          ` : ""}
        ` : `
          <div class="ck-udhaar-row">
            <div><strong>Account Access</strong><div style="font-size:11.5px;color:var(--muted);">Sign in or start your free 14-day showroom trial</div></div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-sm" id="setSignInBtn">Sign In</button>
              <button type="button" class="btn btn-primary btn-sm" id="setSignUpBtn">Start Trial</button>
            </div>
          </div>
        `}
      </div>
    `;
    body.querySelector("#setThemeBtn").onclick = () => { if (typeof window.cycleTheme === "function") window.cycleTheme(); };
    body.querySelector("#setLangBtn").onclick = () => { if (typeof window.toggleLang === "function") window.toggleLang(); };
    body.querySelector("#setKeepSignedInBtn")?.addEventListener("click", async () => {
      const currentlyOn = typeof window.getKeepSignedInPref === "function" && window.getKeepSignedInPref() === "1";
      if (typeof window.applyKeepSignedInChoice === "function") {
        await window.applyKeepSignedInChoice(!currentlyOn, false);
        openCkAppSettingsModal();
      }
    });
    body.querySelector("#setMeBtn")?.addEventListener("click", () => { closeModalEl("ckAppSettingsModal"); openCkMeAccountModal(); });
    body.querySelector("#setShopCfgBtn")?.addEventListener("click", () => { closeModalEl("ckAppSettingsModal"); triggerAdminTab("staff"); });
    body.querySelector("#setSignInBtn")?.addEventListener("click", () => { closeModalEl("ckAppSettingsModal"); if (typeof window.openLoginModal === "function") window.openLoginModal(); });
    body.querySelector("#setSignUpBtn")?.addEventListener("click", () => { closeModalEl("ckAppSettingsModal"); if (typeof window.openSignupModal === "function") window.openSignupModal(); });
  }

  /* ------------------------------------------------------------------------
     2. NO-CODE SUPERADMIN WEBSITE & PLAN MANAGER
     ------------------------------------------------------------------------ */
  function openCkPlanManager() {
    if (!isSuperAdmin()) {
      toast("Superadmin access required.", "error");
      return;
    }
    const cfg = getConfig();
    const modal = ensureModal("ckPlanMgrModal", "👑 Website & Plan Manager (Live No-Code)");
    const body = modal.querySelector(".ck-os-modal-body");

    const calcSave = (mo, yr) => {
      const diff = Math.max(0, mo * 12 - yr);
      const pct = mo > 0 ? Math.round((diff / (mo * 12)) * 100) : 0;
      return `Annual saves ${fmtInr(diff)} (${pct}% OFF · ${fmtInr(Math.round(yr / 12))}/mo effective)`;
    };

    body.innerHTML = `
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:12px;">
        Edit prices, UPI ID, promo banner, and website copy right from your phone. Changes publish live to <strong>saas.html</strong> and all shop renewal modals with zero code edits.
      </div>
      <div class="ck-os-grid2">
        <div class="field">
          <label>Monthly Fee (₹)</label>
          <input id="pmMonthly" class="input" type="number" min="1" value="${esc(cfg.monthlyPrice)}" />
        </div>
        <div class="field">
          <label>Annual Fee (₹)</label>
          <input id="pmAnnual" class="input" type="number" min="1" value="${esc(cfg.annualPrice)}" />
        </div>
      </div>
      <div id="pmSavePreview" style="font-size:12px;font-weight:700;color:#16a34a;margin-bottom:12px;">
        ${esc(calcSave(cfg.monthlyPrice, cfg.annualPrice))}
      </div>
      <div class="ck-os-grid2">
        <div class="field">
          <label>Free Trial Days</label>
          <input id="pmTrialDays" class="input" type="number" min="1" max="90" value="${esc(cfg.trialDays)}" />
        </div>
        <div class="field">
          <label>Direct UPI ID (0% Gateway Cut)</label>
          <input id="pmUpiId" class="input" value="${esc(cfg.upiId)}" placeholder="cprajwal5@oksbi" />
        </div>
      </div>
      <div class="ck-os-grid2">
        <div class="field">
          <label>UPI Payee Name</label>
          <input id="pmPayee" class="input" value="${esc(cfg.payeeName)}" placeholder="ChitKriti" />
        </div>
        <div class="field">
          <label>Sales / Verification WhatsApp (with 91)</label>
          <input id="pmWhatsapp" class="input" value="${esc(cfg.salesWhatsapp)}" placeholder="916204003259" />
        </div>
      </div>
      <div class="field" style="margin-bottom:10px;">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
          <input id="pmPromoOn" type="checkbox" ${cfg.promoEnabled ? "checked" : ""} />
          <span>Show Top Promo Banner on Showcase Website (saas.html)</span>
        </label>
        <input id="pmPromoText" class="input" style="margin-top:6px;" value="${esc(cfg.promoText)}" placeholder="e.g. Festive Offer: 14-Day Free Trial + Free Onboarding!" />
      </div>
      <div class="field" style="margin-bottom:10px;">
        <label>Showcase Hero Sub-Headline</label>
        <textarea id="pmHeroSub" class="input" rows="2">${esc(cfg.heroSub)}</textarea>
      </div>
      <div class="field" style="margin-bottom:14px;">
        <label>Brochure PDF Link (Optional Google Drive / Web URL)</label>
        <input id="pmBrochure" class="input" value="${esc(cfg.brochureUrl)}" placeholder="https://..." />
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
        <button type="button" class="btn" id="pmCancelBtn">Cancel</button>
        <button type="button" class="btn btn-primary" id="pmSaveBtn">💾 Save &amp; Publish Live</button>
      </div>
      <div id="pmStatus" style="font-size:12px;margin-top:8px;color:var(--muted);"></div>
    `;

    const updatePreview = () => {
      const m = Number(body.querySelector("#pmMonthly").value) || 700;
      const y = Number(body.querySelector("#pmAnnual").value) || 6000;
      body.querySelector("#pmSavePreview").textContent = calcSave(m, y);
    };
    body.querySelector("#pmMonthly").oninput = updatePreview;
    body.querySelector("#pmAnnual").oninput = updatePreview;
    body.querySelector("#pmCancelBtn").onclick = () => closeModalEl("ckPlanMgrModal");
    body.querySelector("#pmSaveBtn").onclick = async () => {
      const st = body.querySelector("#pmStatus");
      st.textContent = "Publishing live to Firestore...";
      const payload = {
        monthlyPrice: Number(body.querySelector("#pmMonthly").value) || 700,
        annualPrice: Number(body.querySelector("#pmAnnual").value) || 6000,
        trialDays: Number(body.querySelector("#pmTrialDays").value) || 14,
        upiId: body.querySelector("#pmUpiId").value.trim() || "cprajwal5@oksbi",
        payeeName: body.querySelector("#pmPayee").value.trim() || "ChitKriti",
        salesWhatsapp: body.querySelector("#pmWhatsapp").value.replace(/\D/g, "") || "916204003259",
        promoEnabled: body.querySelector("#pmPromoOn").checked,
        promoText: body.querySelector("#pmPromoText").value.trim(),
        heroSub: body.querySelector("#pmHeroSub").value.trim(),
        brochureUrl: body.querySelector("#pmBrochure").value.trim()
      };
      const res = await saveCloudSaasConfig(payload);
      if (res.ok) {
        st.style.color = "#16a34a";
        st.textContent = res.localOnly
          ? "Saved locally (offline). Will sync when online."
          : "✅ Published live! saas.html & all renewal modals now use these prices & settings.";
        toast("Website & Plan settings published live!");
      } else {
        st.style.color = "#dc2626";
        st.textContent = "Saved locally, but cloud publish failed: " + res.error;
      }
    };
  }

  /* ------------------------------------------------------------------------
     3. DIRECT ZERO-GATEWAY-CUT UPI QR SUBSCRIPTION MODAL
     ------------------------------------------------------------------------ */
  function drawQrOnCanvas(canvas, text, size) {
    if (!canvas || typeof window.qrcode === "undefined") return;
    const qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const cell = Math.max(3, Math.floor((size || 200) / (count + 4)));
    const dim = cell * (count + 4);
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect((c + 2) * cell, (r + 2) * cell, cell, cell);
        }
      }
    }
  }

  function openCkUpgradeModal(initialPlan) {
    const cfg = getConfig();
    const shopId = getActiveShopId();
    const shopName = getActiveShopName();
    let selectedPlan = initialPlan === "monthly" ? "monthly" : "annual";

    const modal = ensureModal("ckUpgradeModal", "💳 Renew / Upgrade Plan (Direct UPI · 0% Fee)");
    const body = modal.querySelector(".ck-os-modal-body");

    const saveAmt = Math.max(0, cfg.monthlyPrice * 12 - cfg.annualPrice);
    const savePct = cfg.monthlyPrice > 0 ? Math.round((saveAmt / (cfg.monthlyPrice * 12)) * 100) : 0;

    body.innerHTML = `
      <div class="ck-os-grid2">
        <div class="ck-plan-card ${selectedPlan === "monthly" ? "selected" : ""}" id="ckPlanMonthly">
          <div style="font-size:12px;font-weight:700;color:var(--muted);">Monthly Plan</div>
          <div style="font-size:22px;font-weight:900;margin:4px 0;">${esc(fmtInr(cfg.monthlyPrice))} <span style="font-size:12px;font-weight:600;color:var(--muted);">/ month</span></div>
          <div style="font-size:11.5px;color:var(--muted);">30 days full cloud + WhatsApp + AI</div>
        </div>
        <div class="ck-plan-card ${selectedPlan === "annual" ? "selected" : ""}" id="ckPlanAnnual">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:12px;font-weight:700;color:var(--muted);">Annual Plan</span>
            <span style="font-size:10px;font-weight:800;background:#16a34a;color:#fff;padding:2px 7px;border-radius:999px;">SAVE ${savePct}%</span>
          </div>
          <div style="font-size:22px;font-weight:900;margin:4px 0;">${esc(fmtInr(cfg.annualPrice))} <span style="font-size:12px;font-weight:600;color:var(--muted);">/ year</span></div>
          <div style="font-size:11.5px;color:#16a34a;font-weight:700;">Save ${esc(fmtInr(saveAmt))} · ${esc(fmtInr(Math.round(cfg.annualPrice / 12)))}/mo effective</div>
        </div>
      </div>

      <div class="ck-qr-wrap">
        <div style="font-size:12px;font-weight:800;color:#0f172a;">Scan with GPay / PhonePe / Paytm / BHIM</div>
        <canvas id="ckSubQrCanvas" width="200" height="200" style="border-radius:8px;"></canvas>
        <div style="font-size:13px;font-weight:800;color:#1d4ed8;" id="ckSubAmountLbl"></div>
        <div style="font-size:12px;color:#334155;">
          UPI ID: <strong id="ckSubUpiLbl">${esc(cfg.upiId)}</strong>
          <button type="button" class="btn btn-sm" id="ckCopyUpiBtn" style="margin-left:6px;padding:3px 8px;font-size:11px;">Copy</button>
        </div>
        <a id="ckUpiDeepLink" class="btn btn-primary" style="text-decoration:none;font-size:13px;" href="#">⚡ Pay Directly via UPI App</a>
      </div>

      <div class="field" style="margin-top:10px;">
        <label>After Payment: Enter 12-Digit UTR / Transaction Ref *</label>
        <input id="ckUtrInput" class="input" maxlength="24" placeholder="e.g. 435219876543" />
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap;">
        <button type="button" class="btn" id="ckUpCloseBtn">Close</button>
        <button type="button" class="btn btn-primary" id="ckVerifyWaBtn">📲 I Paid — Verify on WhatsApp</button>
      </div>
    `;

    const refreshQr = () => {
      const amt = selectedPlan === "annual" ? cfg.annualPrice : cfg.monthlyPrice;
      const planCode = selectedPlan === "annual" ? "ANNUAL" : "MONTHLY";
      const note = ("ChitKriti-" + planCode + "-" + shopId).slice(0, 48);
      const uri = `upi://pay?pa=${encodeURIComponent(cfg.upiId)}&pn=${encodeURIComponent(cfg.payeeName)}&am=${encodeURIComponent(String(amt))}&cu=INR&tn=${encodeURIComponent(note)}`;
      body.querySelector("#ckSubAmountLbl").textContent = `${planCode} PLAN — ${fmtInr(amt)} (Direct to ${cfg.payeeName})`;
      body.querySelector("#ckUpiDeepLink").href = uri;
      body.querySelector("#ckPlanMonthly").classList.toggle("selected", selectedPlan === "monthly");
      body.querySelector("#ckPlanAnnual").classList.toggle("selected", selectedPlan === "annual");
      drawQrOnCanvas(body.querySelector("#ckSubQrCanvas"), uri, 200);
    };

    body.querySelector("#ckPlanMonthly").onclick = () => { selectedPlan = "monthly"; refreshQr(); };
    body.querySelector("#ckPlanAnnual").onclick = () => { selectedPlan = "annual"; refreshQr(); };
    body.querySelector("#ckUpCloseBtn").onclick = () => closeModalEl("ckUpgradeModal");
    body.querySelector("#ckCopyUpiBtn").onclick = () => {
      navigator.clipboard?.writeText(cfg.upiId).then(() => toast("UPI ID copied: " + cfg.upiId)).catch(() => toast(cfg.upiId));
    };
    body.querySelector("#ckVerifyWaBtn").onclick = () => {
      const utr = (body.querySelector("#ckUtrInput").value || "").trim();
      const amt = selectedPlan === "annual" ? cfg.annualPrice : cfg.monthlyPrice;
      const planLabel = selectedPlan === "annual" ? "Annual Plan" : "Monthly Plan";
      const msg = [
        `Namaste ChitKriti Team!`,
        `I have paid for my showroom subscription:`,
        `• Shop: ${shopName} (${shopId})`,
        `• Plan: ${planLabel} (${fmtInr(amt)})`,
        `• Paid to UPI: ${cfg.upiId}`,
        `• UTR / Ref: ${utr || "(attaching screenshot)"}`,
        `Please activate my plan. Thank you!`
      ].join("\n");
      window.open(`https://wa.me/${cfg.salesWhatsapp}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    };

    refreshQr();
  }

  /* ------------------------------------------------------------------------
     4. AUTO-TRIAL COUNTDOWN BANNER + SOFT READ-ONLY RENEWAL LOCK
     ------------------------------------------------------------------------ */
  let activeShopLicense = null;

  function isShopReadOnlyLocked() {
    if (isSuperAdmin()) return false;
    const shopId = getActiveShopId();
    if (shopId === "bhabhi-sarees") return false;
    if (!activeShopLicense) return false;
    if (activeShopLicense.planType === "LIFETIME_FREE") return false;
    if (activeShopLicense.status === "PAUSED") return true;
    if (activeShopLicense.expiresAt && Date.now() > Number(activeShopLicense.expiresAt)) return true;
    return false;
  }

  async function refreshShopLicenseAndBanners() {
    if (!window.currentUser) return;
    const shopId = getActiveShopId();
    const cacheKey = SHOP_LICENSE_CACHE_PREFIX + shopId;
    activeShopLicense = safeJson(localStorage.getItem(cacheKey), null);

    if (window.fbDb && navigator.onLine && shopId) {
      try {
        const doc = await window.fbDb.collection("shops").doc(shopId).get();
        if (doc.exists && doc.data()) {
          const d = doc.data();
          activeShopLicense = {
            planType: d.planType || "TRIAL_14",
            status: d.status || "ACTIVE",
            expiresAt: d.expiresAt || null
          };
          try { localStorage.setItem(cacheKey, JSON.stringify(activeShopLicense)); } catch (_) {}
        }
      } catch (_) {}
    }

    renderLicenseAndWelcomeBanners();
  }

  function renderLicenseAndWelcomeBanners() {
    const adminView = document.getElementById("adminView");
    if (!adminView || adminView.classList.contains("hidden") || !window.currentUser) return;

    let slot = document.getElementById("ckSaasBannerSlot");
    if (!slot) {
      slot = document.createElement("div");
      slot.id = "ckSaasBannerSlot";
      const kpi = document.getElementById("adminKpiStrip");
      if (kpi && kpi.parentNode) kpi.parentNode.insertBefore(slot, kpi);
      else adminView.insertBefore(slot, adminView.firstChild);
    }

    let html = "";
    const shopId = getActiveShopId();
    const cfg = getConfig();

    // Trial / Expiry Banner (never for superadmin or LIFETIME_FREE or bhabhi-sarees)
    if (!isSuperAdmin() && shopId !== "bhabhi-sarees" && activeShopLicense && activeShopLicense.planType !== "LIFETIME_FREE") {
      const now = Date.now();
      const exp = Number(activeShopLicense.expiresAt || 0);
      const daysLeft = exp ? Math.ceil((exp - now) / 86400000) : 99;
      if (activeShopLicense.status === "PAUSED" || (exp && now > exp)) {
        html += `
          <div class="ck-os-banner locked">
            <div>
              <strong>🔒 Subscription ${activeShopLicense.status === "PAUSED" ? "Paused" : "Expired"} — Read-Only Mode</strong><br/>
              <span style="font-size:12px;color:var(--muted);">All past bills &amp; customer records are safe. Renew via UPI (${esc(fmtInr(cfg.monthlyPrice))}/mo or ${esc(fmtInr(cfg.annualPrice))}/yr) to resume billing.</span>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="ckBannerRenewBtn">💳 Renew Now</button>
          </div>
        `;
      } else if (daysLeft <= 4) {
        html += `
          <div class="ck-os-banner warn">
            <div>
              <strong>⏳ Plan ends in ${Math.max(1, daysLeft)} day${daysLeft === 1 ? "" : "s"}</strong><br/>
              <span style="font-size:12px;color:var(--muted);">Renew early via zero-fee UPI (${esc(fmtInr(cfg.monthlyPrice))}/mo or ${esc(fmtInr(cfg.annualPrice))}/yr) for uninterrupted billing.</span>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="ckBannerRenewBtn">💳 Renew via UPI</button>
          </div>
        `;
      }
    }

    // 3-Step First-Time Owner Welcome Bar
    const dismissed = localStorage.getItem(WELCOME_DISMISS_KEY + "_" + shopId) === "1";
    if (!dismissed && isOwnerOrAdmin()) {
      const st = window.state || {};
      const s1Done = !!(st.settings && st.settings.shopName && st.settings.shopAddr);
      const s2Done = Array.isArray(st.users) && st.users.length > 1;
      const s3Done = Array.isArray(st.bills) && st.bills.length > 0;
      const doneCount = (s1Done ? 1 : 0) + (s2Done ? 1 : 0) + (s3Done ? 1 : 0);
      if (doneCount < 3) {
        html += `
          <div class="ck-os-banner" id="ckWelcomeBar">
            <div style="width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <div><strong>🚀 Quick Showroom Setup (${doneCount}/3 Done)</strong> <span style="font-size:12px;color:var(--muted);">Get ready for your first customer in 2 minutes</span></div>
              <button type="button" class="btn btn-sm" id="ckDismissWelcomeBtn" style="font-size:11px;">Dismiss</button>
            </div>
            <div class="ck-welcome-steps">
              <div class="ck-w-step ${s1Done ? "done" : ""}" data-wstep="1">
                <span>${s1Done ? "✅" : "1️⃣"} Confirm Shop Name &amp; Address</span><span>→</span>
              </div>
              <div class="ck-w-step ${s2Done ? "done" : ""}" data-wstep="2">
                <span>${s2Done ? "✅" : "2️⃣"} Add Your First Staff</span><span>→</span>
              </div>
              <div class="ck-w-step ${s3Done ? "done" : ""}" data-wstep="3">
                <span>${s3Done ? "✅" : "3️⃣"} Create Your First Bill</span><span>→</span>
              </div>
            </div>
          </div>
        `;
      }
    }

    slot.innerHTML = html;

    const rBtn = slot.querySelector("#ckBannerRenewBtn");
    if (rBtn) rBtn.onclick = () => openCkUpgradeModal("annual");

    const dBtn = slot.querySelector("#ckDismissWelcomeBtn");
    if (dBtn) {
      dBtn.onclick = () => {
        try { localStorage.setItem(WELCOME_DISMISS_KEY + "_" + shopId, "1"); } catch (_) {}
        const wb = document.getElementById("ckWelcomeBar");
        if (wb) wb.remove();
      };
    }

    slot.querySelectorAll("[data-wstep]").forEach((el) => {
      el.onclick = () => {
        const n = el.getAttribute("data-wstep");
        if (n === "1" || n === "2") triggerAdminTab("staff");
        else if (n === "3") {
          toast("Tip: Sign in as Staff or use Counter POS to generate your first bill!");
          triggerAdminTab("audit");
        }
      };
    });
  }

  // Soft Read-Only Lock Hook on saveStaffBill
  function installReadOnlyBillGuard() {
    if (typeof window.saveStaffBill !== "function" || window.saveStaffBill.__ckGuarded) return;
    const orig = window.saveStaffBill;
    const wrapped = function () {
      if (isShopReadOnlyLocked()) {
        toast("Subscription expired (Read-Only Mode). Please renew via UPI to create new bills.", "error");
        openCkUpgradeModal("annual");
        return;
      }
      return orig.apply(this, arguments);
    };
    wrapped.__ckGuarded = true;
    window.saveStaffBill = wrapped;
  }

  /* ------------------------------------------------------------------------
     5. CUSTOMER UDHAAR / CREDIT KHATA + 1-TAP WHATSAPP REMINDER
     ------------------------------------------------------------------------ */
  function udhaarStorageKey() {
    return "ck_udhaar_ledger_v1_" + getActiveShopId();
  }

  function loadUdhaarList() {
    return safeJson(localStorage.getItem(udhaarStorageKey()), []);
  }

  function saveUdhaarList(list) {
    try { localStorage.setItem(udhaarStorageKey(), JSON.stringify(list)); } catch (_) {}
    renderSidebar();
  }

  function getTotalPendingUdhaar() {
    return loadUdhaarList().reduce((sum, u) => sum + Math.max(0, Number(u.due) || 0), 0);
  }

  function openCkUdhaarModal() {
    const modal = ensureModal("ckUdhaarModal", "📒 Customer Udhaar / Credit Khata");
    const body = modal.querySelector(".ck-os-modal-body");

    function renderUdhaar() {
      const list = loadUdhaarList();
      const totalDue = list.reduce((s, x) => s + Math.max(0, Number(x.due) || 0), 0);
      const pendingCount = list.filter((x) => (Number(x.due) || 0) > 0).length;
      const q = (body.querySelector("#ckUdhaarSearch")?.value || "").trim().toLowerCase();
      const filtered = list.filter((x) =>
        !q ||
        (x.name || "").toLowerCase().includes(q) ||
        (x.phone || "").includes(q) ||
        (x.note || "").toLowerCase().includes(q)
      );

      const rowsHtml = filtered.length === 0
        ? `<div style="text-align:center;padding:18px;color:var(--muted);font-size:13px;">No udhaar records yet. Add a credit entry above.</div>`
        : filtered.map((u) => `
          <div class="ck-udhaar-row" data-uid="${esc(u.id)}">
            <div>
              <div style="font-weight:800;font-size:14px;">${esc(u.name)} <span style="font-weight:500;color:var(--muted);font-size:12px;">(${esc(u.phone)})</span></div>
              <div style="font-size:11.5px;color:var(--muted);">${esc(u.note || "Credit balance")} · Updated ${esc((u.updatedAt || "").slice(0, 10))}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <strong style="color:${u.due > 0 ? "#dc2626" : "#16a34a"};font-size:14px;min-width:74px;text-align:right;">
                ${u.due > 0 ? "Due " + esc(fmtInr(u.due)) : "Cleared ✅"}
              </strong>
              ${u.due > 0 ? `
                <button type="button" class="btn btn-sm" data-u-pay="${esc(u.id)}">₹ Received</button>
                <button type="button" class="btn btn-primary btn-sm" data-u-wa="${esc(u.id)}">📲 Remind</button>
              ` : ""}
              <button type="button" class="btn btn-sm" data-u-del="${esc(u.id)}" title="Delete">🗑️</button>
            </div>
          </div>
        `).join("");

      body.innerHTML = `
        <div class="ck-os-grid2" style="margin-bottom:12px;">
          <div class="card" style="padding:10px 12px;margin:0;">
            <div style="font-size:11px;color:var(--muted);font-weight:700;">TOTAL PENDING UDHAAR</div>
            <div style="font-size:20px;font-weight:900;color:#dc2626;">${esc(fmtInr(totalDue))}</div>
          </div>
          <div class="card" style="padding:10px 12px;margin:0;">
            <div style="font-size:11px;color:var(--muted);font-weight:700;">CUSTOMERS WITH BALANCE</div>
            <div style="font-size:20px;font-weight:900;">${pendingCount}</div>
          </div>
        </div>

        <div class="card" style="padding:12px;margin-bottom:12px;">
          <div style="font-weight:800;font-size:13px;margin-bottom:8px;">+ Add Udhaar Entry</div>
          <div class="ck-os-grid2" style="margin-bottom:8px;">
            <input id="ckUName" class="input" placeholder="Customer Name *" />
            <input id="ckUPhone" class="input" type="tel" maxlength="10" placeholder="10-digit Phone *" />
          </div>
          <div class="ck-os-grid2" style="margin-bottom:8px;">
            <input id="ckUAmt" class="input" type="number" min="1" placeholder="Udhaar Amount (₹) *" />
            <input id="ckUNote" class="input" placeholder="Note / Bill # (e.g. Silk Saree #842)" />
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="ckUAddBtn">+ Save Udhaar</button>
        </div>

        <input id="ckUdhaarSearch" class="input" placeholder="Search customer name, phone, or bill note..." value="${esc(q)}" style="margin-bottom:10px;" />
        <div id="ckUdhaarRows">${rowsHtml}</div>
      `;

      body.querySelector("#ckUdhaarSearch").oninput = renderUdhaar;
      body.querySelector("#ckUAddBtn").onclick = () => {
        const name = body.querySelector("#ckUName").value.trim();
        const phone = body.querySelector("#ckUPhone").value.replace(/\D/g, "").slice(-10);
        const amt = Math.round(Number(body.querySelector("#ckUAmt").value) || 0);
        const note = body.querySelector("#ckUNote").value.trim();
        if (!name || phone.length < 10 || amt <= 0) {
          toast("Enter Customer Name, 10-digit Phone, and Amount.", "error");
          return;
        }
        const cur = loadUdhaarList();
        const existing = cur.find((x) => x.phone === phone);
        if (existing) {
          existing.due = (Number(existing.due) || 0) + amt;
          existing.note = note || existing.note;
          existing.updatedAt = new Date().toISOString();
        } else {
          cur.unshift({
            id: "u_" + Date.now(),
            name, phone, due: amt, note: note || "Credit purchase",
            updatedAt: new Date().toISOString()
          });
        }
        saveUdhaarList(cur);
        toast(`Saved ${fmtInr(amt)} udhaar for ${name}`);
        renderUdhaar();
      };

      body.querySelectorAll("[data-u-pay]").forEach((btn) => {
        btn.onclick = () => {
          const id = btn.getAttribute("data-u-pay");
          const cur = loadUdhaarList();
          const item = cur.find((x) => x.id === id);
          if (!item) return;
          const raw = window.prompt(`Payment received from ${item.name} (Pending: ${fmtInr(item.due)}):`, String(item.due));
          if (raw === null) return;
          const paid = Math.max(0, Math.round(Number(raw) || 0));
          if (paid <= 0) return;
          item.due = Math.max(0, (Number(item.due) || 0) - paid);
          item.updatedAt = new Date().toISOString();
          saveUdhaarList(cur);
          toast(`Recorded ${fmtInr(paid)} from ${item.name}`);
          renderUdhaar();
        };
      });

      body.querySelectorAll("[data-u-wa]").forEach((btn) => {
        btn.onclick = () => {
          const id = btn.getAttribute("data-u-wa");
          const item = loadUdhaarList().find((x) => x.id === id);
          if (!item) return;
          const shopName = getActiveShopName();
          const shopUpi = (window.state && window.state.settings && window.state.settings.fatherUpiId) || "";
          const lines = [
            `Namaste ${item.name} ji 🙏`,
            `Gentle reminder from *${shopName}*:`,
            `Your pending balance is *${fmtInr(item.due)}*${item.note ? " (" + item.note + ")" : ""}.`
          ];
          if (shopUpi) lines.push(`You can pay directly via UPI: *${shopUpi}*`);
          lines.push(`Thank you for shopping with us!`);
          window.open(`https://wa.me/91${item.phone}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener");
        };
      });

      body.querySelectorAll("[data-u-del]").forEach((btn) => {
        btn.onclick = () => {
          const id = btn.getAttribute("data-u-del");
          const cur = loadUdhaarList().filter((x) => x.id !== id);
          saveUdhaarList(cur);
          renderUdhaar();
        };
      });
    }

    renderUdhaar();
  }

  /* ------------------------------------------------------------------------
     6. 1-TAP DAILY GALLA / CLOSING REPORT ON WHATSAPP
     ------------------------------------------------------------------------ */
  function buildDailyGallaReportText() {
    const today = new Date().toISOString().slice(0, 10);
    const st = window.state || {};
    const bills = (st.bills || []).filter((b) => (b.date || "").slice(0, 10) === today && !b.deleted);
    const expenses = (st.expenses || []).filter((e) => (e.date || "").slice(0, 10) === today);

    let totalSales = 0;
    let cashSales = 0;
    let upiSales = 0;
    bills.forEach((b) => {
      const amt = Number(b.total || b.netTotal || b.amount || 0);
      totalSales += amt;
      const mode = String(b.payMode || b.mode || "cash").toLowerCase();
      if (mode.indexOf("upi") !== -1 || mode.indexOf("online") !== -1 || mode.indexOf("card") !== -1) {
        upiSales += amt;
      } else {
        cashSales += amt;
      }
    });
    const totalExp = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const netCashGalla = cashSales - totalExp;
    const pendingUdhaar = getTotalPendingUdhaar();

    return [
      `📊 *DAILY GALLA CLOSING REPORT*`,
      `🏬 *${getActiveShopName()}*`,
      `📅 Date: ${today}`,
      `-------------------------`,
      `🧾 Total Bills: *${bills.length}*`,
      `💰 Total Sales: *${fmtInr(totalSales)}*`,
      `💵 Cash Received: *${fmtInr(cashSales)}*`,
      `📱 UPI / Online: *${fmtInr(upiSales)}*`,
      `☕ Shop Expenses: *-${fmtInr(totalExp)}*`,
      `-------------------------`,
      `✅ *Net Cash in Galla: ${fmtInr(netCashGalla)}*`,
      `📒 Total Pending Udhaar: *${fmtInr(pendingUdhaar)}*`,
      ``,
      `Generated via चित्कृति · ChitKriti`
    ].join("\n");
  }

  function openCkDailyGallaReport() {
    const modal = ensureModal("ckGallaModal", "📲 Daily Galla / Closing Report");
    const body = modal.querySelector(".ck-os-modal-body");
    const reportText = buildDailyGallaReportText();
    const ownerPhone = ((window.state && window.state.settings && window.state.settings.shopPhone) || "").replace(/\D/g, "");
    const waBase = ownerPhone.length >= 10
      ? `https://wa.me/${ownerPhone.length === 10 ? "91" + ownerPhone : ownerPhone}?text=`
      : `https://wa.me/?text=`;

    body.innerHTML = `
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">
        Live summary of today's sales, Cash vs. UPI split, shop expenses, net cash in galla, and pending udhaar.
      </div>
      <div class="ck-galla-box">${esc(reportText)}</div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap;">
        <button type="button" class="btn" id="ckCopyGallaBtn">📋 Copy Report</button>
        <a class="btn btn-primary" style="text-decoration:none;" target="_blank" rel="noopener" href="${waBase + encodeURIComponent(reportText)}">📲 Send on WhatsApp</a>
      </div>
    `;
    body.querySelector("#ckCopyGallaBtn").onclick = () => {
      navigator.clipboard?.writeText(reportText).then(() => toast("Daily Galla report copied!"));
    };
  }

  /* ------------------------------------------------------------------------
     7. 1-TAP "REFER A SHOP -> GET 1 MONTH FREE"
     ------------------------------------------------------------------------ */
  function openCkReferralModal() {
    const shopId = getActiveShopId();
    const shopName = getActiveShopName();
    const cfg = getConfig();
    const baseUrl = (window.location.protocol === "http:" || window.location.protocol === "https:")
      ? (window.location.origin + window.location.pathname)
      : "https://n4492223-web.github.io/bhabhi-saree-sync/";
    const refUrl = `${baseUrl}?mode=signup&ref=${encodeURIComponent(shopId)}`;
    const waText = [
      `Namaste! Main apne showroom (*${shopName}*) mein *चित्कृति · ChitKriti* use kar raha hoon — WhatsApp billing, secret cost tags, staff control, aur bank UPI auto-match sab ek hi phone par!`,
      `Aap bhi ${cfg.trialDays} din ka *FREE Trial* try karo (zero hardware):`,
      refUrl
    ].join("\n\n");

    const modal = ensureModal("ckReferralModal", "🎁 Refer a Shop → Get 1 Month Free");
    const body = modal.querySelector(".ck-os-modal-body");
    body.innerHTML = `
      <div style="font-size:13px;line-height:1.55;margin-bottom:12px;">
        Share your personal showroom invite link with fellow saree, garment, or retail owners. When they start a paid plan, <strong>you get 1 Month Free</strong> added to your account!
      </div>
      <div class="field" style="margin-bottom:12px;">
        <label>Your Personal Referral Link</label>
        <input id="ckRefLinkInput" class="input" readonly value="${esc(refUrl)}" />
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
        <button type="button" class="btn" id="ckCopyRefBtn">📋 Copy Link</button>
        <a class="btn btn-primary" style="text-decoration:none;" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(waText)}">📲 Share on WhatsApp</a>
      </div>
    `;
    body.querySelector("#ckCopyRefBtn").onclick = () => {
      navigator.clipboard?.writeText(refUrl).then(() => toast("Referral link copied!"));
    };
  }

  /* ------------------------------------------------------------------------
     8. OWNER PROFILE PHOTO (OPTIONAL, ENCOURAGED) + PAN + OPTIONAL GSTIN (V2.4.2)
     ------------------------------------------------------------------------ */
  function profileStorageKey() {
    return "ck_owner_profile_v1_" + getActiveShopId();
  }

  function loadOwnerProfile() {
    return safeJson(localStorage.getItem(profileStorageKey()), {
      ownerName: "",
      photoDataUrl: "",
      pan: "",
      gstin: "",
      consentAccepted: false,
      updatedAt: 0
    });
  }

  function saveOwnerProfileLocal(prof) {
    try { localStorage.setItem(profileStorageKey(), JSON.stringify(prof)); } catch (_) {}
  }

  function getProfileCompleteness() {
    const p = loadOwnerProfile();
    const st = window.state || {};
    let score = 25; // Base account
    if (st.settings && st.settings.shopName && st.settings.shopAddr) score += 25;
    if (p.photoDataUrl) score += 25;
    if (p.pan) score += 25;
    return Math.min(100, score);
  }

  function getProfileCompletenessBadge() {
    const pct = getProfileCompleteness();
    return `<span class="ck-sb-badge">${pct}%</span>`;
  }

  function getOwnerAvatarHtml() {
    const p = loadOwnerProfile();
    if (p && p.photoDataUrl) {
      return `<img src="${esc(p.photoDataUrl)}" alt="Owner" style="width:26px;height:26px;border-radius:50%;object-fit:cover;border:1.5px solid var(--blue,#1d4ed8);flex-shrink:0;" />`;
    }
    return "";
  }

  function isValidPan(pan) {
    return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(pan || "").trim().toUpperCase());
  }

  function isValidGstin(gstin) {
    return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(gstin || "").trim().toUpperCase());
  }

  function compressImageToAvatar(file, cb) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 200;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        try {
          cb(canvas.toDataURL("image/jpeg", 0.72));
        } catch (_) {
          cb("");
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function openCkOwnerProfileModal() {
    const prof = loadOwnerProfile();
    const pct = getProfileCompleteness();
    const modal = ensureModal("ckOwnerProfileModal", "🪪 Owner Profile &amp; Business KYC");
    const body = modal.querySelector(".ck-os-modal-body");
    let draftPhoto = prof.photoDataUrl || "";

    body.innerHTML = `
      <div style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;margin-bottom:4px;">
          <span>Profile Completeness</span>
          <span style="color:${pct >= 80 ? "#16a34a" : "var(--blue,#1d4ed8)"};">${pct}% Complete</span>
        </div>
        <div style="height:8px;border-radius:999px;background:var(--surface-2,#e2e8f0);overflow:hidden;">
          <div style="height:100%;width:${pct}%;background:${pct >= 80 ? "#16a34a" : "var(--blue,#1d4ed8)"};border-radius:999px;transition:width 0.25s ease;"></div>
        </div>
        <div style="font-size:11.5px;color:var(--muted);margin-top:5px;">
          Adding your profile photo is <strong>optional</strong>, but helps complete your verified showroom profile.
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:14px;padding:12px;border-radius:12px;border:1px solid var(--border);background:var(--surface-2);margin-bottom:12px;flex-wrap:wrap;">
        <div id="ckProfAvatarBox" style="width:68px;height:68px;border-radius:50%;overflow:hidden;border:2px solid var(--blue,#1d4ed8);display:flex;align-items:center;justify-content:center;background:var(--surface);font-size:26px;flex-shrink:0;">
          ${draftPhoto ? `<img src="${esc(draftPhoto)}" alt="Owner Photo" style="width:100%;height:100%;object-fit:cover;" />` : "👤"}
        </div>
        <div style="flex:1;min-width:180px;">
          <div style="font-weight:800;font-size:13.5px;margin-bottom:4px;">Owner Profile Photo (Optional)</div>
          <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;">Snap a quick selfie or choose from gallery so your showroom profile looks complete.</div>
          <label class="btn btn-sm btn-primary" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
            📷 Add / Change Photo
            <input id="ckProfPhotoInput" type="file" accept="image/*" capture="user" style="display:none;" />
          </label>
          ${draftPhoto ? `<button type="button" class="btn btn-sm" id="ckProfRemovePhoto" style="margin-left:6px;">Remove</button>` : ""}
        </div>
      </div>

      <div class="ck-os-grid2">
        <div class="field">
          <label>Owner Full Name</label>
          <input id="ckProfName" class="input" value="${esc(prof.ownerName || (window.currentUser && window.currentUser.name) || "")}" placeholder="e.g. Rajesh Kumar" />
        </div>
        <div class="field">
          <label>Business / Owner PAN (Optional)</label>
          <input id="ckProfPan" class="input" maxlength="10" style="text-transform:uppercase;" value="${esc(prof.pan || "")}" placeholder="ABCDE1234F" />
        </div>
      </div>

      <label style="display:flex;align-items:flex-start;gap:8px;font-size:11.5px;color:var(--muted);margin-bottom:14px;cursor:pointer;">
        <input id="ckProfConsent" type="checkbox" ${prof.consentAccepted ? "checked" : ""} style="margin-top:2px;" />
        <span>I consent to storing my PAN and optional profile photo privately in my ChitKriti showroom record for verification.</span>
      </label>

      <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
        <button type="button" class="btn" id="ckProfCloseBtn">Close</button>
        <button type="button" class="btn btn-primary" id="ckProfSaveBtn">💾 Save Profile</button>
      </div>
      <div id="ckProfStatus" style="font-size:12px;margin-top:8px;color:var(--muted);"></div>
    `;

    body.querySelector("#ckProfCloseBtn").onclick = () => closeModalEl("ckOwnerProfileModal");
    const rmBtn = body.querySelector("#ckProfRemovePhoto");
    if (rmBtn) {
      rmBtn.onclick = () => {
        draftPhoto = "";
        body.querySelector("#ckProfAvatarBox").innerHTML = "👤";
      };
    }
    body.querySelector("#ckProfPhotoInput").onchange = (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      compressImageToAvatar(file, (dataUrl) => {
        if (!dataUrl) return toast("Could not process photo.", "error");
        draftPhoto = dataUrl;
        body.querySelector("#ckProfAvatarBox").innerHTML = `<img src="${esc(draftPhoto)}" alt="Owner Photo" style="width:100%;height:100%;object-fit:cover;" />`;
      });
    };

    body.querySelector("#ckProfSaveBtn").onclick = async () => {
      const ownerName = body.querySelector("#ckProfName").value.trim();
      const pan = body.querySelector("#ckProfPan").value.trim().toUpperCase();
      const consentAccepted = body.querySelector("#ckProfConsent").checked;
      const stEl = body.querySelector("#ckProfStatus");

      if (pan && !isValidPan(pan)) {
        stEl.style.color = "#dc2626";
        stEl.textContent = "Invalid PAN format. Expected 10 characters like ABCDE1234F.";
        return;
      }
      if ((pan || draftPhoto) && !consentAccepted) {
        stEl.style.color = "#dc2626";
        stEl.textContent = "Please tick the privacy consent checkbox to save your profile details.";
        return;
      }

      const nextProf = { ownerName, photoDataUrl: draftPhoto, pan, consentAccepted, updatedAt: Date.now() };
      saveOwnerProfileLocal(nextProf);
      if (window.fbDb && navigator.onLine) {
        try {
          await window.fbDb.collection("shops").doc(getActiveShopId()).set({
            ownerFullName: ownerName,
            ownerPan: pan,
            ownerPhotoDataUrl: draftPhoto,
            kycConsentAccepted: consentAccepted,
            profileUpdatedAt: nextProf.updatedAt
          }, { merge: true });
        } catch (_) {}
      }
      renderSidebar();
      stEl.style.color = "#16a34a";
      stEl.textContent = "✅ Profile saved! Completeness: " + getProfileCompleteness() + "%.";
      toast("Owner profile updated (" + getProfileCompleteness() + "% complete)!");
    };
  }

  /* ------------------------------------------------------------------------
     9. SUPERADMIN VISITORS & ENROLLMENTS TABLE + LIVE OTP DESK (V2.5.0)
     ------------------------------------------------------------------------ */
  async function openCkVisitorsAndEnrollments() {
    if (!isSuperAdmin()) {
      toast("Superadmin access required.", "error");
      return;
    }
    const modal = ensureModal("ckVisitorsLeadsModal", "📋 Visitors &amp; Enrollments Dashboard");
    const box = modal.querySelector(".ck-os-modal");
    if (box) box.style.maxWidth = "860px";
    const body = modal.querySelector(".ck-os-modal-body");
    body.innerHTML = `<div style="padding:18px;text-align:center;color:var(--muted);">Loading live site visitors &amp; enrollments from Firestore...</div>`;

    let leads = [];
    let visitors = [];
    if (window.fbDb && navigator.onLine) {
      try {
        const lSnap = await window.fbDb.collection("saas_leads").get();
        lSnap.forEach((d) => leads.push(Object.assign({ id: d.id }, d.data() || {})));
        leads.sort((a, b) => (Number(b.updatedAt || b.createdAt) || 0) - (Number(a.updatedAt || a.createdAt) || 0));
      } catch (_) {}
      try {
        const vSnap = await window.fbDb.collection("saas_visitors").get();
        vSnap.forEach((d) => visitors.push(Object.assign({ id: d.id }, d.data() || {})));
        visitors.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
      } catch (_) {}
    }

    let activeTab = "leads";
    function renderTable() {
      const enrolledCount = leads.filter((l) => l.status === "ENROLLED").length;
      const pendingCount = leads.filter((l) => l.status !== "ENROLLED").length;
      const leadsRows = leads.length === 0
        ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px;">No signup attempts or enrollments yet.</td></tr>`
        : leads.map((l) => {
            const dt = l.createdAt ? new Date(Number(l.createdAt)).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
            const waOtp = l.waOtp || "";
            const emOtp = l.emailOtp || "";
            const ph = String(l.phone || "").replace(/\D/g, "");
            const waMsg = `Namaste ${l.shopName || ""}! Your ChitKriti WhatsApp Verification OTP is: *${waOtp}*. Enter this 6-digit OTP on the signup screen and click Validate.`;
            const sendBtn = (ph.length >= 10 && waOtp && !l.whatsappVerified)
              ? `<a class="btn btn-primary btn-sm" style="text-decoration:none;font-size:11px;padding:3px 7px;" target="_blank" rel="noopener" href="https://wa.me/91${ph.slice(-10)}?text=${encodeURIComponent(waMsg)}">📲 Send OTP (${esc(waOtp)})</a>`
              : (l.whatsappVerified ? `<span style="color:#16a34a;font-weight:700;font-size:11px;">✅ Verified</span>` : `<span style="color:var(--muted);font-size:11px;">—</span>`);
            return `<tr>
              <td style="font-size:11.5px;white-space:nowrap;">${esc(dt)}</td>
              <td><strong>${esc(l.shopName || "-")}</strong><br><span style="font-size:11px;color:var(--muted);">${esc(l.city || "")}</span></td>
              <td style="font-size:11.5px;">${esc(l.email || "-")}<br>${l.emailVerified ? '<span style="color:#16a34a;font-weight:700;">✅ Verified</span>' : ('<span style="color:#d97706;">⏳ OTP: ' + esc(emOtp || "-") + '</span>')}</td>
              <td style="font-size:11.5px;">${esc(ph || "-")}<br>${sendBtn}</td>
              <td><span class="pill" style="font-size:10.5px;background:${l.status === "ENROLLED" ? "rgba(22,163,74,0.14)" : "rgba(217,119,6,0.14)"};color:${l.status === "ENROLLED" ? "#15803d" : "#b45309"};">${esc(l.status || "OTP_PENDING")}</span></td>
              <td style="font-size:11px;color:var(--muted);">${esc(l.referredBy || "Direct")}</td>
            </tr>`;
          }).join("");

      const visitorRows = visitors.length === 0
        ? `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:16px;">No site visits recorded yet.</td></tr>`
        : visitors.slice(0, 120).map((v) => {
            const dt = v.ts ? new Date(Number(v.ts)).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
            return `<tr>
              <td style="font-size:11.5px;white-space:nowrap;">${esc(dt)}</td>
              <td style="font-size:12px;font-weight:700;">${esc(v.page || "index.html")}</td>
              <td style="font-size:11.5px;">${esc(v.ref || v.referrer || "Direct")}</td>
              <td style="font-size:11.5px;color:var(--muted);">${esc(v.device || "Web")}</td>
            </tr>`;
          }).join("");

      body.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-bottom:12px;">
          <div class="card" style="padding:10px;margin:0;"><div style="font-size:10px;color:var(--muted);font-weight:700;">TOTAL SITE VISITS</div><div style="font-size:20px;font-weight:900;color:#2563eb;">${visitors.length}</div></div>
          <div class="card" style="padding:10px;margin:0;"><div style="font-size:10px;color:var(--muted);font-weight:700;">ENROLLED SHOPS</div><div style="font-size:20px;font-weight:900;color:#16a34a;">${enrolledCount}</div></div>
          <div class="card" style="padding:10px;margin:0;"><div style="font-size:10px;color:var(--muted);font-weight:700;">PENDING OTP LEADS</div><div style="font-size:20px;font-weight:900;color:#d97706;">${pendingCount}</div></div>
        </div>
        <div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-bottom:10px;">
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm ${activeTab === "leads" ? "btn-primary" : ""}" id="ckTabLeads">Enrollments &amp; OTP Desk (${leads.length})</button>
            <button type="button" class="btn btn-sm ${activeTab === "visitors" ? "btn-primary" : ""}" id="ckTabVisitors">Site Visitors (${visitors.length})</button>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm" id="ckRefreshLeadsBtn">↻ Refresh</button>
            <button type="button" class="btn btn-sm" id="ckExportLeadsCsvBtn">📥 Export CSV</button>
          </div>
        </div>
        <div style="overflow-x:auto;border:1px solid var(--border);border-radius:10px;">
          ${activeTab === "leads" ? `
            <table style="width:100%;border-collapse:collapse;font-size:12px;">
              <thead><tr style="background:var(--surface-2);text-align:left;"><th style="padding:8px;">Date</th><th style="padding:8px;">Shop &amp; City</th><th style="padding:8px;">Email</th><th style="padding:8px;">WhatsApp &amp; OTP</th><th style="padding:8px;">Status</th><th style="padding:8px;">Source</th></tr></thead>
              <tbody>${leadsRows}</tbody>
            </table>
          ` : `
            <table style="width:100%;border-collapse:collapse;font-size:12px;">
              <thead><tr style="background:var(--surface-2);text-align:left;"><th style="padding:8px;">Date &amp; Time</th><th style="padding:8px;">Page</th><th style="padding:8px;">Referral / Source</th><th style="padding:8px;">Device</th></tr></thead>
              <tbody>${visitorRows}</tbody>
            </table>
          `}
        </div>
      `;

      body.querySelector("#ckTabLeads").onclick = () => { activeTab = "leads"; renderTable(); };
      body.querySelector("#ckTabVisitors").onclick = () => { activeTab = "visitors"; renderTable(); };
      body.querySelector("#ckRefreshLeadsBtn").onclick = () => openCkVisitorsAndEnrollments();
      body.querySelector("#ckExportLeadsCsvBtn").onclick = () => {
        const hdr = ["Date", "Shop Name", "City", "Email", "Email Verified", "WhatsApp", "WhatsApp Verified", "Status", "Source"];
        const c = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
        const rows = [hdr.map(c).join(",")].concat(leads.map((l) => [
          l.createdAt ? new Date(Number(l.createdAt)).toISOString() : "",
          l.shopName || "", l.city || "", l.email || "", l.emailVerified ? "YES" : "NO",
          l.phone || "", l.whatsappVerified ? "YES" : "NO", l.status || "", l.referredBy || ""
        ].map(c).join(",")));
        const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = "chitkriti_visitors_enrollments_" + new Date().toISOString().slice(0, 10) + ".csv";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast("Exported " + leads.length + " enrollment row(s)!");
      };
    }

    renderTable();
  }

  // Log anonymous portal visit once per session to saas_visitors
  (function logPortalVisit() {
    try {
      if (sessionStorage.getItem("ck_visit_logged_index")) return;
      sessionStorage.setItem("ck_visit_logged_index", "1");
      setTimeout(() => {
        if (!window.fbDb || !navigator.onLine) return;
        const ref = (new URLSearchParams(window.location.search).get("ref") || "").trim().slice(0, 60);
        const device = /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "Mobile" : "Desktop";
        window.fbDb.collection("saas_visitors").add({
          ts: Date.now(), page: "index.html", ref: ref || "Direct",
          referrer: (document.referrer || "").slice(0, 120), device
        }).catch(() => {});
      }, 1500);
    } catch (_) {}
  })();

  /* ------------------------------------------------------------------------
     Shared Modal Helper
     ------------------------------------------------------------------------ */
  function ensureModal(id, title) {
    let wrap = document.getElementById(id);
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = id;
      wrap.className = "ck-os-modal-bg";
      wrap.innerHTML = `
        <div class="ck-os-modal" role="dialog" aria-modal="true">
          <div class="ck-os-modal-hdr">
            <h3>${title}</h3>
            <button type="button" class="btn btn-sm ck-os-close">✕</button>
          </div>
          <div class="ck-os-modal-body"></div>
        </div>
      `;
      wrap.addEventListener("click", (e) => {
        if (e.target === wrap) wrap.classList.remove("open");
      });
      wrap.querySelector(".ck-os-close").onclick = () => wrap.classList.remove("open");
      document.body.appendChild(wrap);
    } else {
      const h3 = wrap.querySelector(".ck-os-modal-hdr h3");
      if (h3) h3.innerHTML = title;
    }
    wrap.classList.add("open");
    return wrap;
  }

  function closeModalEl(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove("open");
  }

  /* ------------------------------------------------------------------------
     Lifecycle Hooks (enterWorkspace, switchToPublic, showAdminTab, showStaffTab)
     ------------------------------------------------------------------------ */
  function installLifecycleHooks() {
    if (typeof window.enterWorkspace === "function" && !window.enterWorkspace.__ckSaasHooked) {
      const origEnter = window.enterWorkspace;
      const wrappedEnter = function () {
        const res = origEnter.apply(this, arguments);
        setTimeout(() => {
          installReadOnlyBillGuard();
          renderSidebar();
          refreshShopLicenseAndBanners();
        }, 60);
        return res;
      };
      wrappedEnter.__ckSaasHooked = true;
      window.enterWorkspace = wrappedEnter;
    }

    if (typeof window.switchToPublic === "function" && !window.switchToPublic.__ckSaasHooked) {
      const origPub = window.switchToPublic;
      const wrappedPub = function () {
        const res = origPub.apply(this, arguments);
        document.body.classList.remove("ck-sidebar-docked", "ck-sb-open"); renderSidebar();
        return res;
      };
      wrappedPub.__ckSaasHooked = true;
      window.switchToPublic = wrappedPub;
    }

    if (typeof window.showAdminTab === "function" && !window.showAdminTab.__ckSaasHooked) {
      const origTab = window.showAdminTab;
      const wrappedTab = function (tab) {
        currentAdminTab = tab;
        const res = origTab.apply(this, arguments);
        renderSidebar();
        return res;
      };
      wrappedTab.__ckSaasHooked = true;
      window.showAdminTab = wrappedTab;
    }

    if (typeof window.showStaffTab === "function" && !window.showStaffTab.__ckSaasHooked) {
      const origStaff = window.showStaffTab;
      const wrappedStaff = function (tab) {
        currentStaffTab = tab;
        const res = origStaff.apply(this, arguments);
        renderSidebar();
        return res;
      };
      wrappedStaff.__ckSaasHooked = true;
      window.showStaffTab = wrappedStaff;
    }
  }

  /* ------------------------------------------------------------------------
     Public Exports & Boot
     ------------------------------------------------------------------------ */
  window.openCkPlanManager = openCkPlanManager;
  window.openCkUpgradeModal = openCkUpgradeModal;
  window.openCkUdhaarModal = openCkUdhaarModal;
  window.openCkDailyGallaReport = openCkDailyGallaReport;
  window.openCkReferralModal = openCkReferralModal;
  window.openCkOwnerProfileModal = openCkOwnerProfileModal;
  window.openCkVisitorsAndEnrollments = openCkVisitorsAndEnrollments;
  window.openCkMeAccountModal = openCkMeAccountModal;
  window.openCkAppSettingsModal = openCkAppSettingsModal;
  window.toggleGlobalSidebar = toggleGlobalSidebar;
  window.ckRefreshSaasOs = function () {
    renderSidebar();
    refreshShopLicenseAndBanners();
  };
  window.ckGetSaasConfig = getConfig;
  window.ckSaveSaasConfig = saveCloudSaasConfig;

  function boot() {
    injectStyles();
    ensureSidebarDom();
    installLifecycleHooks();
    installReadOnlyBillGuard();
    loadCloudSaasConfig();
    renderSidebar();
    if (window.currentUser) {
      refreshShopLicenseAndBanners();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
