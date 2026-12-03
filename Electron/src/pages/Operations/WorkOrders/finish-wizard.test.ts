// "İş emrini bitir" saf modeli — sunucu sözleşmesinin istemci aynası.
// Negatif sonda (kırmızı görüldü): optionsFor'da boyalı süzgeci kaldırınca, stepsFor'da
// noProduction koşulu ters çevrilince, buildFinishPayload'da rollIds kopyalanıp süzülünce
// ve fason firesinde taraf varsayılanı silinince ilgili vaka ❌.
// 2026-12-04: sihirbazda İleri/İptal et kapısından `!metersOk` kaldırılınca ölçülmemiş top vakası ❌ (WorkOrderFinishWizard.test).
import { describe, expect, it } from "vitest";
import {
  applyAction,
  buildFinishPayload,
  canFinishWorkOrder,
  defaultChoices,
  metersComplete,
  metersNeededIn,
  optionsFor,
  parseMeters,
  stepsFor,
  summaryLines,
  type FinishGroup,
} from "./finish-wizard";

const station = (over: Partial<FinishGroup> = {}): FinishGroup => ({
  key: "STATION:s1",
  place: "STATION",
  stepId: "s1",
  stationName: "Tambur",
  rollIds: ["r1", "r2"],
  rollCount: 2,
  meters: 200,
  hasDyed: false,
  dyedCount: 0,
  rolls: [
    { id: "r1", barcode: "B1", qty: 100, dyed: false },
    { id: "r2", barcode: "B2", qty: 100, dyed: false },
  ],
  ...over,
});
const fason = (over: Partial<FinishGroup> = {}): FinishGroup =>
  station({ key: "FASON:f1", place: "FASON", stepId: "f1", stationName: "Boyahane", rollIds: ["f1r"], rollCount: 1, ...over });

describe("optionsFor", () => {
  it("iptalde ve fasonda üç karar", () => {
    expect(optionsFor(station(), "CANCEL")).toEqual(["STOCK", "SCRAP", "CANCELLED"]);
    expect(optionsFor(fason(), "CLOSE")).toEqual(["STOCK", "SCRAP", "CANCELLED"]);
  });
  it("kapatmada istasyon grubu altı karar; boyalı grupta stoğa geri YOK", () => {
    expect(optionsFor(station(), "CLOSE")).toHaveLength(6);
    expect(optionsFor(station(), "CLOSE")).toContain("STOCK");
    const dyed = optionsFor(station({ hasDyed: true, dyedCount: 1 }), "CLOSE");
    expect(dyed).not.toContain("STOCK");
    expect(dyed).toHaveLength(5);
  });
});

describe("stepsFor", () => {
  it("üretim yoksa 'Üretim bitti mi?' atlanır", () => {
    expect(stepsFor({ noProduction: true, groups: [] }, {}, {})).toEqual(["reason", "summary"]);
    expect(stepsFor({ noProduction: false, groups: [] }, {}, {})[0]).toBe("mode");
  });
  it("fire seçilince fire sebebi adımı girer", () => {
    const g = station();
    expect(stepsFor({ noProduction: false, groups: [g] }, { [g.key]: { action: "STOCK" } }, {})).not.toContain("scrapReason");
    expect(stepsFor({ noProduction: false, groups: [g] }, { [g.key]: { action: "SCRAP" } }, {})).toContain("scrapReason");
    // Top top ezme de sayılır.
    expect(stepsFor({ noProduction: false, groups: [g] }, { [g.key]: { action: "STOCK" } }, { r1: { action: "SCRAP" } })).toContain(
      "scrapReason",
    );
  });
  it("hatalı kayıt seçilince ROLL_CANCEL sebebi adımı genel sebepten ÖNCE girer", () => {
    const g = station();
    expect(stepsFor({ noProduction: false, groups: [g] }, { [g.key]: { action: "STOCK" } }, {})).not.toContain("cancelReason");
    const steps = stepsFor({ noProduction: false, groups: [g] }, { [g.key]: { action: "STOCK" } }, { r1: { action: "CANCELLED" } });
    expect(steps.slice(-3)).toEqual(["cancelReason", "reason", "summary"]);
  });
});

describe("defaultChoices", () => {
  it("iptalde ham stok; kapatmada istasyon grubu seçimsiz, fason ham stok", () => {
    expect(defaultChoices([station()], "CANCEL")["STATION:s1"]).toEqual({ action: "STOCK" });
    expect(defaultChoices([station()], "CLOSE")["STATION:s1"]).toEqual({ action: null });
    expect(defaultChoices([fason()], "CLOSE")["FASON:f1"]).toEqual({ action: "STOCK" });
  });
});

describe("buildFinishPayload", () => {
  it("grup rollIds önizlemeden AYNEN gider", () => {
    const g = station();
    const p = buildFinishPayload({
      mode: "CANCEL",
      preview: { groups: [g], orderLinked: false },
      choices: { [g.key]: { action: "STOCK" } },
      overrides: {},
      reason: "  Mükerrer  ",
      reasonCode: "MUKERRER",
      scrapReasonCode: null,
      scrapReasonText: null,
    });
    expect(p.groups[0]!.rollIds).toBe(g.rollIds);
    expect(p.reason).toBe("Mükerrer");
    // Hatalı kayıt kararı yoksa ROLL_CANCEL kodu gitmez (genel sebep katalogsuz).
    expect(p.reasonCode).toBeNull();
    expect(p.scrapReasonCode).toBeUndefined();
    expect(p.rolls).toBeUndefined();
  });

  it("hatalı kayıt kararı varsa ROLL_CANCEL kodu gider", () => {
    const g = station();
    const p = buildFinishPayload({
      mode: "CANCEL",
      preview: { groups: [g], orderLinked: false },
      choices: { [g.key]: { action: "CANCELLED" } },
      overrides: {},
      reason: "Yanlış açıldı",
      reasonCode: "MUKERRER",
      scrapReasonCode: null,
      scrapReasonText: null,
    });
    expect(p.reasonCode).toBe("MUKERRER");
  });

  it("fason firesinde taraf varsayılanı fasoncu; seçilirse fabrika", () => {
    const g = fason();
    const base = { mode: "CANCEL" as const, preview: { groups: [g], orderLinked: false }, overrides: {}, reason: "abc", reasonCode: null, scrapReasonCode: "TOP_BASI", scrapReasonText: null };
    const p1 = buildFinishPayload({ ...base, choices: { [g.key]: applyAction(undefined, "SCRAP", "FASON") } });
    expect(p1.groups[0]).toMatchObject({ action: "SCRAP", scrapParty: "SUBCONTRACTOR" });
    expect(p1.scrapReasonCode).toBe("TOP_BASI");
    const p2 = buildFinishPayload({ ...base, choices: { [g.key]: { action: "SCRAP", scrapParty: "FACTORY" } } });
    expect(p2.groups[0]).toMatchObject({ scrapParty: "FACTORY" });
    // Taraf hiç seçilmemiş ham karar da fasoncuya düşer (sunucu SCRAP_PARTY_REQUIRED vermesin).
    const p3 = buildFinishPayload({ ...base, choices: { [g.key]: { action: "SCRAP" } } });
    expect(p3.groups[0]).toMatchObject({ scrapParty: "SUBCONTRACTOR" });
  });

  it("istasyon firesinde taraf gönderilmez; devirde sipariş bağı önizlemeden", () => {
    const g = station();
    const p = buildFinishPayload({
      mode: "CLOSE",
      preview: { groups: [g], orderLinked: true },
      choices: { [g.key]: { action: "TRANSFER" } },
      overrides: { r2: { action: "SCRAP" } },
      reason: "abc",
      reasonCode: null,
      scrapReasonCode: "LEKE",
      scrapReasonText: null,
    });
    expect(p.groups[0]!.scrapParty).toBeUndefined();
    expect(p.transferOrderMode).toBe("keep");
    expect(p.rolls).toEqual([{ rollId: "r2", action: "SCRAP" }]);
  });
});

describe("summaryLines", () => {
  it("'12 top ham stoğa · 3 top fire (fasoncu)' kalıbı", () => {
    const s = station();
    const f = fason({ rollIds: ["a", "b", "c"], rollCount: 3 });
    const lines = summaryLines(
      "CANCEL",
      [s, f],
      { [s.key]: { action: "STOCK" }, [f.key]: { action: "SCRAP", scrapParty: "SUBCONTRACTOR" } },
      {},
    );
    expect(lines).toEqual(["2 top ham stoğa", "3 top fire (fasoncu)"]);
  });
});

describe("canFinishWorkOrder", () => {
  it("yalnız açık iş emri", () => {
    expect(canFinishWorkOrder({ status: "PLANNED" })).toBe(true);
    expect(canFinishWorkOrder({ status: "IN_PROGRESS" })).toBe(true);
    expect(canFinishWorkOrder({ status: "COMPLETED" })).toBe(false);
    expect(canFinishWorkOrder({ status: "SUPERSEDED" })).toBe(false);
    expect(canFinishWorkOrder(null)).toBe(false);
  });
});

describe("ölçülmemiş top metresi (2026-12-04)", () => {
  const g = station({
    rolls: [
      { id: "r1", barcode: null, qty: 0, dyed: true, unmeasured: true, rawQty: 120 },
      { id: "r2", barcode: "B2", qty: 100, dyed: false, unmeasured: false },
    ],
  });
  it("parseMeters: virgül/nokta, boş ve ≤0 null", () => {
    expect(parseMeters("12,5")).toBe(12.5);
    expect(parseMeters("40")).toBe(40);
    expect(parseMeters("")).toBeNull();
    expect(parseMeters("0")).toBeNull();
    expect(parseMeters("-3")).toBeNull();
    expect(parseMeters("abc")).toBeNull();
  });
  it("yalnız ham stoğa dönen ölçülmemiş top sorulur; top top fire ezmesi soruyu kaldırır", () => {
    const stock = { [g.key]: { action: "STOCK" as const } };
    expect(metersNeededIn(g, stock, {}).map((r) => r.id)).toEqual(["r1"]);
    expect(metersNeededIn(g, { [g.key]: { action: "SCRAP" as const } }, {})).toEqual([]);
    expect(metersNeededIn(g, stock, { r1: { action: "CANCELLED" } })).toEqual([]);
    expect(metersComplete([g], stock, {}, {})).toBe(false);
    expect(metersComplete([g], stock, {}, { r1: "95" })).toBe(true);
  });
  it("gövdeye yalnız sorulan topun metresi gider", () => {
    const body = buildFinishPayload({
      mode: "CANCEL",
      preview: { groups: [g], orderLinked: false },
      choices: { [g.key]: { action: "STOCK" } },
      overrides: {},
      reason: "test",
      reasonCode: null,
      scrapReasonCode: null,
      scrapReasonText: null,
      meters: { r1: "95,5", r2: "999" },
    });
    expect(body.meters).toEqual([{ rollId: "r1", qty: 95.5 }]);
  });
});
