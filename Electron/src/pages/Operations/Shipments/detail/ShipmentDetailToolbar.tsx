import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FacetSelect } from "./FacetSelect";
import type { FacetKind, ShipmentDetailFilter } from "./useShipmentDetailFilter";

const chipPrefix: Record<FacetKind, string> = {
  item: "Kumaş",
  color: "Renk",
  quality: "Kalite",
  width: "En",
};

/** Sevkiyat detay araç çubuğu — TEK satır: arama + facet'ler (kumaş/renk/kalite/en) +
 *  (varsa) kaldırılabilir filtre çipleri + sağda "Tümünü Aç/Kapat". Sayılar burada değil,
 *  listenin altındaki toplam şeridindedir (`ShipmentDetailTotalsBar`). Dar ekranda sarar. */
export function ShipmentDetailToolbar({ f }: { f: ShipmentDetailFilter }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/20 px-3 py-2">
      <div className="relative w-64 min-w-0 max-w-full">
        <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={f.q}
          onChange={(e) => f.setQ(e.target.value)}
          placeholder="Barkod, kumaş, renk, çuval no..."
          className="h-8 pl-8 text-sm"
        />
      </div>
      <FacetSelect
        label="Kumaş"
        options={f.itemOptions.map((o) => ({ value: o.id, label: o.name }))}
        selected={f.itemFacet}
        onToggle={f.toggleItem}
        onClear={f.clearItem}
      />
      <FacetSelect
        label="Renk"
        options={f.colorOptions.map((o) => ({ value: o.id, label: o.name }))}
        selected={f.colorFacet}
        onToggle={f.toggleColor}
        onClear={f.clearColor}
      />
      <FacetSelect
        label="Kalite"
        options={f.qualityOptions.map((g) => ({ value: g, label: g }))}
        selected={f.qualityFacet}
        onToggle={f.toggleQuality}
        onClear={f.clearQuality}
      />
      <FacetSelect
        label="En"
        options={f.widthOptions.map((o) => ({ value: o.id, label: o.name }))}
        selected={f.widthFacet}
        onToggle={f.toggleWidth}
        onClear={f.clearWidth}
      />

      {/* Aktif facet çipleri + temizle — tek grup: sığmazsa BİRLİKTE alt satıra iner. */}
      {f.isFiltering && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {f.activeChips.map((c) => (
            <Badge
              key={`${c.kind}:${c.value}`}
              variant="outline"
              className="gap-1 border-primary/40 bg-primary/5 py-0.5 pl-2 pr-1 text-xs font-normal"
            >
              <span className="text-muted-foreground">{chipPrefix[c.kind]}:</span>
              {c.label}
              <button
                type="button"
                onClick={() => f.removeChip(c.kind, c.value)}
                className="ml-0.5 rounded-sm p-0.5 hover:bg-muted"
                aria-label={`${chipPrefix[c.kind]} ${c.label} filtresini kaldır`}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-1.5 text-xs text-muted-foreground"
            onClick={f.clearAll}
          >
            Filtreleri temizle
          </Button>
        </div>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ml-auto h-8 shrink-0 px-2 text-xs"
        onClick={f.allExpanded ? f.collapseAll : f.expandAll}
      >
        {f.allExpanded ? "Tümünü Kapat" : "Tümünü Aç"}
      </Button>
    </div>
  );
}
