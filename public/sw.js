self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { title, body, tag, url } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, {
    body, tag, icon: "/giu-192.png", data: { url }
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/admin", self.location.origin);
  if (url.origin === self.location.origin && ["/admin", "/admin/settings", "/admin/loans"].includes(url.pathname)) {
    event.waitUntil(self.clients.openWindow(url.href));
  }
});
