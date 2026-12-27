/* Phone alerts: shows an alert sent by the server, also when the app is closed. It caches nothing, so app updates are never held back. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch {}
  // every push must show something: iPhones switch alerts off for apps that receive one silently
  e.waitUntil(self.registration.showNotification(d.title || "Vortex Academy", { body: d.body || "", tag: d.tag || undefined, icon: "/logo.png", data: { n: d.n || "all" } }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const n = (e.notification.data || {}).n || "all";
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open.length) { const c = open.find(x => x.focused) || open[0]; try { await c.focus(); } catch {} c.postMessage({ type: "vx-alert", n }); return; }
    await self.clients.openWindow("/#alert=" + encodeURIComponent(n));
  })());
});
