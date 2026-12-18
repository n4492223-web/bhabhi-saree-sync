/* ChitKriti (चित्कृति) - Owner/Staff 2FA, Device/Password Approvals, 60-Day Reminders, Monthly Validity Popup, GPS Attendance & Performance Dashboard */
(function () {
  if (window.ChitKritiStaffOps) return;

  const OPS_STORE = "ck_staff_ops_v1";
  const DEV_STORE = "ck_device_id_v1";
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  function getDeviceId() {
    let id = localStorage.getItem(DEV_STORE);
    if (!id) {
      const rnd = Math.random().toString(36).slice(2, 8).toUpperCase();
      id = "DEV-" + rnd + "-" + Date.now().toString(36).slice(-4).toUpperCase();
      try { localStorage.setItem(DEV_STORE, id); } catch (_) {}
    }
    return id;
  }

  function getDeviceLabel() {
    const ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) return "Android Phone";
    if (/iPhone|iPad/i.test(ua)) return "iPhone / iPad";
    if (/Windows/i.test(ua)) return "Windows PC";
    if (/Mac/i.test(ua)) return "Mac Browser";
    return "Web Browser";
  }

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // ---- Pure WebCrypto RFC-6238 TOTP (shared for Owners & Superadmin) ----
  function genSecret(len = 20) {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    let out = "";
    for (let i = 0; i < arr.length; i++) out += B32[arr[i] % 32];
    return out;
  }
  function b32Bytes(b32) {
    const clean = String(b32 || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    let bits = 0, val = 0;
    const out = [];
    for (let i = 0; i < clean.length; i++) {
      val = (val << 5) | B32.indexOf(clean[i]);
      bits += 5;
      if (bits >= 8) { out.push((val >>> (bits - 8)) & 0xff); bits -= 8; }
    }
    return new Uint8Array(out);
  }
  async function totpAt(secret, step) {
    const buf = new ArrayBuffer(8);
    const v = new DataView(buf);
    v.setUint32(4, step >>> 0, false);
    v.setUint32(0, Math.floor(step / 0x100000000), false);
    const key = await crypto.subtle.importKey("raw", b32Bytes(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
    const off = sig[sig.length - 1] & 0x0f;
    const bin = ((sig[off] & 0x7f) << 24) | ((sig[off + 1] & 0xff) << 16) | ((sig[off + 2] & 0xff) << 8) | (sig[off + 3] & 0xff);
    return String(bin % 1000000).padStart(6, "0");
  }
  async function verifyTotp(secret, code) {
    const clean = String(code || "").replace(/\D/g, "");
    if (clean.length !== 6 || !secret) return false;
    const now = Math.floor(Date.now() / 30000);
    for (const d of [-1, 0, 1]) {
      if ((await totpAt(secret, now + d)) === clean) return true;
    }
    return false;
  }

  // ---- Haversine distance in meters (₹0 GPS geofence) ----
  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = x => (x * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function loadOps() {
    try {
      const raw = JSON.parse(localStorage.getItem(OPS_STORE) || "null");
      if (raw && typeof raw === "object") return raw;
    } catch (_) {}
    return {
      shopPin: { lat: null, lng: null, radiusM: 100, label: "Main Shop" },
      keepSignedInWebOwner: true,
      autoPresencePing: true,
      ownerTotp: { enabled: false, secret: "", enrolledAt: null },
      profiles: {},          // uid -> { passwordChangedAt, approvedDevices:[], status, lastValidMonth, monthlyConfirmedAt, shiftStart, shiftEnd }
      pendingApprovals: [],  // { id, type:'device'|'password', uid, name, deviceId, deviceLabel, ts, status:'pending'|'approved'|'rejected' }
      attendance: []         // { id, uid, name, date, signIn, signInAuto, signOut, signOutAuto, lat, lng, distM, state:'IN_SHOP'|'AWAY', pings:[] }
    };
  }

  function saveOps(o) {
    try { localStorage.setItem(OPS_STORE, JSON.stringify(o)); } catch (_) {}
  }

  function getUsers() {
    if (typeof window.state !== "undefined" && Array.isArray(window.state.users)) return window.state.users;
    return [];
  }

  function ensureProfile(ops, u) {
    if (!ops.profiles[u.uid]) {
      ops.profiles[u.uid] = {
        passwordChangedAt: new Date(Date.now() - 25 * 86400000).toISOString(),
        approvedDevices: [],
        status: "active",
        lastValidMonth: "",
        monthlyConfirmedAt: "",
        shiftStart: "10:00",
        shiftEnd: "21:00"
      };
    }
    return ops.profiles[u.uid];
  }

  function passwordAgeDays(iso) {
    if (!iso) return 0;
    const ms = Date.now() - new Date(iso).getTime();
    return Math.max(0, Math.floor(ms / 86400000));
  }

  function passwordBadge(days) {
    if (days >= 60) return { cls: "cko-bad", text: `OVERDUE (${days}/60d) — Rotate Now`, level: "overdue" };
    if (days >= 58) return { cls: "cko-warn", text: `Due in ${60 - days}d (${days}/60d)`, level: "urgent" };
    if (days >= 53) return { cls: "cko-warn", text: `Reminder: ${60 - days}d left`, level: "soon" };
    return { cls: "cko-ok", text: `Valid (${days}/60d)`, level: "ok" };
  }

  function currentMonthKey() {
    return new Date().toISOString().slice(0, 7);
  }
  function todayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  function requestGps() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("GPS not supported in this browser."));
      navigator.geolocation.getCurrentPosition(
        pos => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0) }),
        err => reject(new Error(err.message || "Location permission denied")),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
      );
    });
  }

  function recordAttendancePing(uid, name, mode) {
    // mode: 'signin' | 'signout' | 'bill' | 'heartbeat'
    return requestGps().then(pos => {
      const ops = loadOps();
      const pin = ops.shopPin;
      const distM = (pin && pin.lat !== null && pin.lng !== null)
        ? Math.round(haversineMeters(pin.lat, pin.lng, pos.lat, pos.lng))
        : null;
      const inShop = distM === null ? true : distM <= (Number(pin.radiusM) || 100);
      const tKey = todayKey();
      const nowIso = new Date().toISOString();

      let rec = ops.attendance.find(r => r.uid === uid && r.date === tKey);
      if (!rec) {
        rec = {
          id: "ATT-" + Date.now().toString(36),
          uid, name, date: tKey,
          signIn: nowIso,
          signInAuto: mode !== "signin",
          signOut: null,
          signOutAuto: false,
          lat: pos.lat, lng: pos.lng, distM,
          state: inShop ? "IN_SHOP" : "AWAY",
          pings: []
        };
        ops.attendance.unshift(rec);
      } else {
        rec.lat = pos.lat;
        rec.lng = pos.lng;
        rec.distM = distM;
        rec.state = inShop ? "IN_SHOP" : "AWAY";
        if (mode === "signout") {
          rec.signOut = nowIso;
          rec.signOutAuto = false;
        } else if ((mode === "bill" || mode === "heartbeat") && inShop) {
          // Auto-update last known in-shop time as candidate auto sign-out
          rec.lastInShop = nowIso;
        }
      }
      rec.pings = Array.isArray(rec.pings) ? rec.pings : [];
      rec.pings.unshift({ ts: nowIso, mode, lat: pos.lat, lng: pos.lng, distM, state: rec.state });
      rec.pings = rec.pings.slice(0, 40);
      ops.attendance = ops.attendance.slice(0, 250);
      saveOps(ops);
      return { ok: true, rec, distM, inShop, pos };
    });
  }

  // Monthly Validity Card-by-Card Popup
  function openMonthlyValidityPopup(onDone) {
    const ops = loadOps();
    const staff = getUsers().filter(u => u.role === "staff");
    if (!staff.length) { alert("No staff accounts found."); return; }
    let idx = 0;

    let ov = document.getElementById("ckValOv");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "ckValOv";
      ov.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(4,10,26,0.82);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(ov);
    }

    function draw() {
      const u = staff[idx];
      if (!u) { ov.remove(); if (onDone) onDone(); return; }
      const prof = ensureProfile(ops, u);
      saveOps(ops);
      const days = passwordAgeDays(prof.passwordChangedAt);
      const pBadge = passwordBadge(days);
      const bills = (typeof window.state !== "undefined" && Array.isArray(window.state.bills))
        ? window.state.bills.filter(b => b.staffName === u.name || b.staffUid === u.uid)
        : [];
      const monthAtt = ops.attendance.filter(r => r.uid === u.uid && r.date.startsWith(currentMonthKey())).length;
      const initials = (u.name || "S").split(" ").map(p => p[0] || "").join("").slice(0, 2).toUpperCase();

      ov.innerHTML = `
        <div style="width:min(420px,100%);background:#fffdf8;border:2px solid #d4af37;border-radius:22px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,0.45);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <span style="font-size:11px;font-weight:800;letter-spacing:1px;color:#0b1f4d;background:#fef3c7;padding:3px 9px;border-radius:999px;">MONTHLY STAFF CHECK • ${idx + 1}/${staff.length}</span>
            <button type="button" id="ckValClose" style="background:none;border:none;font-size:20px;cursor:pointer;color:#475569;">×</button>
          </div>
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
            <div style="width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,#040a1a,#153275);color:#fde68a;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:18px;border:2px solid #d4af37;">${esc(initials)}</div>
            <div>
              <div style="font-size:17px;font-weight:900;color:#0f172a;">${esc(u.name)}</div>
              <div style="font-size:12px;color:#475569;">${esc(u.phone || "No phone")} • Approved devices: ${(prof.approvedDevices || []).length}</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;font-size:12px;">
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px;"><div style="color:#64748b;font-size:11px;">Days Present</div><strong>${monthAtt} days</strong></div>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px;"><div style="color:#64748b;font-size:11px;">Bills Closed</div><strong>${bills.length} bills</strong></div>
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px;grid-column:1/-1;"><div style="color:#64748b;font-size:11px;">Password Rotation Status</div><strong style="color:${pBadge.level === "ok" ? "#166534" : pBadge.level === "overdue" ? "#b91c1c" : "#92400e"};">${esc(pBadge.text)}</strong></div>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="ckValConfirm" style="flex:1.2;background:linear-gradient(135deg,#071434,#153275);color:#fde68a;border:1px solid #d4af37;border-radius:999px;padding:10px;font-weight:800;cursor:pointer;">✅ Confirm Active</button>
            <button type="button" id="ckValRevoke" style="flex:1;background:#fee2e2;color:#991b1b;border:1px solid #fecaca;border-radius:999px;padding:10px;font-weight:800;cursor:pointer;">⛔ Pause / Revoke</button>
          </div>
        </div>
      `;
      document.getElementById("ckValClose").onclick = () => { ov.remove(); if (onDone) onDone(); };
      document.getElementById("ckValConfirm").onclick = () => {
        const fresh = loadOps();
        const pr = ensureProfile(fresh, u);
        pr.status = "active";
        pr.lastValidMonth = currentMonthKey();
        pr.monthlyConfirmedAt = new Date().toISOString();
        saveOps(fresh);
        idx++;
        draw();
      };
      document.getElementById("ckValRevoke").onclick = () => {
        const fresh = loadOps();
        const pr = ensureProfile(fresh, u);
        pr.status = "paused";
        pr.approvedDevices = [];
        saveOps(fresh);
        idx++;
        draw();
      };
    }
    draw();
  }

  function renderInto(hostEl) {
    if (!hostEl) return;
    if (!document.getElementById("ckOpsStyles")) {
      const st = document.createElement("style");
      st.id = "ckOpsStyles";
      st.textContent = `
        .cko-wrap { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif; color: #0f172a; }
        .cko-card { background: #fffdf8; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 8px 24px rgba(4,11,30,0.06); margin-bottom: 14px; }
        .cko-head { background: linear-gradient(135deg, #040a1a, #0b1f4d); color: #fff; padding: 12px 16px; border-bottom: 2px solid #d4af37; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
        .cko-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; padding: 14px; }
        .cko-sub { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; font-size: 12.5px; }
        .cko-btn { background: linear-gradient(135deg, #fde68a, #d4af37); color: #040a1a; border: none; border-radius: 999px; padding: 7px 13px; font-weight: 800; font-size: 12px; cursor: pointer; }
        .cko-btn-dark { background: #0b1f4d; color: #fde68a; border: 1px solid #d4af37; border-radius: 999px; padding: 6px 12px; font-weight: 700; font-size: 11.5px; cursor: pointer; }
        .cko-ok { background: #dcfce7; color: #166534; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; }
        .cko-warn { background: #fef3c7; color: #92400e; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; }
        .cko-bad { background: #fee2e2; color: #991b1b; padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 800; }
        .cko-table { width: 100%; border-collapse: collapse; font-size: 12px; }
        .cko-table th { background: #0b1f4d; color: #fde68a; text-align: left; padding: 7px 9px; white-space: nowrap; }
        .cko-table td { padding: 7px 9px; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
      `;
      document.head.appendChild(st);
    }

    const ops = loadOps();
    const users = getUsers();
    const staff = users.filter(u => u.role === "staff");
    const pending = ops.pendingApprovals.filter(p => p.status === "pending");
    const reminderAlerts = staff.map(u => ({ u, days: passwordAgeDays(ensureProfile(ops, u).passwordChangedAt) })).filter(x => x.days >= 53);
    saveOps(ops);

    const bills = (typeof window.state !== "undefined" && Array.isArray(window.state.bills)) ? window.state.bills : [];
    const pin = ops.shopPin;
    const pinTxt = (pin && pin.lat !== null) ? `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)} (±${pin.radiusM}m)` : "Not pinned yet";

    hostEl.innerHTML = `
      <div class="cko-wrap">
        ${reminderAlerts.length ? `
          <div style="background:#fffbeb;border:1px solid #f59e0b;border-left:5px solid #d97706;border-radius:12px;padding:10px 14px;margin-bottom:12px;font-size:12.5px;">
            <strong>🔔 60-Day Password Rotation Reminders:</strong>
            ${reminderAlerts.map(a => `<span class="${passwordBadge(a.days).cls}" style="margin-left:6px;">${esc(a.u.name)}: ${passwordBadge(a.days).text}</span>`).join("")}
          </div>
        ` : ""}

        <div class="cko-card">
          <div class="cko-head">
            <div>
              <div style="font-size:15.5px;font-weight:900;color:#fde68a;">👥 Staff Monitor, 2FA &amp; GPS Attendance</div>
              <div style="font-size:11px;color:#cbd5e1;">Owner TOTP + OTP Password Reset • Device &amp; Password Approvals • 60-Day Reminders • Built-In GPS + Free Google Maps</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="cko-btn" id="ckoMonthlyPopupBtn">📋 Monthly Validity Popup</button>
              <button type="button" class="cko-btn-dark" id="ckoExportPayrollBtn">⬇ Payroll CSV</button>
            </div>
          </div>

          <div class="cko-grid">
            <!-- OWNER GOOGLE AUTHENTICATOR 2FA + SESSION RULE -->
            <div class="cko-sub">
              <div style="font-weight:800;color:#0b1f4d;margin-bottom:6px;">1. Owner Google Authenticator 2FA</div>
              ${!ops.ownerTotp.enabled ? `
                <div style="font-size:11.5px;color:#475569;margin-bottom:8px;">Protects financial margins, backups, staff approvals &amp; password changes (requires <strong>OTP + TOTP</strong>).</div>
                <button type="button" class="cko-btn-dark" id="ckoOwnerTotpStart">➕ Enable Owner 2FA</button>
                <div id="ckoOwnerTotpBox" style="display:none;margin-top:8px;">
                  <div id="ckoOwnerQr" style="background:#fff;padding:6px;border:1px solid #cbd5e1;border-radius:8px;display:inline-block;"></div>
                  <div style="font-size:10.5px;margin:4px 0;">Secret: <code id="ckoOwnerSec"></code></div>
                  <div style="display:flex;gap:6px;">
                    <input id="ckoOwnerCode" type="text" maxlength="6" placeholder="6-digit code" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:5px 8px;" />
                    <button type="button" class="cko-btn" id="ckoOwnerConfirm">Verify</button>
                  </div>
                </div>
              ` : `
                <div style="color:#166534;font-weight:700;margin-bottom:6px;">✅ Owner 2FA Active (Google Authenticator)</div>
                <div style="font-size:11px;color:#475569;margin-bottom:6px;">All Owner password changes require <strong>OTP + Authenticator TOTP</strong>.</div>
              `}
              <label style="display:flex;align-items:center;gap:6px;margin-top:10px;font-size:11.5px;cursor:pointer;">
                <input type="checkbox" id="ckoKeepSignedIn" ${ops.keepSignedInWebOwner ? "checked" : ""} />
                <span>Keep Owner signed in on Website (App always stays signed in)</span>
              </label>
              <div id="ckoTotpMsg" style="font-size:11px;margin-top:6px;color:#334155;"></div>
            </div>

            <!-- SHOP GPS PIN & GOOGLE MAPS GEOFENCE -->
            <div class="cko-sub">
              <div style="font-weight:800;color:#0b1f4d;margin-bottom:6px;">2. Shop GPS Pin &amp; Google Maps (₹0)</div>
              <div style="font-size:11.5px;color:#334155;margin-bottom:6px;">Current Pin: <strong>${esc(pinTxt)}</strong></div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                <button type="button" class="cko-btn-dark" id="ckoSetPinBtn">📍 Use My GPS as Shop Pin</button>
                ${pin && pin.lat !== null ? `<a href="https://www.google.com/maps?q=${pin.lat},${pin.lng}" target="_blank" rel="noopener noreferrer" class="cko-btn-dark" style="text-decoration:none;">Open Map ↗</a>` : ""}
              </div>
              <div style="display:flex;align-items:center;gap:6px;font-size:11.5px;">
                <label>Geofence Radius:</label>
                <select id="ckoRadiusSel" style="border:1px solid #cbd5e1;border-radius:6px;padding:3px 6px;">
                  <option value="50" ${pin.radiusM === 50 ? "selected" : ""}>50 m</option>
                  <option value="100" ${pin.radiusM === 100 ? "selected" : ""}>100 m</option>
                  <option value="150" ${pin.radiusM === 150 ? "selected" : ""}>150 m</option>
                </select>
              </div>
              <label style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:11.5px;cursor:pointer;">
                <input type="checkbox" id="ckoAutoPing" ${ops.autoPresencePing ? "checked" : ""} />
                <span>20–30 min shift-hour IN_SHOP presence check</span>
              </label>
              <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
                <button type="button" class="cko-btn" id="ckoPunchIn">▶ Sign In (GPS)</button>
                <button type="button" class="cko-btn-dark" id="ckoPunchOut">■ Sign Out (GPS)</button>
              </div>
              <div id="ckoGpsMsg" style="font-size:11px;margin-top:6px;color:#334155;"></div>
            </div>

            <!-- PENDING DEVICE & PASSWORD APPROVALS -->
            <div class="cko-sub">
              <div style="font-weight:800;color:#0b1f4d;margin-bottom:6px;">3. Pending Staff Approvals (${pending.length})</div>
              <div style="font-size:11px;color:#475569;margin-bottom:6px;">Staff password changes &amp; new phones require explicit Owner approval.</div>
              ${pending.length ? pending.map(p => `
                <div style="background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:7px;margin-bottom:6px;font-size:11.5px;">
                  <strong>${esc(p.name)}</strong> • <span class="cko-warn">${p.type === "device" ? "New Device" : "Password Change"}</span>
                  <div style="font-size:10.5px;color:#64748b;">${esc(p.deviceLabel || "")} ${esc(p.deviceId || "")}</div>
                  <div style="display:flex;gap:5px;margin-top:5px;">
                    <button type="button" class="cko-btn" data-app="${esc(p.id)}" data-act="approve" style="padding:3px 9px;font-size:11px;">Approve</button>
                    <button type="button" class="cko-btn-dark" data-app="${esc(p.id)}" data-act="reject" style="padding:3px 9px;font-size:11px;background:#fee2e2;color:#991b1b;border-color:#fecaca;">Reject</button>
                  </div>
                </div>
              `).join("") : `<div style="font-size:11.5px;color:#64748b;">No pending device or password requests.</div>`}
              <div style="margin-top:8px;font-size:10.5px;color:#64748b;">This device: <code>${esc(getDeviceId())}</code> (${esc(getDeviceLabel())})</div>
            </div>
          </div>
        </div>

        <!-- LIVE STAFF PERFORMANCE DASHBOARD -->
        <div class="cko-card">
          <div class="cko-head" style="padding:10px 16px;">
            <div style="font-size:14px;font-weight:900;color:#fde68a;">📊 Live Staff Performance Dashboard</div>
            <select id="ckoPeriod" style="border-radius:999px;padding:4px 10px;font-size:11.5px;border:1px solid #d4af37;background:#0b1f4d;color:#fde68a;font-weight:700;">
              <option value="month" selected>This Month</option>
              <option value="week">Last 7 Days</option>
              <option value="today">Today</option>
            </select>
          </div>
          <div style="overflow-x:auto;padding:12px;">
            <table class="cko-table">
              <thead>
                <tr>
                  <th>Staff Name</th>
                  <th>Status</th>
                  <th>Password Age</th>
                  <th>Days Present</th>
                  <th>Bills Closed</th>
                  <th>Sales Value</th>
                  <th>Avg Bill</th>
                  <th>Monthly Check</th>
                </tr>
              </thead>
              <tbody id="ckoPerfRows"></tbody>
            </table>
          </div>
        </div>

        <!-- ATTENDANCE & GOOGLE MAPS LOG -->
        <div class="cko-card">
          <div class="cko-head" style="padding:10px 16px;">
            <div style="font-size:14px;font-weight:900;color:#fde68a;">🗺️ Attendance &amp; Google Maps Log</div>
          </div>
          <div style="overflow-x:auto;padding:12px;">
            <table class="cko-table">
              <thead>
                <tr><th>Date</th><th>Staff</th><th>Sign In</th><th>Sign Out</th><th>Presence</th><th>Distance</th><th>Map</th></tr>
              </thead>
              <tbody>
                ${ops.attendance.slice(0, 15).map(r => {
                  const si = r.signIn ? r.signIn.slice(11, 16) + (r.signInAuto ? " (Auto)" : "") : "—";
                  const so = r.signOut ? r.signOut.slice(11, 16) : (r.lastInShop ? r.lastInShop.slice(11, 16) + " (Auto)" : "Open");
                  return `<tr>
                    <td>${esc(r.date)}</td>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td>${esc(si)}</td>
                    <td>${esc(so)}</td>
                    <td><span class="${r.state === "IN_SHOP" ? "cko-ok" : "cko-warn"}">${esc(r.state)}</span></td>
                    <td>${r.distM !== null && r.distM !== undefined ? r.distM + " m" : "—"}</td>
                    <td>${r.lat != null ? `<a href="https://www.google.com/maps?q=${r.lat},${r.lng}" target="_blank" rel="noopener noreferrer" style="color:#153275;font-weight:700;">Map ↗</a>` : "—"}</td>
                  </tr>`;
                }).join("") || `<tr><td colspan="7" style="color:#64748b;">No attendance records yet. Use Sign In (GPS) above to log your first shift.</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    function drawPerf() {
      const period = document.getElementById("ckoPeriod").value;
      const now = Date.now();
      const tKey = todayKey();
      const mKey = currentMonthKey();
      const rows = (staff.length ? staff : users).map(u => {
        const pr = ensureProfile(ops, u);
        const days = passwordAgeDays(pr.passwordChangedAt);
        const pBadge = passwordBadge(days);
        const uBills = bills.filter(b => {
          const matchUser = b.staffUid === u.uid || b.staffName === u.name;
          if (!matchUser) return false;
          const bd = String(b.date || "");
          if (period === "today") return bd.startsWith(tKey);
          if (period === "week") return bd && (now - new Date(bd).getTime()) <= 7 * 86400000;
          return bd.startsWith(mKey);
        });
        const totalSales = uBills.reduce((s, b) => s + (Number(b.total) || 0), 0);
        const avgBill = uBills.length ? Math.round(totalSales / uBills.length) : 0;
        const attDays = ops.attendance.filter(r => r.uid === u.uid && (period === "today" ? r.date === tKey : period === "week" ? (now - new Date(r.date).getTime()) <= 7 * 86400000 : r.date.startsWith(mKey))).length;
        const valid = pr.lastValidMonth === mKey;
        return `<tr>
          <td><strong>${esc(u.name)}</strong><div style="font-size:10.5px;color:#64748b;">${esc(u.role)}</div></td>
          <td><span class="${pr.status === "paused" ? "cko-bad" : "cko-ok"}">${esc(pr.status || "active")}</span></td>
          <td><span class="${pBadge.cls}">${esc(pBadge.text)}</span></td>
          <td>${attDays}</td>
          <td>${uBills.length}</td>
          <td><strong>₹${totalSales.toLocaleString("en-IN")}</strong></td>
          <td>₹${avgBill.toLocaleString("en-IN")}</td>
          <td><span class="${valid ? "cko-ok" : "cko-warn"}">${valid ? "Confirmed" : "Pending"}</span></td>
        </tr>`;
      });
      document.getElementById("ckoPerfRows").innerHTML = rows.join("");
    }
    drawPerf();
    document.getElementById("ckoPeriod").onchange = drawPerf;

    document.getElementById("ckoMonthlyPopupBtn").onclick = () => openMonthlyValidityPopup(() => renderInto(hostEl));
    document.getElementById("ckoKeepSignedIn").onchange = e => {
      const f = loadOps(); f.keepSignedInWebOwner = e.target.checked; saveOps(f);
    };
    document.getElementById("ckoAutoPing").onchange = e => {
      const f = loadOps(); f.autoPresencePing = e.target.checked; saveOps(f);
    };
    document.getElementById("ckoRadiusSel").onchange = e => {
      const f = loadOps(); f.shopPin.radiusM = Number(e.target.value) || 100; saveOps(f);
      renderInto(hostEl);
    };

    // Owner TOTP enrollment
    const startOwner = document.getElementById("ckoOwnerTotpStart");
    if (startOwner) {
      let pendingSec = "";
      startOwner.onclick = () => {
        pendingSec = genSecret(20);
        const uri = `otpauth://totp/ChitKriti:Owner?secret=${pendingSec}&issuer=ChitKriti`;
        document.getElementById("ckoOwnerTotpBox").style.display = "block";
        document.getElementById("ckoOwnerSec").textContent = pendingSec;
        const qr = document.getElementById("ckoOwnerQr");
        qr.innerHTML = "";
        if (typeof window.QRCode === "function") new window.QRCode(qr, { text: uri, width: 120, height: 120 });
      };
      document.getElementById("ckoOwnerConfirm").onclick = async () => {
        const msg = document.getElementById("ckoTotpMsg");
        if (await verifyTotp(pendingSec, document.getElementById("ckoOwnerCode").value)) {
          const f = loadOps();
          f.ownerTotp = { enabled: true, secret: pendingSec, enrolledAt: new Date().toISOString() };
          saveOps(f);
          renderInto(hostEl);
        } else {
          msg.style.color = "#b91c1c";
          msg.textContent = "Invalid 6-digit code. Check phone clock & retry.";
        }
      };
    }

    // GPS pin & punch buttons
    const gpsMsg = document.getElementById("ckoGpsMsg");
    document.getElementById("ckoSetPinBtn").onclick = async () => {
      gpsMsg.textContent = "Fetching current GPS…";
      try {
        const p = await requestGps();
        const f = loadOps();
        f.shopPin = { ...f.shopPin, lat: p.lat, lng: p.lng };
        saveOps(f);
        renderInto(hostEl);
      } catch (e) { gpsMsg.style.color = "#b91c1c"; gpsMsg.textContent = e.message; }
    };
    const activeUser = () => (typeof window.currentUser !== "undefined" && window.currentUser) || { uid: "u_owner", name: "Owner" };
    document.getElementById("ckoPunchIn").onclick = async () => {
      const u = activeUser();
      gpsMsg.textContent = "Marking Sign In via GPS…";
      try {
        const r = await recordAttendancePing(u.uid, u.name, "signin");
        gpsMsg.style.color = r.inShop ? "#166534" : "#92400e";
        gpsMsg.textContent = `Signed In: ${r.inShop ? "IN_SHOP" : "AWAY"} (${r.distM ?? 0} m from shop)`;
        renderInto(hostEl);
      } catch (e) { gpsMsg.style.color = "#b91c1c"; gpsMsg.textContent = e.message; }
    };
    document.getElementById("ckoPunchOut").onclick = async () => {
      const u = activeUser();
      gpsMsg.textContent = "Marking Sign Out via GPS…";
      try {
        const r = await recordAttendancePing(u.uid, u.name, "signout");
        gpsMsg.style.color = "#166534";
        gpsMsg.textContent = `Signed Out (${r.distM ?? 0} m from shop)`;
        renderInto(hostEl);
      } catch (e) { gpsMsg.style.color = "#b91c1c"; gpsMsg.textContent = e.message; }
    };

    // Pending approvals
    hostEl.querySelectorAll("[data-app]").forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-app");
        const act = btn.getAttribute("data-act");
        const f = loadOps();
        const item = f.pendingApprovals.find(x => x.id === id);
        if (item) {
          item.status = act === "approve" ? "approved" : "rejected";
          const u = users.find(x => x.uid === item.uid);
          if (u && act === "approve") {
            const pr = ensureProfile(f, u);
            if (item.type === "device" && item.deviceId && !pr.approvedDevices.includes(item.deviceId)) {
              pr.approvedDevices.push(item.deviceId);
            }
            if (item.type === "password") pr.passwordChangedAt = new Date().toISOString();
          }
          saveOps(f);
        }
        renderInto(hostEl);
      };
    });

    // Payroll CSV export
    document.getElementById("ckoExportPayrollBtn").onclick = () => {
      const mKey = currentMonthKey();
      const headers = ["Staff", "Role", "Status", "Days_Present", "Bills_Closed", "Sales_Value_Rs", "Password_Age_Days", "Monthly_Confirmed"];
      const rows = (staff.length ? staff : users).map(u => {
        const pr = ensureProfile(ops, u);
        const days = passwordAgeDays(pr.passwordChangedAt);
        const uBills = bills.filter(b => (b.staffUid === u.uid || b.staffName === u.name) && String(b.date || "").startsWith(mKey));
        const att = ops.attendance.filter(r => r.uid === u.uid && r.date.startsWith(mKey)).length;
        return [u.name, u.role, pr.status || "active", att, uBills.length, uBills.reduce((s, b) => s + (Number(b.total) || 0), 0), days, pr.lastValidMonth === mKey ? "Yes" : "Pending"];
      });
      const csv = [headers.join(","), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      a.download = `chitkriti-staff-payroll-${mKey}.csv`;
      a.click();
    };
  }

  // Optional quiet shift-hour presence ping (every 25 min when app is open)
  setInterval(() => {
    const ops = loadOps();
    if (!ops.autoPresencePing) return;
    if (typeof window.currentUser === "undefined" || !window.currentUser) return;
    if (window.currentUser.role !== "staff") return;
    recordAttendancePing(window.currentUser.uid, window.currentUser.name, "heartbeat").catch(() => {});
  }, 25 * 60 * 1000);

  window.ChitKritiStaffOps = { renderInto, openMonthlyValidityPopup, recordAttendancePing, getDeviceId };
})();
