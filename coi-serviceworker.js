/*! coi-serviceworker v0.1.7 - Guido Zuidhof and contributors, licensed under MIT */
let coepCredentialless = false;
if (typeof window === 'undefined') {
    // ---- Yaprak: uygulama olarak yükleme + çevrimdışı önbellek ----
    // YAPRAK-SURUM-BASLA (araclar/paketle.py günceller)
    const YAPRAK_BIG = "yaprak-buyuk-8d484e7920";
    const YAPRAK_CACHE = "yaprak-65d87116b7";
    const YAPRAK_SHELL = ["./", "index.html", "manifest.webmanifest", "coi-serviceworker.js", "css/fonts.css", "css/style.css", "js/app.js", "js/audiobook.js", "js/book.js", "js/db.js", "js/dil-veri.js", "js/docs.js", "js/editor.js", "js/exe-stub.js", "js/export-assets.js", "js/export.js", "js/flipbook-runtime.js", "js/importers.js", "js/kelime.js", "js/ocr.js", "js/paginate.js", "js/shared.js", "js/tarayici.js", "js/tts.js", "js/yukle.js", "ikonlar/apple-touch-icon.png", "ikonlar/ikon-192.png", "ikonlar/ikon-512.png", "ikonlar/ikon-maskable-512.png", "ikonlar/ikon.svg", "lib/pdf.min.js", "lib/pdf.worker.min.js", "lib/jszip.min.js", "lib/mammoth.browser.min.js", "lib/lame.min.js", "lib/mp4-muxer.min.js", "lib/webm-muxer.min.js"];
    // YAPRAK-SURUM-BITIR
    const BIG = /\/(models|lib|ahenk|ikonlar)\/|fonts\.css$/;
    self.addEventListener("install", (event) => {
        self.skipWaiting();
        // uygulamanın kendisini (küçük dosyalar) hemen önbelleğe al; ses modeli ilk okumada alınır
        // (beklemeden: hizmet çalışanı hemen devreye girsin, dosyalar arkada önbelleğe alınsın)
        Promise.all(YAPRAK_SHELL.map((u) => caches.open(BIG.test(new URL(u, self.location).pathname) ? YAPRAK_BIG : YAPRAK_CACHE).then((c) => c.match(u).then((m) => m || c.add(new Request(u, { cache: "reload" })))).catch(() => {})));
    });
    self.addEventListener("activate", (event) => event.waitUntil(
        caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("yaprak-") && k !== YAPRAK_CACHE && k !== YAPRAK_BIG).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    ));
    self.addEventListener("message", (ev) => {
        if (!ev.data) {
            return;
        } else if (ev.data.type === "deregister") {
            self.registration
                .unregister()
                .then(() => {
                    return self.clients.matchAll();
                })
                .then(clients => {
                    clients.forEach((client) => client.navigate(client.url));
                });
        } else if (ev.data.type === "coepCredentialless") {
            coepCredentialless = ev.data.value;
        }
    });

    const withHeaders = (response) => {
        if (!response || response.status === 0) return response;
        const newHeaders = new Headers(response.headers);
        newHeaders.set("Cross-Origin-Embedder-Policy", coepCredentialless ? "credentialless" : "require-corp");
        if (!coepCredentialless) newHeaders.set("Cross-Origin-Resource-Policy", "cross-origin");
        newHeaders.set("Cross-Origin-Opener-Policy", "same-origin");
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers: newHeaders });
    };
    // büyük ve değişmeyen dosyalar: önce önbellek (hızlı, internetsiz); uygulama dosyaları: önce internet (güncel kalır)
    self.addEventListener("fetch", function (event) {
        const r = event.request;
        if (r.cache === "only-if-cached" && r.mode !== "same-origin") {
            return;
        }
        const url = new URL(r.url);
        const same = url.origin === self.location.origin && r.method === "GET";
        const request = (coepCredentialless && r.mode === "no-cors")
            ? new Request(r, {
                credentials: "omit",
            })
            : r;
        if (!same) {
            event.respondWith(fetch(request).then(withHeaders).catch((e) => console.error(e)));
            return;
        }
        const key = url.origin + url.pathname;          // ?kaynak=uygulama gibi ekleri yok say
        const save = (res) => {
            if (res && res.ok && res.type === "basic") { const cp = res.clone(); caches.open(BIG.test(url.pathname) ? YAPRAK_BIG : YAPRAK_CACHE).then((c) => c.put(key, cp)).catch(() => {}); }
            return res;
        };
        const fromCache = () => caches.open(BIG.test(url.pathname) ? YAPRAK_BIG : YAPRAK_CACHE).then((c) => c.match(key).then((m) => m || (r.mode === "navigate" ? c.match(self.registration.scope).then((x) => x || c.match(self.registration.scope + "index.html")) : undefined)));
        if (BIG.test(url.pathname)) {
            event.respondWith(fromCache().then((m) => m || fetch(request).then(save)).then(withHeaders).catch((e) => console.error(e)));
        } else {
            event.respondWith(fetch(request).then(save).catch(() => fromCache().then((m) => m || Response.error())).then(withHeaders));
        }
    });

} else {
    (() => {
        const reloadedBySelf = window.sessionStorage.getItem("coiReloadedBySelf");
        window.sessionStorage.removeItem("coiReloadedBySelf");
        const coepDegrading = (reloadedBySelf == "coepdegrade");

        // You can customize the behavior of this script through a global `coi` variable.
        const coi = {
            shouldRegister: () => !reloadedBySelf,
            shouldDeregister: () => false,
            coepCredentialless: () => true,
            coepDegrade: () => true,
            doReload: () => window.location.reload(),
            quiet: false,
            ...window.coi
        };

        const n = navigator;
        const controlling = n.serviceWorker && n.serviceWorker.controller;

        // Record the failure if the page is served by serviceWorker.
        if (controlling && !window.crossOriginIsolated) {
            window.sessionStorage.setItem("coiCoepHasFailed", "true");
        }
        const coepHasFailed = window.sessionStorage.getItem("coiCoepHasFailed");

        if (controlling) {
            // Reload only on the first failure.
            const reloadToDegrade = coi.coepDegrade() && !(
                coepDegrading || window.crossOriginIsolated
            );
            n.serviceWorker.controller.postMessage({
                type: "coepCredentialless",
                value: (reloadToDegrade || coepHasFailed && coi.coepDegrade())
                    ? false
                    : coi.coepCredentialless(),
            });
            if (reloadToDegrade) {
                !coi.quiet && console.log("Reloading page to degrade COEP.");
                window.sessionStorage.setItem("coiReloadedBySelf", "coepdegrade");
                coi.doReload("coepdegrade");
            }

            if (coi.shouldDeregister()) {
                n.serviceWorker.controller.postMessage({ type: "deregister" });
            }
        }

        // If we're already coi: do nothing. Perhaps it's due to this script doing its job, or COOP/COEP are
        // already set from the origin server. Also if the browser has no notion of crossOriginIsolated, just give up here.
        if (window.crossOriginIsolated !== false || !coi.shouldRegister()) return;

        if (!window.isSecureContext) {
            !coi.quiet && console.log("COOP/COEP Service Worker not registered, a secure context is required.");
            return;
        }

        // In some environments (e.g. Firefox private mode) this won't be available
        if (!n.serviceWorker) {
            !coi.quiet && console.error("COOP/COEP Service Worker not registered, perhaps due to private mode.");
            return;
        }

        n.serviceWorker.register(window.document.currentScript.src).then(
            (registration) => {
                !coi.quiet && console.log("COOP/COEP Service Worker registered", registration.scope);

                registration.addEventListener("updatefound", () => {
                    !coi.quiet && console.log("Reloading page to make use of updated COOP/COEP Service Worker.");
                    window.sessionStorage.setItem("coiReloadedBySelf", "updatefound");
                    coi.doReload();
                });

                // If the registration is active, but it's not controlling the page
                if (registration.active && !n.serviceWorker.controller) {
                    !coi.quiet && console.log("Reloading page to make use of COOP/COEP Service Worker.");
                    window.sessionStorage.setItem("coiReloadedBySelf", "notcontrolling");
                    coi.doReload();
                }
            },
            (err) => {
                !coi.quiet && console.error("COOP/COEP Service Worker failed to register:", err);
            }
        );
    })();
}
