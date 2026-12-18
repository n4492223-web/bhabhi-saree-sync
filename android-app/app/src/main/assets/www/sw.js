const CACHE = "bhabhi-sarees-v3.2.0";
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll([
    "./",
    "./index.html",
    "./saas.html", "./hero_showroom.jpg",
    "./showroom_staff_easy.jpg",
    "./showroom_whatsapp_bill.jpg",
    "./showroom_stock_ocr.jpg",
    "./vastra_engine.js",
    "./v2_ui.js",
    "./chitkriti_help.js",
    "./chitkriti_control.js",
    "./marketplace_pricing.js",
    "./staff_ops.js",
    "./chitkriti_extras.js",
    "./smooth_144hz.css",
    "./shop_switcher.js",
    "./chitkriti_saas_os.js",
    "./chitkriti_wave1.js",
    "./chitkriti_wave2.js",
    "./chitkriti_wave3.js",
    "./ck_sidebar_nav.js",
    "./manifest.json",
    "./logo.png",
    "./chitkriti_logo.png",
    "./chitkriti_vo_hi.mp3",
    "./icon-192.png",
    "./qrcode.min.js"
  ])));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;
  if (e.request.url.endsWith("version.json")) {
    e.respondWith(fetch(e.request, { cache: "no-store" }).catch(() => caches.match(e.request)));
    return;
  }
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
