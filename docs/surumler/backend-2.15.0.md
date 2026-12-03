# Backend `2.15.0`

**Paket:** `tekserp-backend-20261203_230458-dd917a61.zip`
**SHA256:** `93A31AFA0D5BFFBD32EAB43D305C341F70F668CC5C255265581124184B57D47D`
**Commit:** `dd917a61`
**İçerik:** 2.14.1 paketinin bütün içeriği + yanlış siparişe sayılmış sevk tahsislerinin teşhisi ve düzeltmesi (yeni tablo) + üç yeni ayar (her kalem ayrı sipariş · toplar önce üretildikleri siparişe · sevke hazır sayımına 2. kalite) + iş emri "Çıkan Toplar" (çıkış anı kalite/en dondurulur, yeni iki kolon) + iş emrini topları nerede olursa olsun bitirme uçları + "Nerede?" sadeleşmesi + Ürün Sevk Ekstresi raporu + kumaş kartı Sevkler / Müşteri Kumaş Adları + Sevkiyat Kur için `orderDate` ve "bu çuvallar için üretildi" siparişleri + okunur Sistem Kayıtları + "Toplar başka müşteriye gitti" durumu. Paketteki web paneli (`dist-web`) bu ekranları içerir; masaüstü panel 1.3.27 ve tablet 1.0.29 ayrıca, kendi sürüm notuyla (`surum-notlari.json` id `2026-12-03`) yayınlanır.
**Önceki saha sürümü:** **2.14.1** — 2026-12-03 ölçüldü (`/health` → `UP/UP 2.14.1`, `app\PAKET.json` → `tekserp-backend-20261129_031409-6f0d45cd`, 373 migration). Kuran kurulumdan önce aynı ikisini YENİDEN ÖLÇER — farklıysa DUR.

Paketleme **`-Surum 2.15.0`** ile koşulur (küçük hane arttı: yeni tablo + yeni kolonlar + yeni uçlar + yeni ayarlar).

## 1. Özet

İki ekleyici migration (yeni BOŞ tablo + `rolls`a iki nullable kolon). Ayarlardan ikisi varsayılan KAPALI ve kurulum
davranışlarını değiştirmez; ÜÇÜNCÜSÜ (`order.readyIncludesSecondQuality`) varsayılanıyla BİLİNÇLİ bir sapmadır: "sevke
hazır" / depo sayıları artık yalnız 1. kaliteyi sayar (kullanıcı kararı 2026-12-03). Patron bulutu (VDS) imajı DEĞİŞMEZ;
eşitleme sözleşmesine ve katalog sürümlerine dokunulmadı (patron telefonundaki depo sayısı ve sipariş "üretim" türevi
fabrikada hesaplandığı için yeni kuralla gelir).

- **Sevk tahsis düzeltmesi (B işi):** DISPATCHED sevkiyatlardaki etkin tahsislerden, topların iş emrinin bağlı olduğu kalem
  kümesi dolu ve şu anki kalemi İÇERMEYENLER listelenir; seçilen tahsis asıl kaleme taşınır (eski satır damgalanır, silinmez;
  irsaliye v+1, düzeltmeden önceki irsaliye hâli v1 olarak korunur; sipariş defteri yeniden hesaplanır). Önizleme aynı motoru
  koşup geri sarar. Her uygulama tek kullanımlık bir makbuz satırı yazar (`sack_allocation_corrections`, `clientToken @unique`,
  gerekçe zorunlu); bir uygulamada en çok 10 sevkiyat. İş yalnız panelden ELLE tetiklenir; kurulum hiçbir tahsise dokunmaz.
  Sevk geri alma ya da Onar elle düzeltilmiş sevkiyatı eski siparişe döndürebilecekse uyarı döner (işlem engellenmez).
- **`shipping.preferWorkOrderOrder` (varsayılan KAPALI; kurulumdan sonra AÇILACAK, §5):** açıkken sevkte top metresi önce
  topun iş emrinin siparişine yazılır; kapalıyken bugünkü FIFO. Sevkiyat Kur önizlemesine `producedForOrders` eklendi.
- **`order.oneLinePerOrder` (varsayılan KAPALI; KAPALI KALIR, §5):** açıkken çok kalemli sipariş kalem başına ayrı sipariş
  olur — panel, telefon gelen kutusu ve Excel aktarımı. Kapalıyken yol bayt-bayt bugünkü. Telefon makbuz sözleşmesi DEĞİŞMEZ.
- **`order.readyIncludesSecondQuality` (varsayılan KAPALI = yalnız 1. kalite):** "Sevke hazır", iş emri kapsama "Depo",
  Ürün Dengesi "Depo", Açık Sipariş Karşılanma ve patron telefonundaki depo sayıları tek kaynaktan (`ready-roll.helper`)
  okunur; kapalıyken yalnız 1. kalite depodaki toplar, açıkken 2. kalite (ör. A1, `A1_STOCK`) de sayılır; fire hiç sayılmaz.
  Bu sayılar kurulumdan sonra DÜŞER (prova ölçümü aşağıda).
- **İş emri "Çıkan Toplar":** `GET /api/work-orders/:id/output-rolls` — her topun çıkıştaki partisi, tarihi, kalitesi, eni,
  metresi ve şu an nerede olduğu; süzgeç, barkod araması, sıralama, özet sunucuda. Çıkış anı kalite/en yeni kolonlara
  (`rolls.exitQualityGrade`, `rolls.exitWidth`) bir kez yazılır; eski toplar için ELLE geriye doldurma betiği var (§5,
  kurulumda KOŞMAZ; koşmazsa liste kapanış künyesine, o da yoksa güncel kaliteye düşer).
- **İş emri bitir (D1, yalnız backend):** `GET /api/work-orders/:id/finish-preview` ve `POST /api/work-orders/:id/finish`
  (`workorder:write`) — topları nerede olursa olsun (fasonda dahil) iş emrini kapatma/iptal; önizleme ile uygulama aynı
  sınıflandırıcıdan, kapsam değişirse 409 `FINISH_SCOPE_CHANGED`. Paketteki web paneli bu ekranı HENÜZ içermez; eski
  iptal/tamamla/sil yolları ve tablet davranışı değişmedi.
- **"Nerede?" sadeleşmesi:** yalnız bitmemiş iş görünür (fasonda / aşamada), iş bittiyse "Üretim bitti"; tambura girmemiş
  açık kumaş "dökme"; depoda 2. kalite/fire kalan sipariş listede "Üretim bitti"; yeni tür `SHIPPED_ELSEWHERE`.
- **Raporlar ve kumaş kartı:** "Ürün Sevk Ekstresi" (`GET /api/reports/sales/product-shipment-statement`, `report:sales`),
  kumaş kartı "Müşteri Kumaş Adları" (`GET /api/items/:id/customer-aliases`, `customer-alias:read`).
- **Sevkiyat Kur / Sistem Kayıtları:** open-orders satırında `order.orderDate`; Sistem Kayıtları `recordLabel`, `deviceName`,
  `ozet`, `changes`, `q`, `deviceId`, `sort`, yeni uç `GET /api/admin/system-logs/devices`. Sevkiyatı siparişe bağla
  isteğe bağlı `expectedOrderIds` alır (farklıysa 409 `SHIPMENT_ORDERS_CHANGED`) ve sevkiyat kapsam kilidiyle sıralanır.
- **Tablet okuma izni:** `mobile:tarti-paket` kumaş ve kalite listelerini okuyabilir (Sevkiyat çuval süzgeci).

## 2. Ne değişti

- Sevkiyat Kur tarihi — `shipping.service.ts`: open-orders yanıtına `order.orderDate`.
- Her kalem ayrı sipariş — `order.oneLinePerOrder` (`system-setting.service.ts` `readOrderOneLinePerOrder`,
  `feature-flag.routes.ts` `orderOneLinePerOrder`, `settings-scopes.ts` `settings:orders`); `patron-inbox/inbox.service.ts` +
  `order-create.ts` bölünmüş sipariş yolu; `import/` Excel aktarımı bölme (boş başlık hücresi bölünmüş referansta devralınır);
  `notifications/producer.ts` bölünmüş makbuzdan hesap adı.
- İş emri siparişi önceliği — `shipping.preferWorkOrderOrder` (`shippingPreferWorkOrderOrder`, `settings:shipping`);
  `allocation.helper.ts`; `roll-produced-for.helper.ts`; önizleme `producedForOrders` (önizlemede kapatılabilir, hayalet
  top atlanır); `workorder-rolls.helper.ts`.
- Sevkiyatı siparişe bağla — `SET_ORDERS` audit yüküne `orderNumbers`; `setShipmentOrders` sevkiyat kapsam kilidiyle;
  `expectedOrderIds`; bağlama öncesi irsaliye v1 olarak korunur (`printed-document.service.ts`).
- Sistem Kayıtları okunurluğu — `system-log.service.ts` + `helpers/system-log-list.helper.ts` +
  `helpers/audit-value-resolver.ts`. `deviceId` index'siz; `deviceId` + `dateFrom` yoksa 400.
- Sevk tahsis düzeltmesi — `misallocated-allocation.service.ts`, `shipment-allocation-correction.service.ts`,
  `helpers/allocation-correction.helper.ts`, `helpers/misallocation-candidates.helper.ts` (CTE'ler materyalize),
  `helpers/allocation-corrected-mark.helper.ts` (geri alma/Onar uyarısı); `order-status.helper.ts`
  (`releaseManualCloseIfMet`); uçlar `GET /api/shipping/repair/misallocated`, `POST …/misallocated/preview`,
  `POST …/misallocated/apply` (izin `shipping:repair-allocation`, mevcut); migration `20261203094702_sack_allocation_corrections`.
- Sevke hazır kalitesi — `helpers/ready-roll.helper.ts` (tek kaynak), `order.readyIncludesSecondQuality`
  (`readOrderReadyIncludesSecondQuality`, bayrak `orderReadyIncludesSecondQuality`, `settings:orders`);
  okuyucular `production-balance.service.ts`, `reports/open-order-coverage`, `order.service.ts`, `workorder.service.ts`,
  `order-nerede*.helper.ts`, `cloud-sync/derived.ts` (`anyHeld`).
- Çıkan Toplar — `workorder-output-rolls.service.ts`, `helpers/output-roll-exit.helper.ts`, `output-roll-now.helper.ts`,
  `output-roll-lineage.helper.ts`, `roll-exit-freeze.helper.ts` (`roll-finalize.helper.ts` / `tambur.service.ts` çıkışta
  yazar); migration `20261203183445_roll_exit_quality_width`; elle betik `scripts/backfill_roll_exit_quality.ts`
  (pakette `dist/tools/backfill_roll_exit_quality.cjs`), audit olayı `ROLL_EXIT_QUALITY_BACKFILL`.
- İş emri bitir — `workorder-finish.service.ts`, `helpers/workorder-finish-scope.helper.ts`,
  `helpers/workorder-finish-decisions.helper.ts`, `subcontractor.service.ts` (fasondaki topun ters kaydı / kalanın içeri
  alınması), `workorder.controller.ts`.
- "Nerede?" — `order-nerede.helper.ts`, `order-nerede-detail.helper.ts`, `order-nerede-load.helper.ts`,
  `roll-disposition.helper.ts`, `produced-output.helper.ts`: `SHIPPED_ELSEWHERE`, "dökme", "Üretim bitti".
- Raporlar — `reports/product-shipment-statement.report.service.ts`, `reports/_shipped.ts`, `_filters.ts`,
  `_secenekler.ts`, `report-catalog.ts` (yeni satır); `customer-alias.service.ts` + `item.routes.ts`
  (`/:id/customer-aliases`).
- Tablet okuma — `item.routes.ts` ve `quality-grade.routes.ts` GET kapısına `mobile:tarti-paket`.
- `deploy/` DEĞİŞMEDİ: `kur.ps1` ve `uzaktan-kos.ps1` sahadakiyle bayt-bayt aynı (SHA256 2026-12-03 ölçüldü:
  `86BE757D…950A`, `AE394DCF…9D4E`). `client-version-policy.ts` ve `permission-catalog.ts` değişmedi.
- `dist-web` panel kaynağından yeniden derlenir → panel 1.3.27 ekranlarını içerir.
- `package.json` sürüm 2.15.0. Bekçiler: `test_shipment_allocation_correction` · `test_allocation_wo_priority` ·
  `test_siparis_her_kalem_ayri` · `test_aktivite_okunur` · `test_open_orders_search` · `test_order_nerede` ·
  `test_audit_depth` · `test_wo_finish` · `test_wo_cancel_fason` · `test_db_invariants`.

## 3. Sözleşme

- **Kırıldı mı:** HAYIR — ek alan, ek uç, isteğe bağlı sorgu/gövde parametresi, üç yeni isteğe bağlı ayar anahtarı.
  Yeni izin kodu YOK, Prisma enum değeri YOK. Yeni zorunlu parametre YOK (`deviceId` için `dateFrom` şartı yalnız YENİ
  parametreye bağlı). Anlam değişikliği: depo / "sevke hazır" sayıları varsayılanda yalnız 1. kalite (alan adı ve tipi aynı).
- **Eski istemci ne yapar:** son yayınlanan panel 1.3.26 ve tablet 1.0.28 (repodaki sürümler; sahadaki istemci sürümü bu
  turda ölçülmedi) bugünkü gibi çalışır; yeni alanları ve uçları görmez. Eski panel depo sayılarını sunucudan okuduğu için
  yeni (1. kalite) sayıyı gösterir. "Nerede?" sütununda eski panel sunucunun cümlesini ve tonunu basar. Ayarlar ekranında
  eski panel yeni ayarları göstermez. Eski panel sevkiyatı siparişe bağlarken `expectedOrderIds` göndermez → denetim yapılmaz.
- **Patron uygulaması / bulut:** sözleşme ve katalog sürümleri değişmez. Telefondaki depo sayısı fabrika hesabıyla 1. kaliteye
  iner. Bölünmüş sipariş yolu yalnız `order.oneLinePerOrder` AÇIKKEN koşar.
- **`minVersion` dokunuldu mu:** HAYIR.

## 4. Migration

- **Var mı:** EVET — 2 yeni, toplam **375** (2.14.1'de 373). Kuran "375 migrations found" ve İKİ migration'ın uygulandığını
  görmelidir; farklı sayı = yanlış paket ya da yanlış DB → DUR.
  - `20261203094702_sack_allocation_corrections`: yalnız `CREATE TABLE "sack_allocation_corrections"` (BOŞ doğar) +
    PK + `UNIQUE INDEX "sack_allocation_corrections_clientToken_key"`. FK yok, veri yazmıyor.
  - `20261203183445_roll_exit_quality_width`: `ALTER TABLE "rolls" ADD COLUMN IF NOT EXISTS "exitQualityGrade" TEXT,
    ADD COLUMN IF NOT EXISTS "exitWidth" DECIMAL(12,3)` — iki nullable, varsayılansız kolon → yalnız metadata (tablo
    yeniden yazılmaz), index yok, veri yazmıyor. `rolls` büyük tablodur ama kilit anlıktır → `statement_timeout` ayarı gerekmez.
- **Prova (2026-12-03, fabrikanın `tekserp_yeni_20261203_030002.dump` yedeği, yerel kopya):** `migrate deploy` 0,9 sn
  toplam; `sack_allocation_corrections` 8 ms, `roll_exit_quality_width` 1 ms (30 491 topluk `rolls`); 375/375,
  `migrate status` "up to date".
- **Ne zaman:** vardiya dışında (kısa kesinti; migration'lar anlık).
- **Veri yazan adımlar:** migration'larda yok. Eski çıkan topların çıkış kalitesi/eni için ELLE betik var (§5) — kurulumda
  KOŞMAZ.
- **Geri alınabilir mi:** KOD evet (`-GeriAl` 2.14.1 koduna döner; eski kod yeni tabloyu ve kolonları görmez, zararsız kalır).
  ŞEMA hayır — migration geri alınmaz; şemayı da geri almak = yedekten restore (§6).

## 5. Kurulum notu

- **Beklenen kesinti:** ≈ 1–2 dk (2.14.x kurulumlarıyla aynı aralık). Kesin sayı kurulumda ölçülür.
- **KURULUM SIRASI:** backend ÖNCE, panel 1.3.27 + tablet 1.0.29 SONRA. Bulut imajı GEREKMEZ.
- **Kurulum yöntemi:** 2.14.1 ile aynı. `kur.ps1` ve `uzaktan-kos.ps1` sahadakiyle aynı olduğu için `C:\TeksERP\` altındaki
  kopyalar DEĞİŞTİRİLMEZ (yine de kurulumdan önce SHA256'ları §2'deki değerle kıyaslanır). Canlıda koşulacak komutlar,
  sırasıyla (Mac'ten; her biri önce kullanıcıya gösterilir):
  1. Ölçüm (salt okuma): `ssh sahinsrv "(Invoke-WebRequest -UseBasicParsing http://localhost:4000/health).Content"` →
     `2.14.1`; `ssh sahinsrv "Get-Content C:\TeksERP\app\PAKET.json"` → `migrationSayisi` 373.
  2. Paketi taşı: `scp ~/tekserp-paket/adnansahin/tekserp-backend-20261203_230458-dd917a61.zip sahinsrv:C:/TeksERP/guncelleme/`
  3. Özeti doğrula: `ssh sahinsrv "(Get-FileHash C:\TeksERP\guncelleme\tekserp-backend-20261203_230458-dd917a61.zip -Algorithm SHA256).Hash"` → yukarıdaki
     **SHA256** ile AYNI olmalı; değilse DUR.
  4. Betik özeti: `ssh sahinsrv "(Get-FileHash C:\TeksERP\kur.ps1 -Algorithm SHA256).Hash; (Get-FileHash C:\TeksERP\uzaktan-kos.ps1 -Algorithm SHA256).Hash"`
     → §2'deki değerler.
  5. Kurulum (yönetici SSH oturumunda, SYSTEM görevi):
     `powershell -NoProfile -ExecutionPolicy Bypass -File C:\TeksERP\uzaktan-kos.ps1 -Betik C:\TeksERP\kur.ps1 -Argumanlar '-Kok C:\TeksERP -Paket C:\TeksERP\guncelleme\tekserp-backend-20261203_230458-dd917a61.zip -Zorla'`
     — `kur.ps1` `[3/9]`da `premigrate_` yedeğini kendisi alır, `[7/9]`da migration'ları uygular.
  6. §7 doğrulamaları (salt okuma).
- **ELLE ADIM — çıkış kalitesi geriye doldurma (kurulumda KOŞMAZ; sırayı kullanıcı yürütür):** paketin içinden, kurulum
  bittikten ve §7 doğrulamaları geçtikten SONRA. Uygulama dizininde (`C:\TeksERP\app`, `.env` oradan okunur):
  1. Kuru koşum: `node dist\tools\backfill_roll_exit_quality.cjs` → çıktı (HEDEF VERİTABANI adı, `TOPLAM: N`, kaynak
     dağılımı, ilk 50 kayıt) SAKLANIR; tam liste için `--liste`.
  2. Yalnız kullanıcı onayıyla: `node dist\tools\backfill_roll_exit_quality.cjs --apply --onay=<N> --hedef=<db>` —
     `<N>` kuru koşumdaki TOPLAM ile, `<db>` kuru koşumun bastığı HEDEF adıyla (sahada `tekserp_yeni`) BİREBİR olmalı;
     biri tutmazsa betik yazmaz.
  3. Kuru tekrar: `node dist\tools\backfill_roll_exit_quality.cjs` → `TOPLAM: 0`.
  Betik idempotenttir (yalnız boş kolona yazar) ve onarım izi (`ROLL_EXIT_QUALITY_BACKFILL`) bırakır. Koşmazsa hiçbir şey
  bozulmaz: Çıkan Toplar eski toplarda kalite/en değişikliğini işaretleyemez. Sınır: kapanış künyesi olmayan topta topun
  BUGÜNKÜ kalitesi/eni dondurulur.
- **Kurulum sonrası ayarlar (kullanıcı kararları 2026-12-03):**
  - `shipping.preferWorkOrderOrder` → **AÇILIR** (kurulum ve §7 doğrulaması bittikten sonra).
  - `order.oneLinePerOrder` → **KAPALI KALIR**; tabletler 1.0.29'a geçince ayrıca karar verilir.
  - `order.readyIncludesSecondQuality` → **KAPALI KALIR** (varsayılan = yalnız 1. kalite). Patron telefonu ve Ürün Dengesi
    depo sayısı düşer (prova ölçümü aşağıda); 2. kaliteyi de saymak gerekirse açılır.
  - **Nasıl açılır:** kurulum hiçbir ayar satırı yazmaz (satır yok = kapalı). Panelden (ayar şifresi ister): Genel Ayarlar →
    Sevkiyat & İade → "Toplar önce üretildikleri siparişe yazılsın" · Genel Ayarlar → Siparişler → "Her kalem ayrı sipariş olarak
    kaydedilsin" / "Sevke hazır sayımına 2. kalite de girsin". API karşılığı `PATCH /api/feature-flags` (başlık
    `x-settings-password`, ilgili `settings:shipping` / `settings:orders` izni) gövde `{"shippingPreferWorkOrderOrder": true}` ·
    `{"orderOneLinePerOrder": true}` · `{"orderReadyIncludesSecondQuality": true}`; geri dönüş aynı uç `false`. Doğrulama
    `GET /api/feature-flags`.
  Yanlış tahsis düzeltmesi kurulumla KOŞMAZ; "Sevk Tahsis Onarımı" sayfasından, önizleme + gerekçeyle, kayıt kayıt yapılır.
- **Bu sürüme özel:** `.env`e DOKUNMAZ; kapatma düğmeleri ve `notifications.enabled` korunur.
- **Sınırlar (her sürümde geçerli):** `migrate reset`/reseed/DB drop YOK · uygulanmış migration'a dokunma ·
  postgres/node süreçlerini `Stop-Process` ile durdurma · `C:\TeksERP\pgsql\bin` JUNCTION'dır, recursive SİLİNMEZ ·
  `-GeriAl` ile `-Zorla` elle birlikte KULLANMA · başarısız kurulumu TEKRAR DENEME ·
  **`[7/9]` migration eşiğinden sonra herhangi bir hata → DUR, düzeltme, insana rapor et.**

## 6. Geri alma

**Kod:** `kur.ps1 -GeriAl` 2.14.1 kodunu geri koyar (uzaktan, görev üzerinden koşumda çalışan biçim `-GeriAl -Zorla`):
`powershell -NoProfile -ExecutionPolicy Bypass -File C:\TeksERP\uzaktan-kos.ps1 -Betik C:\TeksERP\kur.ps1 -Argumanlar '-Kok C:\TeksERP -GeriAl -Zorla'`.
`sack_allocation_corrections` tablosu ve `rolls.exitQualityGrade` / `exitWidth` kolonları DB'de kalır; 2.14.1 kodu onları
okumaz. Geri almadan önce yapılmış tahsis düzeltmeleri ve iş emri bitirmeleri defterde KALIR (ileri kayıttır; geri alma
onları tersine çevirmez). Ayarlar açılmışsa satırları kalır ama 2.14.1 onları okumaz → davranış kendiliğinden bugünküne döner
(depo sayıları yeniden her kaliteyi sayar).

**Şema dahil tam dönüş** (yalnız zorunluysa; veri kaybı = `premigrate_` anından sonraki her yazma): backend'de DEĞİL,
`docs/kurallar/surum-yayin.md` reçetesiyle — `pm2 stop` → kurulumun aldığı `premigrate_{damga}.dump` `pg_restore` ile
`{canlı}_restore_{damga}` kopyasına → iki RENAME (`ALTER DATABASE {canlı} RENAME TO {canlı}_eski_{damga}`;
`ALTER DATABASE {canlı}_restore_{damga} RENAME TO {canlı}`; sahada `{canlı}` = `tekserp_yeni`) → DB düzeyi ayarlar yeniden kurulur (`statement_timeout=50s`,
`teks.audit_guard`; `pg_restore` ve rename bunları taşımaz) → `-GeriAl` ile 2.14.1 kodu → `pm2 start`. Etki raporunda
ölçülemeyen hacme "ölçülemedi" yazılır. Komutlar ayrıca yazılır ve kullanıcıya gösterilmeden koşulmaz.

## 7. Doğrulama — kurulumdan sonra rapor edilecekler

- yeni sürüm + `pm2 ls` (online, restart sayısı, SYSTEM); `/health` → `UP/UP 2.15.0`; 375 migration, bekleyen yok
- psql salt okuma: `sack_allocation_corrections` var ve BOŞ; `rolls` üzerinde `exitQualityGrade` ve `exitWidth` kolonları var;
  `sack_allocations`, sipariş, çuval, sevkiyat, top sayıları kurulum öncesiyle AYNI; `system_settings` içinde
  `order.oneLinePerOrder`, `shipping.preferWorkOrderOrder`, `order.readyIncludesSecondQuality` satırı YOK
- `GET /api/feature-flags` → `orderOneLinePerOrder: false`, `shippingPreferWorkOrderOrder: false`,
  `orderReadyIncludesSecondQuality: false` (sonra §5'e göre `shippingPreferWorkOrderOrder` açılır ve yeniden okunur)
- `GET /api/shipping/open-orders?customerId=…` → 200 ve satırlarda `order.orderDate`
- `GET /api/admin/system-logs?limit=20` → 200, satırlarda `ozet` / `recordLabel`; `GET /api/admin/system-logs/devices` → 200
- `GET /api/shipping/repair/misallocated?limit=50` → 200 (sayı bilgi amaçlı, kurulum düzeltme YAPMAZ)
- `GET /api/work-orders/:id/output-rolls` ve `GET /api/work-orders/:id/finish-preview` → 200 (salt okuma)
- patron eşitleme durumu (`patron_sync_status`) kurulum öncesiyle aynı; ilk tur hatasız
- `backend-err-*.log` (en yenisi) — yeni hata yok
- ölçülen kesinti

## Prova kaydı (2026-12-03, yerel)

| Adım | Sonuç |
|---|---|
| Yedek | `tekserp_yeni_20261203_030002.dump` (gece 03:00 otomatik) → yerel `tekserp_adnan1203_prova2`; 373 migration, 30 491 top, 1 143 sipariş, 689 sevkiyat, 5 591 tahsis |
| `migrate deploy` | GEÇTİ — 2 migration (8 ms + 1 ms), komut toplam 0,9 sn; `migrate status` güncel, 375 |
| Tam backend paketi (ayrı `_test` DB, 5 HTTP sunucusu CI düzeninde) | 742/754 dosya; `npx tsc --noEmit` GEÇTİ. Kalan kırmızılar bilinen eski borç (`iplik`/`ticaret_regime_gate`, `module_flags` §3b, `settings_password_callers`, `type_assertion_ratchet`, `test_backend_surum` etiket) + karar bekleyen iki mandal (`quality_code_literal`, `script_guards` §6b). Bu turda düzeltilen: `test_depo_defteri_damgasi` (çıkış defteri okuyucusu `MOVEMENT_ASC`), `test_snapshot_kolonlari` (`Roll.exitQualityGrade` beyanı) |
| Mobil | jest 205/205 suite (1 896 test) · `tsc --noEmit` GEÇTİ |
| Paket | `deploy/` betikleri §2 SHA256'larıyla aynı; 375 migration; `dist/tools/backfill_roll_exit_quality.cjs` pakette |
| Açılış (PAKETTEN çıkan `dist`, prova kopyası) | `/health` UP/UP 2.15.0; hata satırı yok |
| Salt okuma uçları | `shipments` 200 · `open-orders` 200 · `system-logs` 200 (`q`, `sort=oldest` 200; `deviceId` tarihsiz 400) · `system-logs/devices` 200 (43) · `system-logs/:id` 200 · `repair/misallocated` 200 (559 satır, 9'u seçim ister, 163 ms) · `feature-flags` üç bayrak `false` · `orders` 200 · `work-orders` 200 |
| İş emri uçları | `finish-preview` fasonda 13 topu olan açık İE'de 200 (tek grup `FASON` "Boyahane (Fason)", kapat/iptal açık) · tamamlanmış İE'de 200 (`canCancel/canClose` false, gerekçeli) · `output-rolls` 200 (tamamlanmış İE: 92 top / 3 452,1 m, satırda "Sevk edildi · SVK…") |
| Geriye doldurma KURU | `node dist/tools/backfill_roll_exit_quality.cjs` → TOPLAM **20 926** (künyeden 20 663 · topun bugünkü değerinden 263), 486 ms; yazılan 0 |
| 1. kalite ölçümü (`order.readyIncludesSecondQuality` kapalı → açık) | Ürün Dengesi "Depo" **5 299,1 m → 9 355,2 m** (kapalıyken 4 056,1 m az; depolu spec 75 → 132) · Açık Sipariş Karşılanma "depodan" **5 079,8 m → 9 041,2 m** (3 961,4 m az; oran %9,7 → %10,5; tam karşılanan kalem 71 → 82) · depodaki sevksiz havuz: 1. kalite 1 847 top / 64 542,4 m, 2. kalite (A1) **473 top / 5 307,6 m** (kapalıyken sayılmayan), fire 5 top / 63,7 m (hiç sayılmaz). Ayar ölçümden sonra geri kapatıldı (satır yok) |
