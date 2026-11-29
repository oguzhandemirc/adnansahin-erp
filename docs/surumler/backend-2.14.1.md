# Backend `2.14.1`

**Paket:** `tekserp-backend-20261129_031409-6f0d45cd.zip`
**SHA256:** `F4ECC2EDDD5A9C097447C16B5C0139C4E37685FB34E3649FEA1524C382E4F9CE`
**Commit:** `6f0d45cd`
**İçerik:** 2.14.0 paketinin bütün içeriği + sipariş / iş emri ekranlarında açık (kalan) metre ve örtük tam pay + Makine Hataları ekranının uçları (Makine Karnesi raporuna süzgeç ve tezgâh hareketleri ucu). Paketteki web paneli (`dist-web`) bu ekranları içerir; masaüstü panel 1.3.24 ve tablet 1.0.24 ayrıca, kendi sürüm notuyla yayınlanır.
**Önceki saha sürümü:** **2.14.0** (kuran, kurulumdan önce `/health` ve `app\PAKET.json` ile 2.14.0 ve 373 migration olduğunu ÖLÇER — farklıysa DUR).

Paketleme **`-Surum 2.14.1`** ile koşulur.

## 1. Özet

İki iş, migration YOK. Patron bulutu (VDS) imajı DEĞİŞMEZ; yalnız `is-emri` katalog sürümü 5 → 6 olur (şekil aynı, değer değişti).

- **Açık metre:** sipariş bağı gösteren her yanıtta ana sayı artık siparişin AÇIK metresidir (istenen − sevk edilen;
  iptal ya da fazla sevkte 0). Kilogramla girilen kalem metreye KATILMAZ, ayrı sayılır. Tek kaynak
  `order-line-scope.helper.ts` `lineOpenQty`.
- **Örtük tam pay:** iş emrinin TEK açık sipariş bağı varsa, bağa elle metre yazılmamışsa ve kalem metreyle girilmişse,
  iş emrinin metresi (tavan: giren; top yoksa hedef) o siparişe ayrılmış SAYILIR. Bu değer SAKLANMAZ, her okumada
  türetilir (`order-link-allocation.helper.ts` `loadImplicitAllocations` / `effectiveAllocatedQty`). Kapılar (tavan, ret)
  saklanan değerle çalışmaya devam eder. Çok siparişe bağlı ve bölüştürülmemiş iş emri "paylaştırılmadı" kalır.
  Ölçüm 2026-11-29: canlıda 1378 açık bağın yalnız 7'sinde elle metre vardı.
- **Makine Hataları:** yeni panel ekranı mevcut Makine Karnesi raporunu kullanır; rapora isteğe bağlı süzgeçler ve
  tezgâh başına hareket listesi ucu eklendi. Yeni izin YOK (`report:quality`).

## 2. Ne değişti

- `src/services/helpers/order-line-scope.helper.ts`: `lineOpenQty`.
- `src/services/helpers/order-link-allocation.helper.ts`: örtük pay; `allocation.implicit` alanı.
- `src/services/workorder.service.ts`: iş emri liste / ayrıntı yanıtına `orderedOpenMeters`, `orderedMeasuredMeters`,
  `orderedUnmeasuredLines` (eski `orderedMeters` yerinde durur).
- `src/cloud-sync/work-order-facts.ts`, `derived.ts`, `catalog-facts.ts`: `is-emri` `siparisPaylari.paylastirilanMetre`
  artık ETKİN paydır (örtük pay dahil); katalog 5 → 6.
- `GET /api/reports/quality/source-machine`: isteğe bağlı `sourceMachineId` (virgüllü liste), `defectTypeId`, `sorunlu`,
  `q`; satıra `sonKk1SorunAt`, `sonHataAt`, `sonSorunAt`; `meta.secenekler.defectTypeId`.
- Yeni uç `GET /api/reports/quality/source-machine/:machineId/events` (`machineId` = uuid ya da `unspecified`; `dateFrom`,
  `dateTo`, `cursor`, `limit`, `tur=kk1|hata`, `sorunlu`, `defectTypeId`) → `data.items[]` + `nextCursor`. Salt okuma.
- `src/constants/screen-catalog.ts`: `operations/machine-defects` ("Makine Hataları", `report:quality`).
- `package.json` sürüm 2.14.1. Bekçiler: `test_list_allocation_columns` · `test_workorder_order_allocation` ·
  `test_makine_hatalari` · `test_top_kaynak_makine` · `test_patron_bulut*` · `test_rapor_katalogu`.

## 3. Sözleşme

- **Kırıldı mı:** HAYIR — yalnız ek alan, ek uç, isteğe bağlı sorgu parametresi. Yeni izin kodu YOK, enum değeri YOK.
- **Eski istemci ne yapar:** panel 1.3.23 ve tablet 1.0.23 bugünkü gibi çalışır; yeni alanları görmez. Panel 1.3.23 iş emri
  listesinde "Paylaştırılan" sütununda örtük payı sayı olarak görür (alan aynı, değer artık etkin pay).
- **Patron uygulaması:** `is-emri` satırında `siparisPaylari.paylastirilanMetre` tek siparişli iş emirlerinde 0 yerine
  iş emrinin metresini taşır. Alan adı ve türü aynı; uygulama sürümü gerekmez.
- **Bilinen fark (bilerek, ayrı iş):** `siparis-kalemi.isEmriPaylari` (telefon) ve tablet Tambur `plannedQty` örtük payı
  HENÜZ göstermez; yalnız elle yazılan metreyi gösterir.
- **`minVersion` dokunuldu mu:** HAYIR.

## 4. Migration

- **Var mı:** HAYIR — toplam **373** (2.14.0 ile aynı). Kuran "373 migrations found" ve "No pending migrations" görmelidir;
  farklı sayı = yanlış paket ya da yanlış DB → DUR.
- **Ne zaman:** vardiya dışında (kısa kesinti).
- **Veri yazan adımlar:** yok — örtük pay saklanmaz, hiçbir satır değişmez.
- **Geri alınabilir mi:** EVET — şema değişmediği için `-GeriAl` 2.14.0 koduna tam döner (aşağıdaki katalog uyarısıyla).

## 5. Kurulum notu

- **Beklenen kesinti:** ≈ 1–2 dk (2.14.0 kurulumunda ölçülen aralıkta; migration yok). Kesin sayı provada ölçülür.
- **KURULUM SIRASI:** backend ÖNCE, panel 1.3.24 + tablet 1.0.24 SONRA. Bulut imajı GEREKMEZ.
- **Kurulum yöntemi:** 2.14.0 ile aynı (paketin kendi `kur.ps1` + `uzaktan-kos.ps1`i). Önce fabrikanın GÜNCEL yedeğinde prova.
- **Bu sürüme özel:** yeni ayar anahtarı yok; `.env`e DOKUNMAZ; kapatma düğmeleri ve `notifications.enabled` korunur.
- **İlk eşitleme turu:** `is-emri` katalog sürümü arttığı için kurulumdan sonraki ilk turda bir kez TAM gönderilir
  (bulut `KATALOG_SURUMU` nedeniyle TAM ister). Diğer projeksiyonlar değişmez.
- **Sınırlar (her sürümde geçerli):** `migrate reset`/reseed/DB drop YOK · uygulanmış migration'a dokunma ·
  postgres/node süreçlerini `Stop-Process` ile durdurma · `C:\TeksERP\pgsql\bin` JUNCTION'dır, recursive SİLİNMEZ ·
  başarısız kurulumu TEKRAR DENEME · hata → DUR, insana rapor et.

## 6. Geri alma

`kur.ps1 -GeriAl` 2.14.0 kodunu geri koyar (uzaktan, görev üzerinden koşumda çalışan biçim `-GeriAl -Zorla`). Şema aynı
olduğu için fabrika tarafı tam döner: ekranlar yeniden istenen metreyi gösterir, örtük pay kaybolur (saklanmadığı için
iz bırakmaz).

**Katalog uyarısı:** bulut `is-emri` için katalog 6'yı bir kez gördükten SONRA geri alınırsa, 2.14.0 kodu katalog 5 ile
gönderir ve bulut bu girdiyi `KATALOG_SURUMU` ile REDDEDER (`patron/sunucu/src/services/sync-apply.ts`). Sonuç: telefondaki
iş emri listesi geri alma anındaki hâliyle DONAR; diğer projeksiyonlar ve fabrikanın kendi çalışması ETKİLENMEZ. Çözüm
2.14.1'i (ya da katalogu ≥ 6 olan bir sonraki sürümü) yeniden kurmaktır. Geri alma kararı verilirken bu bedel bilinmelidir.

## 7. Doğrulama — kurulumdan sonra rapor edilecekler

- yeni sürüm + `pm2 ls`; `/health` → `UP/UP 2.14.1`; 373 migration, bekleyen yok
- psql salt okuma: top / iş emri / sipariş / çuval / sipariş bağı sayıları ve `allocatedQty > 0` olan bağ sayısı kurulum
  öncesiyle AYNI (örtük pay hiçbir satır yazmaz)
- `GET /api/work-orders` yanıtında `orderedOpenMeters` ve `allocation.implicit` alanları var
- `GET /api/reports/quality/source-machine` → 200; `GET /api/reports/quality/source-machine/unspecified/events` → 200
- eşitleme turu log'unda `is-emri` TAM gönderiminin bittiği, hata satırı yok; `patron_sync_status` hatasız
- `backend-err-*.log` (en yenisi) — yeni hata yok
- ölçülen kesinti
