/* ChitKriti (चित्कृति) - Verified 2026 Marketplace Pricing, MRP, Discount & Profit Estimator + Self-Improving AI */
(function () {
  if (window.ChitKritiPricing) return;

  const MODEL_STORE = "ck_mkt_ai_model_v1";
  const LOG_STORE = "ck_mkt_ai_log_v1";

  // Seeded with verified 2026 India marketplace fee benchmarks (editable + self-improving via real settlements)
  const DEFAULT_MODEL = {
    version: "2026-12",
    amazon: {
      name: "Amazon India",
      refPctUnder1000: 0,      // 0% referral on sarees <= ₹1,000 (verified 2026 update)
      refPctOver1000: 15,      // 15% referral on sarees > ₹1,000
      closingLow: 15,          // <= ₹500
      closingMid: 26,          // ₹501 - ₹1,000
      closingHigh: 35,         // > ₹1,000
      shipLocal: 42,
      shipRegional: 54,
      shipNational: 76,
      feeGstPct: 18,
      learnedDriftPct: 0,      // Self-adjusted from actual settlements
      samples: 0
    },
    flipkart: {
      name: "Flipkart",
      commPct: 11,             // Indicative saree commission % (editable to seller tier)
      fixedFee: 35,            // Indicative fixed fee
      collectionPct: 2,        // Prepaid/COD blended collection fee
      shipLocal: 45,
      shipRegional: 60,
      shipNational: 82,
      feeGstPct: 18,
      learnedDriftPct: 0,
      samples: 0
    },
    meesho: {
      name: "Meesho",
      commPct: 0,              // 0% commission across all categories (verified 2026)
      fixedFee: 0,             // ₹0 registration / collection / RTO return fee
      shipLocal: 45,
      shipRegional: 60,
      shipNational: 78,
      feeGstPct: 18,
      learnedDriftPct: 0,
      samples: 0
    },
    direct: {
      name: "Direct (WhatsApp + Courier)",
      commPct: 0,
      fixedFee: 0,
      pgPct: 0.5,              // UPI/payment gateway blended
      shipLocal: 45,
      shipRegional: 62,
      shipNational: 85,
      feeGstPct: 18,
      learnedDriftPct: 0,
      samples: 0
    }
  };

  function loadModel() {
    try {
      const saved = JSON.parse(localStorage.getItem(MODEL_STORE) || "null");
      if (saved && saved.amazon && saved.flipkart && saved.meesho && saved.direct) return saved;
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_MODEL));
  }
  function saveModel(m) {
    try { localStorage.setItem(MODEL_STORE, JSON.stringify(m)); } catch (_) {}
  }
  function loadLogs() {
    try { const a = JSON.parse(localStorage.getItem(LOG_STORE) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
  }
  function saveLogs(l) {
    try { localStorage.setItem(LOG_STORE, JSON.stringify(l.slice(0, 30))); } catch (_) {}
  }

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function roundCharm(price) {
    const p = Math.max(99, Math.round(price));
    const base = Math.floor(p / 100) * 100;
    const candidates = [base - 51, base - 5, base - 1, base + 49, base + 95, base + 99].filter(x => x >= p - 12 && x > 0);
    if (!candidates.length) return base + 99;
    candidates.sort((a, b) => Math.abs(a - p) - Math.abs(b - p));
    return candidates[0];
  }
  function weightSteps(weightG) {
    const w = Math.max(100, Number(weightG) || 500);
    return Math.max(1, Math.ceil(w / 500));
  }

  function calcFees(platformKey, sellingPrice, model, opts) {
    const m = model[platformKey];
    const sp = Math.max(1, Number(sellingPrice) || 1);
    const steps = weightSteps(opts.weightG);
    const baseShip = opts.zone === "local" ? m.shipLocal : opts.zone === "national" ? m.shipNational : m.shipRegional;
    const shipping = baseShip + (steps - 1) * 28;
    let commission = 0, fixed = 0, collection = 0;

    if (platformKey === "amazon") {
      commission = sp * ((sp <= 1000 ? m.refPctUnder1000 : m.refPctOver1000) / 100);
      fixed = sp <= 500 ? m.closingLow : sp <= 1000 ? m.closingMid : m.closingHigh;
    } else if (platformKey === "flipkart") {
      commission = sp * (m.commPct / 100);
      fixed = m.fixedFee;
      collection = sp * (m.collectionPct / 100);
    } else if (platformKey === "meesho") {
      commission = sp * (m.commPct / 100);
      fixed = m.fixedFee;
    } else {
      collection = sp * (m.pgPct / 100);
    }

    const driftFee = sp * ((Number(m.learnedDriftPct) || 0) / 100);
    const subFee = commission + fixed + collection + shipping + driftFee;
    const feeGst = Math.max(0, (commission + fixed + collection + shipping) * (m.feeGstPct / 100));
    const totalPlatformFee = Math.max(0, subFee + feeGst);

    const adsCost = sp * ((Number(opts.adsPct) || 0) / 100);
    // RTO buffer: Meesho charges ₹0 return shipping fee on RTOs (verified 2026); others absorb forward/reverse risk
    const rtoRate = (Number(opts.rtoPct) || 0) / 100;
    const rtoUnitLoss = platformKey === "meesho" ? (opts.packaging * 0.6) : (shipping * 1.15 + opts.packaging * 0.8);
    const rtoReserve = rtoRate * rtoUnitLoss;

    const settlement = sp - totalPlatformFee;
    const totalCost = opts.cost + opts.packaging + adsCost + rtoReserve;
    const netProfit = settlement - totalCost;
    const marginPct = (netProfit / sp) * 100;

    return {
      name: m.name,
      sellingPrice: sp,
      listedMrp: roundCharm(sp / Math.max(0.25, 1 - (Number(opts.discountPct) || 0) / 100)),
      commission,
      fixed,
      shipping,
      feeGst,
      driftFee,
      totalPlatformFee,
      adsCost,
      rtoReserve,
      settlement,
      netProfit,
      marginPct
    };
  }

  function solveRecommendedPrice(platformKey, model, opts) {
    // Search best charm price achieving target profit (₹ or %)
    const targetAmt = opts.targetMode === "pct" ? null : Number(opts.targetProfit) || 0;
    const targetPct = opts.targetMode === "pct" ? (Number(opts.targetProfit) || 0) : null;
    const start = Math.max(199, Math.round(opts.cost + opts.packaging));
    let best = null;
    for (let sp = start; sp <= 15000; sp += 25) {
      const r = calcFees(platformKey, sp, model, opts);
      const ok = targetAmt !== null ? r.netProfit >= targetAmt : r.marginPct >= targetPct;
      if (ok) { best = r; break; }
    }
    if (!best) best = calcFees(platformKey, start + 1500, model, opts);
    const charmSp = roundCharm(best.sellingPrice);
    // Check if Amazon just jumped past the ₹1,000 zero-referral cliff!
    const cliffWarning = platformKey === "amazon" && charmSp > 1000 && charmSp <= 1220;
    return { ...calcFees(platformKey, charmSp, model, opts), cliffWarning };
  }

  function renderInto(hostEl) {
    if (!hostEl) return;
    if (!document.getElementById("ckPriceStyles")) {
      const st = document.createElement("style");
      st.id = "ckPriceStyles";
      st.textContent = `
        .ckp-wrap { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif; color: #0f172a; }
        .ckp-card { background: #fffdf8; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 8px 24px rgba(4,11,30,0.06); margin-bottom: 14px; }
        .ckp-head { background: linear-gradient(135deg, #040a1a, #0b1f4d); color: #fff; padding: 13px 16px; border-bottom: 2px solid #d4af37; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
        .ckp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; padding: 14px; }
        .ckp-field label { display: block; font-size: 11px; font-weight: 700; color: #334155; margin-bottom: 3px; }
        .ckp-field input, .ckp-field select { width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 8px; padding: 7px 9px; font-size: 13px; background: #fff; color: #0f172a; }
        .ckp-table-wrap { overflow-x: auto; padding: 0 14px 14px; }
        .ckp-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
        .ckp-table th { background: #0b1f4d; color: #fde68a; text-align: left; padding: 8px 10px; font-size: 11.5px; white-space: nowrap; }
        .ckp-table td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
        .ckp-badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; }
        .ckp-ok { background: #dcfce7; color: #166534; }
        .ckp-warn { background: #fef3c7; color: #92400e; }
        .ckp-bad { background: #fee2e2; color: #991b1b; }
        .ckp-btn { background: linear-gradient(135deg, #fde68a, #d4af37); color: #040a1a; border: none; border-radius: 999px; padding: 7px 14px; font-weight: 800; font-size: 12px; cursor: pointer; }
        .ckp-btn-dark { background: #0b1f4d; color: #fde68a; border: 1px solid #d4af37; border-radius: 999px; padding: 6px 12px; font-weight: 700; font-size: 11.5px; cursor: pointer; }
      `;
      document.head.appendChild(st);
    }

    hostEl.innerHTML = `
      <div class="ckp-wrap">
        <div class="ckp-card">
          <div class="ckp-head">
            <div>
              <div style="font-size:15.5px;font-weight:900;color:#fde68a;">📈 Marketplace Pricing, MRP &amp; Profit AI Estimator</div>
              <div style="font-size:11px;color:#cbd5e1;">Verified 2026 fee rules (Amazon 0% referral ≤₹1,000 • Meesho 0% comm. • Flipkart • Direct/Courier) • Self-improving from real payouts</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="ckp-btn-dark" id="ckpExportCsv">⬇ Export Pricing CSV</button>
              <button type="button" class="ckp-btn-dark" id="ckpResetModel">↺ Reset Defaults</button>
            </div>
          </div>

          <div class="ckp-grid">
            <div class="ckp-field"><label>Landed Saree Cost (₹)</label><input id="ckpCost" type="number" value="420" min="50" /></div>
            <div class="ckp-field"><label>Packaging Cost (₹)</label><input id="ckpPack" type="number" value="20" min="0" /></div>
            <div class="ckp-field"><label>Target Profit</label><input id="ckpTarget" type="number" value="180" min="0" /></div>
            <div class="ckp-field"><label>Profit Mode</label><select id="ckpTargetMode"><option value="rs">₹ Fixed Net Profit</option><option value="pct">% Net Margin</option></select></div>
            <div class="ckp-field"><label>Display Discount (%)</label><input id="ckpDisc" type="number" value="35" min="0" max="75" /></div>
            <div class="ckp-field"><label>Expected Return/RTO (%)</label><input id="ckpRto" type="number" value="15" min="0" max="60" /></div>
            <div class="ckp-field"><label>Ad Spend / ACoS (%)</label><input id="ckpAds" type="number" value="5" min="0" max="40" /></div>
            <div class="ckp-field"><label>Parcel Weight (g)</label><input id="ckpWeight" type="number" value="650" min="100" step="50" /></div>
            <div class="ckp-field"><label>Shipping Zone</label><select id="ckpZone"><option value="local">Local</option><option value="regional" selected>Regional</option><option value="national">National</option></select></div>
          </div>

          <div id="ckpAiInsight" style="margin:0 14px 12px;padding:10px 12px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;font-size:12.5px;line-height:1.5;color:#0f172a;"></div>

          <div class="ckp-table-wrap">
            <table class="ckp-table">
              <thead>
                <tr>
                  <th>Channel</th>
                  <th>Keep MRP (₹)</th>
                  <th>Sell Price (₹)</th>
                  <th>Discount</th>
                  <th>Platform Fees + GST</th>
                  <th>RTO + Ads Reserve</th>
                  <th>Est. Bank Payout</th>
                  <th>Net Profit</th>
                  <th>AI Status</th>
                </tr>
              </thead>
              <tbody id="ckpRows"></tbody>
            </table>
          </div>
          <div style="padding:0 14px 12px;font-size:11px;color:#64748b;">
            Note: 18% GST on platform fees is recoverable Input Tax Credit for GST-registered sellers. Amazon TCS (0.5%) &amp; TDS (0.1%) are recoverable tax credits, not lost fees. Verify live category rates in Seller Central before bulk repricing.
          </div>
        </div>

        <!-- SELF-IMPROVING LEARNING LOOP -->
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:14px;">
          <div class="ckp-card" style="padding:14px;">
            <div style="font-size:14px;font-weight:900;color:#0b1f4d;margin-bottom:4px;">🧠 Self-Improving AI Calibration (Real Payouts)</div>
            <div style="font-size:11.5px;color:#475569;margin-bottom:10px;">Feed any actual bank settlement here—the engine measures error vs. its estimate and automatically adapts that platform’s fee drift % for future pricing.</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
              <div class="ckp-field"><label>Channel</label><select id="ckpCalPlat"><option value="amazon">Amazon India</option><option value="flipkart">Flipkart</option><option value="meesho">Meesho</option><option value="direct">Direct + Courier</option></select></div>
              <div class="ckp-field"><label>Order Selling Price (₹)</label><input id="ckpCalSp" type="number" value="999" /></div>
              <div class="ckp-field"><label>Actual Bank Payout (₹)</label><input id="ckpCalPayout" type="number" value="885" /></div>
              <div class="ckp-field"><label>Short Note (optional)</label><input id="ckpCalNote" type="text" placeholder="e.g. Cotton saree order" /></div>
            </div>
            <button type="button" class="ckp-btn" id="ckpLearnBtn">⚡ Teach AI &amp; Re-Calibrate</button>
            <div id="ckpLearnStatus" style="font-size:11.5px;color:#065f46;margin-top:8px;"></div>
          </div>

          <div class="ckp-card" style="padding:14px;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <div style="font-size:14px;font-weight:900;color:#0b1f4d;">📊 Learned Model Accuracy &amp; Drift</div>
              <button type="button" class="ckp-btn-dark" id="ckpAiResearchBtn">🔍 AI Rate Check</button>
            </div>
            <div id="ckpDriftSummary" style="font-size:12px;color:#334155;margin-bottom:8px;"></div>
            <div id="ckpLogBox" style="font-size:11px;color:#475569;max-height:140px;overflow-y:auto;"></div>
          </div>
        </div>
      </div>
    `;

    let lastResults = [];

    function readOpts() {
      return {
        cost: Number(document.getElementById("ckpCost").value) || 0,
        packaging: Number(document.getElementById("ckpPack").value) || 0,
        targetProfit: Number(document.getElementById("ckpTarget").value) || 0,
        targetMode: document.getElementById("ckpTargetMode").value,
        discountPct: Number(document.getElementById("ckpDisc").value) || 0,
        rtoPct: Number(document.getElementById("ckpRto").value) || 0,
        adsPct: Number(document.getElementById("ckpAds").value) || 0,
        weightG: Number(document.getElementById("ckpWeight").value) || 500,
        zone: document.getElementById("ckpZone").value
      };
    }

    function recalc() {
      const model = loadModel();
      const opts = readOpts();
      const keys = ["amazon", "flipkart", "meesho", "direct"];
      lastResults = keys.map(k => ({ key: k, ...solveRecommendedPrice(k, model, opts) }));

      // Sort to highlight best net profit / lowest required price
      const bestPrice = [...lastResults].sort((a, b) => a.sellingPrice - b.sellingPrice)[0];
      const amz = lastResults.find(r => r.key === "amazon");
      const amz999 = calcFees("amazon", 999, model, opts);

      const insightParts = [];
      insightParts.push(`<strong>Best Low-Price Channel:</strong> <strong>${esc(bestPrice.name)}</strong> hits your profit goal at <strong>₹${bestPrice.sellingPrice}</strong> (Keep MRP <strong>₹${bestPrice.listedMrp}</strong> for ${opts.discountPct}% off).`);
      if (amz && amz.cliffWarning) {
        insightParts.push(`<span style="color:#92400e;">⚠️ <strong>Amazon ₹1,000 Cliff Alert:</strong> Recommended price ₹${amz.sellingPrice} crosses ₹1,000, triggering the 15% referral fee (~₹${Math.round(amz.commission)}). At <strong>₹999</strong> (0% referral), your net profit would be <strong>₹${Math.round(amz999.netProfit)}</strong> — often higher than pricing at ₹1,049!</span>`);
      } else if (amz && amz.sellingPrice <= 1000) {
        insightParts.push(`<span style="color:#166534;">✅ <strong>Amazon Sweet Spot:</strong> Staying at or under <strong>₹999</strong> unlocks <strong>0% referral fee</strong> on sarees!</span>`);
      }
      document.getElementById("ckpAiInsight").innerHTML = insightParts.join("<br>");

      document.getElementById("ckpRows").innerHTML = lastResults.map(r => {
        const discReal = Math.round((1 - r.sellingPrice / r.listedMrp) * 100);
        const badge = r.cliffWarning
          ? `<span class="ckp-badge ckp-warn">₹1K Cliff!</span>`
          : r.netProfit > 0
            ? `<span class="ckp-badge ckp-ok">Profitable</span>`
            : `<span class="ckp-badge ckp-bad">Loss</span>`;
        return `
          <tr>
            <td><strong>${esc(r.name)}</strong></td>
            <td><strong>₹${r.listedMrp}</strong></td>
            <td><strong>₹${r.sellingPrice}</strong></td>
            <td>${discReal}% off</td>
            <td>₹${Math.round(r.totalPlatformFee)}</td>
            <td>₹${Math.round(r.rtoReserve + r.adsCost)}</td>
            <td>₹${Math.round(r.settlement)}</td>
            <td style="color:${r.netProfit >= 0 ? "#166534" : "#b91c1c"};font-weight:800;">₹${Math.round(r.netProfit)} (${r.marginPct.toFixed(1)}%)</td>
            <td>${badge}</td>
          </tr>
        `;
      }).join("");

      // Drift summary
      document.getElementById("ckpDriftSummary").innerHTML = keys.map(k => {
        const m = model[k];
        const drift = Number(m.learnedDriftPct || 0);
        return `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed #e2e8f0;">
          <span><strong>${esc(m.name)}</strong> (${m.samples} payout${m.samples === 1 ? "" : "s"})</span>
          <span style="color:${Math.abs(drift) < 1.5 ? "#166534" : "#92400e"};font-weight:700;">Drift: ${drift >= 0 ? "+" : ""}${drift.toFixed(2)}%</span>
        </div>`;
      }).join("");

      const logs = loadLogs();
      document.getElementById("ckpLogBox").innerHTML = logs.length
        ? logs.slice(0, 8).map(l => `<div style="padding:4px 0;border-bottom:1px solid #f1f5f9;"><strong>${esc(l.platform)}</strong> • Sold ₹${l.sp} → Actual ₹${l.actual} (Est ₹${l.est}) • New Drift ${l.drift >= 0 ? "+" : ""}${l.drift.toFixed(2)}% ${l.note ? `— ${esc(l.note)}` : ""}</div>`).join("")
        : `<div style="color:#94a3b8;">No real settlements learned yet. Add your first payout on the left to start self-improvement.</div>`;
    }

    ["ckpCost","ckpPack","ckpTarget","ckpTargetMode","ckpDisc","ckpRto","ckpAds","ckpWeight","ckpZone"].forEach(id => {
      document.getElementById(id).addEventListener("input", recalc);
      document.getElementById(id).addEventListener("change", recalc);
    });

    document.getElementById("ckpLearnBtn").onclick = () => {
      const k = document.getElementById("ckpCalPlat").value;
      const sp = Number(document.getElementById("ckpCalSp").value) || 0;
      const actual = Number(document.getElementById("ckpCalPayout").value) || 0;
      const note = document.getElementById("ckpCalNote").value.trim();
      const st = document.getElementById("ckpLearnStatus");
      if (sp <= 0 || actual < 0 || actual > sp) {
        st.style.color = "#b91c1c";
        st.textContent = "Enter a valid Selling Price and Actual Payout (≤ Selling Price).";
        return;
      }
      const model = loadModel();
      const opts = readOpts();
      const estRes = calcFees(k, sp, model, opts);
      const errRs = estRes.settlement - actual; // positive means actual fee was HIGHER than predicted
      const errPct = (errRs / sp) * 100;
      const alpha = model[k].samples < 3 ? 0.6 : 0.35; // adaptive EMA learning rate
      model[k].learnedDriftPct = Math.max(-15, Math.min(20, (Number(model[k].learnedDriftPct) || 0) + alpha * errPct));
      model[k].samples = (Number(model[k].samples) || 0) + 1;
      saveModel(model);

      const logs = loadLogs();
      logs.unshift({ ts: new Date().toISOString(), platform: model[k].name, sp, actual, est: Math.round(estRes.settlement), drift: model[k].learnedDriftPct, note });
      saveLogs(logs);

      st.style.color = "#065f46";
      st.textContent = `✅ Learned! Variance was ₹${Math.round(errRs)} (${errPct.toFixed(1)}%). Updated ${model[k].name} drift to ${model[k].learnedDriftPct >= 0 ? "+" : ""}${model[k].learnedDriftPct.toFixed(2)}%.`;
      recalc();
    };

    document.getElementById("ckpResetModel").onclick = () => {
      localStorage.removeItem(MODEL_STORE);
      localStorage.removeItem(LOG_STORE);
      recalc();
    };

    document.getElementById("ckpExportCsv").onclick = () => {
      const headers = ["Channel", "Listed_MRP", "Selling_Price", "Platform_Fees_Incl_GST", "RTO_Ads_Reserve", "Est_Bank_Payout", "Net_Profit_Rs", "Net_Margin_Pct"];
      const rows = lastResults.map(r => [r.name, r.listedMrp, r.sellingPrice, Math.round(r.totalPlatformFee), Math.round(r.rtoReserve + r.adsCost), Math.round(r.settlement), Math.round(r.netProfit), r.marginPct.toFixed(1)]);
      const csv = [headers.join(","), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `chitkriti-marketplace-pricing-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
    };

    document.getElementById("ckpAiResearchBtn").onclick = () => {
      const prompt = "Check the latest 2026 Indian marketplace seller fees for Sarees on Amazon India (referral fee under/over Rs 1000, closing fee, Easy Ship weight handling), Flipkart (commission, fixed fee, shipping), and Meesho (0% commission, shipping), plus current Shiprocket 500g saree shipping rates. Suggest exact JSON adjustments to update our pricing estimator.";
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(prompt).catch(() => {});
      if (typeof window.showAdminTab === "function") {
        window.showAdminTab("help", document.querySelectorAll("#adminView .tab")[10]);
      }
      if (typeof window.showCkToast === "function") {
        window.showCkToast("Copied AI research prompt! Paste in Help & AI Agent to refresh rates.");
      }
    };

    recalc();
  }

  window.ChitKritiPricing = { renderInto };
})();
