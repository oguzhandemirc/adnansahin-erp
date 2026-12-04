# Backend `2.15.2`

**Paket:** paketlenince yazılır (paketleme turu bu belgeye ad + SHA256 + commit ekler)
**İçerik:** 2.15.1 paketinin bütün içeriği + patron bulutu gelen kutusunun hata sonrası bekleme tavanı 10 dk → 1 dk.
**Önceki saha sürümü:** 2.15.1 bekleniyor — kuran kurulumdan önce `/health` ve `app\PAKET.json` ile YENİDEN ÖLÇER; farklıysa DUR.
**Ek:** sipariş listesi tarih süzgecine `orderDate` alanı (route `dateFields`), panel 1.3.30 "Sipariş tarihi" bunu kullanır.
**Migration:** YOK. **Ayar:** YOK. **Panel:** 1.3.30 (Siparişler tarih kutusu). **Tablet:** değişmez.

## 1. Neden

2026-12-04 gecesi fabrika sunucusu ile patron bulutu arasındaki bağlantı 03:00–03:04 arasında koptu
(`EGRESS_NETWORK`; aynı dakikalarda Destek bağlantısı da düştü, sunucunun genel internet çıkışı sağlamdı).
Gelen kutusu işi her hatada bekleme süresini ikiye katlıyordu (30 sn × 2^hata, tavan 10 dk); üç hatadan
sonra bekleme 4 dk'ya çıktı ve telefondan girilen sipariş (SIP0412260002) bağlantı döndükten sonra ancak
03:07:51'de çekildi. Daha uzun kopmada gecikme 10 dk'ya kadar uzayabiliyordu.

## 2. Ne değişti

- `src/jobs/cloud-inbox.job.ts` — `INBOX_BACKOFF_MAX_MS` 10 dk → 1 dk; hesap tek fonksiyonda
  `inboxBackoffMs(aralık, hata) = max(aralık, min(1 dk, aralık × 2^min(hata, 6)))`. Tur aralığı (ayar
  `patronCloud.inboxIntervalSeconds`, 20–600 sn) 1 dk'dan uzunsa kopmada da tur aralığı geçerlidir —
  hata, normalden SIK deneme doğurmaz.
- Bulut tarafı, sözleşme ve diğer patron bulutu işleri (eşitleme, rapor isteği, bildirim köprüsü,
  kullanıcı listesi) DEĞİŞMEDİ.

## 3. Bekçi

`scripts/test_patron_bulut_gelen_kutusu.ts` §backoff (4 kontrol). Negatif sonda: tavan 10 dk'ya geri
alınınca 3 kontrol kırmızı (görüldü 2026-12-04). Dosya tamamı 101 geçti, 0 başarısız.

## 4. Kurulum

Standart: `uzaktan-kos.ps1` + `kur.ps1 -Kok C:\TeksERP -Paket <zip> -Zorla`. Kurulum öncesi canlı yedek
(pg_dump + app kopyası). Doğrulama: `/health` 200 ve sürüm 2.15.2; sunucu günlüğünde
`[patron-bulut] gelen kutusu işi başladı`.

## 5. Geri dönüş

`kur.ps1 -GeriAl` (2.15.1'e). Migration olmadığı için veritabanı geri dönüşü gerekmez.
