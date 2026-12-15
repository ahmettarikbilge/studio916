# STUDIO 9:16

Mobil dikey dizi sergisi. Ana sayfa üyelik istemez. Üç kurgusal örnek yalnızca yayında öğrenci projesi yokken görünür. Beğeniler, favoriler ve izleme konumu tarayıcıya özeldir. Öğrenci videoları ve teslim kayıtları Sites üzerinden R2 ve D1'da saklanır.

## İlk ders

1. Panel üzerinden siteyi oluşturan ChatGPT hesabıyla oturum açın. Sunucudaki TEACHER_EMAIL gizli değişkeni bu hesaba karşılık gelmelidir.
2. Kod oluştur ve teslimleri aç düğmesini kullanın. Kodu yalnızca sınıf ile paylaşın. Kapatıp yeniden açmak kodu değiştirir.
3. Her ekipten bir temsilci ChatGPT hesabıyla giriş yapar. Ders kodunu, künyeyi, JPEG afişi ve 1–10 adet MP4 dosyasını yükler. Her bölüm 9:16, en fazla 100 MB olmalıdır. H.264 ve AAC önerilir. Yükleme sırasında sekmeyi açık tutun. Kesilirse yarım teslimi kaldırıp tekrar gönderin.
4. Paneldeki incelemede filtresini kullanın. Her videoyu ve künye bilgilerini kontrol edin. Tüm ekip izinleri ve müzik hakları doğrulanınca yayınlayın. Revizyon talebinde özel not girilebilir. Düzeltilmiş sürüm yeni teslim olarak yüklenir. Yayından kaldırmak dosyaları silmez.
5. Teslimler bitince kodu kapatın. Sergiyi farklı bir tarayıcıda giriş yapmadan kontrol edin.

8 GB toplam yükleme sınırı uygulama içinde konmuştur. Hizmet sağlayıcının kotası veya fiyat garantisi değildir. Silinmeyen taslaklar ve bekleyen projeler de hesaba katılır. Sistem videoları dönüştürmez. Orijinal dosyaların ayrıca saklanması önerilir.

## Test

Bağımlılık kurulumu, derleme ve yerel D1 hazırlığı README.md dosyasında açıklanır. Yalnızca boş yerel test veritabanıyla npm run start -- --port 8787 --var TEACHER_EMAIL:test@studio.invalid çalıştırıp ikinci terminalden node tests/acceptance.mjs çağırın. Bu betik yerel ders kodunu değiştirir, örnek kayıt ekleyip yetkileri, yayın akışını, parçalı yüklemeyi ve HTTP Range yanıtlarını sınar, ardından test teslimini siler. Sites kimlik başlıklarını yalnızca yerel testte taklit eder.
