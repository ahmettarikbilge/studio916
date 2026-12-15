# STUDIO 9:16

Sergi açık ve izleyiciler hesap açmadan erişebilir. Yayında öğrenci yapımı yokken üç örnek dizi görünür. Beğeniler, favoriler ve izleme konumu tarayıcıya özeldir. Film kayıtları ve dosyalar Sites üzerinden Cloudflare D1 ve R2 üzerinde saklanır.

## Dersi açma

1. [Teslim panelinde](https://studio916.ahmettarikbilge.chatgpt.site/?panel=1) Akademisyen girişi ile siteyi oluşturan ChatGPT hesabını kullanın. TEACHER_EMAIL gizli değişkeni yetkili hesaba karşılık gelir.
2. Öğrenci alanlarını yönet bölümünde her ekipten bir temsilcinin öğrenci numarasını ayrı satıra yazın. Bir defada 75 numaraya kadar eklenebilir. Numaraların başındaki sıfırları koruyun.
3. Kişisel kod oluştur düğmesine basın. Listeyi güvenli bir yere kopyalayın. Kodlar panel kapanınca tekrar görüntülenmez. Yalnızca ilgili kişiye kendi kodunu iletin. Kaybolursa kodu yenileyin. Eski kod geçersiz hale gelir. Mevcut teslimler korunur.
4. Teslimleri aç düğmesi yeni teslimlere izin verir. Tek bir öğrencinin erişimi ayrıca kapatılabilir.
5. İncelemede filtresini kullanın. Afişi, künyeyi ve her bölümü kontrol edin. Revizyon notu kişiye özeldir. Yayınla düğmesi tüm bölümleri birlikte sergiye ekler. Yayından kaldırmak dosyaları silmez.

## Öğrenci teslimi

Öğrenci numarası ve kişisel teslim koduyla aynı panelden giriş yapılır. Bu işlem okul sisteminden kimlik doğrulaması yapmaz. Kodunuzu başka kişilerle paylaşmayın. Panel kapanırsa tekrar girin. Film adı, akademik bölüm, dönem, tür, özet ve ekipteki herkesin adı ve soyadı gereklidir. Görev ve bölüm başlığı isteğe bağlıdır. Görüntü ve müzik izinlerini kontrol edin. Künye herkese açık olacağı için iletişim bilgisi veya öğrenci numarası yazmayın.

Dikey JPEG, PNG veya WebP afiş 3 MB'a kadar, dikey 9:16 MP4 videolar bölüm başına 200 MB'a kadar kabul edilir. Aynı diziye ait iki bölümü tek teslimde ekleyin. Öğrenci alanı başına tüm teslimler toplamında en fazla iki bölüm bulunabilir. Yarım kalan veya revizyon istenen sürümü kaldırmak o sürümün dosyalarını kalıcı siler. Önce özel notları ve asılları saklayın.

Boyutu küçült aracı desteklenen tarayıcılarda gönderimden önce çalışır. Sıkıştırılmış sürüm en fazla 720 piksel genişliğinde H.264 görüntü ve varsa ana ses kanalını AAC olarak içerir. İki sürümü önizleyin. Yalnızca seçili sürüm gönderilir. Sıkıştırma desteklenmiyorsa 720 × 1280, H.264 ve AAC ile dışa aktarın. Yükleme sırasında sekmeyi açık tutun.

8 GB toplam sınır uygulamaya aittir. Sağlayıcının kotası ya da fiyat garantisi değildir. 40 ekip ve 80 bölüm için 95 MB hedefi toplam 7,6 GB video, 40 afiş en fazla 120 MB tutar. Daha büyük dosyalar ortak alanı daha erken doldurabilir. Bekleyen ve tamamlanmamış teslimler de hesaba katılır.

## Geliştirme testi

Kurulum ve yerel D1 hazırlığı için README.md dosyasına bakın. Sadece yerel test veritabanıyla npm run start -- --port 8787 --var TEACHER_EMAIL:test@studio.invalid çalıştırın. İkinci terminalde node tests/acceptance.mjs komutu örnek alanlar oluşturur, izinleri, kod yenilemeyi, iki bölüm sınırını, yayın akışını ve kısmi video yanıtlarını denetler. Yerel ders ayarını değiştirir. Canlı ortamda çalıştırmayın.
