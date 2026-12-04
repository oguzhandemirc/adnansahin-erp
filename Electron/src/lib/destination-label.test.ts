// =============================================================================
// BEKÇİ — sevk yönünün görüntü etiketi TEK kaynaktan (görsel kontrol 2026-12-04)
// =============================================================================
// Aynı değer üç ekranda üç adla basılıyordu ("Yurtdışı" · "İhracat" ·
// "Yurt Dışı (İhracat)"). §1 haritalar tek kaynağın kendisi mi · §2 audit
// sözlüğü aynı terimi mi basıyor · §3 panel kaynağında eski adlar, kullanıcıya
// görünen bir dize olarak (yorum dışında) geri geldi mi.
// =============================================================================
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { DESTINATION_LABELS, destinationLabel } from "./destination-label";
import { formatAuditValue } from "./audit-labels";
import { destinationLabels as sackStoreLabels } from "@/pages/Operations/SackStore/types";
import { destinationLabels as sackEditLabels } from "@/pages/Operations/SackContentEdit/types";
import { shipmentDestinationLabels } from "@/pages/Operations/Shipments/types";
import { BUCKET_LABELS } from "@/pages/Reports/Sales/destinationMix";

describe("sevk yönü etiketi", () => {
  it("⭐ §1 tek terim: Yurtiçi · İhracat; ekran haritaları tek kaynağın kendisi", () => {
    expect(DESTINATION_LABELS).toEqual({ DOMESTIC: "Yurtiçi", EXPORT: "İhracat" });
    expect(sackStoreLabels).toBe(DESTINATION_LABELS);
    expect(sackEditLabels).toBe(DESTINATION_LABELS);
    expect(shipmentDestinationLabels).toBe(DESTINATION_LABELS);
    expect(BUCKET_LABELS.DOMESTIC).toBe(DESTINATION_LABELS.DOMESTIC);
    expect(BUCKET_LABELS.EXPORT).toBe(DESTINATION_LABELS.EXPORT);
    expect(destinationLabel("EXPORT")).toBe("İhracat");
    expect(destinationLabel(null)).toBeNull();
    expect(destinationLabel("YURTDISI")).toBeNull();
  });

  it("§2 aktivite ayrıntısı aynı terimi basar", () => {
    expect(formatAuditValue("EXPORT")).toBe(DESTINATION_LABELS.EXPORT);
    expect(formatAuditValue("DOMESTIC")).toBe(DESTINATION_LABELS.DOMESTIC);
  });

  it("⭐ §3 panel kaynağında eski yön adları kullanıcıya görünen dize olarak yok", () => {
    const root = path.resolve(__dirname, "..");
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(p);
      }
    };
    walk(root);
    // Rapor adı ("Yurtiçi / Yurtdışı Satış") bilinçli istisna: menüde ve komut
    // paletinde bu adla aranır; değeri değil raporu adlandırır.
    const RAPOR_ADI = /Yurtiçi \/ Yurtdışı Satış/g;
    const ESKI = /["'`>]\s*(?:Yurt Dışı|Yurtdışı|Yurt İçi)\b/;
    const hits: string[] = [];
    for (const f of files) {
      fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
        const t = line.trim();
        if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("{/*")) return;
        if (ESKI.test(line.replace(RAPOR_ADI, ""))) hits.push(`${path.relative(root, f)}:${i + 1}: ${t}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
