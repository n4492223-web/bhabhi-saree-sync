/**
 * VastraSync V2 Core Engine (Shared by Website, PWA & Android App)
 * Pure deterministic business logic for Bhabhi Sarees + Multi-Shop SaaS.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.VastraEngine = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const EPOCH_MS = Date.UTC(2020, 0, 1);
  const DAY_MS = 86400000;

  const CATEGORY_MAP = {
    saree: "S",
    lehenga: "L",
    kurti: "K",
    dupatta: "D",
    blouse: "B",
    fabric: "F",
    suit: "U",
    other: "X"
  };

  const CATEGORY_REV = Object.keys(CATEGORY_MAP).reduce((acc, k) => {
    acc[CATEGORY_MAP[k]] = k;
    return acc;
  }, {});

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function sanitizePhone(phone) {
    const digits = String(phone || "").replace(/[^0-9]/g, "");
    if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
    if (digits.length > 10) return digits.slice(-10);
    return digits;
  }

  // 1. SECRET OWNER-ONLY PART CODE CIPHER
  function encodePartCode(opts) {
    const o = opts || {};
    const catKey = String(o.category || "saree").toLowerCase().trim();
    const catChar = CATEGORY_MAP[catKey] || "X";
    const ws = String(o.wholesalerCode || "M4")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 2)
      .padEnd(2, "0");

    const dateStr = String(o.purchaseDate || "2026-12-14").slice(0, 10);
    const parts = dateStr.split("-");
    let dayNum = 0;
    if (parts.length === 3) {
      const utc = Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      if (!Number.isNaN(utc)) {
        dayNum = Math.max(0, Math.round((utc - EPOCH_MS) / DAY_MS));
      }
    }
    const dateToken = dayNum.toString(36).toUpperCase().padStart(3, "0").slice(-3);
    const lotNum = Math.max(0, Math.min(1295, Math.floor(Number(o.lotSeq || 1))));
    const lotToken = lotNum.toString(36).toUpperCase().padStart(2, "0");

    return `${catChar}-${ws}-${dateToken}${lotToken}`;
  }

  function decodePartCode(code) {
    const clean = String(code || "").toUpperCase().trim();
    const m = clean.match(/^([A-Z])-([A-Z0-9]{2})-([A-Z0-9]{3})([A-Z0-9]{2})$/);
    if (!m) return null;
    const catChar = m[1];
    const ws = m[2];
    const dayNum = parseInt(m[3], 36);
    const lotSeq = parseInt(m[4], 36);
    if (Number.isNaN(dayNum) || Number.isNaN(lotSeq)) return null;
    const d = new Date(EPOCH_MS + dayNum * DAY_MS);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    return {
      category: CATEGORY_REV[catChar] || "other",
      categoryCode: catChar,
      wholesalerCode: ws,
      purchaseDate: `${yyyy}-${mm}-${dd}`,
      lotSeq
    };
  }

  // 2. HANDWRITTEN / OCR TAG PARSER
  function parseTagText(rawText) {
    const text = String(rawText || "").toUpperCase();
    const codeM = text.match(/\b([A-Z]-[A-Z0-9]{2}-[A-Z0-9]{5})\b/);
    const mrpM = text.match(/(?:MRP|RS\.?|INR|₹)\s*[:.\-]?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i)
      || text.match(/\b([1-9][0-9]{2,5})\b/);
    const mrp = mrpM ? Math.round(parseFloat(mrpM[1].replace(/,/g, ""))) : 0;
    return {
      partCode: codeM ? codeM[1] : "",
      mrp: Number.isFinite(mrp) && mrp > 0 ? mrp : 0
    };
  }

  // 3. CHARM PRICING (Always 49 / 95 / 99 endings, never flat 00)
  function computeCharmPrice(costPrice, marginPct, manualPrice) {
    const manual = Number(manualPrice || 0);
    if (manual > 0) {
      return Math.round(manual);
    }
    const cost = Math.max(1, Number(costPrice || 0));
    const margin = Math.max(0, Number(marginPct || 0));
    const raw = Math.ceil(cost * (1 + margin / 100));

    if (raw < 100) {
      const candidate = Math.max(raw, 49);
      if (candidate <= 49) return 49;
      if (candidate <= 95) return 95;
      return 99;
    }

    const hundreds = Math.floor(raw / 100) * 100;
    const rem = raw % 100;
    if (rem === 0) return hundreds + 49;
    if (rem <= 49) return hundreds + 49;
    if (rem <= 95) return hundreds + 95;
    return hundreds + 99;
  }

  // 4. U-LOOP FOLD & STAPLE TAG GENERATOR
  function buildTagPrintPayload(items, mode, shop) {
    const list = Array.isArray(items) ? items : [];
    const printMode = ["a4_15", "a4_12", "thermal_58", "thermal_80"].includes(mode) ? mode : "a4_15";
    const s = shop || {};
    const shopId = s.shopId || "bhabhi_sarees";
    const shopName = s.name || "Bhabhi Sarees";

    const tags = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i] || {};
      const qty = Math.max(0, Math.floor(Number(it.tagQty ?? it.qty ?? 1)));
      if (qty === 0) continue;
      const partCode = String(it.partCode || encodePartCode(it));
      const mrp = Math.max(1, Math.round(Number(it.mrp || 0)));
      const itemName = String(it.name || "Saree").slice(0, 36);
      // Opaque QR payload: NO costPrice, NO wholesalerName, NO ownerName
      const qrPayload = `VS|${shopId}|${partCode}|${mrp}`;
      for (let q = 0; q < qty; q++) {
        tags.push({
          shopName,
          partCode,
          mrp,
          itemName,
          qrPayload,
          frontBlankMm: 12,
          backBlankMm: 12,
          backRotatedDeg: 180,
          foldEdge: "center"
        });
      }
    }

    const perPage = printMode === "a4_15" ? 15 : printMode === "a4_12" ? 12 : 1;
    const pages = [];
    for (let i = 0; i < tags.length; i += perPage) {
      pages.push(tags.slice(i, i + perPage));
    }

    return {
      mode: printMode,
      totalTags: tags.length,
      perPage,
      totalPages: pages.length,
      tags,
      pages
    };
  }

  // 5. LOYALTY CREDITS ENGINE
  function calculateLoyalty(opts) {
    const o = opts || {};
    const billTotal = Math.max(0, round2(o.billTotal || 0));
    const earnPct = Math.max(0, Math.min(100, Number(o.earnPct ?? 10)));
    const creditWorth = Math.max(0.01, round2(o.creditWorth ?? 0.25));
    const availableCredits = Math.max(0, Math.floor(Number(o.availableCredits || 0)));
    const requestedRedeem = Math.max(0, Math.floor(Number(o.redeemCredits || 0)));

    const maxCreditsByBill = Math.floor(billTotal / creditWorth);
    const redeemedCredits = Math.min(availableCredits, requestedRedeem, maxCreditsByBill);
    const redeemDiscount = round2(redeemedCredits * creditWorth);
    const netPayable = Math.max(0, round2(billTotal - redeemDiscount));

    const earnedCredits = Math.max(0, Math.floor((netPayable * (earnPct / 100)) / creditWorth));
    const earnedWorth = round2(earnedCredits * creditWorth);
    const newBalance = Math.max(0, availableCredits - redeemedCredits + earnedCredits);

    return {
      billTotal,
      redeemedCredits,
      redeemDiscount,
      netPayable,
      earnedCredits,
      earnedWorth,
      newBalance
    };
  }

  // 6. COUNTER BILLING + NON-BLOCKING 15-20s UPI/UTR VERIFICATION
  function createBillRecord(opts) {
    const o = opts || {};
    const items = Array.isArray(o.items) ? o.items : [];
    const nowMs = Number(o.nowMs || Date.now());
    const shopId = o.shopId || "bhabhi_sarees";

    let mrpTotal = 0;
    let sellingTotal = 0;
    const cleanItems = items.map((it) => {
      const qty = Math.max(1, Math.floor(Number(it.qty || 1)));
      const mrp = Math.max(0, round2(it.mrp || it.price || 0));
      const price = Math.max(0, round2(it.price ?? mrp));
      mrpTotal = round2(mrpTotal + mrp * qty);
      sellingTotal = round2(sellingTotal + price * qty);
      return {
        partCode: String(it.partCode || ""),
        name: String(it.name || "Saree"),
        qty,
        mrp,
        price
      };
    });

    const staffDiscountPct = Math.max(0, Math.min(100, Number(o.staffDiscountPct || 0)));
    const ownerApproved = Boolean(o.ownerApproved);
    const appliedDiscountPct = ownerApproved ? staffDiscountPct : Math.min(staffDiscountPct, Number(o.staffDiscountCapPct || 0));
    const extraDiscount = round2(sellingTotal * (appliedDiscountPct / 100));
    const afterDiscount = Math.max(0, round2(sellingTotal - extraDiscount));

    const loyalty = calculateLoyalty({
      billTotal: afterDiscount,
      earnPct: o.earnPct ?? 10,
      creditWorth: o.creditWorth ?? 0.25,
      availableCredits: o.availableCredits || 0,
      redeemCredits: o.redeemCredits || 0
    });

    const totalSaved = Math.max(0, round2(mrpTotal - loyalty.netPayable));
    const payMode = String(o.paymentMode || "UPI").toUpperCase();
    const isUpi = payMode === "UPI";

    return {
      billId: o.billId || `BS-${nowMs}`,
      shopId,
      customerName: String(o.customerName || "Valued Customer").trim() || "Valued Customer",
      customerPhone: sanitizePhone(o.customerPhone),
      items: cleanItems,
      mrpTotal,
      sellingTotal,
      extraDiscount,
      redeemedCredits: loyalty.redeemedCredits,
      redeemDiscount: loyalty.redeemDiscount,
      netPayable: loyalty.netPayable,
      totalSaved,
      earnedCredits: loyalty.earnedCredits,
      earnedWorth: loyalty.earnedWorth,
      newCustomerBalance: loyalty.newBalance,
      paymentMode: payMode,
      paymentStatus: isUpi ? "AWAITING_UPI" : "PAID",
      verifyWindowSec: 20,
      allowPrintAndShare: !isUpi,
      ownerAlert: false,
      utrId: "",
      upiApp: "",
      billCreatedAt: nowMs,
      paymentVerifiedAt: isUpi ? null : nowMs,
      whatsappSent: false,
      croppedTagImageSaved: Boolean(o.hasCroppedTagImage),
      billImageSaved: true,
      rawPhotoSaved: false
    };
  }

  function checkVerificationTimeout(bill, nowMs) {
    if (!bill || bill.paymentStatus !== "AWAITING_UPI") return bill;
    const elapsedSec = (Number(nowMs || Date.now()) - bill.billCreatedAt) / 1000;
    if (elapsedSec >= (bill.verifyWindowSec || 20)) {
      return Object.assign({}, bill, {
        paymentStatus: "PENDING_VERIFICATION",
        allowPrintAndShare: true,
        ownerAlert: true
      });
    }
    return bill;
  }

  function reconcileUpiPayment(bill, event) {
    if (!bill || !event) return { matched: false, bill };
    if (bill.paymentStatus === "PAID") return { matched: false, bill };
    const evAmount = round2(event.amount || 0);
    if (Math.abs(evAmount - bill.netPayable) > 0.01) {
      return { matched: false, bill };
    }
    const updated = Object.assign({}, bill, {
      paymentStatus: "PAID",
      allowPrintAndShare: true,
      ownerAlert: false,
      utrId: String(event.utrId || event.utr || "UTR_VERIFIED").trim(),
      upiApp: String(event.upiApp || "UPI").trim(),
      paymentVerifiedAt: Number(event.paidAt || Date.now())
    });
    return { matched: true, bill: updated };
  }

  // 7. STRICT BILL PRIVACY SANITIZER (Zero Owner Name, Zero UPI ID, Zero Cost)
  function sanitizeCustomerBill(bill, shop) {
    const b = bill || {};
    const s = shop || {};
    return {
      billId: b.billId || "",
      shopName: s.name || "Bhabhi Sarees",
      shopAddress: s.address || "Satkodi Complex 2, Ramgarh Thana Chowk, Ramgarh Cantonment, Jharkhand 829122",
      shopWhatsApp: s.whatsapp || "918797985306",
      gstin: s.gstin || "",
      customerName: b.customerName || "Valued Customer",
      customerPhone: b.customerPhone || "",
      items: (b.items || []).map((it) => ({
        name: it.name,
        qty: it.qty,
        mrp: it.mrp,
        price: it.price
      })),
      mrpTotal: b.mrpTotal || 0,
      netPayable: b.netPayable || 0,
      totalSaved: b.totalSaved || 0,
      earnedCredits: b.earnedCredits || 0,
      earnedWorth: b.earnedWorth || 0,
      redeemedCredits: b.redeemedCredits || 0,
      paymentMode: b.paymentMode || "CASH",
      paymentStatus: b.paymentStatus || "PAID",
      utrId: b.utrId || "",
      billCreatedAt: b.billCreatedAt || null,
      paymentVerifiedAt: b.paymentVerifiedAt || null,
      exchangeQrPayload: `EXCH|${b.shopId || "bhabhi_sarees"}|${b.billId || ""}`
    };
  }

  // 8. SAAS PLAN & 7-DAY READ-ONLY GRACE WINDOW
  function evaluateShopPlan(shop, nowMs) {
    const s = shop || {};
    const planType = s.planType || "LIFETIME_FREE";
    if (planType === "LIFETIME_FREE") {
      return {
        planType,
        status: "ACTIVE",
        daysLeft: Infinity,
        canWrite: true,
        canExport: true
      };
    }
    const now = Number(nowMs || Date.now());
    const expiresAt = Number(s.expiresAtMs || (now + 365 * DAY_MS));
    const daysLeft = Math.ceil((expiresAt - now) / DAY_MS);
    if (daysLeft > 0) {
      return { planType, status: "ACTIVE", daysLeft, canWrite: true, canExport: true };
    }
    if (daysLeft > -7) {
      return { planType, status: "READ_ONLY_GRACE", daysLeft, canWrite: false, canExport: true };
    }
    return { planType, status: "LOCKED", daysLeft, canWrite: false, canExport: false };
  }

  // 9. OPTIONAL GST + SECTION 44AD TAX/ITR ESTIMATOR
  function estimateTaxAndItr(bills, expenses, gstMode) {
    const billList = Array.isArray(bills) ? bills : [];
    const expList = Array.isArray(expenses) ? expenses : [];
    const mode = String(gstMode || "UNREGISTERED").toUpperCase();

    let grossSales = 0;
    let digitalSales = 0;
    let cashSales = 0;

    for (let i = 0; i < billList.length; i++) {
      const b = billList[i] || {};
      const amt = Math.max(0, round2(b.netPayable || 0));
      grossSales = round2(grossSales + amt);
      if (String(b.paymentMode || "CASH").toUpperCase() === "CASH") {
        cashSales = round2(cashSales + amt);
      } else {
        digitalSales = round2(digitalSales + amt);
      }
    }

    let totalExpenses = 0;
    for (let i = 0; i < expList.length; i++) {
      totalExpenses = round2(totalExpenses + Math.max(0, round2((expList[i] || {}).amount || 0)));
    }

    let gstPayable = 0;
    if (mode === "COMPOSITION") {
      gstPayable = round2(grossSales * 0.01);
    } else if (mode === "REGULAR") {
      gstPayable = round2(grossSales * 0.05);
    }

    const netProfit = round2(grossSales - totalExpenses - gstPayable);
    const sec44adIncome = round2(digitalSales * 0.06 + cashSales * 0.08);

    return {
      gstMode: mode,
      grossSales,
      digitalSales,
      cashSales,
      totalExpenses,
      gstPayable,
      netProfit,
      sec44adIncome
    };
  }

  // 10. IN-APP UPDATE CHECKER
  function compareVersions(currentCode, latestManifest) {
    const cur = Math.max(0, Math.floor(Number(currentCode || 1)));
    const m = latestManifest || {};
    const lat = Math.max(0, Math.floor(Number(m.versionCode || 1)));
    return {
      updateAvailable: lat > cur,
      currentCode: cur,
      latestCode: lat,
      versionName: String(m.versionName || `2.0.${lat}`),
      apkUrl: String(m.apkUrl || ""),
      notes: String(m.notes || "Latest V2 features & stability fixes")
    };
  }

  return {
    encodePartCode,
    decodePartCode,
    parseTagText,
    computeCharmPrice,
    buildTagPrintPayload,
    calculateLoyalty,
    createBillRecord,
    checkVerificationTimeout,
    reconcileUpiPayment,
    sanitizeCustomerBill,
    evaluateShopPlan,
    estimateTaxAndItr,
    compareVersions,
    sanitizePhone,
    round2
  };
});
