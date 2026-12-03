// =============================================================================
// Bekçi: MOR kes+bas düğmesi adedi DEĞİŞMEZ (2026-12-03)
// =============================================================================
// Kullanıcı kararı: kesimde basılan etiket adedi sistem ayarından gelir; yalnız
// "Bu işten çıkanlar" mavi tekrar bas tuşu kullanıcının tercih adedini taşır.
// TamburScreen 9k satırlık ve render edilemiyor (MO-35) → kaynak düzeyinde ölç:
// `copies` taşıyan TEK `startPrint` çağrısı WorkOrderOutputPanel'in onPrint'i;
// otomatik (kesim) çağrılar `{ auto: true }` ile ve adetsiz kalır.
// Körlük zemini: otomatik çağrı sayısı ≥ 2 olmalı (kesim + manuel üretim);
// regex kayarsa 0 bulup "hepsi temiz" demesin.
// Negatif sonda (2026-12-03 elle ölçüldü): kesim yolundaki
// `{ auto: true }` → `{ auto: true, copies: 1 }` yapılınca kırmızı.
// =============================================================================
import { readFileSync } from 'fs';
import { join } from 'path';

const src = readFileSync(join(__dirname, 'TamburScreen.tsx'), 'utf8');

/** `startPrint(` çağrılarının argüman metni (parantez dengeli). Tanım hariç. */
function startPrintCalls(text: string): string[] {
  const out: string[] = [];
  const re = /startPrint\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < text.length && depth > 0; i++) {
      if (text[i] === '(') depth++;
      else if (text[i] === ')') depth--;
    }
    out.push(text.slice(m.index, i));
  }
  return out;
}

describe('Tambur baskı adedi', () => {
  it('otomatik (kesim/üretim) çağrılar adet taşımaz', () => {
    const auto = startPrintCalls(src).filter((c) => c.includes('auto: true'));
    expect(auto.length).toBeGreaterThanOrEqual(2);
    for (const c of auto) expect(c).not.toMatch(/copies/);
  });

  it('Çıkanlar penceresi tekrar basma eylemlerine bağlı; yeni doğan top listesi ilk basım', () => {
    // Çıkanlar: "Bas" → reprintLabel, "Müşterisiz" → reprintLabelStock (kişisel adet).
    const recent = src.slice(src.indexOf('<RecentOutputModal'), src.indexOf('onUndone={', src.indexOf('<RecentOutputModal')));
    expect(recent).toMatch(/reprintCopies=\{shownCopies\}/);
    expect(recent).toMatch(/onPrint=\{\(roll\) => \{[\s\S]*?reprintLabel\(roll\);/);
    expect(recent).toMatch(/onPrintStock=\{\(roll\) => \{[\s\S]*?reprintLabelStock\(roll\);/);
    // LabelPrintModal (finalize/post-split yeni toplar) → ilk basım, sistem adedi.
    const fresh = src.slice(src.indexOf('<LabelPrintModal'), src.indexOf('/>', src.indexOf('printingRollId=', src.indexOf('<LabelPrintModal'))));
    expect(fresh).toMatch(/printStock\(roll\);/);
    expect(fresh).not.toMatch(/reprintLabel/);
  });

  it('adet taşıyan tek çağrı tekrar bas paneli', () => {
    const withCopies = startPrintCalls(src).filter((c) => /copies/.test(c));
    expect(withCopies).toEqual(['startPrint(r, printKindForRoll(r), { copies })']);
  });
});
