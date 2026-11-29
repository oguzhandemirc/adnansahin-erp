// Hatalar ve Sebepler — sekme ↔ adres eşlemesi, izin bazlı görünürlük ve
// eski iki ekranın route/izin aynası (sekme = yol; ekran kataloğu değişmez).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { definitionTiles } from "@/pages/Definitions/tile-config";
import { allCommandEntries } from "@/components/layout/command-entries";
import {
  DEFECTS_AND_REASONS_HUB_PATH,
  DEFECTS_AND_REASONS_PERMISSION_ANY,
  DEFECTS_AND_REASONS_TABS,
  entryTarget,
  tabOfPath,
  visibleTabs,
} from "./tabs-config";

const has = (...perms: string[]) => (p: string) => perms.includes(p);
const ROUTES_SRC = readFileSync(resolve(__dirname, "../../routes/content-routes.tsx"), "utf8");

/** `path: "x"` bloğunun gövdesi (bir sonraki `path:`e kadar). */
function routeBody(path: string): string {
  const start = ROUTES_SRC.indexOf(`path: "${path}"`);
  expect(start, `${path} route'u yok`).toBeGreaterThanOrEqual(0);
  const rest = ROUTES_SRC.slice(start + 6);
  const end = rest.search(/path:\s*"/);
  return rest.slice(0, end === -1 ? undefined : end);
}

describe("sekme ↔ adres", () => {
  it("iki sekme, sırası Kumaş Hataları → İşlem Sebepleri", () => {
    expect(DEFECTS_AND_REASONS_TABS.map((t) => t.label)).toEqual(["Kumaş Hataları", "İşlem Sebepleri"]);
  });

  it("eski iki adres doğru sekmeye eşlenir (sorgu dizesi / sondaki / yok sayılır)", () => {
    expect(tabOfPath("/definitions/defect-types")?.key).toBe("defects");
    expect(tabOfPath("/definitions/reason-presets")?.key).toBe("reasons");
    expect(tabOfPath("/definitions/reason-presets/")?.key).toBe("reasons");
    expect(tabOfPath("/definitions/defect-types?search=leke")?.key).toBe("defects");
  });

  it("tanınmayan yol sekme değildir", () => {
    expect(tabOfPath(DEFECTS_AND_REASONS_HUB_PATH)).toBeNull();
    expect(tabOfPath("/definitions/return-reasons")).toBeNull();
  });
});

describe("izin bazlı görünürlük", () => {
  it("ikisi de izinli → iki sekme, giriş Kumaş Hataları'na", () => {
    const h = has("quality:read", "roll:read");
    expect(visibleTabs(h).map((t) => t.key)).toEqual(["defects", "reasons"]);
    expect(entryTarget(h)).toBe("/definitions/defect-types");
  });

  it("yalnız quality:read → yalnız Kumaş Hataları", () => {
    const h = has("quality:read");
    expect(visibleTabs(h).map((t) => t.key)).toEqual(["defects"]);
    expect(entryTarget(h)).toBe("/definitions/defect-types");
  });

  it("yalnız roll:read → yalnız İşlem Sebepleri, giriş oraya", () => {
    const h = has("roll:read");
    expect(visibleTabs(h).map((t) => t.key)).toEqual(["reasons"]);
    expect(entryTarget(h)).toBe("/definitions/reason-presets");
  });

  it("hiçbiri → sekme yok, giriş /forbidden", () => {
    const h = has("station:read");
    expect(visibleTabs(h)).toEqual([]);
    expect(entryTarget(h)).toBe("/forbidden");
  });
});

describe("route ve izin aynası (bugünküyle AYNI)", () => {
  it("eski iki adres yaşıyor, izinleri değişmedi ve birleşik sayfayı çiziyor", () => {
    for (const t of DEFECTS_AND_REASONS_TABS) {
      const body = routeBody(t.path.slice(1));
      expect(body).toContain(`requirePermission="${t.permission}"`);
      expect(body).toContain("<DefectsAndReasonsPage />");
    }
    expect(DEFECTS_AND_REASONS_TABS.map((t) => [t.path, t.permission])).toEqual([
      ["/definitions/defect-types", "quality:read"],
      ["/definitions/reason-presets", "roll:read"],
    ]);
  });

  it("giriş yolu kendi izin kapısı taşımaz (yeni ekran/izin kodu yok), yönlendirir", () => {
    const body = routeBody(DEFECTS_AND_REASONS_HUB_PATH.slice(1));
    expect(body).toContain("<DefectsAndReasonsEntry />");
    expect(body).not.toMatch(/requirePermission=|requireAnyPermission=/);
  });
});

describe("Tanımlar karosu ve palet", () => {
  it("iki eski karo yerine TEK karo; izinlerden herhangi biri yeter", () => {
    const keys = definitionTiles.map((t) => t.key);
    expect(keys).not.toContain("defect-types");
    expect(keys).not.toContain("reason-presets");
    const tile = definitionTiles.find((t) => t.key === "defects-and-reasons");
    expect(tile?.title).toBe("Hatalar ve Sebepler");
    expect(tile?.to).toBe(DEFECTS_AND_REASONS_HUB_PATH);
    expect(tile?.permission).toBeUndefined();
    expect(tile?.permissionAny).toEqual(DEFECTS_AND_REASONS_PERMISSION_ANY);
    expect(definitionTiles.filter((t) => t.to.startsWith("/definitions/defect-types"))).toEqual([]);
    expect(definitionTiles.filter((t) => t.to.startsWith("/definitions/reason-presets"))).toEqual([]);
  });

  it("palet: tek üst giriş + her sekme için kendi izinli derin giriş", () => {
    const top = allCommandEntries.filter((e) => e.to === DEFECTS_AND_REASONS_HUB_PATH);
    expect(top).toHaveLength(1);
    expect(top[0]?.deep).toBeFalsy();
    for (const t of DEFECTS_AND_REASONS_TABS) {
      const deep = allCommandEntries.filter((e) => e.to === t.path);
      expect(deep, t.path).toHaveLength(1);
      expect(deep[0]?.deep).toBe(true);
      expect(deep[0]?.permission).toBe(t.permission);
      expect(deep[0]?.label).toBe(t.label);
      expect(deep[0]?.description).toBe(t.paletteHint);
    }
  });
});
