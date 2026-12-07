self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

async function syncBadge(unreadCount) {
  try {
    if (typeof unreadCount === 'number' && unreadCount > 0 && self.navigator?.setAppBadge) {
      await self.navigator.setAppBadge(unreadCount);
      return;
    }
    if (self.navigator?.clearAppBadge) {
      await self.navigator.clearAppBadge();
    }
  } catch (error) {
    console.error('Badge sync failed in service worker', error);
  }
}

self.addEventListener('push', function (event) {
  if (event.data) {
    let data = {};
    try {
      data = event.data.json();
    } catch (error) {
      data = { title: 'UTT-Smart', body: event.data.text() };
    }
    const options = {
      body: data.body || 'You have a new notification.',
      icon: '/icon-192x192.png',
      vibrate: [100, 50, 100],
      badge: '/apple-touch-icon.png',
      tag: data.tag || 'taskflow-default', // Honor server tag for grouping
      renotify: Boolean(data.renotify),
      data: {
        dateOfArrival: Date.now(),
        url: data.url || '/dashboard',
      },
    };
    
    event.waitUntil(
      Promise.all([
        self.registration.showNotification(data.title || 'UTT-Smart', options),
        syncBadge(data.unreadCount),
      ]).then(() => {
        return self.clients.matchAll({ type: 'window' }).then(clients => {
          clients.forEach(client => {
            client.postMessage({ type: 'PUSH_RECEIVED' });
          });
        });
      })
    );
  }
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  
  // Build the full URL from the relative path
  let urlPath = event.notification.data?.url || '/dashboard';
  if (urlPath.startsWith('/dashboard/tasks/')) {
    const taskId = urlPath.split('/dashboard/tasks/')[1];
    urlPath = taskId ? `/dashboard?taskId=${encodeURIComponent(taskId)}` : '/dashboard';
  }
  const baseUrl = self.location.origin;
  const fullUrl = new URL(urlPath, baseUrl).href;
  
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // Try to find an existing window and navigate it
      for (const client of windowClients) {
        if (client.url.startsWith(baseUrl) && 'focus' in client) {
          // Navigate the existing window to the deep-link target
          client.postMessage({ type: 'NAVIGATE', url: urlPath });
          if ('navigate' in client) {
            return client.navigate(fullUrl).then((navigatedClient) => {
              return (navigatedClient || client).focus();
            });
          }
          return client.focus();
        }
      }
      // No existing window — open a new one
      return clients.openWindow(fullUrl);
    })
  );
});
