/* ChitKriti (चित्कृति) - Multi-Shop-Type Customization & Auto-Synced India Tax Regime Advisor */
(function () {
  if (window.ChitKritiExtras) return;

  const SHOP_TYPE_STORE = "ck_shop_type_v1";
  const TAX_RULES_STORE = "ck_tax_rules_india_v1";

  const SHOP_PRESETS = {
    saree: {
      id: "saree", icon: "🥻", name: "Saree & Ethnic Wear",
      fields: ["Secret Part Code", "Fabric / Work", "Blouse Piece", "Charm MRP (49/95/99)"],
      tagFormat: "U-Loop Staple Tag (15/page A4 B&W, 12mm band)",
      defaultGst: 5, billNote: "Thank you for shopping! Dry clean recommended for silk & zari."
    },
    apparel: {
      id: "apparel", icon: "👗", name: "Boutique & Readymade",
      fields: ["Style Code", "Size (S–XXL)", "Color / Fit", "Exchange Window"],
      tagFormat: "Hang Tag / Barcoded Price Label",
      defaultGst: 5, billNote: "7-day size exchange with intact price tag."
    },
    grocery: {
      id: "grocery", icon: "🛒", name: "Grocery & Kirana",
      fields: ["SKU / Barcode", "Unit (kg / g / L / pcs)", "Expiry Date", "Batch / MRP"],
      tagFormat: "Shelf Strip + Thermal 58mm Receipt",
      defaultGst: 5, billNote: "Check expiry & seal at counter. Keep cool & dry."
    },
    jewellery: {
      id: "jewellery", icon: "💎", name: "Jewellery Showroom",
      fields: ["HUID / Hallmark", "Net Weight (g)", "Purity (22K/18K/925)", "Making Charge"],
      tagFormat: "Micro Butterfly Loop Tag",
      defaultGst: 3, billNote: "Hallmarked purity verified. Lifetime buyback as per policy."
    },
    electronics: {
      id: "electronics", icon: "📱", name: "Electronics & Mobile",
      fields: ["Model / Brand", "IMEI / Serial No.", "Warranty Months", "HSN / GST Invoice"],
      tagFormat: "Box Serial Sticker + A4 GST Bill",
      defaultGst: 18, billNote: "Keep original box & invoice for brand warranty claims."
    },
    general: {
      id: "general", icon: "🏪", name: "Cosmetics & General Retail",
      fields: ["Item Code", "Brand / Variant", "Batch / Expiry", "Selling Price"],
      tagFormat: "Compact Sticker / Thermal Roll",
      defaultGst: 12, billNote: "Thank you for your business! Visit again soon."
    }
  };

  // Versioned India Income Tax rules (FY 2026-27 placeholder baseline — live-updatable via Superadmin Lane A / Firestore)
  const DEFAULT_TAX_RULES = {
    fy: "FY 2026-27",
    updatedAt: "2026-12-18",
    sec44adDigitalPct: 6,
    sec44adCashPct: 8,
    sec44adLimitCr: 3,
    newRegimeStdSlabs: [
      { upto: 400000, rate: 0 },
      { upto: 800000, rate: 0.05 },
      { upto: 1200000, rate: 0.10 },
      { upto: 1600000, rate: 0.15 },
      { upto: 2000000, rate: 0.20 },
      { upto: 2400000, rate: 0.25 },
      { upto: Infinity, rate: 0.30 }
    ],
    newRebateLimit: 1200000, // 87A rebate threshold
    oldRegimeSlabs: [
      { upto: 250000, rate: 0 },
      { upto: 500000, rate: 0.05 },
      { upto: 1000000, rate: 0.20 },
      { upto: Infinity, rate: 0.30 }
    ],
    oldRebateLimit: 500000,
    cessPct: 4
  };

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function getShopType() {
    const qp = new URLSearchParams(location.search).get("shopType");
    if (qp && SHOP_PRESETS[qp]) {
      localStorage.setItem(SHOP_TYPE_STORE, qp);
      return qp;
    }
    const saved = localStorage.getItem(SHOP_TYPE_STORE);
    return (saved && SHOP_PRESETS[saved]) ? saved : "saree";
  }

  function setShopType(id) {
    if (!SHOP_PRESETS[id]) return;
    localStorage.setItem(SHOP_TYPE_STORE, id);
    if (typeof window.showCkToast === "function") {
      window.showCkToast(`Shop type set to ${SHOP_PRESETS[id].name} (${SHOP_PRESETS[id].defaultGst}% default GST)`);
    }
  }

  function loadTaxRules() {
    try {
      const saved = JSON.parse(localStorage.getItem(TAX_RULES_STORE) || "null");
      if (saved && Array.isArray(saved.newRegimeStdSlabs) && Array.isArray(saved.oldRegimeSlabs)) return saved;
    } catch (_) {}
    return DEFAULT_TAX_RULES;
  }

  async function syncTaxRulesFromCloud() {
    try {
      if (typeof window.fbDb !== "undefined" && window.fbDb) {
        const doc = await window.fbDb.collection("saas_config").doc("tax_rules_india").get();
        if (doc.exists) {
          const data = doc.data();
          if (data && data.fy && Array.isArray(data.newRegimeStdSlabs)) {
            localStorage.setItem(TAX_RULES_STORE, JSON.stringify(data));
            return { synced: true, fy: data.fy };
          }
        }
      }
    } catch (_) {}
    return { synced: false, fy: loadTaxRules().fy };
  }

  function slabTax(income, slabs) {
    let tax = 0, prev = 0;
    for (const s of slabs) {
      if (income > prev) {
        tax += (Math.min(income, s.upto) - prev) * s.rate;
        prev = s.upto;
      } else break;
    }
    return Math.round(tax);
  }

  function computeRegimes(turnover, digitalPct, deductionsOld, rules) {
    const dig = turnover * (Math.max(0, Math.min(100, digitalPct)) / 100);
    const cash = Math.max(0, turnover - dig);
    const profit44ad = Math.round(dig * (rules.sec44adDigitalPct / 100) + cash * (rules.sec44adCashPct / 100));

    // New Regime
    let newBase = slabTax(profit44ad, rules.newRegimeStdSlabs);
    if (profit44ad <= rules.newRebateLimit) newBase = 0;
    const newTotal = Math.round(newBase * (1 + rules.cessPct / 100));

    // Old Regime
    const oldTaxable = Math.max(0, profit44ad - Math.max(0, deductionsOld));
    let oldBase = slabTax(oldTaxable, rules.oldRegimeSlabs);
    if (oldTaxable <= rules.oldRebateLimit) oldBase = 0;
    const oldTotal = Math.round(oldBase * (1 + rules.cessPct / 100));

    // What-if: 100% digital (6%)
    const allDigProfit = Math.round(turnover * (rules.sec44adDigitalPct / 100));
    let allDigNew = slabTax(allDigProfit, rules.newRegimeStdSlabs);
    if (allDigProfit <= rules.newRebateLimit) allDigNew = 0;
    allDigNew = Math.round(allDigNew * (1 + rules.cessPct / 100));

    const winner = newTotal <= oldTotal ? "New Regime" : "Old Regime";
    const diff = Math.abs(newTotal - oldTotal);

    return { dig, cash, profit44ad, oldTaxable, newTotal, oldTotal, winner, diff, allDigProfit, allDigNew };
  }

  function renderInto(hostEl) {
    if (!hostEl) return;
    const rules = loadTaxRules();
    const activeType = getShopType();
    const preset = SHOP_PRESETS[activeType];

    hostEl.innerHTML = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Devanagari',sans-serif;color:#0f172a;">
        <!-- SHOP TYPE CUSTOMIZER -->
        <div class="ckp-card" style="background:#fffdf8;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;margin-bottom:14px;box-shadow:0 8px 24px rgba(4,10,26,0.06);">
          <div style="background:linear-gradient(135deg,#040a1a,#0b1f4d);color:#fff;padding:12px 16px;border-bottom:2px solid #d4af37;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-size:15px;font-weight:900;color:#fde68a;">🏪 Multi-Shop-Type Customizer</div>
              <div style="font-size:11px;color:#cbd5e1;">ChitKriti adapts fields, tags, default GST &amp; bill wording for any retail shop—zero code edits</div>
            </div>
            <span class="ck-always-brand"><img src="chitkriti_logo.png" alt="ChitKriti" onerror="this.style.display='none'" /> Powered by ChitKriti</span>
          </div>
          <div style="padding:14px;">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin-bottom:12px;" id="ckTypeGrid">
              ${Object.values(SHOP_PRESETS).map(p => `
                <button type="button" data-shoptype="${p.id}" style="text-align:left;border:2px solid ${p.id === activeType ? "#d4af37" : "#e2e8f0"};background:${p.id === activeType ? "#0b1f4d" : "#f8fafc"};color:${p.id === activeType ? "#fde68a" : "#0f172a"};border-radius:12px;padding:10px;cursor:pointer;">
                  <div style="font-size:18px;">${p.icon}</div>
                  <div style="font-weight:800;font-size:12.5px;">${esc(p.name)}</div>
                  <div style="font-size:10.5px;opacity:0.85;">Default GST: ${p.defaultGst}%</div>
                </button>
              `).join("")}
            </div>
            <div id="ckTypePreview" style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:10px 12px;font-size:12px;">
              <strong>Active Preset: ${esc(preset.name)}</strong> • Tag Format: ${esc(preset.tagFormat)} • Fields: ${preset.fields.map(esc).join(", ")}<br>
              <span style="color:#334155;">Bill Footer: “${esc(preset.billNote)}”</span>
            </div>
          </div>
        </div>

        <!-- AUTO-SYNCED TAX POLICY & REGIME COMPARISON -->
        <div class="ckp-card" style="background:#fffdf8;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 8px 24px rgba(4,10,26,0.06);">
          <div style="background:linear-gradient(135deg,#040a1a,#0b1f4d);color:#fff;padding:12px 16px;border-bottom:2px solid #d4af37;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-size:15px;font-weight:900;color:#fde68a;">🏛️ Taxation Policy &amp; Old vs. New Regime Advisor</div>
              <div style="font-size:11px;color:#cbd5e1;">Live Rules: <strong id="ckTaxFy">${esc(rules.fy)}</strong> (Updated ${esc(rules.updatedAt)}) • Auto-syncs when Superadmin publishes Budget updates</div>
            </div>
            <button type="button" id="ckSyncTaxBtn" style="background:rgba(255,255,255,0.12);color:#fde68a;border:1px solid #d4af37;border-radius:999px;padding:6px 12px;font-size:11.5px;font-weight:700;cursor:pointer;">↻ Sync Policy Rules</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;padding:14px;">
            <div><label style="display:block;font-size:11px;font-weight:700;margin-bottom:3px;">Annual Turnover (₹)</label><input id="ckTaxTurn" type="number" value="4000000" step="100000" style="width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;" /></div>
            <div><label style="display:block;font-size:11px;font-weight:700;margin-bottom:3px;">Digital (UPI/Card) Share (%)</label><input id="ckTaxDig" type="number" value="65" min="0" max="100" style="width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;" /></div>
            <div><label style="display:block;font-size:11px;font-weight:700;margin-bottom:3px;">Old Regime Deductions (80C/80D/NPS ₹)</label><input id="ckTaxDed" type="number" value="175000" step="10000" style="width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;" /></div>
          </div>
          <div id="ckTaxVerdict" style="margin:0 14px 12px;padding:11px 14px;border-radius:12px;background:#ecfdf5;border:1px solid #6ee7b7;font-size:13px;"></div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;padding:0 14px 14px;" id="ckTaxCompare"></div>
          <div id="ckTaxTips" style="margin:0 14px 12px;padding:11px 14px;border-radius:12px;background:#fffbeb;border:1px solid #fcd34d;font-size:12px;line-height:1.5;"></div>
          <div style="padding:0 14px 12px;font-size:11px;color:#64748b;" id="ckTaxNote">Informational estimate based on configured ${esc(rules.fy)} rules (Section 44AD: ${rules.sec44adDigitalPct}% digital / ${rules.sec44adCashPct}% cash up to ₹${rules.sec44adLimitCr} Cr). Always verify with your CA before filing ITR.</div>
        </div>
      </div>
    `;

    function drawTax() {
      const r = loadTaxRules();
      const turn = Number(document.getElementById("ckTaxTurn").value) || 0;
      const digPct = Number(document.getElementById("ckTaxDig").value) || 0;
      const ded = Number(document.getElementById("ckTaxDed").value) || 0;
      const res = computeRegimes(turn, digPct, ded, r);

      document.getElementById("ckTaxVerdict").innerHTML =
        `✅ <strong>Recommended: ${res.winner}</strong> — saves approximately <strong>₹${res.diff.toLocaleString("en-IN")}</strong> compared to the other regime on <strong>₹${res.profit44ad.toLocaleString("en-IN")}</strong> estimated Section 44AD income.`;

      document.getElementById("ckTaxCompare").innerHTML = `
        <div style="background:#f8fafc;border:2px solid ${res.winner === "New Regime" ? "#10b981" : "#e2e8f0"};border-radius:12px;padding:12px;">
          <div style="font-weight:900;color:#0b1f4d;">New Tax Regime ${res.winner === "New Regime" ? "🏆" : ""}</div>
          <div style="font-size:12px;color:#475569;">Taxable Income: ₹${res.profit44ad.toLocaleString("en-IN")}</div>
          <div style="font-size:20px;font-weight:900;color:#0f172a;margin:6px 0;">₹${res.newTotal.toLocaleString("en-IN")}</div>
          <div style="font-size:11px;color:#475569;">Lower slab rates + higher rebate; no 80C/80D paperwork.</div>
        </div>
        <div style="background:#f8fafc;border:2px solid ${res.winner === "Old Regime" ? "#10b981" : "#e2e8f0"};border-radius:12px;padding:12px;">
          <div style="font-weight:900;color:#0b1f4d;">Old Tax Regime ${res.winner === "Old Regime" ? "🏆" : ""}</div>
          <div style="font-size:12px;color:#475569;">Taxable After Deductions: ₹${res.oldTaxable.toLocaleString("en-IN")}</div>
          <div style="font-size:20px;font-weight:900;color:#0f172a;margin:6px 0;">₹${res.oldTotal.toLocaleString("en-IN")}</div>
          <div style="font-size:11px;color:#475569;">Wins only when 80C/80D/NPS deductions outweigh lower New slabs.</div>
        </div>
      `;

      const digSavings = Math.max(0, res.newTotal - res.allDigNew);
      document.getElementById("ckTaxTips").innerHTML = `
        <strong>💡 Legal Tax-Saving Suggestions:</strong><br>
        1. <strong>Shift cash bills to UPI/Card:</strong> Moving your digital share from <strong>${digPct}% → 100%</strong> lowers presumptive income to <strong>₹${res.allDigProfit.toLocaleString("en-IN")}</strong> (saves ~<strong>₹${digSavings.toLocaleString("en-IN")}</strong> in New Regime tax).<br>
        2. <strong>Claim GST Input Credit:</strong> Record all marketplace fee invoices (18% GST on Amazon/Flipkart/courier fees) as recoverable ITC if GST-registered.<br>
        3. <strong>Keep clean digital proofs:</strong> Save bank statements &amp; 1-click CA CSV exports from ChitKriti to back up Section 44AD filings effortlessly.
      `;
    }

    hostEl.querySelectorAll("[data-shoptype]").forEach(btn => {
      btn.addEventListener("click", () => {
        setShopType(btn.getAttribute("data-shoptype"));
        renderInto(hostEl);
      });
    });

    ["ckTaxTurn", "ckTaxDig", "ckTaxDed"].forEach(id => {
      document.getElementById(id).addEventListener("input", drawTax);
    });

    document.getElementById("ckSyncTaxBtn").addEventListener("click", async () => {
      const s = await syncTaxRulesFromCloud();
      document.getElementById("ckTaxFy").textContent = s.fy;
      drawTax();
      if (typeof window.showCkToast === "function") {
        window.showCkToast(s.synced ? `Tax rules synced (${s.fy})` : `Using latest saved rules (${s.fy})`);
      }
    });

    drawTax();
  }

  window.ChitKritiExtras = { renderInto, getShopType, setShopType, SHOP_PRESETS, loadTaxRules, syncTaxRulesFromCloud };
})();
