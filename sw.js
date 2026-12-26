const CACHE_NAME = 'clock-v16.1';
// 清單裡的每個檔案都必須真的存在：只要有一個 404，整個 Service Worker 就會安裝失敗，
// 手機會永遠停在舊版。
const ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './icon.png'
];
const MAX_WAIT = 4000; // 網路這麼久（毫秒）沒回應，就先用上次存的版本
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

self.addEventListener('install', (e) => {
    self.skipWaiting();
    e.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
    );
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    // 網頁本體：先抓網路上的新版；離線、沒回應或伺服器出錯時，用上次存的版本
    if (e.request.mode === 'navigate') {
        const online = fetch(e.request);
        // 每一頁存在自己的網址底下，開舊版頁面（v12.html 等）才不會蓋掉時鐘的離線版
        const store = online.then((res) => {
            if (!res.ok) return;
            const copy = res.clone();
            return caches.open(CACHE_NAME).then((c) => c.put(e.request, copy));
        });
        const saved = () => caches.match(e.request).then((r) => r || caches.match('./index.html'));
        const fresh = online.then((res) => (res.status >= 500 ? saved().then((r) => r || res) : res));
        const late = new Promise((r) => setTimeout(r, MAX_WAIT)).then(saved).then((r) => r || fresh);
        e.waitUntil(store.catch(() => { }));
        e.respondWith(Promise.race([fresh, late]).catch(saved));
        return;
    }
    // Google 字型：用過一次就存起來，離線時數字長相才不會變；Google 沒回應時也不能讓整個畫面空白
    if (FONTS.test(e.request.url)) {
        const url = e.request.url;
        const font = caches.match(url, { ignoreVary: true }).then((saved) => saved
            || fetch(url, { mode: 'cors', credentials: 'omit' }).then((res) => {
                if (!res.ok) return res;
                const copy = res.clone();
                return caches.open(CACHE_NAME).then((c) => c.put(url, copy)).then(() => res, () => res);
            }));
        const noFont = new Promise((r) => setTimeout(r, MAX_WAIT))
            .then(() => new Response('', { headers: { 'content-type': 'text/css' } }));
        e.waitUntil(font.catch(() => { }));
        e.respondWith(Promise.race([font, noFont]));
        return;
    }
    e.respondWith(
        caches.match(e.request).then((response) => response || fetch(e.request))
    );
});
