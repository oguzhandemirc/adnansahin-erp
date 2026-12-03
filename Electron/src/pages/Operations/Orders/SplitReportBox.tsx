import { InfoHint } from "@/components/ui/info-hint";
// "Her kalem ayrı sipariş" kayıt özeti: oluşan sipariş numaraları + kaydedilemeyen kalemler ve nedenleri.
// Kaydedilemeyen kalemler formda kalır; "yeniden dene" yalnız onları gönderir (aynı kalem token'larıyla).
export interface SplitReportState {
  /** Bu form açılışında oluşan sipariş numaraları (yeniden denemelerde birikir). */
  created: string[];
  /** Son denemede kaydedilemeyenler; `position` formdaki kalem sırası (1'den). */
  failed: { key: string; position: number; message: string; code: string | null }[];
}

export function SplitReportBox({ report }: { report: SplitReportState }) {
  return (
    <div className="mx-2 shrink-0 space-y-1 rounded-md border bg-muted/30 p-3 text-xs" data-testid="split-report" role="status">
      {report.created.length > 0 && (
        <p>
          <span className="font-medium text-emerald-700">Oluşturulan siparişler ({report.created.length}):</span>{" "}
          {report.created.join(", ")}
        </p>
      )}
      {report.failed.length > 0 && (
        <>
          <p className="flex items-center gap-1.5 font-medium text-destructive">
            Kaydedilemeyen kalemler ({report.failed.length})
            <InfoHint text="Bu kalemler formda kaldı; düzeltip yeniden kaydedin. Yalnız bunlar gönderilir." />
          </p>
          <ul className="list-disc pl-5">
            {report.failed.map((f) => (
              <li key={f.key}>
                {f.position}. kalem: {f.message}
                {f.code ? ` (${f.code})` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
