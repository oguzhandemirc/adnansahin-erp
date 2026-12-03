# Backend `2.15.1`

**Paket:** paketlenince yazılır (paketleme turu bu belgeye ad + SHA256 + commit ekler)
**İçerik:** 2.15.0 paketinin bütün içeriği + "İş emrini bitir"de ölçülmemiş (0 m) topun ham stoğa dönerken metresinin sorulması. Paketteki web paneli (`dist-web`) yeniden derlenir ve panel 1.3.28 ekranlarını içerir (metre kutusu, "Sipariş Bağla" / "Fason Kabul" / "Paylaştır" görünürlük düzeltmeleri); masaüstü panel 1.3.28 ayrıca, kendi sürüm notuyla (`surum-notlari.json` id `2026-12-04`) yayınlanır.
**Önceki saha sürümü:** 2.15.0 bekleniyor — kuran kurulumdan önce `/health` ve `app\PAKET.json` ile YENİDEN ÖLÇER; farklıysa DUR.

Paketleme **`-Surum 2.15.1`** ile koşulur (yama hanesi: yeni tablo/kolon yok, isteğe bağlı gövde alanı ve önizlemede ek alan).

## 1. Özet

Tambur'da bekleyen, henüz kesilmediği için 0 m ve barkodsuz boyalı açık kumaş "İş emrini bitir"de "Ham stok" seçilince
0 m ile stoğa dönüyordu. Artık metresi sorulur, girilmeden iş emri bitirilmez:

- `GET /api/work-orders/:id/finish-preview` her topta `unmeasured` (istasyonda 0 m) ve `rawQty` (topun ham hâlinin metresi:
  fason kabulünün kaynak sevk kalemi, yoksa ebeveyn topun ilk metresi; bilinmiyorsa `null`) döner.
- `POST /api/work-orders/:id/finish` isteğe bağlı `meters: [{ rollId, qty }]` alır. Ham stoğa dönen her ölçülmemiş top için
  pozitif metre ZORUNLU; eksik / ≤0 → 400 `details.code = WO_FINISH_METERS_REQUIRED` (hiçbir şey yazılmaz). Fire / Hatalı
  kayıt kararında ve metresi olan topta metre istenmez, gelirse yok sayılır.
- Metre topa iptal/kapatma tx'inin içinde, dispozisyondan ÖNCE atomik claim ile yazılır; depo defterine giriş satırını
  mevcut motor bu metreyle yazar (yeni defter türü YOK).

## 2. Ne değişti

- `helpers/workorder-finish-scope.helper.ts` — `isUnmeasuredRoll` (tek yüklem) ve `FinishRoll.unmeasured`.
- `helpers/workorder-finish-meters.helper.ts` (YENİ, salt okur) — `resolveFinishMeters` (doğrulama), `loadRawQtyHints`
  (önizleme ipucu), `measuredQtyTrail` (audit izi).
- `workorder.service.ts` — `applyFinishMetersTx` (iki motorun ortak tek yazarı: `currentQty` claim'le; `initialQty` yalnız
  girilen metreden küçükse yukarı çekilir, `rolls_qty_le_initial` kısıtı); iptal ve kapatma motoru bunu kapsam doğrulamasından
  hemen sonra çağırır; top/iş emri audit yükünde `measuredQty` / `measuredRolls`.
- `workorder-finish.service.ts` — önizlemede `unmeasured`/`rawQty`; uygulamada `meters` doğrulaması fason ön adımından ÖNCE.
- `workorder.controller.ts` — `finishSchema.meters` (isteğe bağlı); `workorder.routes.ts` OpenAPI açıklaması.
- Defter: boyalı top → dispozisyon motorunun STOCK dalı `PRODUCTION` / `DISPOSITION` satırını girilen metreyle yazar
  (önceden 0 m olduğu için satır yazılmıyordu); üretime alma satırı olan ham top → mevcut bağlı ters + metraj farkı
  `ADJUST` / `PRODUCTION_VARIANCE` (Top Çıkar emsali).
- `deploy/`, `client-version-policy.ts`, `permission-catalog.ts` DEĞİŞMEDİ.
- `dist-web` panel kaynağından yeniden derlenir → panel 1.3.28 ekranlarını içerir.
- `package.json` sürüm 2.15.1. Bekçiler: `test_wo_finish` (§H yeni) · `test_wo_cancel_disposition` · `test_wo_cancel_fason` ·
  `test_audit_muafiyeti`.

## 3. Sözleşme

- **Kırıldı mı:** HAYIR — önizlemede iki ek alan, uygulamada bir isteğe bağlı gövde alanı. Yeni izin kodu YOK, Prisma enum
  değeri YOK. Davranış farkı yalnız ölçülmemiş topu ham stoğa döndüren bitirmede: o istek artık metre ister.
- **Eski istemci ne yapar:** panel 1.3.27 `meters` göndermez. Ölçülmemiş top içermeyen bitirmeler bugünkü gibi geçer; ölçülmemiş
  topu ham stoğa döndüren bitirme 400 `WO_FINISH_METERS_REQUIRED` alır ve panel sunucu cümlesini ("Ölçülmemiş top ham stoğa
  dönüyor, metresini girin …") gösterir — top 0 m ile stoğa düşmez. Kullanıcı topa Fire/Hatalı kayıt seçerek ya da panel
  1.3.28 ile metre girerek bitirir. Tablet bu uca dokunmaz.
- **Patron uygulaması / bulut:** değişmez.
- **`minVersion` dokunuldu mu:** HAYIR.

## 4. Migration

- **Var mı:** HAYIR — şema değişmedi; migration sayısı 2.15.0 ile aynı (375).
- **Veri yazan adım:** yok. Kurulum hiçbir topa dokunmaz.
- **Geri alınabilir mi:** EVET — `-GeriAl` 2.15.0 koduna döner; şema aynı olduğu için restore gerekmez.

## 5. Kurulum notu

- **Beklenen kesinti:** ≈ 1–2 dk (2.15.0 kurulumuyla aynı yöntem). Kesin sayı kurulumda ölçülür.
- **KURULUM SIRASI:** backend ÖNCE, panel 1.3.28 SONRA. Bulut imajı GEREKMEZ. Tablet sürümü yok.
- **Kurulum yöntemi:** 2.15.0 ile aynı (`uzaktan-kos.ps1` + `kur.ps1 -Paket … -Zorla`); paket adı ve SHA256 paketleme turunda
  bu belgeye yazılır, canlıda her komut önce kullanıcıya gösterilir.
- **Bu sürüme özel:** ayar yok, `.env`e DOKUNMAZ; kapatma düğmeleri korunur.
- **Sınırlar (her sürümde geçerli):** `migrate reset`/reseed/DB drop YOK · uygulanmış migration'a dokunma ·
  postgres/node süreçlerini `Stop-Process` ile durdurma · başarısız kurulumu TEKRAR DENEME · hata → DUR, insana rapor et.

## 6. Geri alma

**Kod:** `kur.ps1 -GeriAl` 2.15.0 kodunu geri koyar
(`powershell -NoProfile -ExecutionPolicy Bypass -File C:\TeksERP\uzaktan-kos.ps1 -Betik C:\TeksERP\kur.ps1 -Argumanlar '-Kok C:\TeksERP -GeriAl -Zorla'`).
Şema değişmediği için restore gerekmez. Geri almadan önce metreyle bitirilmiş iş emirleri ve topların metresi defterde KALIR
(ileri kayıttır).

## 7. Doğrulama — kurulumdan sonra rapor edilecekler

- yeni sürüm + `pm2 ls` (online, restart sayısı); `/health` → `UP/UP 2.15.1`; 375 migration, bekleyen yok
- `GET /api/work-orders/:id/finish-preview` → 200 ve `groups[].rolls[]` satırlarında `unmeasured` / `rawQty` alanları (salt okuma)
- `backend-err-*.log` (en yenisi) — yeni hata yok
- ölçülen kesinti
