/**
 * चित्कृति · ChitKriti — Autonomous Multimodal AI Support Agent (V2.3.0, ₹0/month)
 * - Floating drawer on every screen (Staff, Owner, Superadmin, Guest) + Tab 10 card
 * - Connects to your own ChitKriti Cloudflare Worker (Gemini 2.5 Flash + Llama Vision fallback)
 * - 📷 Screenshot upload & Ctrl+V paste (auto-compressed JPEG)
 * - 🎤 Hindi / Hinglish / English voice input (Web Speech API)
 * - Live redacted App X-Ray diagnostics + 1-tap safe in-app auto-fixes
 * - Zero fake keyword matching; honest on-device diagnostics when offline
 */
(function () {
  "use strict";

  const WORKER_URL_KEY = "ck_cloud_ai_worker_url_v1";
  const HISTORY_MAX = 12;
  const recentErrors = [];
  let chatHistory = [];
  let pendingImage = null; // { base64, mime, dataUrl }
  let isSending = false;
  let speechRec = null;
  let speechLang = "hi-IN";

  // Capture last 3 runtime errors silently for live X-Ray diagnostics
  window.addEventListener("error", e => {
    try {
      recentErrors.push(String(e.message || "Script error").slice(0, 140));
      if (recentErrors.length > 3) recentErrors.shift();
    } catch (_) {}
  });
  window.addEventListener("unhandledrejection", e => {
    try {
      const r = e.reason && e.reason.message ? e.reason.message : String(e.reason || "Promise rejection");
      recentErrors.push(r.slice(0, 140));
      if (recentErrors.length > 3) recentErrors.shift();
    } catch (_) {}
  });

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getRole() {
    const u = window.currentUser;
    if (!u || !u.uid) return "guest";
    const r = String(u.role || "staff").toLowerCase();
    return ["superadmin", "owner", "staff"].includes(r) ? r : "staff";
  }

  const DEFAULT_WORKER_URL = "https://chitkriti-ai-support.bhabhisareesramgarh.workers.dev";

  function getWorkerUrl() {
    const local = (localStorage.getItem(WORKER_URL_KEY) || "").trim();
    if (local) return local.replace(/\/+$/, "");
    const globalCfg = window.ckGlobalSaasConfig && window.ckGlobalSaasConfig.aiWorkerUrl;
    if (globalCfg) return String(globalCfg).trim().replace(/\/+$/, "");
    return DEFAULT_WORKER_URL;
  }

  // Pull shared aiWorkerUrl from Firestore saas_config/global so every shop gets it automatically
  async function syncWorkerUrlFromCloud() {
    try {
      if (!window.fbDb || !navigator.onLine) return;
      const doc = await window.fbDb.collection("saas_config").doc("global").get();
      if (doc && doc.exists) {
        const d = doc.data() || {};
        window.ckGlobalSaasConfig = d;
        if (d.aiWorkerUrl && !localStorage.getItem(WORKER_URL_KEY)) {
          localStorage.setItem(WORKER_URL_KEY, String(d.aiWorkerUrl).trim());
          updateHeaderBadge();
        }
      }
    } catch (_) {}
  }

  // Redacted live App X-Ray snapshot (zero passwords, tokens, or secrets)
  function collectDiagnostics() {
    const role = getRole();
    const st = window.state || {};
    const bills = Array.isArray(st.bills) ? st.bills : [];
    const unsyncedBills = bills.filter(b => b && !b.synced).length;
    const isAndroid = Boolean(window.AndroidBridge);
    const activeTabEl = document.querySelector(".tab.active");
    return {
      page: location.pathname.endsWith("saas.html") ? "saas.html" : "index.html",
      role,
      shopName: (st.settings && st.settings.shopName && role !== "guest") ? st.settings.shopName : "ChitKriti Portal",
      online: Boolean(navigator.onLine),
      platform: isAndroid ? "Android APK WebView" : "Web Browser",
      screen: window.innerWidth + "x" + window.innerHeight,
      activeTab: activeTabEl ? activeTabEl.textContent.trim().slice(0, 40) : "none",
      unsyncedBills,
      serviceWorkerActive: Boolean(navigator.serviceWorker && navigator.serviceWorker.controller),
      recentErrors: recentErrors.slice(-3)
    };
  }

  function runLocalDiagnosticReport() {
    const d = collectDiagnostics();
    const lines = [
      "Live Device Check:",
      "• Internet: " + (d.online ? "Online ✓" : "Offline ✗"),
      "• Role: " + d.role.toUpperCase() + " (" + d.platform + ")",
      "• Unsynced offline bills: " + d.unsyncedBills,
      "• App cache worker: " + (d.serviceWorkerActive ? "Active ✓" : "Not active"),
      "• Recent errors: " + (d.recentErrors.length ? d.recentErrors.join(" | ") : "None ✓")
    ];
    return lines.join("\n");
  }

  // Safe 1-tap in-app action executor with strict role enforcement
  async function executeAction(actionId) {
    const role = getRole();
    const id = String(actionId || "").trim();

    if (id === "RUN_DIAGNOSTICS") {
      appendMessage("assistant", runLocalDiagnosticReport(), []);
      return;
    }
    if (id === "RETRY_SYNC") {
      if (typeof window.syncToCloud === "function") {
        try { await window.syncToCloud(); } catch (_) {}
      } else if (typeof window.startRealtimeCloudSync === "function") {
        try { window.startRealtimeCloudSync(); } catch (_) {}
      }
      appendMessage("assistant", navigator.onLine
        ? "Triggered a fresh cloud sync! Check the green Synced badge at the top bar."
        : "Your device is currently offline. Your entries are safe locally and will sync the moment internet returns.", []);
      return;
    }
    if (id === "CLEAR_CACHE_SAFE") {
      try {
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
        appendMessage("assistant", "Cleared old app cache safely (your local bills & data were NOT touched). Reloading now...", []);
        setTimeout(() => location.reload(), 900);
      } catch (_) {
        appendMessage("assistant", "Could not clear cache automatically — press Ctrl+Shift+R (or reopen the app) to refresh.", []);
      }
      return;
    }
    if (id === "OPEN_LOGIN") {
      closeDrawer();
      if (typeof window.openLoginModal === "function") window.openLoginModal();
      else location.href = "./index.html";
      return;
    }
    if (id === "SWITCH_SHOP") {
      if (role !== "superadmin") {
        appendMessage("assistant", "Shop switching is available only for Superadmin accounts.", []);
        return;
      }
      closeDrawer();
      if (typeof window.openCkShopPicker === "function") window.openCkShopPicker();
      return;
    }
    if (id === "CHECK_UPDATE") {
      if (window.AndroidBridge && typeof window.AndroidBridge.getAppVersionName === "function") {
        appendMessage("assistant", "Running Android app version " + window.AndroidBridge.getAppVersionName() + ". Open Settings → Check for Updates to pull the latest release.", []);
      } else {
        appendMessage("assistant", "You're on the live web portal — tap 'Refresh App Cache Safely' to make sure you're on the newest version.", [{ id: "CLEAR_CACHE_SAFE", label: "Refresh App Cache Safely" }]);
      }
      return;
    }
    if (id.startsWith("OPEN_TAB:")) {
      if (role === "staff" || role === "guest") {
        appendMessage("assistant", "That section is restricted to Owner / Superadmin accounts.", []);
        return;
      }
      const tabKey = id.split(":")[1];
      const map = { audit: 0, ratecalc: 1, stock: 2, wholesalers: 3, banks: 4, crm: 5, staff: 6, staffops: 7, pricing: 8, extras: 9, help: 10 };
      const idx = map[tabKey];
      if (idx != null && typeof window.showAdminTab === "function") {
        closeDrawer();
        window.showAdminTab(idx);
      }
    }
  }

  // Compress uploaded/pasted screenshot to lightweight JPEG (~120-180KB)
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read image"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image"));
        img.onload = () => {
          const maxSide = 1100;
          let w = img.width, h = img.height;
          if (w > maxSide || h > maxSide) {
            if (w >= h) { h = Math.round(h * (maxSide / w)); w = maxSide; }
            else { w = Math.round(w * (maxSide / h)); h = maxSide; }
          }
          const c = document.createElement("canvas");
          c.width = w; c.height = h;
          const ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = c.toDataURL("image/jpeg", 0.76);
          const base64 = dataUrl.split(",")[1] || "";
          resolve({ base64, mime: "image/jpeg", dataUrl });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function injectStyles() {
    if (document.getElementById("ckAiFloatStyles")) return;
    const st = document.createElement("style");
    st.id = "ckAiFloatStyles";
    st.textContent = [
      ".ck-ai-fab{position:fixed;right:18px;bottom:18px;z-index:9990;display:inline-flex;align-items:center;gap:8px;padding:11px 16px;border-radius:999px;border:1.5px solid #d4af37;background:linear-gradient(135deg,#040a1a,#0b1f4d);color:#fde68a;font-size:13.5px;font-weight:800;cursor:pointer;box-shadow:0 12px 30px rgba(4,10,26,0.34);touch-action:manipulation;}",
      ".ck-ai-fab:hover{transform:translateY(-1px) translateZ(0);}",
      ".ck-ai-drawer{position:fixed;right:18px;bottom:74px;z-index:9995;width:min(410px,calc(100vw - 24px));height:min(610px,calc(100vh - 96px));background:var(--surface,#ffffff);color:var(--text,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:18px;box-shadow:0 24px 64px rgba(4,10,26,0.38);display:flex;flex-direction:column;overflow:hidden;}",
      ".ck-ai-drawer.hidden{display:none !important;}",
      ".ck-ai-head{padding:13px 15px;background:linear-gradient(135deg,#040a1a,#0b1f4d);color:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1.5px solid #d4af37;}",
      ".ck-ai-head-title{font-size:14.5px;font-weight:800;color:#fde68a;}",
      ".ck-ai-head-sub{font-size:11px;color:#cbd5e1;margin-top:1px;}",
      ".ck-ai-x{background:rgba(255,255,255,0.12);border:none;color:#fff;width:30px;height:30px;border-radius:999px;font-size:18px;cursor:pointer;}",
      ".ck-ai-cfg{padding:9px 12px;background:var(--surface-2,#f8fafc);border-bottom:1px solid var(--border,#e2e8f0);font-size:12px;}",
      ".ck-ai-cfg-row{display:flex;gap:6px;margin-top:5px;}",
      ".ck-ai-cfg input{flex:1;padding:6px 9px;border-radius:8px;border:1px solid var(--border,#e2e8f0);background:var(--surface,#fff);color:var(--text,#0f172a);font-size:12px;}",
      ".ck-ai-cfg button{padding:6px 10px;border-radius:8px;border:none;background:var(--blue,#1d4ed8);color:#fff;font-size:12px;font-weight:700;cursor:pointer;}",
      ".ck-ai-msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:var(--bg,#f4f6f9);}",
      ".ck-ai-bubble{max-width:88%;padding:10px 13px;border-radius:14px;font-size:13.5px;line-height:1.52;white-space:pre-wrap;word-break:break-word;}",
      ".ck-ai-bubble.user{align-self:flex-end;background:var(--blue,#1d4ed8);color:#fff;border-bottom-right-radius:4px;}",
      ".ck-ai-bubble.assistant{align-self:flex-start;background:var(--surface,#fff);color:var(--text,#0f172a);border:1px solid var(--border,#e2e8f0);border-bottom-left-radius:4px;}",
      ".ck-ai-thumb{max-width:190px;max-height:130px;border-radius:10px;margin-top:6px;display:block;border:1px solid rgba(255,255,255,0.25);}",
      ".ck-ai-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}",
      ".ck-ai-act-btn{padding:6px 11px;border-radius:9px;border:none;background:var(--blue,#1d4ed8);color:#fff;font-size:12px;font-weight:700;cursor:pointer;}",
      ".ck-ai-engine{font-size:10.5px;color:var(--muted,#64748b);margin-top:5px;}",
      ".ck-ai-preview{padding:8px 12px;background:var(--surface-2,#f8fafc);border-top:1px solid var(--border,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:8px;}",
      ".ck-ai-preview.hidden{display:none !important;}",
      ".ck-ai-preview img{height:44px;border-radius:8px;border:1px solid var(--border,#e2e8f0);}",
      ".ck-ai-foot{padding:10px;background:var(--surface,#fff);border-top:1px solid var(--border,#e2e8f0);display:flex;align-items:center;gap:6px;}",
      ".ck-ai-icon-btn{width:36px;height:36px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:var(--surface-2,#f8fafc);color:var(--text,#0f172a);font-size:16px;cursor:pointer;flex:0 0 auto;display:grid;place-items:center;}",
      ".ck-ai-icon-btn.recording{background:#fee2e2;color:#b91c1c;border-color:#ef4444;}",
      ".ck-ai-input{flex:1;padding:9px 12px;border-radius:10px;border:1px solid var(--border,#e2e8f0);background:var(--surface-2,#f8fafc);color:var(--text,#0f172a);font-size:13.5px;outline:none;}",
      ".ck-ai-send{padding:9px 14px;border-radius:10px;border:none;background:var(--blue,#1d4ed8);color:#fff;font-weight:700;font-size:13px;cursor:pointer;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function updateHeaderBadge() {
    const sub = document.getElementById("ckAiHeadSub");
    if (!sub) return;
    const url = getWorkerUrl();
    if (!navigator.onLine) sub.textContent = "Offline Mode · On-Device Diagnostics";
    else if (url) sub.textContent = "Cloud Vision AI Connected · Screenshot + Voice";
    else sub.textContent = "On-Device Diagnostics · Connect Cloudflare Worker";
  }

  function appendMessage(role, text, actions, opts) {
    const box = document.getElementById("ckAiMsgs");
    if (!box) return;
    const div = document.createElement("div");
    div.className = "ck-ai-bubble " + (role === "user" ? "user" : "assistant");
    div.textContent = text || "";

    if (opts && opts.imageDataUrl) {
      const im = document.createElement("img");
      im.src = opts.imageDataUrl;
      im.className = "ck-ai-thumb";
      im.alt = "Attached screenshot";
      div.appendChild(im);
    }

    if (Array.isArray(actions) && actions.length) {
      const actRow = document.createElement("div");
      actRow.className = "ck-ai-actions";
      actions.forEach(a => {
        if (!a || !a.id) return;
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ck-ai-act-btn";
        b.textContent = "⚡ " + String(a.label || a.id);
        b.addEventListener("click", () => executeAction(a.id));
        actRow.appendChild(b);
      });
      div.appendChild(actRow);
    }

    if (opts && opts.engine) {
      const eng = document.createElement("div");
      eng.className = "ck-ai-engine";
      eng.textContent = opts.engine;
      div.appendChild(eng);
    }

    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  async function sendMessage() {
    if (isSending) return;
    const inp = document.getElementById("ckAiInput");
    const text = (inp ? inp.value : "").trim();
    if (!text && !pendingImage) return;

    const imgSnap = pendingImage;
    pendingImage = null;
    renderImagePreview();
    if (inp) inp.value = "";

    appendMessage("user", text || "Please check this screenshot.", [], { imageDataUrl: imgSnap ? imgSnap.dataUrl : "" });
    chatHistory.push({ role: "user", text: text || "[Uploaded screenshot]" });
    if (chatHistory.length > HISTORY_MAX) chatHistory = chatHistory.slice(-HISTORY_MAX);

    const workerUrl = getWorkerUrl();

    // Honest offline handling — zero fake keyword spam
    if (!navigator.onLine) {
      const report = "You're offline right now, so Cloud AI can't inspect your message yet. Here's your live device check:\n\n" + runLocalDiagnosticReport();
      appendMessage("assistant", report, [
        { id: "RETRY_SYNC", label: "Retry Cloud Sync" },
        { id: "CLEAR_CACHE_SAFE", label: "Refresh App Cache" }
      ], { engine: "On-Device Autonomous Diagnostics" });
      return;
    }

    if (!workerUrl) {
      const isSA = getRole() === "superadmin";
      const msg = isSA
        ? "Your ChitKriti Cloud AI Worker URL isn't connected yet. Paste your Cloudflare Worker URL in the box above and tap Save — once saved, every shop gets full screenshot + Hinglish AI automatically!\n\nMeanwhile, here's your live device check:\n" + runLocalDiagnosticReport()
        : "Cloud AI support is being activated by your platform admin. Here's your live device check right now:\n\n" + runLocalDiagnosticReport();
      appendMessage("assistant", msg, [
        { id: "RETRY_SYNC", label: "Retry Cloud Sync" },
        { id: "CLEAR_CACHE_SAFE", label: "Refresh App Cache" }
      ], { engine: "On-Device Autonomous Diagnostics" });
      return;
    }

    isSending = true;
    const sendBtn = document.getElementById("ckAiSendBtn");
    if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = "..."; }

    try {
      const res = await fetch(workerUrl + "/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          imageBase64: imgSnap ? imgSnap.base64 : "",
          imageMime: imgSnap ? imgSnap.mime : "",
          role: getRole(),
          diagnostics: collectDiagnostics(),
          history: chatHistory.slice(-8)
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        appendMessage("assistant", (data && data.error) ? data.error : "Cloud AI had a temporary hiccup — please try again in a second.", [
          { id: "RUN_DIAGNOSTICS", label: "Run Live Device Check" }
        ]);
      } else {
        appendMessage("assistant", data.reply, data.actions || [], { engine: data.engine || "ChitKriti Cloud AI" });
        chatHistory.push({ role: "assistant", text: data.reply });
      }
    } catch (_) {
      appendMessage("assistant", "Could not reach your ChitKriti Cloud AI Worker right now. Check the Worker URL or your connection, or run a live device check below.", [
        { id: "RUN_DIAGNOSTICS", label: "Run Live Device Check" },
        { id: "RETRY_SYNC", label: "Retry Cloud Sync" }
      ]);
    } finally {
      isSending = false;
      if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = "Send"; }
    }
  }

  function renderImagePreview() {
    const bar = document.getElementById("ckAiImgPreview");
    if (!bar) return;
    if (!pendingImage) {
      bar.classList.add("hidden");
      bar.innerHTML = "";
      return;
    }
    bar.classList.remove("hidden");
    bar.innerHTML = '<div style="display:flex;align-items:center;gap:8px;"><img src="' + esc(pendingImage.dataUrl) + '" alt="Screenshot" /><span style="font-size:12px;">Screenshot ready</span></div><button type="button" id="ckAiClearImg" style="border:none;background:transparent;color:#b91c1c;font-weight:700;cursor:pointer;">Remove</button>';
    bar.querySelector("#ckAiClearImg").addEventListener("click", () => {
      pendingImage = null;
      renderImagePreview();
    });
  }

  function toggleVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const micBtn = document.getElementById("ckAiMicBtn");
    if (!SR) {
      appendMessage("assistant", "Voice input isn't supported in this browser — please type or attach a screenshot.", []);
      return;
    }
    if (speechRec) {
      try { speechRec.stop(); } catch (_) {}
      speechRec = null;
      if (micBtn) micBtn.classList.remove("recording");
      return;
    }
    speechRec = new SR();
    speechRec.lang = speechLang;
    speechRec.interimResults = false;
    speechRec.maxAlternatives = 1;
    if (micBtn) micBtn.classList.add("recording");
    speechRec.onresult = e => {
      const t = e.results && e.results[0] && e.results[0][0] ? e.results[0][0].transcript : "";
      const inp = document.getElementById("ckAiInput");
      if (inp && t) inp.value = (inp.value ? inp.value + " " : "") + t;
    };
    speechRec.onerror = () => { if (micBtn) micBtn.classList.remove("recording"); speechRec = null; };
    speechRec.onend = () => { if (micBtn) micBtn.classList.remove("recording"); speechRec = null; };
    speechRec.start();
  }

  function openDrawer() {
    ensureFloatingUi();
    const d = document.getElementById("ckAiDrawer");
    if (d) d.classList.remove("hidden");
    const cfg = document.getElementById("ckAiSuperCfg");
    if (cfg) cfg.style.display = getRole() === "superadmin" ? "block" : "none";
    const urlIn = document.getElementById("ckAiWorkerIn");
    if (urlIn && !urlIn.value) urlIn.value = getWorkerUrl();
    updateHeaderBadge();
    const inp = document.getElementById("ckAiInput");
    if (inp) setTimeout(() => inp.focus(), 60);
  }

  function closeDrawer() {
    const d = document.getElementById("ckAiDrawer");
    if (d) d.classList.add("hidden");
  }

  function ensureFloatingUi() {
    injectStyles();
    if (document.getElementById("ckAiDrawer")) return;

    const fab = document.createElement("button");
    fab.id = "ckAiFab";
    fab.type = "button";
    fab.className = "ck-ai-fab";
    fab.innerHTML = '<span>✨</span><span>ChitKriti AI Support</span>';
    fab.addEventListener("click", () => {
      const d = document.getElementById("ckAiDrawer");
      if (d && !d.classList.contains("hidden")) closeDrawer();
      else openDrawer();
    });
    document.body.appendChild(fab);

    const drawer = document.createElement("aside");
    drawer.id = "ckAiDrawer";
    drawer.className = "ck-ai-drawer hidden";
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("aria-label", "ChitKriti AI Support");
    drawer.innerHTML = [
      '<div class="ck-ai-head">',
      '  <div>',
      '    <div class="ck-ai-head-title">चित्कृति · ChitKriti AI Support</div>',
      '    <div class="ck-ai-head-sub" id="ckAiHeadSub">Cloud Vision AI · Hinglish + Screenshots</div>',
      '  </div>',
      '  <button type="button" class="ck-ai-x" id="ckAiCloseBtn" aria-label="Close">×</button>',
      '</div>',
      '<div class="ck-ai-cfg" id="ckAiSuperCfg" style="display:none;">',
      '  <strong>Superadmin · Cloudflare AI Worker URL</strong>',
      '  <div class="ck-ai-cfg-row">',
      '    <input type="url" id="ckAiWorkerIn" placeholder="https://chitkriti-ai-support.xxx.workers.dev" />',
      '    <button type="button" id="ckAiWorkerSave">Save</button>',
      '  </div>',
      '</div>',
      '<div class="ck-ai-msgs" id="ckAiMsgs"></div>',
      '<div class="ck-ai-preview hidden" id="ckAiImgPreview"></div>',
      '<div class="ck-ai-foot">',
      '  <input type="file" id="ckAiFileIn" accept="image/*" style="display:none;" />',
      '  <button type="button" class="ck-ai-icon-btn" id="ckAiCamBtn" title="Attach screenshot">📷</button>',
      '  <button type="button" class="ck-ai-icon-btn" id="ckAiMicBtn" title="Speak in Hindi / Hinglish">🎤</button>',
      '  <input type="text" class="ck-ai-input" id="ckAiInput" placeholder="Ask in Hindi, Hinglish or English... (Ctrl+V screenshot)" />',
      '  <button type="button" class="ck-ai-send" id="ckAiSendBtn">Send</button>',
      '</div>'
    ].join("");
    document.body.appendChild(drawer);

    drawer.querySelector("#ckAiCloseBtn").addEventListener("click", closeDrawer);
    drawer.querySelector("#ckAiSendBtn").addEventListener("click", sendMessage);
    drawer.querySelector("#ckAiMicBtn").addEventListener("click", toggleVoice);
    drawer.querySelector("#ckAiCamBtn").addEventListener("click", () => drawer.querySelector("#ckAiFileIn").click());

    drawer.querySelector("#ckAiInput").addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    });
    drawer.querySelector("#ckAiInput").addEventListener("paste", async e => {
      const items = (e.clipboardData && e.clipboardData.items) ? Array.from(e.clipboardData.items) : [];
      const imgItem = items.find(it => it.type && it.type.startsWith("image/"));
      if (!imgItem) return;
      const f = imgItem.getAsFile();
      if (!f) return;
      try { pendingImage = await compressImageFile(f); renderImagePreview(); } catch (_) {}
    });
    drawer.querySelector("#ckAiFileIn").addEventListener("change", async e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try { pendingImage = await compressImageFile(f); renderImagePreview(); } catch (_) {}
      e.target.value = "";
    });

    drawer.querySelector("#ckAiWorkerSave").addEventListener("click", async () => {
      const val = (drawer.querySelector("#ckAiWorkerIn").value || "").trim().replace(/\/+$/, "");
      if (val && !val.startsWith("https://")) {
        appendMessage("assistant", "Please enter a valid https:// Cloudflare Worker URL.", []);
        return;
      }
      if (val) localStorage.setItem(WORKER_URL_KEY, val);
      else localStorage.removeItem(WORKER_URL_KEY);
      // Sync to Firestore saas_config/global so every shop gets it automatically
      if (val && window.fbDb && getRole() === "superadmin") {
        try {
          await window.fbDb.collection("saas_config").doc("global").set({ aiWorkerUrl: val }, { merge: true });
        } catch (_) {}
      }
      updateHeaderBadge();
      appendMessage("assistant", val
        ? "Saved & synced your ChitKriti Cloud AI Worker URL! Send a message or drop a screenshot to test it live."
        : "Cleared Cloud AI Worker URL.", []);
    });

    appendMessage(
      "assistant",
      "Namaste! Ask me anything in Hindi, Hinglish, or English — or tap 📷 (or paste Ctrl+V) to upload a screenshot of any issue and I'll help fix it right away.",
      [{ id: "RUN_DIAGNOSTICS", label: "Run Live Device Check" }]
    );
  }

  function mountTab10Card() {
    const tab = document.getElementById("admTabHelp");
    if (!tab || document.getElementById("ckTab10AiLauncher")) return;
    const card = document.createElement("div");
    card.id = "ckTab10AiLauncher";
    card.className = "card";
    card.style.marginBottom = "14px";
    card.innerHTML = [
      '<h3 style="margin:0 0 6px;">✨ ChitKriti Autonomous Cloud AI Support</h3>',
      '<p style="margin:0 0 12px;font-size:13px;color:var(--muted);">Understands Hindi, Hinglish, English &amp; uploaded screenshots, reads live app diagnostics, and runs 1-tap safe fixes — powered by your ₹0 Cloudflare Worker.</p>',
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">',
      '  <button type="button" class="btn btn-primary" id="ckTab10OpenDrawer">Open AI Support Chat</button>',
      '  <button type="button" class="btn" id="ckTab10DiagBtn">Run Live Device Check</button>',
      '</div>'
    ].join("");
    tab.insertBefore(card, tab.firstChild);
    card.querySelector("#ckTab10OpenDrawer").addEventListener("click", openDrawer);
    card.querySelector("#ckTab10DiagBtn").addEventListener("click", () => { openDrawer(); executeAction("RUN_DIAGNOSTICS"); });
  }

  window.openCkAiSupport = openDrawer;
  window.closeCkAiSupport = closeDrawer;

  function boot() {
    ensureFloatingUi();
    mountTab10Card();
    syncWorkerUrlFromCloud();

    const topBtn = document.getElementById("topHelpAiBtn");
    if (topBtn) {
      topBtn.onclick = e => { e.preventDefault(); openDrawer(); };
    }
    window.addEventListener("online", updateHeaderBadge);
    window.addEventListener("offline", updateHeaderBadge);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
