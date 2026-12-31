const CACHE_NAME = "tameyeh-pwa-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith("tameyeh-pwa-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;

  event.respondWith((async () => {
    try {
      return await fetch(event.request);
    } catch (error) {
      return new Response(
        "<!doctype html><html lang='ar' dir='rtl'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>طعمية</title><body style='font-family:Tahoma,Arial;text-align:center;padding:40px;background:#F5E9D5;color:#5b4030'><h2>نظام طعمية للمطاعم</h2><p>لا يوجد اتصال بالإنترنت. يرجى الاتصال بالإنترنت لاستخدام تسجيل الدخول والتحقق من الموقع والبصمة.</p></body></html>",
        { headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }
  })());
});