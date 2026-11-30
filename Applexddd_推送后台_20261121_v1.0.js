'use strict';

self.addEventListener('push', event => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  if (!message || !['birthday', 'course'].includes(message.kind) ||
      typeof message.title !== 'string' || !message.title.trim() ||
      typeof message.body !== 'string' || !message.body.trim() ||
      typeof message.tag !== 'string' || !message.tag.trim()) return;

  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body,
    tag: message.tag,
    icon: new URL('./icon-192.png', self.registration.scope).href
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const scope = new URL(self.registration.scope);
    const app = new URL('./index.html', scope);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      const url = new URL(client.url);
      if (url.origin === app.origin && (url.pathname === app.pathname || url.pathname === scope.pathname)) {
        try {
          await client.focus();
          return;
        } catch {}
      }
    }
    await self.clients.openWindow(app.href);
  })());
});
