// Never cache the dashboard, credentials, API responses or financial records.
/// <reference lib="webworker" />
const jalsaWorker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
jalsaWorker.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.mode !== "navigate" || request.method !== "GET" ||
      url.origin !== self.location.origin || url.pathname !== "/jalsa-management") return;
  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Jalsa · Offline</title><body style="margin:12vh auto;padding:24px;max-width:420px;background:#f6f7f1;color:#115c49;font:17px/1.6 system-ui">
<h1>Kawadanga Purabosti Jalsa</h1><p>You're offline. Reconnect to load the latest report.</p>
<p lang="as">শেহতীয়া প্ৰতিবেদন চাবলৈ ইণ্টাৰনেটৰ সৈতে পুনৰ সংযোগ কৰক।</p>
<a style="color:inherit" href="/jalsa-management">Retry · পুনৰ চেষ্টা কৰক</a></body></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
  )));
});
