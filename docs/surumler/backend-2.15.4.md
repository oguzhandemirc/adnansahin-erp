# Backend `2.15.4`

**Paket:** `tekserp-backend-20261204_150733-6a545190.zip`
**İçerik:** 2.15.3 + `GET /api/orders/:id/nerede` yanıtına isteğe bağlı `ready` (sevke hazır top · m, depoda / çuvalda / başka müşterinin çuvalında kırılımı, liste sayısıyla aynı küme); panel 1.3.33 sipariş yan panelinde gösterir. Offsite yedek yüklemesine isteğe bağlı hız sınırı (`BACKUP_RCLONE_BWLIMIT` → rclone `--bwlimit`; boş = sınırsız): sınırsız yükleme her kurulumdan sonra fabrika hattını 4-5 dk doldurup patron bulutunu EGRESS_NETWORK ile düşürüyordu.
**Önceki saha sürümü:** 2.15.3. **Migration:** YOK. **Ayar:** sunucu `app/ecosystem.config.js` içine `BACKUP_RCLONE_BWLIMIT: "100k"` (kurulumdan önce eklendi, yedeği `ecosystem.config.js.bak-20261204-bwlimit`).
**Bekçi:** `test_order_nerede` (116/116, §10), `test_offsite_sweep` (59/59, §4).
**Geri dönüş:** `kur.ps1 -GeriAl` (2.15.3). Eski panel yeni alanı yok sayar.
