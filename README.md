# 📖 Yaprak — Sesli Defter Okuyucu

TXT, PDF ve DOCX belgelerini **defter gibi sayfa çevirerek** okuyan, **sesli okuyan** ve **not tutmanı** sağlayan uygulama.
Bilgisayarda, tablette ve telefonda çalışır. İnternet gerekmez; belgeler ve notlar yalnızca bu cihazda saklanır.

## Özellikler

- **Belgeler:** TXT / MD (UTF-8 ve Türkçe Windows kodlaması), **PDF** (sayfanın birebir görüntüsü + seçilebilir metin), **DOCX** (yazı, resim, tablo ve **grafikler**), PNG/JPG.
- **Kitaplık:** Eklenen belgeler cihazda kayıtlı kalır. Kapak, okuma yüzdesi, arama, yeniden adlandırma, silme. Kaldığın sayfadan devam eder.
- **Sayfa çevirme:** İki efekt var:
  - *Kıvrılan kâğıt:* Köşeden tutup sürükle; kâğıt gerçekten kıvrılır, arkası ve gölgesi görünür. Fare köşeye gelince sayfa hafifçe kalkar, tıklayınca çevrilir.
  - *3B yaprak:* Sayfa omurga etrafında üç boyutlu döner.
- **3 boyutlu görünüm:** Defter masaya yatırılmış gibi; kapak, sayfa kalınlığı ve gölge. Eğim ve döndürme ayarlanabilir.
- **Yakınlaştırma:** Fare tekerleği, `+`/`−` tuşları, iki parmakla yakınlaştırma. Yakındayken sürükleyerek ya da **farenin orta tuşuyla** kaydırma.
- **Seslendirme:**
  - **Türkçe:** [Ahenk Cep](https://github.com/ozguradmin/ahenk-turkish-tts) — doğal, yüksek kaliteli, tamamen cihazda çalışan açık kaynak Türkçe ses modeli.
  - **İngilizce (ve istenirse Türkçe):** Tarayıcının sesleri. En kaliteli ses otomatik seçilir (Edge'deki “Natural/Online” sesler çok iyidir).
  - **Okunan kelime sarı**, okunan cümle açık sarı. Okuma ilerledikçe sayfa kendiliğinden çevrilir.
  - Herhangi bir kelimeye dokun → **Buradan oku**. Kelimelerin üzerinden sürükleyerek seç → **Seçimi oku**.
- **Notlar:** Kelimeye ya da seçime not ekle, düzenle, sil; 5 renk. Notlar panelinde ara, nota git, notları `.txt` olarak indir.
- **Belgede arama** (Ctrl+F).
- **Okuma modu (okuma tableti görünümü):** Üstteki *Okuma modu* düğmesi. Sade, e-mürekkep görünümlü sayfa; kenarlara dokununca sayfa değişir (kısa yenilenme parlamasıyla), ortaya dokununca menü açılır. Üstte bölüm adı ve yüzde, altta sayfa, **bölümde ve kitapta kalan okuma süresi**. *Aa* panelinden **okuma hızın** (kelime/dk) ve siyah-beyaz görünüm ayarlanır.
- **"Buradan oku" penceresi:** Kelimeye dokununca *Buradan oku* ve **Durdur** düğmeleri, **süre** (Sınırsız, Bu sayfa, Bu bölüm, 5/10/15/30 dk) ve **okuma hızı** (0,75×–1,5×) seçimi.
- **Sesli kitap / video üretici (⋯ → Sesli kitap):** Bütün defteri, seçtiğin bölümleri ya da sayfa aralığını Ahenk sesiyle seslendirir: **MP3** (bölümler dosyanın içinde işaretli), **MP3 zip** (her bölüm ayrı dosya), **WAV** ya da **video** (sayfa çevirmeli, okunan kelime sarı; MP4, tarayıcı desteklemezse WebM). Okuma hızı, cümle ve paragraf duraklamaları, ses kalitesi ve arka plan sesi (sakin müzik / yağmur) ayarlanır.
- **Çok dilli okuma (Türkçe + Almanca + İngilizce):** Alt çubuktaki 🌐 *Oto* düğmesi. *Otomatik* modda karışık metin parça parça algılanır: Türkçe kısımlar **Ahenk**, Almanca kısımlar **Piper – Thorsten** (Almanca erkek sesi), İngilizce kısımlar **Piper – LJ** (Amerikan İngilizcesi kadın sesi) ile okunur. "der Hund – köpek", "apple = elma", "to run: koşmak" gibi kelime listeleri de ayrılır. Defterdeki diller kendiliğinden bulunur (elle de seçilebilir). Yanlış dilde okunan yere dokunup *Bu kısmın dili* ile düzeltebilirsin; işaret kalıcıdır. Almanca/İngilizce sesler (`models/piper-de-*.bin`, `models/piper-en-*.bin`) ilk kullanımda bir kez yüklenir (her biri ~13 MB), sonra internetsiz çalışır. Bu doğal sesler Yaprak sunucudan açıldığında çalışır (GitHub Pages ya da baslat); index.html'e çift tıklanarak açıldığında Almanca/İngilizce kısımlar cihazın sesiyle okunur; istersen *Cihazın sesi*ni seçebilirsin. Sesli kitap/video dışa aktarma da çok dillidir.
- **Dokun–çevir:** Almanca/İngilizce bir kelimeye dokununca balonda Türkçe anlamı çıkar (çevrimdışı sözlük: FreeDict, ~20 bin Almanca + ~34 bin İngilizce madde); Almanca isimler artikeliyle (der/die/das) gösterilir. *Cümleyi çevir*: Chrome/Edge masaüstünde cihazdaki yerleşik çeviriyle (dil paketi bir kez iner, sonra internetsiz), telefonda Google Çeviri'de açar.
- **Kelime defteri (📇 Kelimeler):** Dokunduğun kelimeyi örnek cümlesiyle ekle; *Tekrar et* kartlarıyla akıllı tekrar (Tekrar / Zor / İyi / Kolay — bildiklerin seyrek, zorlandıkların sık gelir), *der · die · das* artikel oyunu, liste (ara, düzenle, sil). Klavyede boşluk = cevabı göster, 1–4 = değerlendir. Tekrar bekleyen kelime sayısı düğmede görünür.
- **Artikel renkleri:** Almanca metinde artikel ve isim renklenir — **der mavi, die kırmızı, das yeşil** (Aa menüsünden kapatılabilir).
- **Fotoğraftan PDF (belge tarayıcı):** *Fotoğraf → Metin / PDF* penceresinde fotoğrafları çek/seç, **✂ Kırp** ile istediğin yeri seç (4 köşe; eğik çekilen sayfa düzeltilir, *Kenarları bul* sayfayı kendisi bulur, büyüteçli köşe). **📄 PDF yap**: görünüm (Belge — gölgesiz beyaz kâğıt / Renkli tarama / Gri / Siyah-beyaz / Orijinal), A4 ya da fotoğraf boyutu, kenar boşluğu, kalite. Birden çok fotoğraf tek PDF olur. **⬇ İndir**, **📤 Gönder** (telefonda WhatsApp, e-posta, Drive… paylaşım menüsü) ya da **📚 Kitaplığa ekle**. Kırpma ve gölge giderme fotoğraftan metin (OCR) sonucunu da iyileştirir.
- **Fotoğraftan metin (OCR):** Kitaplıktaki *Fotoğraftan metin* düğmesi. Kitap/defter sayfasının fotoğrafını çek ya da galeriden seç (birden çok sayfa olur, sırası değiştirilebilir). Yaprak yazıyı Türkçe (ya da İngilizce) okur, paragrafları ve başlıkları kurar, satır sonundaki tirelemeleri birleştirir, yan/ters çekilmiş fotoğrafı kendisi düzeltir. Emin olunamayan kelimeler turuncu gösterilir, düzeltilebilir. *Deftere kaydet ve oku* ile Ahenk sesiyle dinlenir; düzenleyicide de *📷 Fotoğraftan metin* ile imlecin olduğu yere eklenir. Tamamen cihazda çalışır (Tesseract.js), internet gerekmez.
- **Kalemle çizim:** ✏️ düğmesi (ya da `K`): kalem, fosforlu kalem, silgi; 6 renk, 3 kalınlık, geri al. Fare, parmak ya da tahta kalemiyle çizilir; sayfayla birlikte kaydedilir ve dışa aktarılır.
- **Yapışkan sekmeler:** ⋯ → *Bu sayfaya sekme ekle*. Renkli sekmeler defterin kenarından taşar (geçilen sayfalarınki sol kenarda); tıklayınca o sayfaya gidilir. Notlar panelinden ad değiştir / sil.
- **İçindekiler:** Başlıklardan (PDF'te yer imlerinden) kendiliğinden oluşur. Kapağın içindeki sayfada ve ⋯ → *İçindekiler* panelinde; başlığa tıklayınca o sayfaya gidilir.
- **Sayfa küçük resimleri:** ⋯ → *Sayfa küçük resimleri*: altta bütün sayfalar; tıklayınca atlar.
- **Uyku zamanlayıcı ve dinleme modu:** 🔊 panelinde 5–60 dakika sonra okuma kendiliğinden durur; *Ekranı karart* ile ekran kararır, ses sürer.
- **Akıllı tahta modu:** ⋯ → *Tahta modu*: dev düğmeler, sayfanın sağına/soluna dokunarak çevirme, okunan satırı gösteren **odak çubuğu** ve okunan cümleyi büyük yazan **altyazı**. Pardus ETAP tahtalara göre ayarlıdır.
- **Kendi defterini yaz:** Kitaplık → *Kendi defterini yaz* (var olan TXT/DOCX defterleri de *Düzenle* ile açılır). Başlık 1/2/3, kalın/italik/altı çizili, yazı rengi, fosforlu, hizalama, listeler, alıntı, ayırıcı; **resim** (boyut %10–100, 90° ve serbest açıyla döndürme, sol/orta/sağ), **tablo** (satır/sütun ekle-sil), **grafik** (sütun, çubuk, çizgi, alan, pasta, halka; veriyi tabloya yaz, önizle; grafiğe çift tıklayınca yeniden düzenlenir). *Kaydet ve oku* ile defter olarak açılır, sonra flipbook/.exe/.deb olarak dışa aktarılabilir.
- **6 tema:** Kesim Matı (yeşil cetvelli masa + yaprak gölgeleri), Klasik Kütüphane, Gece Okuması, Okyanus, Orman, Lavanta.
- **Gerçek defter görünümü:** Dikişli deri ön kapak (lastik bantlı), kapak içi kâğıt, açıkken kenarda kapak kartonu, kitap ayracı ve sayfa kalınlığı. **Kapak rengi** seçilebilir (8 hazır renk + istediğin renk).
- **Sayfa çeşidi:** Çizgisiz, Çizgili (yazı çizgilere oturur, kırmızı kenar çizgisi), Kareli, Noktalı.
- **Yazı:** 5 yazı tipi (Kitap, Modern, Yuvarlak, **El yazısı**, **El yazısı 2**); **A− / A+** ile yazı boyutu. Hepsi alttaki **Aa** düğmesinde.
- **Ses düzeyi:** Alttaki 🔊 düğmesinden okuma sesi ve kâğıt sesi ayrı ayrı ayarlanır.
- **Tam ekran:** ⛶ düğmesi ya da `F` tuşu. Defter tüm ekranı kaplar, çubuklar kendiliğinden gizlenir; boş bir yere dokununca ya da fareyi alta/üste götürünce geri gelir. iPhone'da çubuklar gizlenerek tam ekran olur.
- **Yatay / dikey görünüm:** Yatay = çift sayfa açık defter, Dikey = tek sayfa. Telefon çevrilince kendiliğinden uyum sağlar; tam ekranda Android'de ekran yönü de kilitlenir.
- **Responsive:** Bilgisayar, tablet, telefon; dikey ve yatay tutuşa göre çubuklar ve defter boyutu ayarlanır. Dokunarak kaydırma ile sayfa çevirme.

## Flipbook olarak dışa aktarma

Bir belgeyi **tek bir HTML dosyası** olarak dışarı alabilirsin: Kitaplık'ta kartın üstündeki ⬇ düğmesi ya da okurken üst çubuktaki **Dışa aktar**.

İnen dosyada sayfa çevirme (kıvrılma / 3B yaprak), 3B görünüm, yakınlaştırma, 5 tema, kâğıt sesi, sesli okuma (sarı vurgulu, Türkçe/İngilizce) ve istersen **notların** vardır. Dosya internetsiz açılır; çift tıklaman yeter.

**Biçim seçimi:**
- **Pardus (.deb):** Pardus'ta (ETAP akıllı tahtalar dahil) çift tıkla → Paket Yükleyici → Kur. Defter uygulama menüsünde kendi simgesiyle çıkar ve tarayıcıda açılır; Ahenk sesi de içine konabilir. Yönetici şifresi istenebilir. Kaldırmak için Paket Yöneticisi'nden `yaprak-…` paketini kaldır.
- **HTML dosyası:** Tek dosya, her tarayıcıda ve telefonda açılır. Sesli okuma cihazın sesleriyle yapılır.
- **Windows programı (.exe):** Çift tıklayınca açılır; Yaprak kurulu olmasa da defter sayfa çevirmeli olarak açılır. İstersen **Ahenk Türkçe sesi** de içine konur (~41 MB). Program dosyaları `%LOCALAPPDATA%\YaprakFlipbook` altına çıkarıp defteri varsayılan tarayıcıda açar; kurulum yapmaz. İmzasız olduğu için ilk açılışta Windows “bilgisayarınızı korudu” diyebilir: **Ek bilgi → Yine de çalıştır**. Başlatıcının kaynak kodu: `araclar/exe/baslatici.c`.

Paylaşma yolları:
- **GitHub Pages:** Dosyanın adını `index.html` yapıp bir depoya yükle → Settings → Pages. Bağlantıyı öğrencilere ver.
- **Okul sitesi / Google Drive / e-posta / WhatsApp:** Dosyayı olduğu gibi gönder; karşı taraf tarayıcıda açar.

Dışa aktarılan dosyada seslendirme cihazın kendi sesleriyle yapılır (Ahenk modeli 17 MB olduğu için dosyaya konmaz). PDF'lerde sayfa kalitesini (küçük dosya / standart / yüksek) seçebilirsin.

> Geliştirici notu: `css/style.css`, `js/book.js`, `js/tts.js` ya da `js/flipbook-runtime.js` değişirse `python3 araclar/paketle.py` çalıştır; dışa aktarılan dosyalar güncel kodu kullanır.

## Çalıştırma (yerelde)

Klasörü bilgisayarına indir, sonra:

| Sistem | Ne yapmalı |
|---|---|
| **Windows** | `baslat.bat` dosyasına çift tıkla. Python varsa onu, yoksa PowerShell sunucusunu kullanır. |
| **Pardus / Linux / macOS** | Terminalde `./baslat.sh` (ya da `python3 sunucu.py`). |

Tarayıcı `http://localhost:8765/` adresinde açılır. Pencereyi kapatınca uygulama durur.

> İstersen `index.html` dosyasına doğrudan çift tıklayarak da açabilirsin; **Ahenk sesi dahil her şey çalışır.** Başlatıcıyla açmak Ahenk'i birden fazla çekirdekle çalıştırdığı için daha hızlıdır.

## Ahenk ses modeli (Türkçe)

Ahenk Cep modeli **pakete dahildir** ve tamamen internetsiz çalışır. Model ve ses motoru, boyutu küçültmek için sıkıştırılmış ve parçalara bölünmüş olarak durur (en büyük dosya ~10 MB):
`models/m-manifest.js`, `models/m-text.js`, `m-cond.js`, `m-step.js`, `m-decoder.js`, `lib/ort/ort-wasm.gz.js`.
Açılışta tarayıcı bunları açar ve her parçayı parmak iziyle (sha256) doğrular. Başlatıcıyla ya da GitHub Pages'te birden fazla işlemci çekirdeği kullanılır; çift tıklamayla açılışta da çalışır.

> GitHub'a yüklerken `models/` ve `lib/` klasörlerini de yükle.

Ayarlar → Seslendirme bölümünde Ahenk'in durumu görünür; **Dene** düğmesiyle sesi dinleyebilirsin.

Seslendirme hızı için Ayarlar'da **Kalite** seçeneği var: *En iyi (16 adım)* en doğal sestir; eski bilgisayarlarda *Hızlı (8 adım)* daha akıcı olur.

## Kısayollar

| Tuş | İş |
|---|---|
| ← → / PageUp PageDown | Sayfa çevir |
| Boşluk | Oku / duraklat |
| + − 0 | Yakınlaştır / uzaklaştır / sığdır |
| Fare tekerleği | Yakınlaştır |
| Orta tuşla sürükle | Kaydır |
| F | Tam ekran |
| Ctrl+F | Belgede ara |
| Esc | Menüleri kapat |

## GitHub'da yayınlamak

**Önce zip'i aç**, sonra klasörün **içindekileri** GitHub'a sürükle (zip dosyasının kendisini değil — GitHub web arayüzü 25 MB'tan büyük dosya ve tek seferde 100'den fazla dosya kabul etmez). Yaprak 91 dosya; hiçbir dosya 5 MB'tan büyük değil. Yükleme takılırsa iki seferde yükle: önce `models` dışındaki her şey, sonra `models` klasörü.

Depoya tüm klasörü yükle ve **Settings → Pages → Branch: main / root** seç. Uygulama `https://kullaniciadi.github.io/depoadi/` adresinden açılır. `coi-serviceworker.js` sayesinde Ahenk orada da çok çekirdekli çalışır (ilk açılışta sayfa bir kez kendini yeniler).

## Telefona uygulama olarak yükleme

Yaprak'ı GitHub Pages bağlantısından açıp **Kitaplık → Telefona yükle** düğmesine bas (üst çubuktaki telefon simgesi de aynı işi yapar).

- **Android (Chrome, Edge, Samsung):** Yükleme penceresi açılır → *Yükle*. Tarayıcı pencereyi açmazsa düğme adımları gösterir: ⋮ menü → *Uygulamayı yükle / Ana ekrana ekle*.
- **iPhone / iPad (Safari):** Paylaş ⬆︎ → *Ana Ekrana Ekle* → *Ekle*.
- **Bilgisayar (Chrome/Edge):** Adres çubuğundaki yükle simgesi.

Ana ekrandaki **Yaprak** simgesine basınca uygulama tarayıcı çubukları olmadan, tam ekran açılır. Uygulama dosyaları cihaza kaydedilir, internet olmadan da açılır. Ahenk ses modeli ilk sesli okumada bir kez indirilir (yaklaşık 25 MB), sonra internetsiz de okur. GitHub'a yeni sürüm yüklediğinde uygulama bir sonraki açılışta kendini günceller.

Dosyalar: `manifest.webmanifest`, `ikonlar/`, `js/yukle.js`; önbellek `coi-serviceworker.js` içinde (sürümünü `araclar/paketle.py` günceller — dosya değiştirdikten sonra çalıştır).

## Klasör yapısı

```
index.html            uygulama
manifest.webmanifest  telefona yükleme bilgisi (ad, simge, renk)
ikonlar/              uygulama simgeleri
css/style.css         tasarım ve 5 tema
js/                   uygulama kodu (kitaplık, sayfa motoru, seslendirme, notlar, dışa aktarma)
araclar/paketle.py    dışa aktarma kaynaklarını yeniler
araclar/ahenk-gom.py  Ahenk modelini ve motoru sıkıştırıp parçalara böler (models/m-*.js, lib/ort/ort-wasm.gz.js)
ahenk/                Ahenk Cep ses motoru, tek dosyalık derlenmiş hâli (ozguradmin/ahenk-turkish-tts, Apache-2.0; kaynak: araclar/ahenk-kaynak.zip)
lib/                  pdf.js, mammoth.js, JSZip, onnxruntime-web (yerel kopyalar)
models/               Ahenk ses modeli ve OCR dil verisi (ocr-tur.js, ocr-eng.js)
lib/ocr/              Tesseract.js (fotoğraftan metin)
lib/piper/            Piper işçisi (onnxruntime-web + espeak-ng fonem çevirici, yalnızca de/en)
js/dil-veri.js        dil algılama verisi (sık kelimeler + harf üçlüleri)
araclar/piper-gom.py  Almanca/İngilizce sesleri paketler (models/piper-*.js)
araclar/dil-veri.py   dil algılama verisini üretir
araclar/ocr-gom.py    OCR dosyalarını file:// ile de çalışacak biçimde paketler
baslat.bat / .ps1 / .sh, sunucu.py   yerel başlatıcılar
```

## Lisanslar ve atıflar

- **Ahenk Cep** ses modeli ve motoru: Özgür Güler — kod Apache-2.0 (`ahenk/LICENSE-Ahenk.txt`), model ağırlıkları **CC BY 4.0**. <https://github.com/ozguradmin/ahenk-turkish-tts>
- [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0), [mammoth.js](https://github.com/mwilliamson/mammoth.js) (BSD-2), [JSZip](https://github.com/Stuk/jszip) (MIT), [onnxruntime-web](https://github.com/microsoft/onnxruntime) (MIT), [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker) (MIT).
- [Piper](https://github.com/rhasspy/piper) (MIT) sesleri: Almanca **Thorsten** (Thorsten Müller, CC0), İngilizce **LJSpeech** (kamu malı); sherpa-onnx int8 dönüşümleri. Fonem çevirici [piper-phonemize](https://github.com/rhasspy/piper-phonemize) / [espeak-ng](https://github.com/espeak-ng/espeak-ng) (GPL-3.0), @diffusionstudio/piper-wasm derlemesi.
- Sözlükler: [FreeDict](https://freedict.org) deu-tur ve eng-tur (GPL); `araclar/sozluk-gom.py` ile `models/sozluk-*.js` üretilir.
- Dil algılama verisi: [wordfreq](https://github.com/rspeer/wordfreq) (MIT, veri CC BY-SA 4.0).
- [Tesseract.js](https://github.com/naptha/tesseract.js) ve tesseract.js-core (Apache-2.0, `lib/ocr/LICENSE-tesseract.txt`), Tesseract `tessdata_best` Türkçe/İngilizce dil verisi (Apache-2.0).
