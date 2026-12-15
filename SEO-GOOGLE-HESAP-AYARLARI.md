# ÖZAY GRUP – Google İşletme Profili ve GA4 hesap ayarları

**Son doğrulama: 15 Aralık 2026.** Ayarlar yetkili Google yönetim ekranlarından ve GA4 Admin API okumasından doğrulandı. Bu dosya sıralama veya satış artışı kanıtı değildir.

## Google İşletme Profili

- Mevcut doğrulanmış Özay Grup profili kullanılmaya devam ediyor.
- Müşteri kabul edilen bir mağaza bulunmadığı için açık adresin müşterilere gösterilmesi kapatıldı. Yönetim ekranı: **Konum yok, yalnızca teslimat hizmetleri ve evlere yönelik hizmetler**.
- Birincil kategori **Peyzaj Tasarımcısı** olarak kaldı. Mevcut ek kategorilere gerçek hizmet kapsamıyla uyumlu **Elektrikçi** eklendi.
- Telefon, WhatsApp, web sitesi, mevcut hizmet bölgeleri ve yorumlar korundu.
- Aşağıdaki açıklama kaydedildi; ilk inceleme durumundan sonra yönetim ekranında güncel açıklama olarak görüldü:

> Özay Grup, Emin Özay Demren tarafından yürütülen Foça ve İzmir merkezli bir hizmet markasıdır. Elektrik tesisatı, kamera ve alarm, otomatik sulama, akıllı ev, peyzaj ve güneş enerjisi alanlarında proje bazlı hizmet sunar. Villa, konut, iş yeri ve bahçeler için keşif, teklif, kurulum, bakım ve yenileme süreçleri doğrudan yürütülür. Damla sulama, fıskiye, çim sulama, kamera montajı ve ev otomasyonu ihtiyaçları değerlendirilir. Yeni Foça, Eski Foça, Aliağa, Menemen, Dikili, Çandarlı, Bergama, Urla, Güzelbahçe, Çeşme ve İzmir çevresinde hizmet kapsamı proje koşullarına göre belirlenir.

Gerçek işletme bilgileri değişirse mevcut profil güncellenmelidir. Aynı işletme için yeni profil oluşturarak adres veya doğrulama sorunu çözülmeye çalışılmamalıdır. Google yeniden doğrulama isterse yalnızca gerçek işletme bilgileri kullanılmalıdır.

## Google Analytics 4

Mülk: **ÖZAY GRUP – ozaysistem.com** · `properties/564250983` · ölçüm kimliği `G-5L8KVF5JXF`.

| Site olayı | Kilit olay durumu | Ölçtüğü etkileşim |
| --- | --- | --- |
| `whatsapp_quote_opened` | Etkin; 15 Aralık 2026'da tanımlandı | Form veya hesaplayıcı üzerinden WhatsApp teklif mesajını açma girişimi |
| `phone_link_clicked` | Etkin; 14 Aralık 2026'da tanımlandı | Telefon bağlantısı tıklaması |
| `whatsapp_link_clicked` | Etkin; 10 Aralık 2026'da tanımlandı | Doğrudan WhatsApp bağlantısı tıklaması |

Teklif olayı **ONCE_PER_EVENT** sayılır ve varsayılan parasal değer taşımaz. Mevcut diğer kilit olaylar korunmuştur. Bu üç etkileşimin toplamı tekil müşteri veya satış sayısı olarak sunulmamalıdır. Mesaj gönderimi ve gerçek telefon görüşmesi ayrıca doğrulanır.

Web akışının varsayılan adresi `https://ozaysistem.com` olarak doğrulandı. Olay iletimi analitik iznine bağlıdır. Gerçek tarayıcı testini ayrı QA kampanyasıyla yapın; test olaylarını gerçek müşteri talebi olarak raporlamayın. Ayrıntılar için [GA4-KURULUM.md](GA4-KURULUM.md).

## Search Console ve yayın kontrolü

- 15 Aralık denetiminde sitemap kapsamındaki 31 URL Google URL incelemesinde indekslenmiş olarak doğrulandı; kullanıcı ve Google canonical adresleri eşleşti.
- Güneş enerjisi sayfası için eski “Google için bilinmiyor” notu güncel değildir.
- Önemli içerik değişikliklerinden sonra kaynak, canlı sürüm, sitemap tarihi ve ilgili URL'nin Google durumu kontrol edilir. Yeniden indeksleme talepleri aynı URL için gereksiz yere tekrarlanmaz; talep gönderilmesi sıralama veya anında tarama garantisi değildir.
- Google IndexNow kullanmaz.

## Önceki marka ve alan adı

Eski Avotekno alan adı için sahiplik ve yönetim erişimi doğrulanmadan değişiklik yapılmamalıdır. Bu dosya eski alan adı yönlendirmelerinin tamamlandığını iddia etmez.

## Resmî kaynaklar

- [Google İşletme Profili kuralları](https://support.google.com/business/answer/3038177)
- [GA4 önemli etkinlikler](https://support.google.com/analytics/answer/13128484)
- [Google yeniden tarama isteği](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)
