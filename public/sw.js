/* Church OS · service worker of the installable app.
   It only shows a "no connection" page when a page cannot be reached.
   It never stores the church's pages or anyone's data on the phone. */
const CACHE = "church-os-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" }))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then((cache) => cache.match(OFFLINE))));
});

/* A reminder sent by the church's server: shown even when the app is closed. */
self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // Unreadable: the plain reminder below.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Rappel", {
      body: message.body || "",
      tag: message.tag || "reminder",
      renotify: true,
      requireInteraction: true,
      vibrate: [200, 100, 200, 100, 400],
      icon: typeof message.icon === "string" && message.icon.startsWith("/churches/") ? message.icon : undefined,
      data: { url: typeof message.url === "string" && /^\/[a-z]{2}\//.test(message.url) ? message.url : "/fr/start" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/fr/start";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (pages) => {
      const page = pages[0];
      if (!page) return self.clients.openWindow(url);
      await page.focus();
      return page.navigate(url).catch(() => self.clients.openWindow(url));
    }),
  );
});
