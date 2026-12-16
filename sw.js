const APP_SCOPE = new URL(self.registration.scope);
const DEFAULT_ICON = new URL('icon.png', APP_SCOPE).href;

function scopedAsset(value) {
    try {
        const url = new URL(value || DEFAULT_ICON, APP_SCOPE);
        return url.origin === APP_SCOPE.origin && url.pathname.startsWith(APP_SCOPE.pathname)
            ? url.href
            : DEFAULT_ICON;
    } catch {
        return DEFAULT_ICON;
    }
}

self.addEventListener('install', event => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
    let payload = {};
    try {
        const parsed = event.data ? event.data.json() : {};
        payload = parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
        payload = { body: event.data?.text() || '' };
    }

    const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
    event.waitUntil(self.registration.showNotification(payload.title || 'OddZone Bet', {
        body: payload.body || 'A match update is ready.',
        icon: scopedAsset(payload.icon),
        badge: scopedAsset(payload.badge),
        tag: payload.tag || 'oddzone-match',
        data: {
            ...data,
            url: data.url || payload.url || './'
        },
        renotify: false
    }));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    const data = event.notification.data || {};
    const targetUrl = new URL(data.url || './', APP_SCOPE);
    if (targetUrl.origin !== APP_SCOPE.origin
        || !targetUrl.pathname.startsWith(APP_SCOPE.pathname)) {
        targetUrl.href = APP_SCOPE.href;
    }

    event.waitUntil((async () => {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
            const clientUrl = new URL(client.url);
            if (clientUrl.origin !== APP_SCOPE.origin
                || !clientUrl.pathname.startsWith(APP_SCOPE.pathname)) continue;
            try {
                const navigatedClient = await client.navigate(targetUrl.href);
                await (navigatedClient || client).focus();
                return;
            } catch (error) {
                console.warn('[OddZone] Could not navigate the existing app window:', error);
            }
        }
        await self.clients.openWindow(targetUrl.href);
    })());
});
