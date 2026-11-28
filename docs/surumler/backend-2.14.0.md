# Backend `2.14.0`

**Paket:** `tekserp-backend-20261129_003622-d0f7b38e.zip`
**SHA256:** `EE258C37279689C2B9EB0D2853E4B6E72D9C8CDB76BEC0C1E9503CAE2EBB6701`
**Commit:** `d0f7b38e`
**İçerik:** 2.13.2 paketinin bütün içeriği + Tambur'da aşımlı kesimin geri alınması düzeltmesi + sipariş / iş emri listelerinde paylaştırma alanları + topun kaynak makinesi ve KK1 sorun gözlemi (Makine Karnesi raporu). Paketteki web paneli (`dist-web`) bu ekranları içerir; masaüstü panel 1.3.23 ve tablet 1.0.23 ayrıca, kendi sürüm notuyla yayınlanır.
**Önceki saha sürümü:** **2.13.2** (kuran, kurulumdan önce `/health` ve `app\PAKET.json` ile 2.13.2 ve 371 migration olduğunu ÖLÇER — farklıysa DUR).

Paketleme **`-Surum 2.14.0`** ile koşulur.

## 1. Özet

Üç iş, iki ekleyici migration. Patron bulutu (VDS) DEĞİŞMEZ; eşitleme sözleşmesine ve katalog sürümlerine dokunulmadı.

- **Tambur geri alma (saha kusuru 2026-11-27, IE1111260004):** kalan metreden fazla girilen kesim geri alınınca
  ebeveyne çocuğun TAM boyu dönüyor, aşım kaydı açık kalıyordu (477 m'lik iş emrinde 1690 m "kalan"). Artık geri alma
  `boy − o kesimin açık aşımı` kadar iade eder ve aşım kaydını tersler (üç mod: tek kesim, tek kesim + geri yükleme, tümü).
  Sunucu tarafı aşım ENGELİ YOKTUR (sahada bilerek kullanılıyor — kullanıcı kararı 2026-11-28); geçmiş kayıt onarımı YOKTUR.
- **Paylaştırma alanları:** sipariş listesinde `allocatedMeters` / `measuredMeters`, iş emri listesinde
  `allocation {basis, basisKind, allocated, remaining}`. İptal edilmiş / yerine yenisi açılmış iş emrinin bağı siparişte
  bağlanmış SAYILMAZ. Tek kaynak `order-link-allocation.helper.ts`.
- **Topun kaynak makinesi:** `rolls.sourceMachineId` (boş bırakılabilir) + `stations.isRollSource` (bu istasyon rotaya
  eklenemez; makineleri KK1'de "Makine" listesidir) + KK1 ham girişte isteğe bağlı sorun gözlemi (`roll_source_defects`;
  Tambur hata akışına GİRMEZ) + rapor `GET /api/reports/quality/source-machine` (Makine Karnesi). Kaynak istasyon
  panoda (istasyon doluluk kutusu, patron özeti) ve iş emri aşama süzgecinde LİSTELENMEZ (kullanıcı isteği 2026-11-29:
  "tezgâhlar panoda yer kaplamasın").

## 2. Ne değişti

- `src/services/tambur-undo.service.ts`: iade miktarı ve aşım tersleme (`roll_variances.reversedAt`). Kural `docs/kurallar/tambur.md`.
- `src/services/helpers/order-link-allocation.helper.ts` + sipariş / iş emri liste servisleri: yeni yanıt alanları.
- Yeni uçlar: `GET /api/rolls/source-machines` · `PATCH /api/rolls/:id/source-machine` · `PUT /api/rolls/:id/source-defects` ·
  `GET /api/reports/quality/source-machine`. `POST /api/rolls/initial-entry` isteğe bağlı `sourceMachineId` ve
  `sourceDefectTypeIds` alır. `GET /api/rolls/:id` `sourceMachine` + `sourceDefects` döner. `PATCH /api/stations/:id` `isRollSource` alır.
- `GET /api/defect-types` artık `mobile:kk1` izniyle de okunur (yalnız okuma).
- `package.json` sürüm 2.14.0. Bekçiler: `test_tambur*` · `test_list_allocation_columns` · `test_top_kaynak_makine` ·
  `test_kk1_sorun_gozlemi` · `test_db_invariants` (partial index envanteri).

## 3. Sözleşme

- **Kırıldı mı:** HAYIR — yalnız ek alan, ek uç, isteğe bağlı gövde alanı. Yeni izin kodu YOK (mevcut `roll:read`,
  `roll:write`, `roll:manual-adjust`, `report:quality`, `mobile:kk1` kullanılır). Enum değeri eklenmedi.
- **Eski istemci ne yapar:** panel 1.3.22 ve tablet 1.0.22 bugünkü gibi çalışır; yeni alanları görmez, KK1 girişi makine /
  sorun göndermez ve top `sourceMachineId = NULL` doğar. Tambur geri alma düzeltmesi sunucudadır, eski tablette de geçerlidir.
- **Davranış farkı (bilerek):** `POST /api/rolls/initial-entry` aynı `clientToken` FARKLI gövdeyle yeniden gelirse artık
  409 `CLIENT_TOKEN_COLLISION` döner (önceden ilk kaydı sessizce geri veriyordu). Aynı gövdeyle tekrar = bugünkü gibi tek kayıt.
- **`minVersion` dokunuldu mu:** HAYIR.

## 4. Migration

- **Var mı:** EVET — 2 yeni, toplam **373** (2.13.2'de 371). Kuran "373 migrations found" ve iki migration'ın uygulandığını
  görmelidir; farklı sayı = yanlış paket ya da yanlış DB → DUR.
  - `20261128022328_roll_kaynak_makine`: `rolls.sourceMachineId` (UUID, NULL) · `stations.isRollSource` (false) ·
    partial index `rolls_sourceMachineId_idx` · FK `rolls_sourceMachineId_fkey` (RESTRICT).
  - `20261128030510_roll_kk1_sorun_gozlemi`: yeni BOŞ tablo `roll_source_defects` + 2 index + 4 FK.
- **Ne zaman:** vardiya dışında (index `rolls`u bir kez tarar; iki dosya da `SET statement_timeout = 0` ile başlar).
- **Veri yazan adımlar:** yok — geriye doldurma yok, mevcut hiçbir satır değişmez. İkisi de idempotenttir.
- **Geri alınabilir mi:** KOD evet (`-GeriAl` 2.13.2 koduna döner; eski kod yeni kolonu ve tabloyu görmez, zararsız kalır).
  ŞEMA hayır — migration geri alınmaz; şemayı da geri almak = `premigrate_` dökümünden restore.

## 5. Kurulum notu

- **Beklenen kesinti:** ≈ 1–2 dk (2.13.2 provalarında 47–129 sn; iki küçük migration eklenir). Kesin sayı provada ölçülür.
- **KURULUM SIRASI:** backend ÖNCE, panel 1.3.23 + tablet 1.0.23 SONRA. Patron bulutu bu sürümde yer almaz.
- **Kurulum yöntemi:** 2.13.2 ile aynı (paketin kendi `kur.ps1` + `uzaktan-kos.ps1`i). Önce fabrikanın GÜNCEL yedeğinde prova.
- **Bu sürüme özel:** yeni ayar anahtarı yok; `.env`e DOKUNMAZ; kapatma düğmeleri ve `notifications.enabled` korunur.
  Kurulumdan sonra fabrikada "Tezgâhlar" istasyonu ("Top kaynağı" açık) ve altında makineler tanımlanana kadar KK1'de
  "Makine" düğmesi görünmez (tablet 1.0.23).
- **Sınırlar (her sürümde geçerli):** `migrate reset`/reseed/DB drop YOK · uygulanmış migration'a dokunma ·
  postgres/node süreçlerini `Stop-Process` ile durdurma · `C:\TeksERP\pgsql\bin` JUNCTION'dır, recursive SİLİNMEZ ·
  başarısız kurulumu TEKRAR DENEME · hata → DUR, insana rapor et.

## 6. Geri alma

`kur.ps1 -GeriAl` 2.13.2 kodunu geri koyar (uzaktan, görev üzerinden koşumda çalışan biçim `-GeriAl -Zorla`). Yeni kolonlar ve
`roll_source_defects` tablosu DB'de kalır; 2.13.2 kodu onları okumaz. Geri alındıktan sonra girilen ham toplar makinesiz doğar,
Tambur geri alma eski (aşımı iade eden) davranışa döner. Şema dahil tam dönüş yalnız `premigrate_` dökümünden restore ile.

## 7. Doğrulama — kurulumdan sonra rapor edilecekler

- yeni sürüm + `pm2 ls`; `/health` → `UP/UP 2.14.0`; 373 migration, bekleyen yok
- psql salt okuma: `rolls.sourceMachineId` ve `stations.isRollSource` kolonları var; `roll_source_defects` var ve BOŞ;
  top / iş emri / sipariş / çuval sayıları kurulum öncesiyle AYNI
- `GET /api/rolls/source-machines` → 200 ve boş liste (henüz kaynak istasyonu yok)
- `GET /api/reports/quality/source-machine` → 200
- patron eşitleme durumu (`patron_sync_status`) kurulum öncesiyle aynı; ilk tur hatasız
- `backend-err-*.log` (en yenisi) — yeni hata yok
- ölçülen kesinti
