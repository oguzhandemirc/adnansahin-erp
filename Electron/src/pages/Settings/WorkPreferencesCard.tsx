import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePreferences } from "@/providers/PreferencesProvider";
import { resolveTabOpenMode } from "@/types/preferences";

interface ChoiceRowProps<V extends string> {
  title: string;
  hint: string;
  options: readonly (readonly [V, string, string])[];
  value: V;
  onChange: (v: V) => void;
  footer?: ReactNode;
}

/** İki-üç seçenekli tercih satırı: başlık + açıklama + yan yana düğmeler. */
function ChoiceRow<V extends string>({ title, hint, options, value, onChange, footer }: ChoiceRowProps<V>) {
  return (
    <div role="group" aria-label={title}>
      <p className="text-sm font-medium">{title}</p>
      <p className="pb-2 text-xs text-muted-foreground">{hint}</p>
      <div className="flex gap-2">
        {options.map(([val, label, desc]) => {
          const active = value === val;
          return (
            <button
              key={val}
              type="button"
              title={desc}
              aria-pressed={active}
              onClick={() => onChange(val)}
              className={`flex-1 rounded-md border px-3 py-2 text-xs font-medium ${
                active ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted/70"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      {footer && <p className="pt-2 text-xs text-muted-foreground">{footer}</p>}
    </div>
  );
}

const TAB_OPEN_OPTIONS = [
  ["same", "Aynı sekmede", "Açık sekmedeki sayfa değişir; sayfa başka sekmede açıksa oraya geçilir. Sağ tık veya Ctrl/Cmd/Shift + tık yeni sekme açar."],
  ["new", "Her biri yeni sekmede", "Her sayfa kendi sekmesinde açılır; açıksa oraya geçilir."],
] as const;

const SUBCONTRACTOR_OPTIONS = [
  ["favorite", "Kategorinin favorisi", "Bugünkü davranış — ⭐ işaretli firma gelir."],
  ["lastUsed", "En son seçtiğim", "O kategoride en son kullandığın firma gelir; geçmiş yoksa favoriye düşer."],
] as const;

/**
 * KİŞİSEL ÇALIŞMA TERCİHLERİ (2026-08-09) — sistem geneli ayarlarla KARIŞTIRMA: buradakiler
 * yalnız BU kullanıcıyı etkiler ve `UserPreference` blob'unda yaşar (audit'ten muaf kişisel UI
 * durumu). Sistem geneli ayarlar Sistem ekranlarında ve ekran izinlerinin arkasındadır.
 */
export function WorkPreferencesCard() {
  const { prefs, setPreference } = usePreferences();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Çalışma Tercihleri</CardTitle>
        <CardDescription>Yalnız seni etkiler — diğer kullanıcıların ekranı değişmez.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <ChoiceRow
          title="Menüden açılan sayfalar"
          hint="Menü, arama ve bildirimlerden bir sayfaya gidince nerede açılsın?"
          options={TAB_OPEN_OPTIONS}
          value={resolveTabOpenMode(prefs)}
          onChange={(openMode) => setPreference((cur) => ({ tabs: { ...(cur.tabs ?? {}), openMode } }))}
          footer="Sağ tık veya Ctrl/Cmd/Shift + tık her iki durumda da yeni sekme açar."
        />
        <ChoiceRow
          title="İş emrinde fason firma varsayılanı"
          hint="Rotaya fason adımı eklediğinde hangi firma hazır gelsin?"
          options={SUBCONTRACTOR_OPTIONS}
          value={prefs.workOrders?.subcontractorDefault ?? "favorite"}
          onChange={(subcontractorDefault) =>
            setPreference((cur) => ({ workOrders: { ...(cur.workOrders ?? {}), subcontractorDefault } }))
          }
          footer={
            <>
              Favori yıldızı her iki durumda da listede görünür — bu ayar yalnız
              <b> hazır gelen</b> firmayı değiştirir.
            </>
          }
        />
      </CardContent>
    </Card>
  );
}
