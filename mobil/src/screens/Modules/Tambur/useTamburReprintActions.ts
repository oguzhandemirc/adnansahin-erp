// =============================================================================
// Tambur TEKRAR BASMA eylemleri — çıkmış bir topun etiketini yeniden basan
// her yol buradan geçer (2026-12-03 kullanıcı isteği: "çıkmış bir topun
// etiketini tekrar bastığında" kişisel adet geçerli olsun).
//
// Envanter (Tambur ekranı):
//   • "Bu işten çıkanlar" mavi yazıcı tuşu      → WorkOrderOutputPanel (aynı hook)
//   • "Çıkanlar" penceresi → önizleme "Bas"      → `reprintLabel`
//   • "Çıkanlar" penceresi → "Müşterisiz (Stok)" → `reprintLabelStock`
// Kapsam DIŞI (adet = sistem ayarı, bugünkü davranış):
//   • kesim/üretim anı baskısı (mor kes+bas, manuel mod) — `startPrint(..., {auto})`
//   • yeni doğan toplar listesi (`LabelPrintModal`) — ilk basım; `printStock`
//   • "Yeni Etiket"/"Etiket kime?" yönlendirmesi — yeni hedefle yeni etiket
//
// Adet TEK KAYNAKTAN: `useTamburReprintCopies` (→ `effectiveReprintCopies`).
// Tercih yoksa `copies` undefined gider ve backend sistem ayarını basar.
// =============================================================================
import type { Roll } from '../../../types/models';
import { useTamburReprintCopies } from './useTamburReprintCopies';

type PrintKind = 'ROLL_RAW' | 'ROLL_FINISHED' | null;
type LabelContext = { stock: true } | undefined;

export interface TamburReprintDeps {
  startPrint: (roll: Roll, kind: PrintKind, opts?: { auto?: boolean; copies?: number }) => void;
  setLabelContext: (ctx: LabelContext) => void;
  printKindForRoll: (roll: Roll) => PrintKind;
}

export function useTamburReprintActions({
  startPrint,
  setLabelContext,
  printKindForRoll,
}: TamburReprintDeps) {
  const reprint = useTamburReprintCopies();

  /** Müşterisiz (stok) bas — `copies` verilmezse sistem ayarı. */
  const printStock = (roll: Roll, copies?: number) => {
    setLabelContext({ stock: true });
    startPrint(roll, printKindForRoll(roll), { copies });
  };

  return {
    /** Rozette gösterilecek adet (tercih ya da sistem ayarı). */
    shownCopies: reprint.shown,
    /** "Etiketi Tekrar Bas" — varolan etiketi AYNEN bas, "kime?" SORMA.
     *  labelContext=undefined → backend topun mevcut snapshot'ını basar. */
    reprintLabel: (roll: Roll) => {
      setLabelContext(undefined);
      startPrint(roll, printKindForRoll(roll), { copies: reprint.copies });
    },
    /** "Müşterisiz (Stok)" tekrar basımı — kişisel adetle. */
    reprintLabelStock: (roll: Roll) => printStock(roll, reprint.copies),
    /** İlk basım (yeni doğan top) müşterisiz — sistem ayarı. */
    printStock: (roll: Roll) => printStock(roll),
  };
}
