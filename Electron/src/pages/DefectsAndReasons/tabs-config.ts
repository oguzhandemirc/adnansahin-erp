import { AlertTriangle, MessageSquareText, type LucideIcon } from "lucide-react";

// =============================================================================
// HATALAR VE SEBEPLER — iki katalog, TEK Tanımlar girişi (2026-11-30)
// =============================================================================
// Kullanıcı şikâyeti: "Hata Tipleri" ile "Hazır Sebepler" yan yana iki benzer
// karoydu. Veri BİRLEŞMEZ — ikisi ayrı soruya cevap verir:
//   · Kumaş Hataları  = "kumaşta ne kusur var?" (DefectType; KK1 "Sorun" tuşları)
//   · İşlem Sebepleri = "bu işlemi neden yaptın?" (ReasonPreset; iptal/fire/düzeltme)
// Yalnız SUNUM birleşti: tek karo, iki sekme.
//
// ⚠️ SEKME = YOL. Her sekme mevcut ekranın KENDİ adresinde yaşar; ekran
// kataloğu (`Teks-Erp/src/constants/screen-catalog.ts`) anahtarları ve route
// izinleri bugünküyle BİREBİR kalır, yeni izin kodu yoktur. Bu sayede eski yer
// imleri ve favoriler kırılmaz; yenileme ve geri/ileri aynı sekmeyi açar;
// iki listenin URL süzgeçleri (`?search=` …) birbirine karışmaz.
// Karo ve palet `HUB_PATH`e gider; o yol izni olan İLK sekmeye yönlendirir.
// =============================================================================

export type DefectsAndReasonsTabKey = "defects" | "reasons";

export interface DefectsAndReasonsTab {
  key: DefectsAndReasonsTabKey;
  label: string;
  /** Sekmenin başındaki tek cümle — operatör diliyle. */
  description: string;
  icon: LucideIcon;
  /** Komut paletindeki kısa açıklama (satır kırpılır — kısa tut). */
  paletteHint: string;
  /** Palet arama sözcükleri — eski adlar dahil (alışkanlıkla aranır). */
  keywords: string;
  /** Sekmenin adresi = mevcut ekran anahtarı (değişmez). */
  path: string;
  /** Görme izni — `content-routes.tsx`teki route kapısıyla BİREBİR. */
  permission: string;
}

export const DEFECTS_AND_REASONS_TITLE = "Hatalar ve Sebepler";

/** Karo/palet hedefi: izinli ilk sekmeye yönlendiren giriş yolu. */
export const DEFECTS_AND_REASONS_HUB_PATH = "/definitions/defects-and-reasons";

export const DEFECTS_AND_REASONS_TABS: readonly DefectsAndReasonsTab[] = [
  {
    key: "defects",
    label: "Kumaş Hataları",
    description:
      "Kumaşta görülen kusurlar. Kalite kontrolde ve tabletteki “Sorun” tuşlarında seçilir, hata raporlarında görünür.",
    icon: AlertTriangle,
    paletteHint: "KK “Sorun” tuşlarındaki kusurlar",
    keywords: "hata türü hata tipi hata tipleri kusur kalite kk1 sorun tanım",
    path: "/definitions/defect-types",
    permission: "quality:read",
  },
  {
    key: "reasons",
    label: "İşlem Sebepleri",
    description:
      "İptal, fire, kayıt düzeltme gibi işlemleri onaylarken sorulan “neden” listeleri.",
    icon: MessageSquareText,
    paletteHint: "iptal, fire, düzeltme nedenleri",
    keywords: "hazır sebep hazır sebepler neden iptal fire düzeltme gerekçe tanım",
    path: "/definitions/reason-presets",
    permission: "roll:read",
  },
];

/** Herhangi bir sekmeyi görmeye yeten izinler (karo/palet kapısı). */
export const DEFECTS_AND_REASONS_PERMISSION_ANY: string[] = DEFECTS_AND_REASONS_TABS.map(
  (t) => t.permission,
);

/** Adres → sekme. Sondaki `/` ve sorgu dizesi yok sayılır; tanınmayan yol `null`. */
export function tabOfPath(pathname: string): DefectsAndReasonsTab | null {
  const clean = pathname.split("?")[0]!.replace(/\/+$/, "");
  return DEFECTS_AND_REASONS_TABS.find((t) => t.path === clean) ?? null;
}

/** Kullanıcının görme izni olan sekmeler (sıra korunur). */
export function visibleTabs(hasPermission: (perm: string) => boolean): DefectsAndReasonsTab[] {
  return DEFECTS_AND_REASONS_TABS.filter((t) => hasPermission(t.permission));
}

/** Giriş yolunun hedefi: izinli ilk sekme; hiçbiri yoksa `/forbidden`. */
export function entryTarget(hasPermission: (perm: string) => boolean): string {
  return visibleTabs(hasPermission)[0]?.path ?? "/forbidden";
}
