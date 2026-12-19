'use strict';
// 푸시만 처리한다. 터미널 화면과 API 응답은 캐시에 저장하지 않는다.
self.addEventListener('push', (event) => {
  let data;
  try { data = event.data.json(); } catch (_) { return; }
  if (!/^[0-9a-f]{12}$/.test(data.id)) return;
  event.waitUntil(self.registration.showNotification(data.title || 'AI공방 — 사람 필요', {
    body: data.body, icon: '/icon.svg', tag: `ak-${data.id}-${data.kind || 'blocked'}`, data: { id: data.id },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const id = event.notification.data?.id;
  if (!/^[0-9a-f]{12}$/.test(id)) return;
  const url = new URL(`/#s=${id}`, self.location.origin).href;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      const target = await client.navigate(url);
      if (target) { await target.focus(); return; }
    }
    await self.clients.openWindow(url);
  })());
});
