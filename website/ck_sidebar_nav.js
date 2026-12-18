/* ChitKriti V3.2.0 — Categorized Left Sidebar Panel & Quick Command Search
 * Replaces the cramped horizontal scrolling pill bar with a modern, grouped,
 * searchable Left Sidebar (sticky on desktop, slide-out drawer on mobile)
 * while preserving 100% of existing showAdminTab() handlers and RBAC guards.
 */
(function initChitKritiSidebar() {
  if (window.__ckSidebarInit) return;
  window.__ckSidebarInit = true;

  const GROUPS = [
    {
      id: "billing",
      label: "Billing, WhatsApp & Showroom",
      accent: "#34d399",
      keys: ["audit", "alterations", "layaways", "ghardikhane", "crm"]
    },
    {
      id: "stock",
      label: "Zero-Barcode Stock & AI",
      accent: "#38bdf8",
      keys: ["stock", "tags", "matrix", "ocr"]
    },
    {
      id: "profit",
      label: "Profit, Margins & VIP",
      accent: "#fbbf24",
      keys: ["ratecalc", "profit", "commissions", "vip", "pricing"]
    },
    {
      id: "ca",
      label: "CA, GST & Compliance",
      accent: "#a78bfa",
      keys: ["gst", "cavault", "wholesalers", "banks", "extras"]
    },
    {
      id: "team",
      label: "Team, Security & AI Help",
      accent: "#f472b6",
      keys: ["staff", "staffops", "help"]
    }
  ];

  const ICONS = {
    audit: "🧾", ratecalc: "📐", stock: "📦", wholesalers: "🚚", banks: "🏦",
    crm: "💬", staff: "⚙️", staffops: "👥", pricing: "📈", extras: "🏛️",
    gst: "🧾", alterations: "✂️", layaways: "🔖", ghardikhane: "🏠",
    tags: "🏷️", profit: "📊", commissions: "🏆", matrix: "🧩",
    vip: "👑", ocr: "📸", cavault: "🛡️", help: "🤖"
  };

  function injectStyles() {
    if (document.getElementById("ckSidebarStyles")) return;
    const st = document.createElement("style");
    st.id = "ckSidebarStyles";
    st.textContent = `
      .ck-orig-tabs-hidden { display: none !important; }
      .ck-ws-shell {
        display: grid;
        grid-template-columns: 268px minmax(0, 1fr);
        gap: 18px;
        align-items: start;
        margin-top: 6px;
      }
      .ck-ws-shell.ck-collapsed {
        grid-template-columns: 62px minmax(0, 1fr);
      }
      .ck-sidebar {
        position: sticky;
        top: 72px;
        max-height: calc(100vh - 88px);
        overflow-y: auto;
        background: linear-gradient(165deg, rgba(13,20,38,0.96), rgba(18,28,54,0.94));
        border: 1px solid rgba(148,163,184,0.22);
        border-radius: 18px;
        padding: 12px 10px;
        box-shadow: 0 16px 40px rgba(0,0,0,0.35);
        scrollbar-width: thin;
        scrollbar-color: rgba(251,191,36,0.35) transparent;
      }
      .ck-ws-shell.ck-collapsed .ck-sb-text,
      .ck-ws-shell.ck-collapsed .ck-sb-search-wrap,
      .ck-ws-shell.ck-collapsed .ck-sb-group-hdr span:first-child,
      .ck-ws-shell.ck-collapsed .ck-sb-wa-cta span { display: none !important; }
      .ck-ws-shell.ck-collapsed .ck-sb-item { justify-content: center; padding: 10px 6px; }

      .ck-sb-top {
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
        margin-bottom: 10px; padding: 0 4px;
      }
      .ck-sb-brand { font-size: 11px; font-weight: 900; letter-spacing: 0.08em; text-transform: uppercase; color: #fbbf24; }
      .ck-sb-collapse-btn {
        border: 1px solid rgba(148,163,184,0.28);
        background: rgba(255,255,255,0.06);
        color: #e2e8f0; border-radius: 8px;
        padding: 4px 8px; font-size: 11px; font-weight: 800; cursor: pointer;
      }
      .ck-sb-collapse-btn:hover { background: rgba(251,191,36,0.18); color: #fde68a; }

      .ck-sb-wa-cta {
        width: 100%; border: none; border-radius: 12px;
        padding: 10px 12px; margin-bottom: 10px;
        background: linear-gradient(135deg, #059669, #10b981);
        color: #fff; font-size: 12.5px; font-weight: 900;
        display: flex; align-items: center; justify-content: center; gap: 7px;
        cursor: pointer; box-shadow: 0 8px 20px rgba(16,185,129,0.28);
        transition: transform 0.16s ease, filter 0.16s ease;
      }
      .ck-sb-wa-cta:hover { filter: brightness(1.08); transform: translateY(-1px); }

      .ck-sb-search-wrap { position: relative; margin-bottom: 10px; }
      .ck-sb-search {
        width: 100%; box-sizing: border-box;
        background: rgba(7,12,26,0.85);
        border: 1px solid rgba(148,163,184,0.28);
        border-radius: 10px;
        padding: 8px 10px 8px 30px;
        color: #f8fafc; font-size: 12px; font-weight: 600;
        outline: none;
      }
      .ck-sb-search:focus { border-color: #fbbf24; }
      .ck-sb-search-ico { position: absolute; left: 9px; top: 50%; transform: translateY(-50%); font-size: 12px; opacity: 0.75; pointer-events: none; }

      .ck-sb-group { margin-bottom: 8px; }
      .ck-sb-group-hdr {
        width: 100%; border: none; background: transparent;
        display: flex; align-items: center; justify-content: space-between;
        padding: 6px 8px; cursor: pointer;
        font-size: 10.5px; font-weight: 900; letter-spacing: 0.06em; text-transform: uppercase;
        color: #94a3b8; border-radius: 8px;
      }
      .ck-sb-group-hdr:hover { background: rgba(255,255,255,0.04); color: #e2e8f0; }
      .ck-sb-group.closed .ck-sb-group-list { display: none; }

      .ck-sb-item {
        width: 100%; border: 1px solid transparent; background: transparent;
        color: #cbd5e1; text-align: left;
        display: flex; align-items: center; gap: 9px;
        padding: 8px 10px; margin: 2px 0; border-radius: 10px;
        font-size: 12.5px; font-weight: 700; cursor: pointer;
        transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease, transform 0.14s ease;
      }
      .ck-sb-item:hover { background: rgba(255,255,255,0.06); color: #fff; transform: translateX(2px); }
      .ck-sb-item.active {
        background: linear-gradient(135deg, rgba(251,191,36,0.18), rgba(56,189,248,0.12));
        border-color: rgba(251,191,36,0.55);
        color: #fef3c7; font-weight: 800;
        box-shadow: 0 4px 14px rgba(0,0,0,0.22);
      }
      .ck-sb-ico { font-size: 15px; width: 20px; text-align: center; flex-shrink: 0; }
      .ck-sb-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      .ck-mobile-bar {
        display: none;
        align-items: center; justify-content: space-between; gap: 10px;
        background: rgba(13,20,38,0.92);
        border: 1px solid rgba(251,191,36,0.32);
        border-radius: 14px; padding: 10px 12px; margin-bottom: 12px;
      }
      .ck-mobile-menu-btn {
        border: none; border-radius: 10px; padding: 8px 12px;
        background: linear-gradient(135deg, #f59e0b, #fbbf24);
        color: #0f172a; font-size: 12.5px; font-weight: 900; cursor: pointer;
      }
      .ck-drawer-backdrop {
        display: none; position: fixed; inset: 0; z-index: 9980;
        background: rgba(2,6,23,0.72); backdrop-filter: blur(4px);
      }
      .ck-drawer-backdrop.open { display: block; }

      @media (max-width: 960px) {
        .ck-ws-shell, .ck-ws-shell.ck-collapsed { grid-template-columns: 1fr !important; }
        .ck-mobile-bar { display: flex; }
        .ck-sidebar {
          position: fixed; top: 0; left: 0; bottom: 0; width: min(295px, 86vw);
          max-height: 100vh; z-index: 9990; border-radius: 0 20px 20px 0;
          transform: translateX(-105%);
          transition: transform 0.28s cubic-bezier(0.22,1,0.36,1);
        }
        .ck-sidebar.mobile-open { transform: translateX(0); }
      }
    `;
    document.head.appendChild(st);
  }

  function extractTabKey(btn) {
    const oc = btn.getAttribute("onclick") || "";
    const m = oc.match(/showAdminTab\s*\(\s*['"]([^'"]+)['"]/);
    return m ? m[1] : null;
  }

  function buildSidebar() {
    const tabsBar = document.querySelector("#adminView .tabs, #viewAdmin .tabs, .tabs");
    if (!tabsBar || tabsBar.dataset.ckSidebarMounted) return;
    const origBtns = Array.from(tabsBar.querySelectorAll("button.tab"));
    if (origBtns.length < 5) return;

    tabsBar.dataset.ckSidebarMounted = "1";
    injectStyles();

    const parent = tabsBar.parentElement;
    if (!parent) return;

    // Collect all tab content sections immediately following tabsBar
    const siblingSections = [];
    let node = tabsBar.nextElementSibling;
    while (node) {
      const next = node.nextElementSibling;
      siblingSections.push(node);
      node = next;
    }

    // Create mobile top bar + backdrop
    const mobileBar = document.createElement("div");
    mobileBar.className = "ck-mobile-bar";
    mobileBar.innerHTML = `
      <button type="button" class="ck-mobile-menu-btn" id="ckMobileMenuOpen">☰ All Modules (${origBtns.length})</button>
      <span id="ckActiveTabLabel" style="font-size:12.5px;font-weight:800;color:#fde68a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Bill Audit &amp; Insights</span>
    `;
    const backdrop = document.createElement("div");
    backdrop.className = "ck-drawer-backdrop";
    backdrop.id = "ckSidebarBackdrop";
    document.body.appendChild(backdrop);

    // Create 2-column workspace shell
    const shell = document.createElement("div");
    shell.className = "ck-ws-shell";
    shell.id = "ckWorkspaceShell";

    const sidebar = document.createElement("aside");
    sidebar.className = "ck-sidebar";
    sidebar.id = "ckLeftSidebar";

    const mainCol = document.createElement("div");
    mainCol.className = "ck-ws-main";
    mainCol.style.minWidth = "0";

    // Build sidebar header + Quick WhatsApp Counter button + Search
    sidebar.innerHTML = `
      <div class="ck-sb-top">
        <span class="ck-sb-brand ck-sb-text">✨ Showroom Modules</span>
        <button type="button" class="ck-sb-collapse-btn" id="ckSbCollapseBtn" title="Collapse / Expand Sidebar">◀</button>
      </div>
      <button type="button" class="ck-sb-wa-cta" id="ckSbQuickWaBtn" title="Switch to Counter WhatsApp Billing">
        <span>⚡</span><span>Quick WhatsApp Bill POS</span>
      </button>
      <div class="ck-sb-search-wrap">
        <span class="ck-sb-search-ico">🔍</span>
        <input type="text" class="ck-sb-search" id="ckSbSearchInput" placeholder="Search 22 features (GST, Stock, OCR...)" />
      </div>
      <div id="ckSbGroupsHost"></div>
    `;

    // Map original buttons by key
    const btnMap = new Map();
    const ungrouped = [];
    origBtns.forEach(b => {
      const k = extractTabKey(b);
      const cleanLabel = b.textContent.replace(/^[\u{1F300}-\u{1FAFF}\u2600-\u27BF\s]+/u, "").trim() || b.textContent.trim();
      if (k) btnMap.set(k, { btn: b, key: k, label: cleanLabel });
      else ungrouped.push({ btn: b, key: "", label: cleanLabel });
    });

    const groupsHost = sidebar.querySelector("#ckSbGroupsHost");
    const sbItems = [];

    function createItemEl(entry) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "ck-sb-item" + (entry.btn.classList.contains("active") ? " active" : "");
      item.dataset.key = entry.key;
      item.dataset.search = (entry.label + " " + entry.key).toLowerCase();
      item.title = entry.label;
      const ico = ICONS[entry.key] || "✨";
      item.innerHTML = `<span class="ck-sb-ico">${ico}</span><span class="ck-sb-text">${entry.label}</span>`;
      item.addEventListener("click", () => {
        entry.btn.click();
        sbItems.forEach(x => x.classList.toggle("active", x === item));
        const lbl = document.getElementById("ckActiveTabLabel");
        if (lbl) lbl.textContent = ico + " " + entry.label;
        closeMobileDrawer();
      });
      sbItems.push(item);
      return item;
    }

    const usedKeys = new Set();
    GROUPS.forEach(g => {
      const entries = g.keys.map(k => btnMap.get(k)).filter(Boolean);
      if (!entries.length) return;
      entries.forEach(e => usedKeys.add(e.key));

      const grp = document.createElement("div");
      grp.className = "ck-sb-group";
      const hdr = document.createElement("button");
      hdr.type = "button";
      hdr.className = "ck-sb-group-hdr";
      hdr.innerHTML = `<span style="color:${g.accent};">${g.label}</span><span class="ck-sb-chev">▾</span>`;
      const list = document.createElement("div");
      list.className = "ck-sb-group-list";
      entries.forEach(e => list.appendChild(createItemEl(e)));
      hdr.addEventListener("click", () => {
        grp.classList.toggle("closed");
        const ch = hdr.querySelector(".ck-sb-chev");
        if (ch) ch.textContent = grp.classList.contains("closed") ? "▸" : "▾";
      });
      grp.appendChild(hdr);
      grp.appendChild(list);
      groupsHost.appendChild(grp);
    });

    // Any extra/plugin tabs not in GROUPS go into "More Tools"
    const leftovers = [...Array.from(btnMap.values()).filter(e => !usedKeys.has(e.key)), ...ungrouped];
    if (leftovers.length) {
      const grp = document.createElement("div");
      grp.className = "ck-sb-group";
      const list = document.createElement("div");
      list.className = "ck-sb-group-list";
      leftovers.forEach(e => list.appendChild(createItemEl(e)));
      grp.appendChild(list);
      groupsHost.appendChild(grp);
    }

    // Mount shell in DOM and move tab content sections into mainCol
    tabsBar.classList.add("ck-orig-tabs-hidden");
    parent.insertBefore(mobileBar, tabsBar.nextSibling);
    parent.insertBefore(shell, mobileBar.nextSibling);
    shell.appendChild(sidebar);
    shell.appendChild(mainCol);
    siblingSections.forEach(sec => mainCol.appendChild(sec));

    // Mobile drawer helpers
    function openMobileDrawer() {
      sidebar.classList.add("mobile-open");
      backdrop.classList.add("open");
    }
    function closeMobileDrawer() {
      sidebar.classList.remove("mobile-open");
      backdrop.classList.remove("open");
    }
    mobileBar.querySelector("#ckMobileMenuOpen").addEventListener("click", openMobileDrawer);
    backdrop.addEventListener("click", closeMobileDrawer);

    // Desktop collapse toggle
    const collapseBtn = sidebar.querySelector("#ckSbCollapseBtn");
    collapseBtn.addEventListener("click", () => {
      if (window.innerWidth <= 960) { closeMobileDrawer(); return; }
      shell.classList.toggle("ck-collapsed");
      collapseBtn.textContent = shell.classList.contains("ck-collapsed") ? "▶" : "◀";
    });

    // Quick WhatsApp POS shortcut
    sidebar.querySelector("#ckSbQuickWaBtn").addEventListener("click", () => {
      closeMobileDrawer();
      const posSwitch = document.querySelector("#switchToPosBtn, [onclick*='switchToPos'], [onclick*='showPos'], [onclick*='setMode(\\'pos\\'']");
      if (posSwitch) { posSwitch.click(); return; }
      if (typeof window.showPosView === "function") { window.showPosView(); return; }
      if (typeof window.toggleRoleView === "function") { window.toggleRoleView("pos"); return; }
      // Fallback: open Bill Audit & WhatsApp Insights
      const auditBtn = btnMap.get("audit");
      if (auditBtn) auditBtn.btn.click();
    });

    // Live instant search across all 22 modules
    const searchIn = sidebar.querySelector("#ckSbSearchInput");
    searchIn.addEventListener("input", () => {
      const q = (searchIn.value || "").trim().toLowerCase();
      groupsHost.querySelectorAll(".ck-sb-group").forEach(grp => {
        let anyVisible = false;
        grp.querySelectorAll(".ck-sb-item").forEach(it => {
          const hit = !q || (it.dataset.search || "").includes(q);
          it.style.display = hit ? "flex" : "none";
          if (hit) anyVisible = true;
        });
        grp.style.display = anyVisible ? "block" : "none";
        if (q && anyVisible) grp.classList.remove("closed");
      });
    });

    // Keep sidebar highlight synced whenever showAdminTab is called programmatically
    if (typeof window.showAdminTab === "function") {
      const origShow = window.showAdminTab;
      window.showAdminTab = function (tabName, btnEl) {
        const res = origShow.apply(this, arguments);
        sbItems.forEach(it => {
          const match = it.dataset.key === tabName;
          it.classList.toggle("active", match);
          if (match) {
            const lbl = document.getElementById("ckActiveTabLabel");
            if (lbl) lbl.textContent = (ICONS[tabName] || "✨") + " " + it.title;
          }
        });
        return res;
      };
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(buildSidebar, 80));
  } else {
    setTimeout(buildSidebar, 80);
  }
})();
