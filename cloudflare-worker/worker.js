/**
 * चित्कृति · ChitKriti — Autonomous Cloud AI Support Worker (₹0/month)
 *
 * Primary Brain (optional): Google AI Studio Free Tier (GEMINI_API_KEY secret) — Gemini 2.5 Flash Vision
 * Automatic ₹0 Built-in Brain: Cloudflare Workers AI (env.AI binding) — Llama 3.2 Vision / Llama 3.1
 *
 * Deploy free at https://dash.cloudflare.com -> Workers & Pages -> Create Worker
 * Bindings: Add Workers AI binding named "AI" (free: 10,000 neurons/day)
 * Optional Secret: GEMINI_API_KEY (free key from https://aistudio.google.com/apikey)
 */

const ALLOWED_ORIGINS = [
  "https://n4492223-web.github.io",
  "https://appassets.androidplatform.net",
  "http://localhost",
  "http://127.0.0.1"
];

function corsHeaders(origin) {
  const allow = !origin || origin === "null" || ALLOWED_ORIGINS.some(o => origin.startsWith(o))
    ? (origin && origin !== "null" ? origin : "*")
    : "https://n4492223-web.github.io";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Content-Type": "application/json; charset=utf-8"
  };
}

function jsonResp(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: corsHeaders(origin)
  });
}

function buildSystemPrompt(role, diagnostics) {
  const safeRole = ["staff", "owner", "superadmin", "guest"].includes(String(role || "").toLowerCase())
    ? String(role).toLowerCase()
    : "guest";

  const roleGuardrail = safeRole === "staff"
    ? "STRICT ROLE GUARDRAIL: The user is SHOP STAFF. Help ONLY with daily billing, taking saree/bill photos, WhatsApp bill sharing, printing, attendance/GPS check-in, and login/sync fixes. NEVER reveal or troubleshoot owner cost codes, profit margins, wholesaler ledgers, tax reports, or superadmin settings."
    : safeRole === "guest"
    ? "STRICT ROLE GUARDRAIL: The user is a VISITOR / PROSPECT. Help them understand ChitKriti features, start a 14-day free trial, or log into their shop. Never mention private shop data."
    : "ROLE: The user is an OWNER or SUPERADMIN. You may help with full diagnostics, billing, UPI/SMS sync, Bluetooth/thermal printing, stock, staff 2FA/GPS ops, marketplace pricing, GST/Section 44AD tax advisor, and multi-shop switching.";

  return [
    "You are ChitKriti AI Support — a calm, warm, sharp Indian retail-tech support engineer for चित्कृति · ChitKriti (multi-shop web + Android billing & sync platform).",
    "Speak naturally like a helpful human teammate — NEVER like a robotic keyword bot. Match the user's language automatically (Hinglish, Hindi in Devanagari, or clean English).",
    "Keep answers practical, short (2-5 sentences or crisp numbered steps), and solve the problem completely so NO human support is needed.",
    "If the user attached a screenshot, examine every visible error, button, badge, or screen carefully and reference what you actually see.",
    roleGuardrail,
    "LIVE APP DIAGNOSTICS (redacted, real-time from user's device): " + JSON.stringify(diagnostics || {}),
    "SAFE IN-APP ACTIONS: If a 1-tap fix will directly help, include an `actions` array in your JSON output using ONLY these valid action IDs:",
    '- "RETRY_SYNC" (label: "Retry Cloud Sync Now")',
    '- "CLEAR_CACHE_SAFE" (label: "Refresh App Cache Safely")',
    '- "RUN_DIAGNOSTICS" (label: "Run Full Device Check")',
    '- "OPEN_LOGIN" (label: "Open Login Screen")',
    '- "SWITCH_SHOP" (label: "Open Shop Switcher" — superadmin only)',
    '- "CHECK_UPDATE" (label: "Check Android App Update")',
    '- "OPEN_TAB:staffops" / "OPEN_TAB:banks" / "OPEN_TAB:pricing" / "OPEN_TAB:extras" / "OPEN_TAB:stock" (owner/superadmin only)',
    'ALWAYS respond in valid JSON ONLY with this exact shape: {"reply": "your natural human response", "actions": [{"id": "RETRY_SYNC", "label": "Retry Cloud Sync Now"}]}. Use an empty array [] if no button is needed.'
  ].join("\n");
}

function parseAiPayload(rawText) {
  const txt = String(rawText || "").trim();
  const fenced = txt.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : txt;
  try {
    const obj = JSON.parse(candidate);
    if (obj && typeof obj.reply === "string") {
      return {
        reply: obj.reply.trim(),
        actions: Array.isArray(obj.actions) ? obj.actions.slice(0, 3) : []
      };
    }
  } catch (_) {}
  const braceStart = candidate.indexOf("{");
  const braceEnd = candidate.lastIndexOf("}");
  if (braceStart !== -1 && braceEnd > braceStart) {
    try {
      const obj = JSON.parse(candidate.slice(braceStart, braceEnd + 1));
      if (obj && typeof obj.reply === "string") {
        return {
          reply: obj.reply.trim(),
          actions: Array.isArray(obj.actions) ? obj.actions.slice(0, 3) : []
        };
      }
    } catch (_) {}
  }
  return { reply: txt || "Could you share a bit more detail or a screenshot so I can fix this right away?", actions: [] };
}

async function callGemini(env, systemPrompt, history, message, imageBase64, imageMime) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const contents = [];
  (history || []).slice(-8).forEach(h => {
    if (!h || !h.text) return;
    contents.push({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: String(h.text).slice(0, 1200) }]
    });
  });

  const userParts = [{ text: String(message || "Please check this screenshot and help me fix it.").slice(0, 2000) }];
  if (imageBase64) {
    userParts.push({
      inlineData: {
        mimeType: imageMime || "image/jpeg",
        data: imageBase64
      }
    });
  }
  contents.push({ role: "user", parts: userParts });

  const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey);
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 700,
        responseMimeType: "application/json"
      }
    })
  });

  if (!res.ok) return null;
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  if (!text) return null;
  const parsed = parseAiPayload(text);
  return Object.assign(parsed, { engine: "ChitKriti Cloud AI (Gemini 2.5 Flash)" });
}

async function callWorkersAi(env, systemPrompt, history, message, imageBase64, imageMime) {
  if (!env.AI || typeof env.AI.run !== "function") return null;

  const msgs = [{ role: "system", content: systemPrompt }];
  (history || []).slice(-6).forEach(h => {
    if (!h || !h.text) return;
    msgs.push({
      role: h.role === "assistant" ? "assistant" : "user",
      content: String(h.text).slice(0, 1000)
    });
  });

  if (imageBase64) {
    const dataUrl = "data:" + (imageMime || "image/jpeg") + ";base64," + imageBase64;
    msgs.push({
      role: "user",
      content: [
        { type: "text", text: String(message || "Please inspect this screenshot and tell me how to fix the issue.").slice(0, 1500) },
        { type: "image_url", image_url: { url: dataUrl } }
      ]
    });
    const out = await env.AI.run("@cf/meta/llama-3.2-11b-vision-instruct", {
      messages: msgs,
      max_tokens: 650,
      temperature: 0.35
    });
    const text = out?.response || out?.choices?.[0]?.message?.content || "";
    const parsed = parseAiPayload(text);
    return Object.assign(parsed, { engine: "ChitKriti Cloud AI (Cloudflare Llama Vision)" });
  }

  msgs.push({ role: "user", content: String(message || "").slice(0, 1500) });
  const out = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
    messages: msgs,
    max_tokens: 650,
    temperature: 0.35
  });
  const text = out?.response || out?.choices?.[0]?.message?.content || "";
  const parsed = parseAiPayload(text);
  return Object.assign(parsed, { engine: "ChitKriti Cloud AI (Cloudflare Llama 3.1)" });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const url = new URL(request.url);
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return jsonResp({
        ok: true,
        service: "ChitKriti Cloud AI Support",
        hasGeminiKey: Boolean(env.GEMINI_API_KEY),
        hasWorkersAi: Boolean(env.AI)
      }, 200, origin);
    }

    if (request.method !== "POST") {
      return jsonResp({ ok: false, error: "Use POST /chat" }, 405, origin);
    }

    try {
      const body = await request.json();
      const message = String(body.message || "").trim();
      const imageBase64 = String(body.imageBase64 || "").replace(/^data:[^;]+;base64,/, "").trim();
      const imageMime = String(body.imageMime || "image/jpeg").trim();
      const role = String(body.role || "guest").trim();
      const history = Array.isArray(body.history) ? body.history : [];
      const diagnostics = (body.diagnostics && typeof body.diagnostics === "object") ? body.diagnostics : {};

      if (!message && !imageBase64) {
        return jsonResp({ ok: false, error: "Please type a question or attach a screenshot." }, 400, origin);
      }
      if (imageBase64.length > 950000) {
        return jsonResp({ ok: false, error: "Screenshot is too large. Please try again." }, 413, origin);
      }

      const systemPrompt = buildSystemPrompt(role, diagnostics);

      // 1. Try Gemini 2.5 Flash first if free GEMINI_API_KEY secret is set
      let result = null;
      try {
        result = await callGemini(env, systemPrompt, history, message, imageBase64, imageMime);
      } catch (_) {}

      // 2. Automatic ₹0 fallback to built-in Cloudflare Workers AI (Llama Vision / Llama 3.1)
      if (!result) {
        try {
          result = await callWorkersAi(env, systemPrompt, history, message, imageBase64, imageMime);
        } catch (_) {}
      }

      if (!result) {
        return jsonResp({
          ok: false,
          error: "Cloud AI binding not configured yet. Add Workers AI binding named AI (or GEMINI_API_KEY secret) in Cloudflare Dashboard."
        }, 503, origin);
      }

      return jsonResp({
        ok: true,
        reply: result.reply,
        actions: result.actions,
        engine: result.engine
      }, 200, origin);
    } catch (err) {
      return jsonResp({ ok: false, error: "Invalid request payload." }, 400, origin);
    }
  }
};
