import { describe, it, expect } from "vitest";
import { buildOutputRollsQuery, changeCount, flattenCut, isMissingEndpoint, type OutputCutNode } from "./output-rolls";
import { closedHeadlines, liveHeadline } from "./produced-headline";

const node = (id: string, children: OutputCutNode[] = []): OutputCutNode => ({
  id, barcode: id, qtyM: 1, now: { key: "DEPODA", label: "Depoda", more: 0, details: ["Depoda"] }, children,
});

describe("buildOutputRollsQuery", () => {
  it("süzgeçler filter[] sarmalında CSV; boş değerler yollanmaz", () => {
    const qs = new URLSearchParams(buildOutputRollsQuery({ batchIds: ["a", "none"], quality: ["FIRST", "SECOND"], now: [], search: "  T1 ", sortBy: "exitQty", sortOrder: "desc", pageSize: 50 }));
    expect(qs.get("filter[batchId]")).toBe("a,none");
    expect(qs.get("filter[quality]")).toBe("FIRST,SECOND");
    expect(qs.has("filter[now]")).toBe(false);
    expect(qs.get("search")).toBe("T1");
    expect(qs.has("batchId")).toBe(false);
  });
  it("kalite verilmezse parametre yok (sunucu varsayılanı)", () => {
    expect(buildOutputRollsQuery({})).toBe("");
  });
});

describe("yardımcılar", () => {
  it("flattenCut çok seviyeli soyu derinlikle düzleştirir", () => {
    const flat = flattenCut([node("a", [node("a1"), node("a2", [node("a2x")])]), node("b")]);
    expect(flat.map((f) => `${f.node.id}:${f.depth}`)).toEqual(["a:1", "a1:2", "a2:2", "a2x:3", "b:1"]);
  });
  it("changeCount durum cümlesini saymaz", () => {
    expect(changeCount({ key: "DEPODA", label: "x", more: 1, details: ["Depoda", "Kalite", "Metre"] })).toBe(2);
  });
  it("isMissingEndpoint yalnız 404/405", () => {
    expect(isMissingEndpoint({ response: { status: 404 } })).toBe(true);
    expect(isMissingEndpoint({ response: { status: 500 } })).toBe(false);
    expect(isMissingEndpoint(null)).toBe(false);
  });
});

describe("üretilen başlığı — kalite kapsamı", () => {
  it("yeni sunucu: headline; eski sunucu: count/totalMeters", () => {
    expect(liveHeadline({ count: 5, totalMeters: 500, headline: { includeSecond: false, count: 3, meters: 300 } })).toEqual({ count: 3, meters: 300 });
    expect(liveHeadline({ count: 5, totalMeters: 500 })).toEqual({ count: 5, meters: 500 });
  });
  it("künye ↔ bugün iki tarafta da AYNI tanım (biri yoksa ikisi de eski)", () => {
    const snap = { rollCount: 4, warehouseM: 300, a1M: 80, headline: { includeSecond: false, count: 3, meters: 300 } };
    const live = { count: 4, totalMeters: 370, headline: { includeSecond: false, count: 3, meters: 290 } };
    expect(closedHeadlines(snap, live)).toEqual({ snap: { count: 3, meters: 300 }, live: { count: 3, meters: 290 }, scope: "1. kalite" });
    expect(closedHeadlines({ ...snap, headline: undefined }, live)).toEqual({ snap: { count: 4, meters: 380 }, live: { count: 4, meters: 370 }, scope: null });
  });
});
