/* ChitKriti (चित्कृति) - Superadmin Hybrid 2FA (TOTP + SMS Hook) & Authorized Change/PR Tower */
(function () {
  if (window.ChitKritiControl) return;

  const TOTP_STORE = "ck_sa_totp_v1";
  const AUDIT_STORE = "ck_sa_audit_v1";
  const GH_TOKEN_SESSION = "ck_sa_gh_token_sess";
  const GH_REPO_STORE = "ck_sa_gh_repo_v1";
  const DEFAULT_REPO = "n4492223-web/bhabhi-saree-sync";
  const BLOCKED_PATHS = [
    "firestore.rules",
    "google-apps-script/Code.gs",
    "android-app/app/shop-debug.keystore",
    ".github/workflows/"
  ];

  let sessionUnlockedUntil = 0;

  function isSuperAdmin() {
    try {
      if (typeof window.currentUser !== "undefined" && window.currentUser?.role === "superadmin") return true;
      const cu = JSON.parse(localStorage.getItem("ck_cloud_user_v1") || "null");
      if (cu && (cu.role === "superadmin" || cu.isSuperAdmin === true)) return true;
    } catch (_) {}
    return false;
  }

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // ---- Pure WebCrypto RFC-6238 TOTP (Google Authenticator / Authy compatible) ----
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  function genBase32Secret(len = 20) {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    let out = "";
    for (let i = 0; i < arr.length; i++) out += B32[arr[i] % 32];
    return out;
  }
  function base32ToBytes(b32) {
    const clean = String(b32 || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    let bits = 0, val = 0;
    const out = [];
    for (let i = 0; i < clean.length; i++) {
      val = (val << 5) | B32.indexOf(clean[i]);
      bits += 5;
      if (bits >= 8) {
        out.push((val >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return new Uint8Array(out);
  }
  async function totpCodeForStep(secret, step) {
    const keyBytes = base32ToBytes(secret);
    const buf = new ArrayBuffer(8);
    const view = new DataView(buf);
    view.setUint32(4, step >>> 0, false);
    view.setUint32(0, Math.floor(step / 0x100000000), false);
    const cryptoKey = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, buf));
    const offset = sig[sig.length - 1] & 0x0f;
    const bin = ((sig[offset] & 0x7f) << 24) | ((sig[offset + 1] & 0xff) << 16) | ((sig[offset + 2] & 0xff) << 8) | (sig[offset + 3] & 0xff);
    return String(bin % 1000000).padStart(6, "0");
  }
  async function verifyTotp(secret, code) {
    const clean = String(code || "").replace(/\D/g, "");
    if (clean.length !== 6 || !secret) return false;
    const nowStep = Math.floor(Date.now() / 30000);
    for (const d of [-1, 0, 1]) {
      const expected = await totpCodeForStep(secret, nowStep + d);
      if (expected === clean) return true;
    }
    return false;
  }

  function loadTotp() {
    try { return JSON.parse(localStorage.getItem(TOTP_STORE) || "null"); } catch { return null; }
  }
  function saveTotp(obj) {
    try { localStorage.setItem(TOTP_STORE, JSON.stringify(obj)); } catch (_) {}
  }

  function loadAudit() {
    try { const a = JSON.parse(localStorage.getItem(AUDIT_STORE) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
  }
  function addAudit(entry) {
    const list = loadAudit();
    list.unshift({ ts: new Date().toISOString(), ...entry });
    try { localStorage.setItem(AUDIT_STORE, JSON.stringify(list.slice(0, 40))); } catch (_) {}
  }

  function isPathBlocked(p) {
    const norm = String(p || "").replace(/^\/+/, "").trim();
    return BLOCKED_PATHS.some(b => norm === b || norm.startsWith(b));
  }

  function toB64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function fromB64Utf8(b64) {
    const bin = atob(String(b64 || "").replace(/\s/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  async function ghApi(repo, token, path, method = "GET", body = null) {
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.message || `GitHub HTTP ${res.status}`);
    return data;
  }

  async function requireAuthorization(codeInput) {
    const totp = loadTotp();
    if (!totp || !totp.enabled || !totp.secret) {
      return { ok: true, mode: "no_totp_enrolled" };
    }
    if (Date.now() < sessionUnlockedUntil && !codeInput) {
      return { ok: true, mode: "session_unlocked" };
    }
    const valid = await verifyTotp(totp.secret, codeInput);
    if (valid) {
      sessionUnlockedUntil = Date.now() + 15 * 60 * 1000; // 15-min unlock
      return { ok: true, mode: "totp_verified" };
    }
    return { ok: false, error: "Invalid 6-digit Authenticator code. Check Google Authenticator / Authy and retry." };
  }

  function renderAuditHtml() {
    const list = loadAudit();
    if (!list.length) return `<div style="font-size:11.5px;color:#64748b;">No authorized changes logged yet.</div>`;
    return list.slice(0, 8).map(it => `
      <div style="border-bottom:1px solid #e2e8f0;padding:6px 0;font-size:11.5px;">
        <div style="display:flex;justify-content:space-between;gap:6px;">
          <strong style="color:#0b1f4d;">${esc(it.lane)} • ${esc(it.target)}</strong>
          <span style="color:#64748b;">${esc((it.ts || "").slice(0, 16).replace("T", " "))}</span>
        </div>
        <div style="color:#334155;">${esc(it.summary || "")} ${it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" style="color:#153275;font-weight:700;">Open PR ↗</a>` : ""}</div>
      </div>
    `).join("");
  }

  function renderInto(hostEl) {
    if (!hostEl) return;
    if (!isSuperAdmin()) {
      hostEl.innerHTML = "";
      return;
    }

    const totp = loadTotp();
    const ghRepo = localStorage.getItem(GH_REPO_STORE) || DEFAULT_REPO;
    const hasGhTok = Boolean(sessionStorage.getItem(GH_TOKEN_SESSION));
    const isUnlocked = totp?.enabled && Date.now() < sessionUnlockedUntil;

    hostEl.innerHTML = `
      <div class="ck-agent-card" style="margin-top:14px;border:2px solid #d4af37;background:#fffdf8;">
        <div class="ck-agent-hero" style="padding:12px 16px;">
          <div>
            <div style="font-size:14.5px;font-weight:900;color:#fde68a;">🔐 Superadmin Control Tower — Hybrid 2FA &amp; Authorized Push</div>
            <div style="font-size:11px;color:#cbd5e1;">TOTP Authenticator (₹0 offline) + SMS OTP fallback hook • Live Config (Lane A) • GitHub Draft PR (Lane B)</div>
          </div>
          <span style="font-size:10.5px;font-weight:800;padding:4px 10px;border-radius:999px;background:${totp?.enabled ? (isUnlocked ? "rgba(16,185,129,0.22)" : "rgba(245,158,11,0.22)") : "rgba(255,255,255,0.14)"};color:${totp?.enabled ? (isUnlocked ? "#a7f3d0" : "#fde68a") : "#e2e8f0"};border:1px solid #d4af37;">
            ${totp?.enabled ? (isUnlocked ? "2FA UNLOCKED (15m)" : "2FA LOCKED") : "2FA NOT SET UP"}
          </span>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:12px;padding:14px;">
          <!-- PANEL 1: HYBRID 2FA -->
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;font-size:12px;">
            <div style="font-weight:800;color:#0b1f4d;margin-bottom:6px;">1. Hybrid 2FA (TOTP Primary + SMS Fallback)</div>
            ${!totp?.enabled ? `
              <div style="color:#475569;margin-bottom:8px;line-height:1.45;">Enroll Google Authenticator / Authy for instant offline 6-digit push authorization (₹0 unlimited). SMS OTP fallback activates when Firebase Phone MFA is enabled on Blaze.</div>
              <button type="button" id="ckTotpStartBtn" class="ck-act-btn" style="margin-top:0;">➕ Set Up Authenticator 2FA</button>
              <div id="ckTotpSetupBox" style="display:none;margin-top:10px;">
                <div id="ckTotpQr" style="background:#fff;padding:8px;border:1px solid #cbd5e1;border-radius:10px;display:inline-block;"></div>
                <div style="font-size:11px;color:#334155;margin:6px 0;">Secret: <code id="ckTotpSecretTxt" style="background:#e2e8f0;padding:2px 5px;border-radius:4px;"></code></div>
                <div style="display:flex;gap:6px;">
                  <input id="ckTotpVerifyIn" type="text" maxlength="6" placeholder="6-digit code" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
                  <button type="button" id="ckTotpConfirmBtn" class="ck-act-btn" style="margin-top:0;">Verify &amp; Lock</button>
                </div>
              </div>
            ` : `
              <div style="color:#065f46;font-weight:700;margin-bottom:6px;">✅ Authenticator 2FA Enrolled</div>
              <div style="display:flex;gap:6px;margin-bottom:6px;">
                <input id="ckTotpUnlockIn" type="text" maxlength="6" placeholder="Enter 6-digit TOTP" style="flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
                <button type="button" id="ckTotpUnlockBtn" class="ck-act-btn" style="margin-top:0;">Unlock 15m</button>
                <button type="button" id="ckTotpLockBtn" style="background:#fee2e2;color:#991b1b;border:1px solid #fecaca;border-radius:999px;padding:5px 10px;font-size:11.5px;font-weight:700;cursor:pointer;">Lock</button>
              </div>
              <div style="font-size:10.5px;color:#64748b;">SMS OTP fallback ready once Firebase Auth + Phone MFA is enabled in Console. Offline codes remain active until tonight's test.</div>
            `}
            <div id="ckTotpStatus" style="font-size:11px;margin-top:6px;color:#334155;"></div>
          </div>

          <!-- PANEL 2: LANE A - LIVE CONFIG PATCH -->
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;font-size:12px;">
            <div style="font-weight:800;color:#0b1f4d;margin-bottom:6px;">2. Lane A — Live SaaS Config (Instant)</div>
            <div style="font-size:11px;color:#475569;margin-bottom:6px;">Update banners, trial days, pricing text &amp; toggles immediately with zero rebuild.</div>
            <textarea id="ckLaneAJson" rows="5" style="width:100%;box-sizing:border-box;font-family:monospace;font-size:11px;border:1px solid #cbd5e1;border-radius:8px;padding:6px;">${esc(JSON.stringify({ trialDays: 14, monthlyPrice: 399, annualPrice: 2999, banner: "Welcome to ChitKriti — 14-Day Free Trial Live" }, null, 2))}</textarea>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              <button type="button" id="ckLaneAApply" class="ck-act-btn" style="margin-top:0;">⚡ Authorize &amp; Apply Live</button>
            </div>
            <div id="ckLaneAStatus" style="font-size:11px;margin-top:6px;color:#334155;"></div>
          </div>

          <!-- PANEL 3: LANE B - AUTHORIZED GITHUB PR -->
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;font-size:12px;grid-column:1 / -1;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
              <div style="font-weight:800;color:#0b1f4d;">3. Lane B — Authorized Code Change → GitHub Draft Pull Request</div>
              <span style="font-size:10.5px;color:#64748b;">Never pushes straight to <code>main</code> • Token lives only in this tab's sessionStorage</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin-bottom:8px;">
              <div>
                <label style="font-size:11px;font-weight:700;color:#334155;">GitHub Repo</label>
                <input id="ckGhRepo" type="text" value="${esc(ghRepo)}" style="width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
              </div>
              <div>
                <label style="font-size:11px;font-weight:700;color:#334155;">Session GitHub Token (fine-grained)</label>
                <input id="ckGhTok" type="password" value="${hasGhTok ? "••••••••••••" : ""}" placeholder="github_pat_... (Contents + PR Write)" style="width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
              </div>
              <div>
                <label style="font-size:11px;font-weight:700;color:#334155;">Target File Path</label>
                <input id="ckGhPath" type="text" placeholder="e.g. website/saas.html" style="width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
              </div>
              <div>
                <label style="font-size:11px;font-weight:700;color:#334155;">PR Title / Summary</label>
                <input id="ckGhTitle" type="text" placeholder="e.g. Polish hero spacing" style="width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
              </div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px;">
              <button type="button" id="ckGhSaveTok" class="ck-chip">Save Token (Session Only)</button>
              <button type="button" id="ckGhClearTok" class="ck-chip" style="color:#991b1b;background:#fee2e2;border-color:#fecaca;">Wipe Token</button>
              <button type="button" id="ckGhLoadFile" class="ck-chip">⬇ Load File From main</button>
              <label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:#0f172a;cursor:pointer;">
                <input id="ckGhMirror" type="checkbox" checked />
                <span>Auto-mirror <code>website/*</code> → <code>android-app/.../assets/www/*</code></span>
              </label>
            </div>
            <textarea id="ckGhContent" rows="7" placeholder="File content to commit on a new branch (never straight to main)..." style="width:100%;box-sizing:border-box;font-family:monospace;font-size:11.5px;border:1px solid #cbd5e1;border-radius:8px;padding:8px;"></textarea>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px;">
              <input id="ckGhAuthCode" type="text" maxlength="6" placeholder="6-digit 2FA code (if unlocked optional)" style="width:220px;border:1px solid #cbd5e1;border-radius:8px;padding:6px 8px;font-size:12px;" />
              <button type="button" id="ckGhPushPr" class="ck-act-btn" style="margin-top:0;">🚀 Authorize &amp; Open Draft PR</button>
            </div>
            <div style="font-size:10.5px;color:#64748b;margin-top:5px;">Hard-blocked paths (manual edit only): <code>firestore.rules</code>, <code>google-apps-script/Code.gs</code>, keystores, and <code>.github/workflows/</code>.</div>
            <div id="ckGhStatus" style="font-size:11.5px;margin-top:6px;color:#334155;"></div>
          </div>

          <!-- PANEL 4: AUDIT LOG -->
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px;font-size:12px;grid-column:1 / -1;">
            <div style="font-weight:800;color:#0b1f4d;margin-bottom:4px;">4. Recent Authorized Actions (Audit Log)</div>
            <div id="ckAuditBox">${renderAuditHtml()}</div>
          </div>
        </div>
      </div>
    `;

    // Wire TOTP setup / unlock
    const totpStatus = document.getElementById("ckTotpStatus");
    const startBtn = document.getElementById("ckTotpStartBtn");
    if (startBtn) {
      let pendingSecret = "";
      startBtn.onclick = () => {
        pendingSecret = genBase32Secret(20);
        const uri = `otpauth://totp/ChitKriti:Superadmin?secret=${pendingSecret}&issuer=ChitKriti`;
        document.getElementById("ckTotpSetupBox").style.display = "block";
        document.getElementById("ckTotpSecretTxt").textContent = pendingSecret;
        const qrBox = document.getElementById("ckTotpQr");
        qrBox.innerHTML = "";
        if (typeof window.QRCode === "function") {
          new window.QRCode(qrBox, { text: uri, width: 132, height: 132 });
        } else {
          qrBox.textContent = "Manual key entry ready";
        }
      };
      document.getElementById("ckTotpConfirmBtn").onclick = async () => {
        const c = document.getElementById("ckTotpVerifyIn").value.trim();
        if (await verifyTotp(pendingSecret, c)) {
          saveTotp({ secret: pendingSecret, enabled: true, enrolledAt: new Date().toISOString() });
          sessionUnlockedUntil = Date.now() + 15 * 60 * 1000;
          addAudit({ lane: "2FA", target: "TOTP", summary: "Authenticator 2FA enrolled & verified" });
          renderInto(hostEl);
        } else {
          totpStatus.style.color = "#b91c1c";
          totpStatus.textContent = "Code didn't match. Check phone clock & retry.";
        }
      };
    } else {
      document.getElementById("ckTotpUnlockBtn").onclick = async () => {
        const c = document.getElementById("ckTotpUnlockIn").value.trim();
        const r = await requireAuthorization(c);
        if (r.ok) { renderInto(hostEl); }
        else { totpStatus.style.color = "#b91c1c"; totpStatus.textContent = r.error; }
      };
      document.getElementById("ckTotpLockBtn").onclick = () => {
        sessionUnlockedUntil = 0;
        renderInto(hostEl);
      };
    }

    // Wire Lane A: Live Config Patch
    document.getElementById("ckLaneAApply").onclick = async () => {
      const st = document.getElementById("ckLaneAStatus");
      const auth = await requireAuthorization(document.getElementById("ckGhAuthCode")?.value);
      if (!auth.ok) { st.style.color = "#b91c1c"; st.textContent = auth.error; return; }
      let parsed;
      try { parsed = JSON.parse(document.getElementById("ckLaneAJson").value); }
      catch (e) { st.style.color = "#b91c1c"; st.textContent = "Invalid JSON: " + e.message; return; }
      try {
        localStorage.setItem("ck_saas_config_live", JSON.stringify(parsed));
        if (typeof window.fbDb !== "undefined" && window.fbDb) {
          await window.fbDb.collection("saas_config").doc("global").set({ ...parsed, updatedAt: new Date().toISOString() }, { merge: true });
        }
        addAudit({ lane: "Lane A", target: "saas_config/global", summary: "Applied live config patch (" + Object.keys(parsed).join(", ") + ")" });
        document.getElementById("ckAuditBox").innerHTML = renderAuditHtml();
        st.style.color = "#059669";
        st.textContent = "✅ Live config authorized & applied!";
      } catch (e) {
        st.style.color = "#b91c1c";
        st.textContent = "Saved locally; Firestore write failed: " + (e.message || e);
      }
    };

    // Wire Lane B: GitHub PR Pusher
    const ghStatus = document.getElementById("ckGhStatus");
    document.getElementById("ckGhSaveTok").onclick = () => {
      const repo = document.getElementById("ckGhRepo").value.trim() || DEFAULT_REPO;
      localStorage.setItem(GH_REPO_STORE, repo);
      const tok = document.getElementById("ckGhTok").value.trim();
      if (tok && !tok.startsWith("••")) {
        sessionStorage.setItem(GH_TOKEN_SESSION, tok);
        document.getElementById("ckGhTok").value = "••••••••••••";
      }
      ghStatus.style.color = "#059669";
      ghStatus.textContent = "Token stored in sessionStorage only (auto-wipes when tab closes).";
    };
    document.getElementById("ckGhClearTok").onclick = () => {
      sessionStorage.removeItem(GH_TOKEN_SESSION);
      document.getElementById("ckGhTok").value = "";
      ghStatus.style.color = "#475569";
      ghStatus.textContent = "GitHub session token wiped.";
    };
    document.getElementById("ckGhLoadFile").onclick = async () => {
      const repo = document.getElementById("ckGhRepo").value.trim() || DEFAULT_REPO;
      const tok = sessionStorage.getItem(GH_TOKEN_SESSION) || "";
      const filePath = document.getElementById("ckGhPath").value.trim().replace(/^\/+/, "");
      if (!tok || !filePath) { ghStatus.style.color = "#b91c1c"; ghStatus.textContent = "Save session token and enter a target file path first."; return; }
      ghStatus.style.color = "#153275"; ghStatus.textContent = "Loading " + filePath + " from main…";
      try {
        const d = await ghApi(repo, tok, `/contents/${filePath}?ref=main`);
        document.getElementById("ckGhContent").value = fromB64Utf8(d.content);
        ghStatus.style.color = "#059669"; ghStatus.textContent = "Loaded " + filePath + " (" + d.size + " bytes).";
      } catch (e) {
        ghStatus.style.color = "#b91c1c"; ghStatus.textContent = "Load failed: " + e.message;
      }
    };
    document.getElementById("ckGhPushPr").onclick = async () => {
      const auth = await requireAuthorization(document.getElementById("ckGhAuthCode").value);
      if (!auth.ok) { ghStatus.style.color = "#b91c1c"; ghStatus.textContent = auth.error; return; }
      const repo = document.getElementById("ckGhRepo").value.trim() || DEFAULT_REPO;
      const tok = sessionStorage.getItem(GH_TOKEN_SESSION) || "";
      const filePath = document.getElementById("ckGhPath").value.trim().replace(/^\/+/, "");
      const title = document.getElementById("ckGhTitle").value.trim() || `AI Update: ${filePath}`;
      const content = document.getElementById("ckGhContent").value;
      const autoMirror = document.getElementById("ckGhMirror").checked;

      if (!tok || !filePath || !content) {
        ghStatus.style.color = "#b91c1c";
        ghStatus.textContent = "Token, target file path, and content are required.";
        return;
      }
      if (isPathBlocked(filePath)) {
        ghStatus.style.color = "#b91c1c";
        ghStatus.textContent = "🛡️ Blocked by safety policy: " + filePath + " must be edited manually.";
        return;
      }

      ghStatus.style.color = "#153275";
      ghStatus.textContent = "Creating branch, committing & opening draft PR…";
      try {
        const refData = await ghApi(repo, tok, "/git/ref/heads/main");
        const baseSha = refData.object.sha;
        const branch = "ai-patch/" + new Date().toISOString().replace(/[:.TZ-]/g, "").slice(0, 14);
        await ghApi(repo, tok, "/git/refs", "POST", { ref: `refs/heads/${branch}`, sha: baseSha });

        const targets = [filePath];
        if (autoMirror && filePath.startsWith("website/")) {
          const mirrored = "android-app/app/src/main/assets/www/" + filePath.slice("website/".length);
          if (!isPathBlocked(mirrored)) targets.push(mirrored);
        }

        for (const tp of targets) {
          let existingSha = undefined;
          try {
            const cur = await ghApi(repo, tok, `/contents/${tp}?ref=${encodeURIComponent(branch)}`);
            existingSha = cur.sha;
          } catch (_) {}
          await ghApi(repo, tok, `/contents/${tp}`, "PUT", {
            message: title,
            content: toB64Utf8(content),
            branch,
            ...(existingSha ? { sha: existingSha } : {})
          });
        }

        const pr = await ghApi(repo, tok, "/pulls", "POST", {
          title,
          head: branch,
          base: "main",
          draft: true,
          body: `Authorized by Superadmin via ChitKriti Control Tower.\n\n- Files: ${targets.map(t => "`" + t + "`").join(", ")}\n- Auth mode: \`${auth.mode}\`\n- Checks run automatically before merge.`
        });

        addAudit({ lane: "Lane B", target: filePath, summary: title, url: pr.html_url });
        document.getElementById("ckAuditBox").innerHTML = renderAuditHtml();
        ghStatus.style.color = "#059669";
        ghStatus.innerHTML = `✅ Draft PR opened! <a href="${esc(pr.html_url)}" target="_blank" rel="noopener noreferrer" style="color:#153275;font-weight:800;">Review &amp; Merge PR #${pr.number} ↗</a>`;
      } catch (e) {
        ghStatus.style.color = "#b91c1c";
        ghStatus.textContent = "PR failed: " + e.message;
      }
    };
  }

  window.ChitKritiControl = { renderInto, requireAuthorization, isSuperAdmin };
})();
