// Gelen kutusu makbuzunun FABRİKA-İÇİ sonuç anahtarları (`CloudInboxReceipt.result` JSON). Tel sözleşmesine
// GİTMEZ: buluta giden sonuç `outcomeFromReceipt` ile yalnız sözleşme alanlarına süzülür. Bağımlılıksız dosya —
// bildirim üreticisi gelen kutusu servisini yüklemeden okur.

/** Her kalem ayrı sipariş (2026-12-03): bölünmüş mesajın doğurduğu siparişlerin kimlikleri, kalem sırasıyla. */
export const SPLIT_ORDER_IDS_KEY = "siparisIdleri";
