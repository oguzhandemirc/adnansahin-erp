import { fieldLabel, formatAuditValue } from "@/lib/audit-labels";
import { TECHNICAL_FIELDS, isUuid } from "@/lib/activity-summary";

type RefLabels = Record<string, string> | undefined;

/**
 * Teknik alan mı? Denetçi için anlamsız alanlar (`labelDirty`, `clientToken`…)
 * ve ADA ÇEVRİLEMEYEN kimlikler (UUID) ayrı "Teknik ayrıntılar" katına gider —
 * adli inceleme için kaybolmaz, günlük okumada görünmez.
 */
function isTechnicalEntry(key: string, value: unknown, refLabels: RefLabels): boolean {
  if (TECHNICAL_FIELDS.has(key)) return true;
  if (isUuid(value)) return !refLabels?.[value as string];
  if (Array.isArray(value) && value.length > 0 && value.every(isUuid)) {
    return !value.some((v) => refLabels?.[v as string]);
  }
  return false;
}

/**
 * Audit kaydının oldData/newData snapshot'ını okunur Türkçe bir alan-değer
 * tablosu olarak gösterir: alan adları {@link fieldLabel} ile, değerler
 * {@link formatAuditValue} ile (tarih/enum/boolean biçimlenir) çevrilir.
 * Kimlikler `refLabels` ile ada çevrilir. Düz nesne değilse (dizi/skaler) ham
 * JSON'a düşer. Aktivite Günlüğü ve Sistem Kayıtları detay çekmecelerinin ortak bloğu.
 */
export function AuditDataBlock({
  title,
  data,
  tableName,
  refLabels,
}: {
  title: string;
  data: unknown;
  /**
   * Kaydın tablosu (`SystemLog.tableName`). Bazı enum DEĞERLERİ iki farklı
   * enum'da ÇELİŞİR (`PURCHASE`: fatura türü ↔ fiyat türü · `ISSUED`: çekin
   * türü ↔ durumu) ve bunları yalnız `TABLO.alan` bağlamı ayırabilir. Prop
   * verilmezse global sözlük kullanılır — davranış bugünküyle aynı.
   */
  tableName?: string | null;
  /** Sunucunun çözdüğü kimlik → ad eşlemi (detay ucu `refLabels`). */
  refLabels?: Record<string, string>;
}) {
  if (data == null) return null;
  if (typeof data !== "object" || Array.isArray(data)) {
    return <RawJsonBlock title={title} data={data} />;
  }
  const entries = Object.entries(data as Record<string, unknown>);
  if (entries.length === 0) return <RawJsonBlock title={title} data={data} />;
  const main = entries.filter(([k, v]) => !isTechnicalEntry(k, v, refLabels));
  const technical = entries.filter(([k, v]) => isTechnicalEntry(k, v, refLabels));

  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </div>
      {main.length > 0 && <EntryTable entries={main} tableName={tableName} refLabels={refLabels} />}
      {technical.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs text-muted-foreground">
            Teknik ayrıntılar ({technical.length})
          </summary>
          <div className="mt-1">
            <EntryTable entries={technical} tableName={tableName} refLabels={refLabels} />
          </div>
        </details>
      )}
    </div>
  );
}

function EntryTable({ entries, tableName, refLabels }: {
  entries: Array<[string, unknown]>;
  tableName?: string | null;
  refLabels: RefLabels;
}) {
  return (
    <div className="overflow-hidden rounded-md border bg-muted/30 text-xs">
      {entries.map(([key, value]) => (
        <div key={key} className="flex gap-3 border-b px-3 py-1.5 last:border-b-0">
          <span className="w-40 shrink-0 text-muted-foreground">{fieldLabel(key)}</span>
          <AuditValue value={value} tableName={tableName} field={key} refLabels={refLabels} />
        </div>
      ))}
    </div>
  );
}

function AuditValue({
  value,
  tableName,
  field,
  refLabels,
}: {
  value: unknown;
  tableName?: string | null;
  field: string;
  refLabels: RefLabels;
}) {
  // Kimlik → sunucunun çözdüğü ad (ham kimlik `title`da kalır).
  if (typeof value === "string" && refLabels?.[value]) {
    return <span className="min-w-0 flex-1 break-words font-mono" title={value}>{refLabels[value]}</span>;
  }
  if (Array.isArray(value) && refLabels && value.length > 0 && value.every(isUuid)) {
    return (
      <span className="min-w-0 flex-1 break-words">
        {value.map((v) => refLabels[v as string] ?? "tanımsız kayıt").join(", ")}
      </span>
    );
  }
  // İç içe nesne/dizi → kompakt JSON (alan adı yine Türkçe üstte).
  if (value !== null && typeof value === "object") {
    return (
      <div className="min-w-0 flex-1">
        <NestedValue value={value} depth={0} />
      </div>
    );
  }
  return (
    <span className="min-w-0 flex-1 break-words font-mono">
      {formatAuditValue(value, { tableName, field })}
    </span>
  );
}

// İç içe değerlerde de alan adları ÇEVRİLİR. Eskiden burası `JSON.stringify`
// idi ve blok Türkçe başlıklı olsa da içi ham İngilizce kalıyordu (ölçüm
// 2026-08-25: 10.172 kaydın 2.676'sında en az bir iç içe nesne/dizi var).
//
// ⚠️ DERİNLİK SINIRI load-bearing: audit yükünde tek bir alan (`snapshot`,
// `config`) koca bir belgeyi taşıyabilir. Belirli bir derinlikten sonra ham
// JSON'a düşülür — çeviri denemesi orada okunurluk kazandırmaz, satır sayısını
// patlatır. Ham JSON hâlâ adli inceleme için doğru cevaptır.
const MAX_DEPTH = 2;
/** Uzun dizilerde ilk N eleman gösterilir; gerisi "+N" olarak özetlenir. */
const MAX_ITEMS = 12;

/**
 * Boş değerin TEK biçimi "—" (null, boş metin, boş dizi, boş nesne). Eskiden
 * boş dizi/nesne "(boş)", null "—" basıyordu; aynı çekmecede iki biçim vardı
 * (görsel kontrol 2026-12-04). `formatAuditValue`/`auditValueText` de "—" basar.
 */
const AUDIT_EMPTY_TEXT = "—";

function EmptyValue() {
  return <span className="font-mono text-muted-foreground">{AUDIT_EMPTY_TEXT}</span>;
}

function NestedValue({ value, depth }: { value: unknown; depth: number }) {
  if (value === null || value === undefined) return <EmptyValue />;
  if (typeof value !== "object") {
    return <span className="break-words font-mono">{formatAuditValue(value)}</span>;
  }
  if (depth >= MAX_DEPTH) return <InlineJson data={value} />;

  if (Array.isArray(value)) {
    if (value.length === 0) return <EmptyValue />;
    // Skaler dizi (id listesi, kod listesi) tek satırda okunur — her elemanı
    // ayrı satıra açmak 200 toplu bir işlemde çekmeceyi kullanılmaz yapar.
    if (value.every((v) => v === null || typeof v !== "object")) {
      const shown = value.slice(0, MAX_ITEMS).map((v) => formatAuditValue(v)).join(", ");
      const rest = value.length - MAX_ITEMS;
      return (
        <span className="break-words font-mono" title={`${value.length} kayıt`}>
          {shown}
          {rest > 0 ? ` … +${rest}` : ""}
        </span>
      );
    }
    return (
      <div className="space-y-1">
        {value.slice(0, MAX_ITEMS).map((item, i) => (
          <div key={i} className="border-l pl-2">
            <div className="text-xs text-muted-foreground">{i + 1}.</div>
            <NestedValue value={item} depth={depth + 1} />
          </div>
        ))}
        {value.length > MAX_ITEMS && (
          <div className="text-xs text-muted-foreground">… +{value.length - MAX_ITEMS} kayıt daha</div>
        )}
      </div>
    );
  }

  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return <EmptyValue />;
  return (
    <div className="space-y-0.5">
      {entries.map(([k, v]) => (
        <div key={k} className="flex gap-2">
          <span className="shrink-0 text-muted-foreground">{fieldLabel(k)}</span>
          <NestedValue value={v} depth={depth + 1} />
        </div>
      ))}
    </div>
  );
}

function InlineJson({ data }: { data: unknown }) {
  return (
    <pre className="min-w-0 overflow-x-auto whitespace-pre-wrap break-words font-mono">
      {JSON.stringify(data)}
    </pre>
  );
}

function RawJsonBlock({ title, data }: { title: string; data: unknown }) {
  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </div>
      <pre className="max-h-80 overflow-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed">
        {JSON.stringify(data, null, 2)}
      </pre>
    </div>
  );
}
