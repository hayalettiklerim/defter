/* Yaprak — telefona / bilgisayara "uygulama olarak yükle" (PWA).
   Android Chrome/Edge/Samsung: tek dokunuşla yükleme penceresi açılır.
   iPhone/iPad Safari: Paylaş → Ana Ekrana Ekle adımları gösterilir.
   Yüklendikten sonra ana ekrandaki Yaprak simgesine basınca uygulama tam ekran açılır. */
'use strict';
const Yukle = (() => {
  let prompt = null;
  const $ = (q) => document.querySelector(q);
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isSamsung = /SamsungBrowser/i.test(ua);
  const isFirefox = /Firefox|FxiOS/i.test(ua);
  const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  const webOk = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  function show(on) {
    ['#btnInstall', '#btnInstallTop'].forEach((q) => { const b = $(q); if (b) b.classList.toggle('hidden', !on); });
  }
  function steps() {
    const st = (arr) => '<ol class="ins-steps">' + arr.map((t) => `<li>${t}</li>`).join('') + '</ol>';
    if (location.protocol === 'file:') {
      return `<p class="ins-warn">Şu an dosyayı doğrudan açtın (file://). Telefona uygulama olarak yüklemek için Yaprak'ı <b>GitHub Pages</b> bağlantısından aç; sonra bu düğmeye yeniden bas.</p>`;
    }
    if (isIOS) {
      return st([
        '<b>Safari</b> ile açtığından emin ol (Chrome/başka tarayıcıda da aynı menü vardır).',
        'Alttaki <b>Paylaş</b> düğmesine bas <span class="ins-ico">⬆︎</span>.',
        'Listeyi aşağı kaydırıp <b>Ana Ekrana Ekle</b>\'ye dokun.',
        'Sağ üstte <b>Ekle</b>\'ye bas. Ana ekranda <b>Yaprak</b> simgesi belirir; ona basınca uygulama açılır.',
      ]);
    }
    if (isSamsung) {
      return st(['Alttaki <b>☰ menü</b>ye bas.', '<b>Sayfayı ekle → Ana ekran</b> (ya da <b>Uygulamayı yükle</b>) seç.', 'Ana ekrandaki <b>Yaprak</b> simgesine basınca uygulama açılır.']);
    }
    if (isFirefox) {
      return st(['Sağ üstteki <b>⋮ menü</b>ye bas.', '<b>Yükle</b> ya da <b>Ana ekrana ekle</b>\'yi seç.', 'Ana ekrandaki <b>Yaprak</b> simgesine basınca uygulama açılır.']);
    }
    if (isAndroid) {
      return st(['Sağ üstteki <b>⋮ menü</b>ye bas.', '<b>Uygulamayı yükle</b> (ya da <b>Ana ekrana ekle</b>) seç ve <b>Yükle</b>\'ye bas.', 'Ana ekrandaki <b>Yaprak</b> simgesine basınca uygulama açılır.']) +
        '<p class="ins-note">Menüde görünmüyorsa sayfayı bir kez yenile; Yaprak ilk açılışta kendini hazırlar.</p>';
    }
    return st(['Adres çubuğunun sağındaki <b>yükle</b> simgesine (⊕ ya da 🖥️) bas.', 'Ya da tarayıcı menüsünden <b>Yaprak\'ı yükle / Uygulamalar → Bu siteyi uygulama olarak yükle</b>\'yi seç.', 'Masaüstündeki / başlat menüsündeki <b>Yaprak</b> simgesiyle açılır.']);
  }
  function help() {
    $('#insSteps').innerHTML = steps();
    $('#installModal').classList.add('open');
  }
  async function install() {
    if (prompt) {
      const p = prompt; prompt = null;
      p.prompt();
      try {
        const { outcome } = await p.userChoice;
        if (outcome === 'accepted') { show(false); typeof App !== 'undefined' && App.toast && App.toast('Yaprak yükleniyor… Ana ekrandaki simgesinden açabilirsin.', 5000); }
      } catch {}
      return;
    }
    help();
  }
  function init() {
    $('#insClose').onclick = () => $('#installModal').classList.remove('open');
    $('#installModal').addEventListener('click', (e) => { if (e.target.id === 'installModal') $('#installModal').classList.remove('open'); });
    ['#btnInstall', '#btnInstallTop'].forEach((q) => { const b = $(q); if (b) b.onclick = install; });
    // Hizmet çalışanı sayfayı denetliyor ama sayfa henüz çok çekirdek modunda değilse bir kez yenile (Ahenk hızlı çalışsın)
    try {
      if (webOk && navigator.serviceWorker && navigator.serviceWorker.controller && window.crossOriginIsolated === false && !sessionStorage.getItem('yaprakCoiReload')) {
        sessionStorage.setItem('yaprakCoiReload', '1'); location.reload(); return;
      }
      if (window.crossOriginIsolated) sessionStorage.removeItem('yaprakCoiReload');
    } catch {}
    if (standalone()) { document.body.classList.add('pwa'); show(false); return; }
    // Yükleme düğmesi her zaman görünür (yüklenmemişse); tarayıcı tek dokunuşla yüklemeyi desteklemiyorsa adımlar gösterilir.
    show(true);
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; show(true); });
    window.addEventListener('appinstalled', () => { prompt = null; show(false); typeof App !== 'undefined' && App.toast && App.toast('Yaprak yüklendi! Ana ekrandaki simgesine basarak açabilirsin.', 6000); });
    // GitHub Pages'te çevrimdışı önbellek + yükleme için hizmet çalışanı (coi-serviceworker) zaten kaydediliyor.
    // Başlatıcıyla (localhost, başlıklar hazır) açıldığında o kaydolmaz; yükleme için burada kaydet.
    if (webOk && 'serviceWorker' in navigator && window.crossOriginIsolated) {
      navigator.serviceWorker.getRegistration().then((r) => { if (!r) navigator.serviceWorker.register('coi-serviceworker.js').catch(() => {}); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { install, help };
})();
