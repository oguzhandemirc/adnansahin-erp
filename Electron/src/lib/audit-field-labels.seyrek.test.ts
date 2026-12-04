// =============================================================================
// BEKÇİ — seyrek audit alanları Türkçe basılır (görsel kontrol 2026-12-04)
// =============================================================================
// Ölçüm: yerel gerçek veri kopyasında (adnansahin_kalan_test, son 90 gün,
// 94.480 kayıt) aktivite çekmecesinin gezintisi taklit edildi (üst düzey +
// iç içe 2 düzey + changes[].field): etiket konumunda basılan 406 ham alan
// adının 132'si etiketsizdi. 127'si buraya eklendi; kalan 5'i yetki şablonu
// kodudur (ADMIN_FULL, WEB_*) — alan değil VERİ anahtarı.
// Kapsam FAIL-OPEN kalır (yeni alan ham adla basılır); bu liste yalnız ölçülen
// kümenin geri düşmemesini kilitler. İki sözlüğün eşitliği backend bekçisinde
// (`Teks-Erp/scripts/test_audit_labels.ts`).
// =============================================================================
import { describe, expect, it } from "vitest";
import { AUDIT_FIELD_LABELS } from "./audit-field-labels";
import { fieldLabel, formatAuditValue } from "./audit-labels";

const OLCULEN_SEYREK = `
packingGroupId orderLineId cutNote requiredPropertyIds yazilan atlanan tahsissizMetraj permissionId mergedAt
mergedById mergedIntoId warpBeamSlots unclassified added removed skipped addTagIds removeAll removeTagIds
style sections showLogo showSignatures warpSpecId linearDensityDen count label isCustomerRole isSupplierRole
isSubcontractorRole untouchedChoicePropertyIds job poolTimeoutKind fasonSevk gridGroups placements
blankWidths shipmentDispatch columns kaynak liveDependencies targetUserId stock retryAfterSec labelsStale
need sequence defaultNotes requiredCategoryId dispatchWithoutColor order veritabani selfService
allocationChanges mesajId currency bulutHesapId bulutHesapAdi kaynakAciklama result kod mesaj belgeNo
varlikId outcome entityId messageId cloudAccountId cloudAccountName dokum cascadedRollCount revertedRollCount
plannedProperties manualClosedById manualCloseReason parameters cancelledAt splitFromId cancelledById keys
defter reversed bulunamayan statusuzAtlanan steps previousCompletedAt closedQty reasonText sourceMachineId
previousStatus aday surum kosulanAt sebepKodu damgalanan acilanMetraj key eskiBayrak series hedefDepo
guncellenen kalanDeposuz kuruKosumdakiToplam auditten kolondan ebeveynAuditten kaynaksizAtlanan olay kunye
isEmri valueType deleted addedSackIds thresholdWarning totp addressFold stepStatusChanges templateIds
isPrimary appliesColor isRollSource appliesQuality appliesProperty allowAsWorkOrderStep sourceDefectTypeIds
descriptionFold barcodeGenerated
`
  .trim()
  .split(/\s+/);

describe("seyrek audit alanları", () => {
  it("ölçülen küme 127 alan", () => {
    expect(OLCULEN_SEYREK).toHaveLength(127);
  });

  it("⭐ her biri Türkçe etiketli (ham adla basılmaz)", () => {
    const eksik = OLCULEN_SEYREK.filter((k) => !AUDIT_FIELD_LABELS[k] || fieldLabel(k) === k);
    expect(eksik).toEqual([]);
  });

  it("görevdeki örnekler", () => {
    expect(fieldLabel("yazilan")).toBe("Yazılan tahsisler");
    expect(fieldLabel("atlanan")).toBe("Atlanan tahsisler");
    expect(fieldLabel("warpBeamSlots")).toBe("Levent yuvası sayısı");
  });

  // Aynı ölçümün `kind` değerleri: 27 farklı değerin 7'si ham basılıyordu.
  it("ölçülen `kind` değerleri Türkçe basılır", () => {
    const kinds = ["ALLOCATIONS_REWRITTEN", "MANUAL_SACK_COUNT", "SACK_MOVE", "FIRST_SHIPMENT_DESTINATION", "SACK_TAGS_BULK", "SACK_SPLIT", "SACK_UNSCAN"];
    expect(kinds.filter((k) => formatAuditValue(k) === k)).toEqual([]);
  });
});
