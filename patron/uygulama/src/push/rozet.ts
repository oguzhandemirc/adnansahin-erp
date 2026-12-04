// Uygulama simgesi rozeti = okunmamış bildirim sayısı (2026-12-04). Kaynak tek: `state/bildirim-okunmamis.ts`
// `okunmamisAyarla` sayı değişince buraya yazar; bilinmeyen sayı (çıkış, hesap değişimi) 0'dır. Buluttan gelen push da
// aynı koşuldan sayılmış `badge` taşır (`patron/sunucu` `unreadWhereFor`), uygulama açıkken sayı buradan düzelir.
// Web'de ve native push kapısı kapalıyken hiçbir şey yapmaz; hata yutulur (rozet hiçbir zaman uygulamayı bozmaz).
import { Platform } from "react-native";
import { NATIVE_PUSH_ETKIN } from "./support";

export function writeIconBadge(n: number | null, g: { os?: string; nativePush?: boolean } = {}): void {
  const os = g.os ?? Platform.OS;
  if (os === "web" || !(g.nativePush ?? NATIVE_PUSH_ETKIN)) return;
  const value = typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  try {
    void (require("./rozet-native") as typeof import("./rozet-native")).setIconBadge(value).catch(() => undefined);
  } catch {
    // Native modül yok: sessiz geç.
  }
}
