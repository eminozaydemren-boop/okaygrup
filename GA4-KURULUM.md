# ÖZAY GRUP – Google Analytics 4

## Doğrulanan yapılandırma — 15 Aralık 2026

- Mülk: **ÖZAY GRUP – ozaysistem.com**, `properties/564250983`.
- Web akışı: `16333593970`, **ÖZAY GRUP – Web Sitesi**.
- Ölçüm kimliği: `G-5L8KVF5JXF`.
- Varsayılan akış adresi: `https://ozaysistem.com` (Admin API ile doğrulandı; eski HTTP düzeltme notu kapandı).
- OpenSEO projesi `7434cbc9-0554-4b9b-83fb-d7f73dd3391d` bu mülke bağlıdır.
- Admin API: bir web akışı, altı kilit olay ve sıfır yapılandırma tanılama sorunu. Bu durum gerçek olay alımını tek başına kanıtlamaz.

## Olaylar ve anlamları

| Olay | Kullanıcı etkileşimi | Kilit olay |
| --- | --- | --- |
| `whatsapp_quote_opened` | Hızlı/detaylı form veya hesaplayıcıyla WhatsApp teklif mesajını açma girişimi | Evet |
| `whatsapp_link_clicked` | Doğrudan WhatsApp bağlantısına tıklama | Evet |
| `phone_link_clicked` | Telefon bağlantısına tıklama | Evet |

Teklif olayı 15 Aralık 2026'da **ONCE_PER_EVENT** yöntemiyle kilit olay olarak tanımlandı. Varsayılan parasal değer atanmadı. Diğer mevcut kilit olay tanımları korunuyor.

Bu olaylar gerçek mesaj gönderimi, bağlanan görüşme, tekil müşteri veya satış garantisi değildir. Aynı kişi birden fazla etkileşim gerçekleştirebilir.

## İzin ve veri kapsamı

`assets/ozay-analytics.js` etiketi yalnızca açık analitik izninden sonra yükler. İzin verilmemesi veya reddedilmesi halinde GA4 olayı iletilmez; teklif ve iletişim işlevleri kullanılabilir kalır.

Teklifin isim, telefon, adres, bölge veya serbest mesaj metni GA4 olay yüküne eklenmez. Hızlı formda yalnızca hizmet türü ve form türü ölçülür. WhatsApp için hazırlanan mesajın içeriği GA4'e aktarılmaz.

Hızlı form, ölçüm kabul edilmişse callback ile WhatsApp'a geçer; callback gelmezse en geç 700 ms sonra geçiş yapar. Ölçüm yoksa, reddedilirse veya hata verirse geçiş bekletilmez. Yanıt beklenirken yinelenen gönderimler engellenir. `.github/test_lead_quote.js` olay/yönlendirme yarışını ve izin kaynaklı düşüş yollarını ağ erişimi olmadan kontrol eder.

## Yayın sonrası gerçek tarayıcı doğrulaması

1. Test ziyaretini `utm_source=ozay_qa&utm_medium=qa&utm_campaign=seo_validation_20261215` gibi açık bir QA kampanyasıyla ayırın.
2. Analitik iznini kabul edin; normal kullanıcı etkileşimiyle tek geçerli teklif açılışı yapın.
3. GA4 Gerçek Zamanlı ekranında `whatsapp_quote_opened` olayının ulaştığını, test zamanı ve QA kaynağıyla birlikte kontrol edin. Yönetimde kilit olay olarak bulunması ile veri alımını ayrı değerlendirin.
4. WhatsApp'ta mesaj gönderilmesi bu teknik test için gerekmez. Telefon tıklamasını test etmek için gerçek arama başlatılması da gerekmez.
5. Test olaylarını gerçek müşteri talebi veya organik trafik artışı olarak raporlamayın. Gecikmeli standart raporları ayrı değerlendirin.

Hesap yönetimi ayarları için [SEO-GOOGLE-HESAP-AYARLARI.md](SEO-GOOGLE-HESAP-AYARLARI.md). Testin gözlenen sonuçları ilgili yayın raporunda tutulur.
