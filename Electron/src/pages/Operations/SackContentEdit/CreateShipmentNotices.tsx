import { Callout } from "@/components/ui/callout";
import { InfoHint } from "@/components/ui/info-hint";
import type { ShipmentDestination } from "./types";

/**
 * Sevkiyat Kur'un engelleyici uyarı kutuları — sade ekran (2026-12-03): ekranda
 * tek kısa satır, ayrıntı ⓘ balonunda. Davranış çağıranda; burası yalnız çizer.
 */
function ShortCallout({ title, hint }: { title: string; hint: string }) {
  return (
    <Callout
      tone="danger"
      title={
        <span className="flex items-center gap-1.5">
          {title}
          <InfoHint text={hint} />
        </span>
      }
    />
  );
}

/** Seçili çuvallar farklı müşteri/şubeye ait — sevkiyat tek müşteri + tek şubeye kurulur. */
export function SelectionConflictCallout({ customerConflict }: { customerConflict: boolean }) {
  return customerConflict ? (
    <ShortCallout title="Çuvallar farklı müşterilere ait" hint="Bir sevkiyat tek müşteriye kurulur; seçimi düzeltin." />
  ) : (
    <ShortCallout title="Çuvallar farklı şubelere ait" hint="Bir sevkiyat tek şubeye kurulur; seçimi düzeltin." />
  );
}

/** Tartısız çuval — yurtdışı sevkte ya da tartı zorunluysa sunucu reddeder. */
export function UnweighedCallout({ count, destination }: { count: number; destination: ShipmentDestination | null | undefined }) {
  const rule =
    destination === "EXPORT"
      ? "İhracat sevkinde tüm çuvallar tartılı olmalı"
      : "Bu kurulumda sevk öncesi tüm çuvallar tartılmalı";
  return (
    <ShortCallout
      title={`${count} çuval tartılmadı`}
      hint={`${rule}, aksi halde sevk reddedilir. Tartılı çuvala sonradan top eklendiyse kg sıfırlanmıştır — yeniden tartın.`}
    />
  );
}
