# Backend `2.16.0`

**Paket:** `tekserp-backend-20261204_170739-5362a820.zip`
**İçerik:** 2.15.4 +
- Sipariş listesi: `hideCompleted` (tamamlananları gizle; durum filtresi seçiliyse uygulanmaz) ve `/orders/stats` metre özeti (yalnız MT kalemi; KG/ADET birim başına ayrı; iptal kalemin kalanı istenen/açık metreye sayılmaz — rakam düzeltmesi).
- Liste özetleri (ilk sayfada `withTotal=true` → opsiyonel `summary`, listeyle aynı where): İş Emirleri, Çuvallar, Sevk Kapısı, Depo hareketleri; Sevkiyat listesi özetine top + çuval adedi.
- Aktivite (audit) yüküne olay anı içeriği: top/çuval etiketi içeriği, top kesme ayrıntısı ve diğer satırlar; eski kayıtlar panelde güncel bilgiden zenginleştirilir.
- İş emri listesi İlerleme sayısı sayfadan bağımsız (detayla aynı kaynak). Aktivite yüküne fason kabul, sevkiyat ve depo kesim kalan kalitesi.
- Panele dönen mesajlarda "süzgeç" → "filtre".
**Önceki saha sürümü:** 2.15.4. **Migration:** YOK. **Ayar:** YOK.
**Bekçi:** `test_order_stats`, `test_list_summary`, `test_shipment_list_gross`, `test_aktivite_ayrinti` ve komşuları (dal raporlarında sayılar).
**Geri dönüş:** `kur.ps1 -GeriAl` (2.15.4). Yeni alanlar opsiyonel; eski panel yok sayar.
