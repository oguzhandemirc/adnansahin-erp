// Bekçi: tekrar bas adedi — kullanıcı tercihi okuma/yazma ve giriş sınırları.
// Korunan davranışlar: (1) tercih yoksa adet parametresi GİTMEZ (sistem ayarı,
// bugünkü davranış); (2) tercih yazımı blob'un diğer alanlarını SİLMEZ (uç tam
// değiştirme yapar, blob Electron ile ortak); (3) sınırlar backend kıskacı 1..5.
// Negatif sondalar (2026-12-03 elle ölçüldü):
//   ① `withReprintCopiesPref` içinde `{ ...base, tambur }` → `{ tambur }` yapılınca
//      "diğer alanları silmez" kırmızı.
//   ② `effectiveReprintCopies` sistem dalında `copies: undefined` → `copies:
//      systemReprintCopies(...)` yapılınca "tercih yoksa parametre gitmez" kırmızı.
//   ③ REPRINT_COPIES_MAX 20 yapılınca "6 reddedilir" ve "+ 5'te durur" kırmızı.
import {
  REPRINT_COPIES_MAX,
  checkCopiesInput,
  effectiveReprintCopies,
  readReprintCopiesPref,
  sanitizeCopiesText,
  stepCopies,
  systemReprintCopies,
  withReprintCopiesPref,
} from './reprintCopies';

describe('effectiveReprintCopies', () => {
  it('tercih yoksa sistem adedi gösterilir ama parametre GİTMEZ (bugünkü davranış)', () => {
    expect(effectiveReprintCopies(null, 2)).toEqual({ shown: 2, copies: undefined, source: 'system' });
    expect(effectiveReprintCopies(null, undefined)).toEqual({
      shown: 2,
      copies: undefined,
      source: 'system',
    });
  });
  it('tercih 1 → kısa dokunuş 1 basar', () => {
    expect(effectiveReprintCopies(1, 2)).toEqual({ shown: 1, copies: 1, source: 'user' });
  });
});

describe('readReprintCopiesPref', () => {
  it('kayıtlı geçerli adedi okur', () => {
    expect(readReprintCopiesPref({ tambur: { reprintCopies: 1 } })).toBe(1);
  });
  it('yok / bozuk / tavan dışı → null (sistem ayarı)', () => {
    expect(readReprintCopiesPref(undefined)).toBeNull();
    expect(readReprintCopiesPref({})).toBeNull();
    expect(readReprintCopiesPref({ tambur: 'x' })).toBeNull();
    expect(readReprintCopiesPref({ tambur: { reprintCopies: '1' } })).toBeNull();
    expect(readReprintCopiesPref({ tambur: { reprintCopies: 0 } })).toBeNull();
    expect(readReprintCopiesPref({ tambur: { reprintCopies: 6 } })).toBeNull();
    expect(readReprintCopiesPref({ tambur: { reprintCopies: 1.5 } })).toBeNull();
  });
});

describe('withReprintCopiesPref', () => {
  const panelBlob = {
    theme: 'dark',
    accent: 'indigo',
    mobileModuleOrder: ['tambur', 'kk1'],
    workOrders: { subcontractorDefault: 'lastUsed' },
    tambur: { other: true },
  };
  it('diğer alanları silmez, yalnız tambur.reprintCopies yazar', () => {
    expect(withReprintCopiesPref(panelBlob, 1)).toEqual({ ...panelBlob, tambur: { other: true, reprintCopies: 1 } });
  });
  it('null → tercihi kaldırır, gerisi kalır', () => {
    const saved = withReprintCopiesPref(panelBlob, 3);
    const cleared = withReprintCopiesPref(saved, null);
    expect(cleared).toEqual(panelBlob);
    expect(readReprintCopiesPref(cleared)).toBeNull();
  });
  it('boş blobta çalışır, girdi nesnesini değiştirmez', () => {
    expect(withReprintCopiesPref(undefined, 2)).toEqual({ tambur: { reprintCopies: 2 } });
    const before = JSON.stringify(panelBlob);
    withReprintCopiesPref(panelBlob, 4);
    expect(JSON.stringify(panelBlob)).toBe(before);
  });
});

describe('systemReprintCopies', () => {
  it('sistem ayarı aynen; bozuk → 2; tavan üstü → 5', () => {
    expect(systemReprintCopies(3)).toBe(3);
    expect(systemReprintCopies(0)).toBe(2);
    expect(systemReprintCopies(Number.NaN)).toBe(2);
    expect(systemReprintCopies(9)).toBe(5);
  });
});

describe('checkCopiesInput', () => {
  it('1..5 geçerli', () => {
    expect(REPRINT_COPIES_MAX).toBe(5);
    for (let n = 1; n <= 5; n++) expect(checkCopiesInput(String(n))).toEqual({ ok: true, copies: n });
  });
  it('0, 6, boş ve ondalık reddedilir (Türkçe neden)', () => {
    expect(checkCopiesInput('0')).toEqual({ ok: false, reason: 'En az 1 adet' });
    expect(checkCopiesInput('6')).toEqual({ ok: false, reason: 'En çok 5 adet' });
    expect(checkCopiesInput('')).toEqual({ ok: false, reason: 'Adet yazın' });
    expect(checkCopiesInput('2.5')).toEqual({ ok: false, reason: 'Yalnız tam sayı yazın' });
  });
});

describe('sanitizeCopiesText / stepCopies', () => {
  it('rakam dışını atar, en çok 2 hane', () => {
    expect(sanitizeCopiesText('3a')).toBe('3');
    expect(sanitizeCopiesText('-1')).toBe('1');
    expect(sanitizeCopiesText('123')).toBe('12');
  });
  it('+ 5te, − 1de durur; boşta varsayılandan adımlar', () => {
    expect(stepCopies('4', 1, 2)).toBe('5');
    expect(stepCopies('5', 1, 2)).toBe('5');
    expect(stepCopies('1', -1, 2)).toBe('1');
    expect(stepCopies('', 1, 2)).toBe('3');
  });
});
