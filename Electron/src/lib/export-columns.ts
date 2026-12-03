// Dışa aktarılacak sütun SEÇİMİ — ekrandaki sütun görünürlüğünden BAĞIMSIZ.
// Kullanıcı şikâyeti (2026-12): "bir sütunu istemiyorsam ekrandan kaldırıp öyle dışa
// aktarmam gerekiyor". Seçim tablo başına bu makinede hatırlanır (localStorage);
// hiç seçilmediyse ekranda görünenler iner (eski davranış).

/** Seçim listesinde bir sütun (ekran sırasıyla verilir). */
export interface ExportColumnOption {
  id: string;
  label: string;
}

const STORAGE_PREFIX = "tekserp.exportColumns:";

/** Hatırlanan seçim; yoksa / okunamazsa / bozuksa null. localStorage atarsa sessizce null. */
export function loadExportSelection(key: string | null | undefined): string[] | null {
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const ids = parsed.filter((x): x is string => typeof x === "string");
    return ids.length > 0 ? ids : null;
  } catch {
    return null;
  }
}

/** Seçimi hatırlar; yazılamazsa (kota, gizli mod) sessizce geçer — indirme düşmez. */
export function saveExportSelection(key: string | null | undefined, ids: string[]): void {
  if (!key || ids.length === 0) return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(ids));
  } catch {
    /* tercih kaydedilemedi — bu seferki indirme yine seçilen sütunlarla yapılır */
  }
}

/**
 * Hatırlanan seçimi siler → "ekranı izle" kipine dönülür (inceleme 2026-12-03): sabit
 * kaydedilen "ekrandakiler" listesi sonradan ekranda açılan / kodda eklenen sütunu
 * dosyaya almıyordu. Silinemezse sessizce geçer.
 */
export function clearExportSelection(key: string | null | undefined): void {
  if (!key) return;
  try {
    window.localStorage.removeItem(STORAGE_PREFIX + key);
  } catch {
    /* tercih silinemedi — bir sonraki açılışta eski seçim görünür, indirme düşmez */
  }
}

/**
 * Bu indirmede hangi sütunlar? Hatırlanan seçimden bugün hâlâ var olanlar; hiçbiri
 * kalmadıysa ya da seçim yoksa ekrandakiler (`visibleIds`; verilmezse tümü).
 * Sonuç HEP `options` (ekran) sırasındadır — saklanan sıra değil.
 */
export function resolveExportSelection(
  options: ExportColumnOption[],
  visibleIds: string[] | null | undefined,
  stored: string[] | null | undefined,
): string[] {
  if (stored && stored.length > 0) {
    const set = new Set(stored);
    const kept = options.filter((o) => set.has(o.id)).map((o) => o.id);
    if (kept.length > 0) return kept;
  }
  if (visibleIds) {
    const vis = new Set(visibleIds);
    const kept = options.filter((o) => vis.has(o.id)).map((o) => o.id);
    if (kept.length > 0) return kept;
  }
  return options.map((o) => o.id);
}
