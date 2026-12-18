/* ChitKriti (चित्कृति) - ₹0 Autonomous AI Support Agent, Self-Diagnostics & Interactive Demo Tour */
(function () {
  if (window.ChitKritiHelp) return;

  const CK_VER = "2.0.1";
  const GEMINI_KEY_STORAGE = "ck_optional_gemini_key";
  const SA_AI_CFG_STORAGE = "ck_sa_ai_cfg_v1";

  const AI_PROVIDERS = {
    gemini: {
      name: "Google Gemini",
      defaultModel: "gemini-2.0-flash",
      webUrl: "https://gemini.google.com/app",
      hint: "Free tier available via Google AI Studio"
    },
    claude: {
      name: "Anthropic Claude",
      defaultModel: "claude-sonnet-4-20250514",
      webUrl: "https://claude.ai/new",
      hint: "Uses direct browser API header; fallback Copy button always ready"
    },
    openai: {
      name: "OpenAI (ChatGPT)",
      defaultModel: "gpt-4o-mini",
      webUrl: "https://chatgpt.com/",
      hint: "Works with gpt-4o-mini, gpt-4o, o3-mini, etc."
    },
    groq: {
      name: "Groq (Llama / Fast)",
      defaultModel: "llama-3.3-70b-versatile",
      webUrl: "https://console.groq.com/",
      hint: "Ultra-fast inference with generous free tier"
    },
    openrouter: {
      name: "OpenRouter (All Models)",
      defaultModel: "anthropic/claude-3.5-sonnet",
      webUrl: "https://openrouter.ai/chat",
      hint: "1 key for Claude, Gemini, DeepSeek, GPT, Llama & Mistral"
    },
    custom: {
      name: "Custom OpenAI-Compatible",
      defaultModel: "deepseek-chat",
      webUrl: "",
      hint: "DeepSeek, Mistral, Perplexity, or your own HTTPS proxy"
    }
  };

  function isSuperAdminActive() {
    try {
      if (typeof window.currentUser !== "undefined" && window.currentUser?.role === "superadmin") return true;
      const cu = JSON.parse(localStorage.getItem("ck_cloud_user_v1") || "null");
      if (cu && (cu.role === "superadmin" || cu.isSuperAdmin === true)) return true;
    } catch (_) {}
    return false;
  }

  function loadSaAiCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(SA_AI_CFG_STORAGE) || "null");
      if (raw && typeof raw === "object") {
        return {
          provider: raw.provider && AI_PROVIDERS[raw.provider] ? raw.provider : "gemini",
          keys: raw.keys && typeof raw.keys === "object" ? raw.keys : {},
          models: raw.models && typeof raw.models === "object" ? raw.models : {},
          customUrl: typeof raw.customUrl === "string" ? raw.customUrl : "",
          attachContext: raw.attachContext !== false
        };
      }
    } catch (_) {}
    return { provider: "gemini", keys: {}, models: {}, customUrl: "", attachContext: true };
  }

  function saveSaAiCfg(cfg) {
    try { localStorage.setItem(SA_AI_CFG_STORAGE, JSON.stringify(cfg)); } catch (_) {}
  }

  function getRedactedShopSnapshot() {
    const cloudUser = (() => {
      try { return JSON.parse(localStorage.getItem("ck_cloud_user_v1") || "null"); } catch { return null; }
    })();
    const shopId = cloudUser?.shopId || localStorage.getItem("ck_active_shop_id") || "default";
    const shopName = (typeof window.state !== "undefined" && window.state?.settings?.shopName) || "Active Shop";
    const bills = (typeof window.state !== "undefined" && Array.isArray(window.state.bills)) ? window.state.bills : [];
    const lots = (typeof window.state !== "undefined" && Array.isArray(window.state.stockLots)) ? window.state.stockLots : [];
    const pendingUpi = bills.filter(b => String(b.status || "").toUpperCase().includes("PENDING")).length;
    const swActive = Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
    // Intentionally excludes passwords, offline fallback codes, API keys, and owner UPI IDs.
    return [
      `App: ChitKriti / VastraSync v${CK_VER}`,
      `Shop ID: ${shopId} (${shopName})`,
      `Role: Superadmin Support Session`,
      `Network: ${navigator.onLine ? "Online" : "Offline"}`,
      `ServiceWorker: ${swActive ? "Active" : "Inactive"}`,
      `Bills Count: ${bills.length} (Pending UPI: ${pendingUpi})`,
      `Stock Lots Count: ${lots.length}`,
      `Android Bridge: ${window.AndroidBridge ? "Yes" : "No (Browser)"}`,
      `Language: ${lang}`
    ].join("\n");
  }

  async function callSuperAdminAI(query, overrideCfg) {
    const cfg = overrideCfg || loadSaAiCfg();
    const prov = cfg.provider || "gemini";
    const apiKey = (cfg.keys[prov] || "").trim();
    if (!apiKey) return { ok: false, error: "No API key saved for " + (AI_PROVIDERS[prov]?.name || prov) };
    const model = (cfg.models[prov] || AI_PROVIDERS[prov]?.defaultModel || "").trim();
    const ctxBlock = cfg.attachContext ? `\n\n[Live Redacted Shop Context]\n${getRedactedShopSnapshot()}` : "";
    const sys = `You are a senior technical support & retail operations AI assisting the ChitKriti (चित्कृति) Superadmin who is actively logged into a customer's shop workspace to resolve an issue immediately. Give direct, actionable step-by-step solutions (in ${lang === "hi" ? "Hindi (Devanagari)" : "concise English"}). Never ask for passwords, fallback codes, or UPI IDs.${ctxBlock}`;

    try {
      if (prov === "gemini") {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: `${sys}\n\nIssue: ${query}` }] }] })
        });
        if (!res.ok) return { ok: false, error: `Gemini HTTP ${res.status}` };
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        return text ? { ok: true, text: text.trim(), label: `Gemini (${model})` } : { ok: false, error: "Empty Gemini response" };
      }

      if (prov === "claude") {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true"
          },
          body: JSON.stringify({
            model,
            max_tokens: 700,
            system: sys,
            messages: [{ role: "user", content: query }]
          })
        });
        if (!res.ok) return { ok: false, error: `Claude HTTP ${res.status} (if CORS blocked, use Copy Context & Open Claude)` };
        const data = await res.json();
        const text = data?.content?.map(c => c.text || "").join("\n").trim();
        return text ? { ok: true, text, label: `Claude (${model})` } : { ok: false, error: "Empty Claude response" };
      }

      // OpenAI-compatible: openai, groq, openrouter, custom
      const endpoint = prov === "openai"
        ? "https://api.openai.com/v1/chat/completions"
        : prov === "groq"
          ? "https://api.groq.com/openai/v1/chat/completions"
          : prov === "openrouter"
            ? "https://openrouter.ai/api/v1/chat/completions"
            : (cfg.customUrl || "").trim();
      if (!endpoint) return { ok: false, error: "Custom API endpoint URL is required." };

      const headers = { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` };
      if (prov === "openrouter") {
        headers["HTTP-Referer"] = location.origin || "https://n4492223-web.github.io";
        headers["X-Title"] = "ChitKriti Superadmin Help";
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: sys },
            { role: "user", content: query }
          ],
          temperature: 0.3
        })
      });
      if (!res.ok) return { ok: false, error: `${AI_PROVIDERS[prov]?.name || prov} HTTP ${res.status}` };
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      return text ? { ok: true, text: text.trim(), label: `${AI_PROVIDERS[prov]?.name || prov} (${model})` } : { ok: false, error: "Empty response" };
    } catch (e) {
      return { ok: false, error: (e && e.message) ? e.message : "Network/CORS error" };
    }
  }

  const DEMO_STEPS = {
    en: [
      { badge: "STEP 1 OF 6", icon: "🔐", title: "Snap Wholesaler Bill → Secret Code", desc: "Take a photo of your wholesaler bill once. Raw photos auto-delete so staff never see supplier names or purchase cost. ChitKriti creates coded Part Codes (like S-M4-2K901) and snaps MRP to 49/95/99 charm endings." },
      { badge: "STEP 2 OF 6", icon: "🏷️", title: "Print U-Loop Staple MRP Tags", desc: "Print 15 razor-sharp B&W tags per A4 sheet (~₹0.10/tag) or ₹0-ink 58/80mm thermal rolls. Symmetric 12 mm blank staple bands keep saree cloth 100% untouched inside the fold." },
      { badge: "STEP 3 OF 6", icon: "📷", title: "1-Tap Counter Scan & Staff Safety", desc: "Scan QR or handwritten tags right at the counter. Staff stay locked at 0% discount unless owner-approved, while loyal customers earn and redeem credits in one tap." },
      { badge: "STEP 4 OF 6", icon: "⚡", title: "15-Second Non-Blocking UPI Verify", desc: "Show a dynamic UPI QR and match UTR + payment time automatically via the Owner APK. If bank SMS lags past 20 seconds, printing never blocks and the owner gets an alert." },
      { badge: "STEP 5 OF 6", icon: "🎉", title: "Animated GIF Bills + B&W Print", desc: "Two dedicated buttons: send a sparkling 1080×1520 animated WhatsApp GIF bill + shop card, or print an ink-saving B&W receipt. Owner name and UPI ID are strictly hidden." },
      { badge: "STEP 6 OF 6", icon: "🛡️", title: "Live Sync, 44AD Tax & Auto-Updates", desc: "Every sale syncs between phone and browser via secure Firestore rules. Track Section 44AD (6% digital / 8% cash) tax estimates, export CA backups anytime, and update inside Settings → Check for Updates." }
    ],
    hi: [
      { badge: "स्टेप 1 / 6", icon: "🔐", title: "होलसेल बिल से गुप्त कोड और चार्म रेट", desc: "होलसेलर बिल की फोटो लें—कच्ची फोटो तुरंत डिलीट हो जाती है। ऐप गुप्त कोड (S-M4-2K901) बनाता है और MRP को 49/95/99 जैसे आकर्षक रेट पर सेट करता है।" },
      { badge: "स्टेप 2 / 6", icon: "🏷️", title: "U-लूप स्टेपल MRP टैग प्रिंट करें", desc: "A4 पेपर पर 15 B&W टैग (~₹0.10/टैग) या ₹0-स्याही थर्मल रोल पर प्रिंट करें। 12 mm स्टेपल पट्टी के कारण साड़ी का कपड़ा पूरी तरह सुरक्षित रहता है।" },
      { badge: "स्टेप 3 / 6", icon: "📷", title: "1-टैप स्कैन और स्टाफ सुरक्षा", desc: "काउंटर पर QR या हाथ से लिखा टैग स्कैन करें। बिना मालिक की अनुमति के स्टाफ 0% छूट दे सकता है, और ग्राहक 1 टैप में लॉयल्टी क्रेडिट भुना सकते हैं।" },
      { badge: "स्टेप 4 / 6", icon: "⚡", title: "15 सेकंड बिना रुके UPI / UTR जांच", desc: "डायनामिक UPI QR से ओनर APK 15 सेकंड में UTR जांचता है। 20 सेकंड से अधिक देरी होने पर भी प्रिंट रुकता नहीं और मालिक को अलर्ट जाता है।" },
      { badge: "स्टेप 5 / 6", icon: "🎉", title: "एनिमेटेड WhatsApp GIF + B&W प्रिंट", desc: "दो अलग बटन: ग्राहक को चमकता 1080p GIF बिल व शॉप कार्ड भेजें, या बिना स्याही बर्बाद किए B&W रसीद प्रिंट करें। मालिक का नाम व UPI ID गुप्त रहता है।" },
      { badge: "स्टेप 6 / 6", icon: "🛡️", title: "लाइव सिंक, 44AD टैक्स और ऑटो-अपडेट", desc: "फोन और वेबसाइट तुरंत सिंक रहते हैं। Section 44AD (6%/8%) टैक्स देखें, 1 क्लिक में CA बैकअप पाएं, और Settings → Check for Updates से ऐप अपडेट करें।" }
    ]
  };

  // Autonomous Knowledge & Resolution Engine (no human handoff required)
  const AGENT_KB = [
    {
      id: "trial_pricing",
      keys: ["trial", "free", "price", "cost", "plan", "money", "charge", "subscription", "renew", "billing", "पैसा", "प्लान", "ट्रायल", "फ्री", "कीमत", "चार्ज"],
      action: { type: "demo", labelEn: "Launch 6-Step Tour", labelHi: "6-स्टेप टूर देखें" },
      en: "Here is how ChitKriti plans work:\n1. **14-Day Free Trial (`TRIAL_14`)**: Starts automatically when you sign up—no card required, zero code changes.\n2. **Monthly Plan**: **₹399/month**\n3. **Annual Plan**: **₹2,999/year** (save 37%)\nEvery plan includes unlimited bills, U-Loop tags, WhatsApp GIF bills, and phone ↔ web sync.",
      hi: "चित्कृति के प्लान इस प्रकार हैं:\n1. **14 दिन फ्री ट्रायल (`TRIAL_14`)**: साइन अप करते ही तुरंत शुरू—कोई कार्ड या कोडिंग नहीं।\n2. **मासिक प्लान**: **₹399/माह**\n3. **वार्षिक प्लान**: **₹2,999/वर्ष** (37% बचत)\nसभी प्लान में अनलिमिटेड बिल, U-लूप टैग, WhatsApp GIF बिल और लाइव सिंक शामिल हैं।"
    },
    {
      id: "onboarding_signup",
      keys: ["onboard", "signup", "sign up", "new shop", "create shop", "register", "multi", "branch", "saas", "शॉप", "दुकान", "नया", "रजिस्टर", "साइनअप"],
      en: "Creating a new shop takes under 60 seconds with **zero code edits**:\n1. Open the login screen and switch to the **Free 14-Day Trial** tab (or come from the ChitKriti landing page).\n2. Enter your Shop Name, City, Owner Email, and Password.\n3. Your isolated Firestore workspace (`shopId`) and `TRIAL_14` license are created automatically, and Superadmin can manage all shops from one login.",
      hi: "बिना कोई कोड बदले 1 मिनट में नई दुकान जोड़ें:\n1. लॉगिन स्क्रीन पर **Free 14-Day Trial** टैब चुनें।\n2. दुकान का नाम, शहर, ईमेल और पासवर्ड डालें।\n3. आपकी अलग सुरक्षित दुकान (`shopId`) और `TRIAL_14` ट्रायल अपने आप शुरू हो जाएगा।"
    },
    {
      id: "login_auth",
      keys: ["login", "password", "forgot", "offline", "code", "sign in", "logout", "access", "locked", "लॉगिन", "पासवर्ड", "कोड", "खुल", "बंद"],
      action: { type: "clear_cache", labelEn: "Fix Stuck Login Cache", labelHi: "कैश साफ कर ठीक करें" },
      en: "Autonomous login troubleshooting:\n1. **For Live Sync**: Use **Cloud Login** with your registered Email + Password (protected by Firebase Auth & Firestore rules).\n2. **No Internet**: Switch to the **Offline Code** tab to continue billing locally; data syncs once you reconnect.\n3. **Stuck Screen or Wrong Password**: Verify caps lock and email spelling, or tap **Fix Stuck Login Cache** below to refresh the session without deleting local bills.",
      hi: "लॉगिन समस्या का तुरंत समाधान:\n1. **लाइव सिंक के लिए**: **Cloud Login** (ईमेल + पासवर्ड) का उपयोग करें।\n2. **इंटरनेट नहीं है?**: **Offline Code** टैब से लोकल बिलिंग जारी रखें।\n3. **स्क्रीन अटक गई है?**: ईमेल की स्पेलिंग जांचें या नीचे **कैश साफ कर ठीक करें** दबाएं (लोकल बिल सुरक्षित रहेंगे)।"
    },
    {
      id: "upi_utr",
      keys: ["upi", "utr", "pending", "payment", "sms", "fake", "scam", "verify", "qr", "receive", "paid", "यूपीआई", "पेमेंट", "फर्जी", "वेरीफाई"],
      action: { type: "run_diag", labelEn: "Scan Pending Bills Now", labelHi: "पेंडिंग बिल जांचें" },
      en: "How ChitKriti verifies UPI & blocks fake payment scams:\n1. Only **official DLT bank sender IDs** are accepted—personal phone numbers (`+91...`) and spam messages are rejected automatically.\n2. When SMS lags past **20 seconds**, the bill saves as **PENDING_VERIFICATION** so your counter never stalls.\n3. **To clear a pending bill**: Verify the UTR & exact amount inside your own bank app, then mark it verified in **Bill Audit & Insights**. Never trust customer screenshots alone.",
      hi: "UPI जांच और फर्जी पेमेंट से सुरक्षा:\n1. ऐप सिर्फ **असली बैंक DLT SMS** मानता है—निजी मोबाइल नंबर (`+91...`) से आए फर्जी SMS ब्लॉक रहते हैं।\n2. SMS आने में **20 सेकंड से अधिक** लगे तो बिल **PENDING_VERIFICATION** हो जाता है ताकि काउंटर न रुके।\n3. **जांचने का तरीका**: दिन के अंत में अपने बैंक ऐप में UTR और रकम मिलाकर **Bill Audit** में पुष्टि करें।"
    },
    {
      id: "tags_partcode",
      keys: ["tag", "u-loop", "uloop", "staple", "a4", "mrp", "part code", "charm", "label", "cut", "paper", "टैग", "स्टेपल", "गुप्त", "कोड", "कागज", "रेट"],
      action: { type: "jump_tab", target: "stock", labelEn: "Open Stock & Short Codes", labelHi: "स्टॉक व कोड खोलें" },
      en: "U-Loop Staple Tag & Secret Part Code guide:\n1. Open **Stock & Short Codes** (or **Tag Studio**) and enter landed cost + margin.\n2. ChitKriti generates a **Secret Part Code** (hiding supplier, date & cost from staff) and snaps MRP to **49 / 95 / 99** charm endings.\n3. Print **15 B&W tags per A4 sheet** (~₹0.10/tag) or **58/80mm thermal rolls**.\n4. Fold the saree cloth inside the U-loop and staple **only** through the **12 mm blank overlap bands**—zero cloth damage.",
      hi: "U-लूप स्टेपल टैग और गुप्त कोड गाइड:\n1. **Stock & Short Codes** में लागत और मार्जिन डालें।\n2. ऐप **गुप्त कोड** बनाता है (स्टाफ को सप्लायर/खरीद रेट नहीं दिखता) और MRP को **49 / 95 / 99** पर सेट करता है।\n3. **A4 पेपर पर 15 B&W टैग** (~₹0.10/टैग) या **58/80mm थर्मल रोल** प्रिंट करें।\n4. साड़ी को U-फोल्ड के अंदर रखें और सिर्फ **12 mm खाली पट्टी** पर स्टेपल लगाएं।"
    },
    {
      id: "printer_fix",
      keys: ["printer", "print", "bluetooth", "wifi", "usb", "thermal", "esc", "pos", "receipt", "blank", "paper", "प्रिंट", "प्रिंटर", "ब्लूटूथ", "रसीद", "थर्मल"],
      action: { type: "run_diag", labelEn: "Check Print Readiness", labelHi: "प्रिंट स्थिति जांचें" },
      en: "Step-by-step printer fix (Bluetooth / Wi-Fi / USB-OTG):\n1. **Bluetooth won't pair**: Open Android **Settings → Bluetooth**, turn OFF/ON, pair the printer once (PIN is usually `0000` or `1234`), then return to the app.\n2. **Blank thermal receipt**: Flip the thermal paper roll—only the coated side prints black.\n3. **A4 tags misaligned**: Set print scale to **100% / Actual Size** and turn OFF browser headers/footers.\n4. **Quick test**: Run **Check Print Readiness** below to verify your browser/app print bridge.",
      hi: "प्रिंटर समस्या का तुरंत समाधान:\n1. **ब्लूटूथ नहीं जुड़ रहा**: फोन की **Settings → Bluetooth** में जाकर प्रिंटर एक बार पेयर करें (पिन अक्सर `0000` या `1234` होता है)।\n2. **सादा (Blank) थर्मल बिल**: रोल उल्टा लगा हो सकता है—थर्मल रोल को पलटकर लगाएं।\n3. **A4 टैग कट रहे हैं**: प्रिंट स्केल **100% / Actual Size** रखें और Headers/Footers बंद करें।"
    },
    {
      id: "whatsapp_gif",
      keys: ["whatsapp", "gif", "bill", "share", "card", "customer", "send", "image", "photo", "व्हाट्सएप", "बिल", "कार्ड", "ग्राहक", "भेज"],
      en: "WhatsApp Animated GIF Bill & B&W Print:\n1. After saving a bill, tap **Send to Customer** for a **1080×1520 animated GIF bill** + digital shop card.\n2. On phones where direct WhatsApp attach isn't supported, the app automatically falls back to the **1-tap native Share sheet**.\n3. Privacy guarantee: Your **owner name and UPI ID are strictly hidden** on all customer-facing bills.\n4. Use the separate **Print B&W Bill** button at the counter to save ink.",
      hi: "एनिमेटेड WhatsApp GIF बिल और B&W प्रिंट:\n1. बिल सेव करने के बाद **Send to Customer** दबाएं—ग्राहक को **1080×1520 GIF बिल** व शॉप कार्ड जाएगा।\n2. सीधा अटैच न होने पर फोन का **1-टैप Share** अपने आप खुलता है।\n3. सुरक्षा: ग्राहक के बिल पर **मालिक का नाम और UPI ID कभी नहीं दिखता**।"
    },
    {
      id: "update_apk",
      keys: ["update", "apk", "download", "install", "version", "new", "upgrade", "flavor", "father", "staff", "अपडेट", "डाउनलोड", "इंस्टॉल", "वर्जन", "ऐप"],
      action: { type: "check_update", labelEn: "Check for Updates Now", labelHi: "अभी अपडेट जांचें" },
      en: "Safe in-place app updates (zero data loss):\n1. Open **Settings → Check for Updates** (or tap **Check for Updates Now** below).\n2. ChitKriti automatically detects your flavor (**Main Shop APK** vs **Owner UPI APK**) and downloads the right release.\n3. If Android blocks installation, allow **Install unknown apps** for this app once and tap Install.\n4. All saved logins, bills, and local settings remain intact.",
      hi: "सुरक्षित ऐप अपडेट (बिना डेटा खोए):\n1. **Settings → Check for Updates** खोलें या नीचे **अभी अपडेट जांचें** दबाएं।\n2. ऐप खुद सही APK (**Main Shop** या **Owner UPI**) चुन लेता है।\n3. अगर Android अनुमति मांगे, तो एक बार **Install unknown apps** चालू करें। आपका कोई डेटा नहीं हटेगा।"
    },
    {
      id: "sync_cache_bug",
      keys: ["sync", "bug", "error", "slow", "freeze", "stuck", "blank", "missing", "refresh", "reload", "cache", "crash", "internet", "offline", "सिंक", "एरर", "धीमा", "अटक", "गायब", "रिफ्रेश", "ऑफलाइन"],
      action: { type: "clear_cache", labelEn: "Auto-Fix: Clear Cache & Reload", labelHi: "ऑटो-फिक्स: कैश साफ करें" },
      en: "Autonomous sync & freeze fix:\n1. **Changes not showing on other device?** Confirm both devices are signed in with **Cloud Login** and online.\n2. **Old screen / glitch after an update?** Tap **Auto-Fix: Clear Cache & Reload** below—it clears stale Service Worker files without erasing your saved bills.\n3. **Offline work:** Any bill created offline stays queued safely in local storage until internet returns.",
      hi: "सिंक और हैंग समस्या का तुरंत फिक्स:\n1. **दूसरे फोन में डेटा नहीं दिख रहा?** जांचें कि दोनों डिवाइस **Cloud Login** से ऑनलाइन जुड़े हों।\n2. **पुराना पेज या गड़बड़ी दिख रही है?** नीचे **ऑटो-फिक्स: कैश साफ करें** दबाएं—यह पुराने कैश को साफ करके नया पेज लोड कर देता है।\n3. **ऑफलाइन बिल**: इंटरनेट आने पर ऑटोमेटिक सुरक्षित सिंक हो जाते हैं।"
    },
    {
      id: "privacy_tax_backup",
      keys: ["privacy", "secure", "safe", "backup", "export", "ca", "csv", "json", "tax", "44ad", "gst", "profit", "break", "सुरक्षित", "बैकअप", "टैक्स", "जीएसटी", "प्रॉफिट"],
      action: { type: "jump_tab", target: "staff", labelEn: "Open Staff, Backup & Settings", labelHi: "बैकअप व सेटिंग्स खोलें" },
      en: "Security, Backup & Section 44AD Tax:\n1. **Strict Isolation**: Each shop is isolated by `shopId` inside Firestore rules—no other shop can read or edit your records.\n2. **Photo Privacy**: Raw wholesaler bills and tag photos are never stored permanently.\n3. **Tax & CA Ready**: Track **Section 44AD** presumptive profit (**6% digital / 8% cash**) and download a 1-click **CSV / JSON backup** inside **Staff & Settings** anytime.",
      hi: "सुरक्षा, बैकअप और Section 44AD टैक्स:\n1. **डेटा सुरक्षा**: हर दुकान का डेटा `shopId` से अलग सुरक्षित है।\n2. **फोटो प्राइवेसी**: कच्चे होलसेल बिल फोटो कभी स्थायी रूप से सेव नहीं होते।\n3. **CA और टैक्स**: **Section 44AD (6% डिजिटल / 8% कैश)** अनुमान और 1-क्लिक **CSV / JSON बैकअप** कभी भी डाउनलोड करें।"
    },
    {
      id: "discount_staff",
      keys: ["discount", "staff", "loyalty", "point", "credit", "redeem", "margin", "owner", "permission", "छूट", "डिस्काउंट", "स्टाफ", "लॉयल्टी", "पॉइंट"],
      action: { type: "jump_tab", target: "ratecalc", labelEn: "Open Silent Rate Calculator", labelHi: "रेट कैलकुलेटर खोलें" },
      en: "Staff Safety, Discounts & Loyalty:\n1. **Discount Lock**: Staff stay locked at **0% discount** by default so margins can never leak at the counter.\n2. **Silent Break-Even Check**: Owners can verify net profit secretly inside **Silent Rate & Break-Even** (never reads aloud).\n3. **Customer Loyalty**: Returning customers earn and redeem credits in one tap during checkout.",
      hi: "स्टाफ सुरक्षा, डिस्काउंट और लॉयल्टी:\n1. **डिस्काउंट लॉक**: स्टाफ बिना अनुमति के **0%** से ज़्यादा छूट नहीं दे सकता।\n2. **गुप्त मार्जिन जांच**: मालिक **Silent Rate & Break-Even** में तुरंत शुद्ध मुनाफा देख सकते हैं।\n3. **लॉयल्टी**: पुराने ग्राहक 1 टैप में पॉइंट्स भुना सकते हैं।"
    },
    {
      id: "greeting",
      keys: ["hi", "hello", "hey", "namaste", "namaskar", "help", "support", "agent", "नमस्ते", "हैलो", "हाय", "मदद"],
      action: { type: "run_diag", labelEn: "Run Full System Health Check", labelHi: "पूरा सिस्टम हेल्थ चेक करें" },
      en: "Namaste! I'm the **ChitKriti Autonomous AI Support Agent**. I diagnose and fix issues directly—no waiting for a human.\nAsk me anything about **trials, logins, UPI/fake SMS protection, U-Loop tags, printers, WhatsApp GIF bills, APK updates, backups, or tax**—or tap **Run Full System Health Check** below.",
      hi: "नमस्ते! मैं **चित्कृति ऑटोनोमस AI सपोर्ट एजेंट** हूँ। मैं बिना किसी मानवीय इंतजार के आपकी समस्याएँ तुरंत हल करता हूँ।\nआप **ट्रायल, लॉगिन, UPI/फर्जी SMS, U-लूप टैग, प्रिंटर, GIF बिल, APK अपडेट, या बैकअप** के बारे में कुछ भी पूछ सकते हैं।"
    },
    {
      id: "thanks",
      keys: ["thank", "thanks", "thx", "awesome", "great", "good", "perfect", "ok", "okay", "done", "धन्यवाद", "शुक्रिया", "अच्छा", "बढ़िया", "ठीक"],
      en: "Glad that's sorted! I'm always here inside the **Help & AI Agent** tab whenever you need instant troubleshooting, diagnostics, or a guided demo.",
      hi: "खुशी हुई कि आपकी मदद हो गई! जब भी जरूरत हो, **Help & AI Agent** टैब में तुरंत सहायता के लिए मैं उपलब्ध हूँ।"
    }
  ];

  const CHIPS = {
    en: ["14-Day Free Trial?", "UPI Pending >20s?", "Connect Bluetooth Printer", "How U-Loop Tags work?", "Fix Slow/Stuck Sync", "How to Update APK?", "Data Privacy & Tax", "Staff Discount Lock"],
    hi: ["14 दिन फ्री ट्रायल?", "UPI 20s से ज़्यादा पेंडिंग?", "ब्लूटूथ प्रिंटर कैसे जोड़ें?", "U-लूप टैग कैसे प्रिंट करें?", "सिंक अटक रहा है?", "ऐप अपडेट कैसे करें?", "सुरक्षा और CA बैकअप", "स्टाफ डिस्काउंट लॉक"]
  };

  let lang = localStorage.getItem("ck_lang") || "en";
  let demoIdx = 0;

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code style='background:#e2e8f0;padding:1px 4px;border-radius:4px;font-size:11.5px;'>$1</code>")
      .replace(/\n/g, "<br>");
  }

  function findBestAnswer(q) {
    const low = String(q || "").toLowerCase().trim();
    if (!low) return null;
    let best = null;
    let bestScore = 0;
    for (const item of AGENT_KB) {
      let score = 0;
      for (const k of item.keys) {
        if (low.includes(k)) {
          score += k.length > 4 ? 3 : 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return bestScore > 0 ? best : null;
  }

  function getLiveDiagnostics() {
    const online = navigator.onLine;
    const swActive = Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
    const hasBills = typeof window.state !== "undefined" && Array.isArray(window.state.bills);
    const pendingUpi = hasBills
      ? window.state.bills.filter(b => String(b.status || "").toUpperCase().includes("PENDING")).length
      : 0;
    const loggedIn = Boolean(typeof window.currentUser !== "undefined" && window.currentUser);
    const cloudUser = (() => {
      try { return JSON.parse(localStorage.getItem("ck_cloud_user_v1") || "null"); } catch { return null; }
    })();
    const shopId = cloudUser?.shopId || localStorage.getItem("ck_active_shop_id") || "default";
    const isAndroid = Boolean(window.AndroidBridge);
    const geminiKeySet = Boolean(localStorage.getItem(GEMINI_KEY_STORAGE));

    return [
      {
        label: lang === "hi" ? "इंटरनेट / नेटवर्क" : "Network Status",
        value: online ? (lang === "hi" ? "ऑनलाइन" : "Online") : (lang === "hi" ? "ऑफलाइन मोड" : "Offline Mode"),
        ok: online,
        note: online ? (lang === "hi" ? "लाइव सिंक तैयार" : "Live sync ready") : (lang === "hi" ? "लोकल बिल सुरक्षित हैं" : "Offline bills stay safe locally")
      },
      {
        label: lang === "hi" ? "लॉगिन और शॉप" : "Session & Shop",
        value: cloudUser ? `Cloud (${shopId})` : loggedIn ? (lang === "hi" ? "ऑफलाइन कोड सत्र" : "Offline Code Session") : (lang === "hi" ? "साइन इन नहीं" : "Signed Out"),
        ok: Boolean(cloudUser || loggedIn),
        note: cloudUser?.email || (lang === "hi" ? "लाइव सिंक के लिए Cloud Login चुनें" : "Use Cloud Login for live sync")
      },
      {
        label: lang === "hi" ? "पेंडिंग UPI जांच" : "Pending UPI Bills",
        value: `${pendingUpi}`,
        ok: pendingUpi === 0,
        note: pendingUpi === 0 ? (lang === "hi" ? "सभी पेमेंट क्लियर" : "No stuck verifications") : (lang === "hi" ? "बैंक ऐप में UTR जांचें" : "Verify UTR in bank app")
      },
      {
        label: lang === "hi" ? "ऑफलाइन कैश / SW" : "Offline Cache",
        value: swActive ? (lang === "hi" ? `सक्रिय (v${CK_VER})` : `Active (v${CK_VER})`) : (lang === "hi" ? "स्टैंडर्ड" : "Standard"),
        ok: true,
        note: isAndroid ? (lang === "hi" ? "Android ब्रिज तैयार" : "Android bridge detected") : (lang === "hi" ? "ब्राउज़र मोड" : "Browser mode")
      },
      {
        label: lang === "hi" ? "प्रिंटर / बिलिंग" : "Print Engine",
        value: typeof window.print === "function" ? (lang === "hi" ? "तैयार" : "Ready") : (lang === "hi" ? "उपलब्ध नहीं" : "Unavailable"),
        ok: typeof window.print === "function",
        note: lang === "hi" ? "A4 B&W व 58/80mm थर्मल सपोर्ट" : "A4 B&W & 58/80mm thermal ready"
      },
      {
        label: lang === "hi" ? "AI मोड" : "AI Agent Mode",
        value: geminiKeySet ? "Autonomous + Gemini" : (lang === "hi" ? "ऑटोनोमस (₹0)" : "Autonomous (₹0)"),
        ok: true,
        note: lang === "hi" ? "बिना मानवीय इंतजार तुरंत हल" : "Instant zero-human resolution"
      }
    ];
  }

  async function runAction(action) {
    if (!action) return;
    if (action.type === "demo") {
      openDemo(0);
    } else if (action.type === "clear_cache") {
      try {
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
        if (navigator.serviceWorker) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.update().catch(() => {})));
        }
      } catch (_) {}
      location.reload();
    } else if (action.type === "check_update") {
      if (typeof window.checkV2Updates === "function") {
        window.checkV2Updates();
      } else {
        try {
          const r = await fetch("./version.json", { cache: "no-store" });
          const d = await r.json();
          const msg = lang === "hi"
            ? `उपलब्ध वर्जन: v${d.versionName || CK_VER}`
            : `Latest available version: v${d.versionName || CK_VER}`;
          if (typeof window.showCkToast === "function") window.showCkToast(msg);
          else alert(msg);
        } catch {
          alert(lang === "hi" ? `आप v${CK_VER} पर हैं। इंटरनेट जोड़कर दोबारा जांचें।` : `Running v${CK_VER}. Reconnect to internet to check updates.`);
        }
      }
    } else if (action.type === "jump_tab" && typeof window.showAdminTab === "function") {
      const btnMap = { audit: 0, ratecalc: 1, stock: 2, wholesalers: 3, banks: 4, crm: 5, staff: 6, help: 7 };
      const idx = btnMap[action.target];
      const tabs = document.querySelectorAll("#adminView .tab");
      window.showAdminTab(action.target, tabs[idx]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (action.type === "run_diag") {
      refreshAllDiagnostics();
    }
  }

  async function askOptionalGemini(query) {
    const key = (localStorage.getItem(GEMINI_KEY_STORAGE) || "").trim();
    if (!key) return null;
    try {
      const sys = lang === "hi"
        ? "You are the autonomous support AI for ChitKriti (चित्कृति) & Bhabhi Sarees retail billing app. Answer concisely in Hindi (Devanagari). Never ask users to wait for human support; give clear self-service steps."
        : "You are the autonomous support AI for ChitKriti (चित्कृति) & Bhabhi Sarees retail billing app. Features: 14-day free trial (TRIAL_14, ₹399/mo, ₹2,999/yr), secret Part Code, 49/95/99 charm MRP, 15/page A4 U-Loop staple tags, 15s UPI/UTR verify blocking fake SMS, 1080x1520 WhatsApp GIF bills, B&W printing, Section 44AD (6%/8%) tax, in-place APK updates. Answer concisely and resolve doubts autonomously without human escalation.";
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: `${sys}\n\nUser question: ${query}` }] }]
        })
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      return text ? text.trim() : null;
    } catch {
      return null;
    }
  }

  function injectStyles() {
    if (document.getElementById("ckHelpStyles")) return;
    const st = document.createElement("style");
    st.id = "ckHelpStyles";
    st.textContent = `
      .ck-help-fab {
        position: fixed; right: 18px; bottom: 18px; z-index: 9990;
        background: linear-gradient(135deg, #071434, #153275);
        color: #fde68a; border: 2px solid #d4af37; border-radius: 999px;
        padding: 11px 16px; font-weight: 800; font-size: 13px;
        display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
        box-shadow: 0 12px 30px rgba(4,11,30,0.45);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .ck-help-fab:hover { transform: translateY(-2px); }
      .ck-chat-panel {
        position: fixed; right: 18px; bottom: 72px; z-index: 9991;
        width: min(370px, calc(100vw - 24px)); height: min(510px, 74vh);
        background: #fffdf8; color: #0f172a; border-radius: 20px;
        border: 2px solid #d4af37; box-shadow: 0 22px 55px rgba(4,11,30,0.42);
        display: none; flex-direction: column; overflow: hidden;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif;
      }
      .ck-chat-panel.open { display: flex; }
      .ck-chat-head {
        background: linear-gradient(135deg, #040a1a, #0b1f4d);
        color: #fff; padding: 12px 14px; display: flex; align-items: center; justify-content: space-between;
        border-bottom: 1px solid #d4af37;
      }
      .ck-chat-body { flex: 1; padding: 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; background: #f8fafc; }
      .ck-msg { padding: 9px 12px; border-radius: 14px; font-size: 13px; line-height: 1.5; max-width: 90%; word-wrap: break-word; }
      .ck-msg-bot { background: #fff; border: 1px solid #e2e8f0; align-self: flex-start; border-bottom-left-radius: 4px; color: #0f172a; }
      .ck-msg-user { background: #0b1f4d; color: #fde68a; align-self: flex-end; border-bottom-right-radius: 4px; }
      .ck-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 10px; background: #fff; border-top: 1px solid #e2e8f0; }
      .ck-chip {
        background: #eff6ff; color: #0b1f4d; border: 1px solid #bfdbfe; border-radius: 999px;
        padding: 5px 10px; font-size: 11.5px; font-weight: 700; cursor: pointer;
      }
      .ck-chip:hover { background: #dbeafe; }
      .ck-chat-in { display: flex; gap: 6px; padding: 9px; background: #fff; border-top: 1px solid #e2e8f0; }
      .ck-chat-in input { flex: 1; border: 1px solid #cbd5e1; border-radius: 999px; padding: 8px 12px; font-size: 13px; outline: none; color: #0f172a; background: #fff; }
      .ck-chat-in button { background: linear-gradient(135deg, #fde68a, #d4af37); color: #040a1a; border: none; border-radius: 999px; padding: 8px 14px; font-weight: 800; cursor: pointer; }
      .ck-act-btn {
        display: inline-flex; align-items: center; gap: 5px; margin-top: 8px;
        background: linear-gradient(135deg, #071434, #153275); color: #fde68a;
        border: 1px solid #d4af37; border-radius: 999px; padding: 5px 11px;
        font-size: 11.5px; font-weight: 700; cursor: pointer;
      }
      .ck-agent-wrap {
        display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(260px, 0.95fr); gap: 14px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif;
      }
      @media (max-width: 860px) { .ck-agent-wrap { grid-template-columns: 1fr; } }
      .ck-agent-card {
        background: #fffdf8; border: 1px solid #e5e7eb; border-radius: 16px; overflow: hidden;
        box-shadow: 0 8px 24px rgba(4,11,30,0.08); display: flex; flex-direction: column;
      }
      .ck-agent-hero {
        background: linear-gradient(135deg, #040a1a, #0b1f4d);
        color: #fff; padding: 14px 16px; border-bottom: 2px solid #d4af37;
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .ck-diag-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; padding: 12px; }
      .ck-diag-item {
        background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px;
      }
      .ck-diag-item.ok { border-left: 4px solid #10b981; }
      .ck-diag-item.warn { border-left: 4px solid #f59e0b; background: #fffbeb; }
      .ck-demo-ov {
        position: fixed; inset: 0; z-index: 9998; background: rgba(4,10,26,0.82); backdrop-filter: blur(6px);
        display: none; align-items: center; justify-content: center; padding: 16px;
      }
      .ck-demo-ov.open { display: flex; }
      .ck-demo-box {
        width: min(500px, 100%); background: linear-gradient(155deg, #061230, #0d2356);
        color: #fff; border: 2px solid #d4af37; border-radius: 24px; padding: 24px;
        box-shadow: 0 28px 70px rgba(0,0,0,0.55); text-align: center;
      }
    `;
    document.head.appendChild(st);
  }

  function createChatController(bodyEl, chipsEl, inputEl, sendBtn) {
    function appendMsg(text, who, action) {
      const div = document.createElement("div");
      div.className = "ck-msg " + (who === "user" ? "ck-msg-user" : "ck-msg-bot");
      div.innerHTML = esc(text);
      if (action && who === "bot") {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ck-act-btn";
        b.textContent = "⚡ " + (lang === "hi" ? action.labelHi : action.labelEn);
        b.onclick = () => runAction(action);
        div.appendChild(document.createElement("br"));
        div.appendChild(b);
      }
      bodyEl.appendChild(div);
      bodyEl.scrollTop = bodyEl.scrollHeight;
      return div;
    }

    function renderChips() {
      chipsEl.innerHTML = "";
      CHIPS[lang].forEach(c => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ck-chip";
        b.textContent = c;
        b.onclick = () => handleQuery(c);
        chipsEl.appendChild(b);
      });
    }

    function greet() {
      bodyEl.innerHTML = "";
      appendMsg(
        lang === "hi"
          ? "नमस्ते! मैं **चित्कृति ऑटोनोमस AI एजेंट** हूँ। बिना किसी मानवीय इंतजार के आपकी समस्याएँ तुरंत हल करता हूँ—नीचे सवाल पूछें या टैप करें!"
          : "Hello! I'm the **ChitKriti Autonomous AI Agent**. I resolve doubts and run self-fixes instantly with zero human wait—type a question or tap a quick topic below.",
        "bot",
        { type: "run_diag", labelEn: "Run Live Health Check", labelHi: "हेल्थ चेक चलाएं" }
      );
      renderChips();
    }

    async function handleQuery(q) {
      const text = String(q || "").trim();
      if (!text) return;
      appendMsg(text, "user");
      inputEl.value = "";

      // Superadmin direct Multi-AI routing (Claude / Gemini / OpenAI / Groq / OpenRouter / Custom)
      if (isSuperAdminActive()) {
        const saCfg = loadSaAiCfg();
        if ((saCfg.keys[saCfg.provider] || "").trim()) {
          const waitEl = appendMsg(`⚡ ${AI_PROVIDERS[saCfg.provider]?.name || saCfg.provider}…`, "bot");
          const out = await callSuperAdminAI(text, saCfg);
          if (out.ok) {
            waitEl.innerHTML = `<div style="font-size:10.5px;font-weight:800;color:#153275;margin-bottom:4px;">🛡️ ${esc(out.label)}</div>` + esc(out.text);
            return;
          }
          waitEl.innerHTML = `<span style="color:#92400e;">⚠️ ${esc(out.error)} — switching to built-in autonomous agent:</span>`;
        }
      }

      const hit = findBestAnswer(text);
      if (hit) {
        appendMsg(hit[lang], "bot", hit.action || null);
        return;
      }

      // Try optional owner Gemini key if configured
      const hasKey = Boolean((localStorage.getItem(GEMINI_KEY_STORAGE) || "").trim());
      if (hasKey) {
        const waitEl = appendMsg(lang === "hi" ? "सोच रहा हूँ..." : "Thinking...", "bot");
        const aiText = await askOptionalGemini(text);
        if (aiText) {
          waitEl.innerHTML = esc(aiText);
          return;
        }
        waitEl.remove();
      }

      // Fully autonomous guided disambiguation (no human handoff)
      appendMsg(
        lang === "hi"
          ? "मैं इसे तुरंत हल करने में मदद करता हूँ! कृपया बताएं आपका सवाल किस विषय से जुड़ा है: **लॉगिन**, **UPI / फर्जी SMS**, **U-लूप टैग**, **प्रिंटर**, **WhatsApp GIF बिल**, **ऐप अपडेट**, या **डेटा बैकअप**?"
          : "I can solve this right now—let me pinpoint it! Which area is your issue in: **Login**, **UPI / Pending SMS**, **U-Loop Tags**, **Printer**, **WhatsApp GIF Bill**, **App Update**, or **Backup / Tax**? Tap any quick chip below or describe the symptom.",
        "bot",
        { type: "run_diag", labelEn: "Run Live Health Check", labelHi: "हेल्थ चेक चलाएं" }
      );
    }

    sendBtn.onclick = () => handleQuery(inputEl.value);
    inputEl.addEventListener("keydown", e => { if (e.key === "Enter") handleQuery(inputEl.value); });

    greet();
    return { greet, handleQuery, renderChips };
  }

  let widgetCtrl = null;
  let embeddedCtrl = null;
  let embeddedDiagEl = null;

  function renderDiagInto(el) {
    if (!el) return;
    const items = getLiveDiagnostics();
    el.innerHTML = items.map(it => `
      <div class="ck-diag-item ${it.ok ? "ok" : "warn"}">
        <div style="font-size:11px;color:#64748b;font-weight:700;">${esc(it.label)}</div>
        <div style="font-size:13.5px;font-weight:800;color:#0f172a;margin:2px 0;">${it.ok ? "✅" : "⚠️"} ${esc(it.value)}</div>
        <div style="font-size:11px;color:#475569;">${esc(it.note)}</div>
      </div>
    `).join("");
  }

  function refreshAllDiagnostics() {
    if (embeddedDiagEl) renderDiagInto(embeddedDiagEl);
  }

  function buildFloatingWidget() {
    injectStyles();
    if (document.getElementById("ckHelpFab")) return;

    const fab = document.createElement("button");
    fab.type = "button";
    fab.id = "ckHelpFab";
    fab.className = "ck-help-fab";
    fab.innerHTML = `<span>🤖</span><span id="ckFabLbl">${lang === "hi" ? "AI मदद और डेमो" : "AI Help & Demo"}</span>`;
    fab.onclick = () => toggleChat();
    document.body.appendChild(fab);

    const panel = document.createElement("div");
    panel.id = "ckChatPanel";
    panel.className = "ck-chat-panel";
    panel.innerHTML = `
      <div class="ck-chat-head">
        <div>
          <div style="font-weight:800;font-size:13.5px;color:#fde68a;">🤖 ${lang === "hi" ? "चित्कृति ऑटोनोमस AI" : "ChitKriti Autonomous AI"}</div>
          <div style="font-size:10.5px;color:#cbd5e1;">${lang === "hi" ? "तुरंत समाधान • बिना इंतज़ार" : "Instant self-service • Zero wait"}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button type="button" id="ckBotLangBtn" style="background:rgba(255,255,255,0.12);color:#fde68a;border:1px solid rgba(212,175,55,0.45);border-radius:999px;padding:3px 8px;font-size:11px;cursor:pointer;font-weight:700;">${lang === "hi" ? "EN" : "हिं"}</button>
          <button type="button" id="ckBotTourBtn" style="background:rgba(212,175,55,0.22);color:#fde68a;border:1px solid #d4af37;border-radius:999px;padding:3px 8px;font-size:11px;cursor:pointer;font-weight:700;">▶ Demo</button>
          <button type="button" id="ckBotCloseBtn" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer;">×</button>
        </div>
      </div>
      <div class="ck-chat-body" id="ckChatBody"></div>
      <div class="ck-chips" id="ckChatChips"></div>
      <div class="ck-chat-in">
        <input id="ckChatInput" type="text" placeholder="${lang === "hi" ? "अपनी समस्या या सवाल लिखें..." : "Ask anything to resolve instantly..."}" />
        <button type="button" id="ckChatSend">${lang === "hi" ? "भेजें" : "Ask"}</button>
      </div>
    `;
    document.body.appendChild(panel);

    widgetCtrl = createChatController(
      document.getElementById("ckChatBody"),
      document.getElementById("ckChatChips"),
      document.getElementById("ckChatInput"),
      document.getElementById("ckChatSend")
    );

    document.getElementById("ckBotCloseBtn").onclick = () => panel.classList.remove("open");
    document.getElementById("ckBotTourBtn").onclick = () => { panel.classList.remove("open"); openDemo(0); };
    document.getElementById("ckBotLangBtn").onclick = () => toggleLang();
  }

  function renderEmbeddedAgent(containerEl) {
    if (!containerEl) return;
    injectStyles();
    containerEl.innerHTML = `
      <div class="ck-agent-wrap">
        <div class="ck-agent-card" style="min-height:520px;">
          <div class="ck-agent-hero">
            <div>
              <div style="font-size:16px;font-weight:900;color:#fde68a;">🤖 ${lang === "hi" ? "ऑटोनोमस AI सहायता एजेंट" : "Autonomous AI Help Agent"}</div>
              <div style="font-size:11.5px;color:#cbd5e1;">${lang === "hi" ? "हर सवाल का तुरंत समाधान और ऑटो-डायग्नोस्टिक्स • ₹0 लागत • बिना मानवीय इंतज़ार" : "Resolves shop issues & doubts instantly with self-diagnostics • ₹0 cost • Zero human wait"}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" id="ckEmbLangBtn" style="background:rgba(255,255,255,0.12);color:#fde68a;border:1px solid #d4af37;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;">${lang === "hi" ? "Switch to English" : "हिन्दी में बदलें"}</button>
              <button type="button" id="ckEmbDemoBtn" style="background:linear-gradient(135deg,#fde68a,#d4af37);color:#040a1a;border:none;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:800;cursor:pointer;">▶ ${lang === "hi" ? "6-स्टेप डेमो" : "6-Step Demo"}</button>
            </div>
          </div>
          <div class="ck-chat-body" id="ckEmbBody" style="max-height:360px;"></div>
          <div class="ck-chips" id="ckEmbChips"></div>
          <div class="ck-chat-in">
            <input id="ckEmbInput" type="text" placeholder="${lang === "hi" ? "समस्या लिखें (जैसे: UPI पेंडिंग, प्रिंटर, लॉगिन, टैग)..." : "Describe any issue (e.g. UPI pending, printer, login, tags)..."}" />
            <button type="button" id="ckEmbSend">${lang === "hi" ? "हल करें" : "Resolve"}</button>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;">
          <div class="ck-agent-card">
            <div class="ck-agent-hero" style="padding:11px 14px;">
              <div style="font-size:13.5px;font-weight:800;color:#fde68a;">🩺 ${lang === "hi" ? "लाइव सिस्टम हेल्थ चेक" : "Live System Health Check"}</div>
              <button type="button" id="ckEmbDiagRefresh" style="background:rgba(255,255,255,0.14);color:#fff;border:1px solid rgba(255,255,255,0.28);border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;">↻ ${lang === "hi" ? "दोबारा जांचें" : "Re-scan"}</button>
            </div>
            <div class="ck-diag-grid" id="ckEmbDiagGrid"></div>
          </div>

          <div class="ck-agent-card" style="padding:13px 14px;">
            <div style="font-size:13px;font-weight:800;color:#0b1f4d;margin-bottom:8px;">⚡ ${lang === "hi" ? "1-टैप ऑटो-फिक्स टूल्स" : "1-Tap Auto-Fix Tools"}</div>
            <div style="display:flex;flex-wrap:wrap;gap:7px;">
              <button type="button" class="ck-act-btn" id="ckFixCache" style="margin-top:0;">🧹 ${lang === "hi" ? "कैश साफ कर रीलोड" : "Clear Cache & Reload"}</button>
              <button type="button" class="ck-act-btn" id="ckFixUpdate" style="margin-top:0;">⬆️ ${lang === "hi" ? "अपडेट जांचें" : "Check Updates"}</button>
              <button type="button" class="ck-act-btn" id="ckFixDemo" style="margin-top:0;">▶ ${lang === "hi" ? "ऑनबोर्डिंग टूर" : "Onboarding Tour"}</button>
            </div>
          </div>

          ${isSuperAdminActive() ? `
          <div class="ck-agent-card" id="ckSaAiPanel" style="border:2px solid #d4af37;background:linear-gradient(180deg,#fffdf8,#f8fafc);">
            <div class="ck-agent-hero" style="padding:10px 14px;">
              <div>
                <div style="font-size:13px;font-weight:900;color:#fde68a;">🛡️ Superadmin Multi-AI Bridge</div>
                <div style="font-size:10.5px;color:#cbd5e1;">Claude • Gemini • ChatGPT • Groq • OpenRouter</div>
              </div>
              <span id="ckSaAiBadge" style="font-size:10px;font-weight:800;padding:3px 8px;border-radius:999px;background:rgba(212,175,55,0.2);color:#fde68a;border:1px solid #d4af37;">READY</span>
            </div>
            <div style="padding:12px;display:flex;flex-direction:column;gap:8px;font-size:12px;">
              <div style="display:flex;gap:6px;align-items:center;">
                <label style="font-weight:700;color:#0b1f4d;min-width:62px;">Provider</label>
                <select id="ckSaProv" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;background:#fff;">
                  <option value="gemini">Google Gemini</option>
                  <option value="claude">Anthropic Claude</option>
                  <option value="openai">OpenAI (ChatGPT)</option>
                  <option value="groq">Groq (Llama Fast)</option>
                  <option value="openrouter">OpenRouter (All Models)</option>
                  <option value="custom">Custom OpenAI-Compatible</option>
                </select>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                <label style="font-weight:700;color:#0b1f4d;min-width:62px;">Model</label>
                <input id="ckSaModel" type="text" placeholder="Model ID" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
              </div>
              <div id="ckSaCustomUrlRow" style="display:none;gap:6px;align-items:center;">
                <label style="font-weight:700;color:#0b1f4d;min-width:62px;">URL</label>
                <input id="ckSaCustomUrl" type="url" placeholder="https://api.deepseek.com/v1/chat/completions" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                <label style="font-weight:700;color:#0b1f4d;min-width:62px;">API Key</label>
                <input id="ckSaKey" type="password" placeholder="Stored only in this browser" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
              </div>
              <div id="ckSaHint" style="font-size:10.5px;color:#64748b;"></div>
              <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;color:#0f172a;cursor:pointer;">
                <input id="ckSaAttachCtx" type="checkbox" checked />
                <span>Auto-attach redacted shop diagnostics (no passwords/UPI IDs)</span>
              </label>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <button type="button" id="ckSaSaveBtn" class="ck-act-btn" style="margin-top:0;">💾 Save</button>
                <button type="button" id="ckSaTestBtn" class="ck-act-btn" style="margin-top:0;">🧪 Test AI</button>
                <button type="button" id="ckSaClearBtn" style="background:#fee2e2;color:#991b1b;border:1px solid #fecaca;border-radius:999px;padding:5px 10px;font-size:11.5px;font-weight:700;cursor:pointer;">Clear Key</button>
              </div>
              <div id="ckSaStatus" style="font-size:11px;color:#334155;min-height:14px;"></div>
              <div style="border-top:1px dashed #cbd5e1;padding-top:8px;">
                <div style="font-size:11px;font-weight:700;color:#0b1f4d;margin-bottom:5px;">1-Tap Copy Diagnostics &amp; Open Web AI</div>
                <div style="display:flex;flex-wrap:wrap;gap:5px;">
                  <button type="button" class="ck-chip" id="ckCopyClaude">Claude.ai ↗</button>
                  <button type="button" class="ck-chip" id="ckCopyGemini">Gemini ↗</button>
                  <button type="button" class="ck-chip" id="ckCopyChatGPT">ChatGPT ↗</button>
                  <button type="button" class="ck-chip" id="ckCopyOnly">Copy Snapshot</button>
                </div>
              </div>
            </div>
          </div>
          ` : ""}
          <details class="ck-agent-card" style="padding:11px 14px;">
            <summary style="font-size:12.5px;font-weight:800;color:#0b1f4d;cursor:pointer;">✨ ${lang === "hi" ? "वैकल्पिक: फ्री Gemini AI की जोड़ें" : "Optional: Add Free Gemini AI Key"}</summary>
            <div style="font-size:11.5px;color:#475569;margin:8px 0;line-height:1.45;">
              ${lang === "hi"
                ? "डिफ़ॉल्ट ऑटोनोमस AI बिना किसी API की के 100% मुफ्त काम करता है। अधिक खुले सवालों के लिए आप सिर्फ अपने ब्राउज़र में सुरक्षित रूप से अपनी फ्री Google AI Studio Key जोड़ सकते हैं।"
                : "The built-in autonomous AI works 100% free with zero API keys. Optionally paste your own free Google AI Studio key (stored locally in this browser only) for open-ended generative replies."}
            </div>
            <div style="display:flex;gap:6px;">
              <input id="ckGeminiKeyIn" type="password" value="${localStorage.getItem(GEMINI_KEY_STORAGE) ? "••••••••••••" : ""}" placeholder="AIza..." style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:6px 9px;font-size:12px;" />
              <button type="button" id="ckGeminiKeySave" style="background:#0b1f4d;color:#fde68a;border:none;border-radius:8px;padding:6px 11px;font-size:12px;font-weight:700;cursor:pointer;">${lang === "hi" ? "सेव" : "Save"}</button>
              <button type="button" id="ckGeminiKeyClear" style="background:#fee2e2;color:#991b1b;border:none;border-radius:8px;padding:6px 9px;font-size:12px;font-weight:700;cursor:pointer;">×</button>
            </div>
          </details>
        </div>
      </div>
    `;

    embeddedDiagEl = document.getElementById("ckEmbDiagGrid");
    renderDiagInto(embeddedDiagEl);

    embeddedCtrl = createChatController(
      document.getElementById("ckEmbBody"),
      document.getElementById("ckEmbChips"),
      document.getElementById("ckEmbInput"),
      document.getElementById("ckEmbSend")
    );

    document.getElementById("ckEmbLangBtn").onclick = () => toggleLang();
    document.getElementById("ckEmbDemoBtn").onclick = () => openDemo(0);
    document.getElementById("ckEmbDiagRefresh").onclick = () => renderDiagInto(embeddedDiagEl);
    document.getElementById("ckFixCache").onclick = () => runAction({ type: "clear_cache" });
    document.getElementById("ckFixUpdate").onclick = () => runAction({ type: "check_update" });
    document.getElementById("ckFixDemo").onclick = () => openDemo(0);
    document.getElementById("ckGeminiKeySave").onclick = () => {
      const val = document.getElementById("ckGeminiKeyIn").value.trim();
      if (val && !val.startsWith("••")) {
        localStorage.setItem(GEMINI_KEY_STORAGE, val);
        renderDiagInto(embeddedDiagEl);
      }
    };
    document.getElementById("ckGeminiKeyClear").onclick = () => {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
      document.getElementById("ckGeminiKeyIn").value = "";
      renderDiagInto(embeddedDiagEl);
    };

    if (isSuperAdminActive() && document.getElementById("ckSaAiPanel")) {
      const provEl = document.getElementById("ckSaProv");
      const modelEl = document.getElementById("ckSaModel");
      const urlRow = document.getElementById("ckSaCustomUrlRow");
      const urlEl = document.getElementById("ckSaCustomUrl");
      const keyEl = document.getElementById("ckSaKey");
      const hintEl = document.getElementById("ckSaHint");
      const ctxEl = document.getElementById("ckSaAttachCtx");
      const statusEl = document.getElementById("ckSaStatus");
      const badgeEl = document.getElementById("ckSaAiBadge");

      const syncUiFromCfg = () => {
        const cfg = loadSaAiCfg();
        const p = cfg.provider;
        provEl.value = p;
        modelEl.value = cfg.models[p] || AI_PROVIDERS[p].defaultModel;
        urlEl.value = cfg.customUrl || "";
        urlRow.style.display = p === "custom" ? "flex" : "none";
        keyEl.value = cfg.keys[p] ? "••••••••••••" : "";
        hintEl.textContent = AI_PROVIDERS[p].hint + " • Stored only in localStorage (never in GitHub/Firestore).";
        ctxEl.checked = cfg.attachContext !== false;
        badgeEl.textContent = cfg.keys[p] ? "KEY SET" : "NO KEY";
      };

      provEl.onchange = () => {
        const cfg = loadSaAiCfg();
        cfg.provider = provEl.value;
        saveSaAiCfg(cfg);
        syncUiFromCfg();
        statusEl.textContent = "";
      };

      document.getElementById("ckSaSaveBtn").onclick = () => {
        const cfg = loadSaAiCfg();
        const p = provEl.value;
        cfg.provider = p;
        cfg.models[p] = modelEl.value.trim() || AI_PROVIDERS[p].defaultModel;
        cfg.customUrl = urlEl.value.trim();
        cfg.attachContext = ctxEl.checked;
        const k = keyEl.value.trim();
        if (k && !k.startsWith("••")) cfg.keys[p] = k;
        saveSaAiCfg(cfg);
        syncUiFromCfg();
        statusEl.style.color = "#059669";
        statusEl.textContent = "Saved " + AI_PROVIDERS[p].name + " locally.";
      };

      document.getElementById("ckSaClearBtn").onclick = () => {
        const cfg = loadSaAiCfg();
        delete cfg.keys[provEl.value];
        saveSaAiCfg(cfg);
        syncUiFromCfg();
        statusEl.style.color = "#475569";
        statusEl.textContent = "Key cleared from this browser.";
      };

      document.getElementById("ckSaTestBtn").onclick = async () => {
        statusEl.style.color = "#153275";
        statusEl.textContent = "Testing connection…";
        const out = await callSuperAdminAI("Reply with exactly: OK — ChitKriti Superadmin AI Connected.");
        if (out.ok) {
          statusEl.style.color = "#059669";
          statusEl.textContent = "✅ " + out.label + ": " + out.text.slice(0, 80);
        } else {
          statusEl.style.color = "#b91c1c";
          statusEl.textContent = "⚠️ " + out.error;
        }
      };

      const copyDiagAndOpen = (url) => {
        const txt = "Help me resolve an issue in this ChitKriti shop workspace:\n\n" + getRedactedShopSnapshot() + "\n\nIssue: ";
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).catch(() => {});
        }
        statusEl.style.color = "#059669";
        statusEl.textContent = "Copied redacted shop diagnostics!" + (url ? " Opening AI…" : "");
        if (url) window.open(url, "_blank", "noopener,noreferrer");
      };

      document.getElementById("ckCopyClaude").onclick = () => copyDiagAndOpen(AI_PROVIDERS.claude.webUrl);
      document.getElementById("ckCopyGemini").onclick = () => copyDiagAndOpen(AI_PROVIDERS.gemini.webUrl);
      document.getElementById("ckCopyChatGPT").onclick = () => copyDiagAndOpen(AI_PROVIDERS.openai.webUrl);
      document.getElementById("ckCopyOnly").onclick = () => copyDiagAndOpen("");

      syncUiFromCfg();
    }
  }

  function buildDemoModal() {
    if (document.getElementById("ckDemoOv")) return;
    const ov = document.createElement("div");
    ov.id = "ckDemoOv";
    ov.className = "ck-demo-ov";
    ov.innerHTML = `
      <div class="ck-demo-box">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <span id="ckDemoBadge" style="font-size:11px;letter-spacing:1.2px;color:#fde68a;font-weight:800;border:1px solid rgba(212,175,55,0.45);border-radius:999px;padding:4px 10px;"></span>
          <button type="button" onclick="window.ChitKritiHelp.closeDemo()" style="background:none;border:none;color:#cbd5e1;font-size:22px;cursor:pointer;">×</button>
        </div>
        <div id="ckDemoIcon" style="font-size:52px;margin:8px 0;"></div>
        <h3 id="ckDemoTitle" style="font-size:21px;margin:6px 0 10px;color:#fff;font-family:Georgia,serif;"></h3>
        <p id="ckDemoDesc" style="font-size:14px;line-height:1.6;color:#e2e8f0;margin:0 0 18px;"></p>
        <div id="ckDemoDots" style="display:flex;justify-content:center;gap:6px;margin-bottom:16px;"></div>
        <div style="display:flex;justify-content:space-between;gap:10px;">
          <button type="button" id="ckDemoPrev" style="flex:1;background:rgba(255,255,255,0.1);color:#fff;border:1px solid rgba(255,255,255,0.25);border-radius:999px;padding:10px;font-weight:700;cursor:pointer;"></button>
          <button type="button" id="ckDemoNext" style="flex:1.4;background:linear-gradient(135deg,#fde68a,#d4af37);color:#040a1a;border:none;border-radius:999px;padding:10px;font-weight:800;cursor:pointer;"></button>
        </div>
      </div>
    `;
    ov.addEventListener("click", e => { if (e.target === ov) closeDemo(); });
    document.body.appendChild(ov);
    document.getElementById("ckDemoPrev").onclick = () => { demoIdx = Math.max(0, demoIdx - 1); renderDemo(); };
    document.getElementById("ckDemoNext").onclick = () => {
      if (demoIdx >= DEMO_STEPS[lang].length - 1) { closeDemo(); return; }
      demoIdx++;
      renderDemo();
    };
  }

  function renderDemo() {
    const steps = DEMO_STEPS[lang];
    const s = steps[demoIdx] || steps[0];
    document.getElementById("ckDemoBadge").textContent = s.badge;
    document.getElementById("ckDemoIcon").textContent = s.icon;
    document.getElementById("ckDemoTitle").textContent = s.title;
    document.getElementById("ckDemoDesc").textContent = s.desc;
    document.getElementById("ckDemoDots").innerHTML = steps.map((_, i) =>
      `<span style="width:${i === demoIdx ? 22 : 8}px;height:8px;border-radius:999px;background:${i === demoIdx ? "#d4af37" : "rgba(255,255,255,0.28)"};transition:0.2s;"></span>`
    ).join("");
    document.getElementById("ckDemoPrev").textContent = lang === "hi" ? "← पिछला" : "← Back";
    document.getElementById("ckDemoNext").textContent = demoIdx >= steps.length - 1
      ? (lang === "hi" ? "पूरा हुआ ✓" : "Done ✓")
      : (lang === "hi" ? "अगला →" : "Next →");
  }

  function openDemo(startIdx) {
    injectStyles();
    buildDemoModal();
    demoIdx = typeof startIdx === "number" ? startIdx : 0;
    renderDemo();
    document.getElementById("ckDemoOv").classList.add("open");
  }

  function closeDemo() {
    const ov = document.getElementById("ckDemoOv");
    if (ov) ov.classList.remove("open");
  }

  function toggleChat() {
    injectStyles();
    buildFloatingWidget();
    document.getElementById("ckChatPanel").classList.toggle("open");
  }

  function toggleLang() {
    lang = lang === "en" ? "hi" : "en";
    localStorage.setItem("ck_lang", lang);
    const lbl = document.getElementById("ckFabLbl");
    if (lbl) lbl.textContent = lang === "hi" ? "AI मदद और डेमो" : "AI Help & Demo";
    const lb = document.getElementById("ckBotLangBtn");
    if (lb) lb.textContent = lang === "hi" ? "EN" : "हिं";
    if (widgetCtrl) widgetCtrl.greet();
    const embHost = document.getElementById("ckEmbeddedHelpRoot");
    if (embHost) renderEmbeddedAgent(embHost);
  }

  window.ChitKritiHelp = {
    openDemo,
    closeDemo,
    toggleChat,
    renderEmbeddedAgent,
    refreshDiagnostics: refreshAllDiagnostics
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { buildFloatingWidget(); buildDemoModal(); });
  } else {
    buildFloatingWidget();
    buildDemoModal();
  }
})();
