// =============================================================================
// SEVK YÖNÜ — görüntü etiketinin TEK kaynağı (görsel kontrol 2026-12-04)
// =============================================================================
// Aynı değer üç ekranda üç adla basılıyordu: Sevk Kapısı kartında "Yurtdışı",
// aktivite ayrıntısında "İhracat", sevkiyat detayında "Yurt Dışı (İhracat)";
// yurt içi de "Yurtiçi" / "Yurt İçi" diye ikiye bölünmüştü. Kullanıcıya görünen
// her yerde tek terim: "Yurtiçi" · "İhracat". Yön etiketi basan her harita,
// seçici ve dışa aktarım buradan okur; elle kopya yazılmaz
// (`destination-label.test.ts` panel kaynağında eski adları tarar).
//
// ⚠️ Yalnız GÖRÜNTÜ etiketidir: sunucuya giden değer hep `DOMESTIC`/`EXPORT`.
// =============================================================================

export type ShipmentDestination = "DOMESTIC" | "EXPORT";

export const DESTINATION_LABELS: Readonly<Record<ShipmentDestination, string>> = {
  DOMESTIC: "Yurtiçi",
  EXPORT: "İhracat",
};

/** Sevk yönünün görüntü etiketi; tanınmayan/boş değer `null` (çağıran kendi boşunu basar). */
export function destinationLabel(d: string | null | undefined): string | null {
  return d === "DOMESTIC" || d === "EXPORT" ? DESTINATION_LABELS[d] : null;
}
