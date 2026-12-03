import { Fragment, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, CornerDownRight } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { fmtDateTime } from "@/pages/Reports/_components/formatters";
import { changeCount, flattenCut, type OutputNow, type OutputRollItem, type OutputSortKey } from "./output-rolls";

/**
 * Çıkan Toplar tablosu — Barkod · Parti · Çıkış tarihi · Kalite · Çıkış m · Şu an.
 * Sol yarı ÇIKIŞ anıdır (donmuş), "Şu an" bugünkü durumdur (sunucu cümlesi).
 * Sıralama sunucuda: başlık tıklaması yalnız parametreyi değiştirir.
 * Kesilen topun çocukları (çok seviyeli) ana satırın altında açılır; sayıma girmez.
 */
interface Props {
  items: OutputRollItem[];
  sortBy: OutputSortKey;
  sortOrder: "asc" | "desc";
  onSort: (key: OutputSortKey) => void;
  /** Topun geçmişini aç (izin yoksa null → satır tıklanmaz). */
  onOpenRoll: ((rollId: string) => void) | null;
}

const COLUMNS: { key: OutputSortKey; label: string; right?: boolean }[] = [
  { key: "barcode", label: "Barkod" },
  { key: "batch", label: "Parti" },
  { key: "exitAt", label: "Çıkış tarihi" },
  { key: "exitQty", label: "Çıkış m", right: true },
];

function SortHeader({ col, sortBy, sortOrder, onSort }: { col: (typeof COLUMNS)[number] } & Pick<Props, "sortBy" | "sortOrder" | "onSort">) {
  const active = sortBy === col.key;
  const Icon = sortOrder === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={cn("whitespace-nowrap px-2 py-1.5 font-medium", col.right && "text-right")} aria-sort={active ? (sortOrder === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => onSort(col.key)}>
        {col.label}
        {active && <Icon className="h-3 w-3" />}
      </button>
    </th>
  );
}

export function NowCell({ now }: { now: OutputNow }) {
  const changes = changeCount(now);
  return (
    <span className="inline-flex items-center gap-1.5" title={now.details.join("\n")}>
      {changes > 0 && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-label="Çıkıştan bu yana değişti" />}
      <span>{now.label}</span>
      {now.more > 0 && <span className="rounded bg-muted px-1 text-[0.625rem] text-muted-foreground">+{now.more} değişiklik</span>}
    </span>
  );
}

function RollRow({ item, onOpenRoll }: { item: OutputRollItem; onOpenRoll: Props["onOpenRoll"] }) {
  const [open, setOpen] = useState(false);
  const sub = flattenCut(item.cutChildren);
  const clickable = onOpenRoll !== null;
  return (
    <Fragment>
      <tr
        className={cn("border-t", clickable && "cursor-pointer hover:bg-muted/40")}
        onClick={clickable ? () => onOpenRoll(item.id) : undefined}
        data-testid="output-roll-row"
      >
        <td className="whitespace-nowrap px-2 py-1.5 font-mono">
          {sub.length > 0 ? (
            <button
              type="button"
              className="mr-1 inline-flex align-middle text-muted-foreground hover:text-foreground"
              aria-expanded={open}
              aria-label={open ? "Kesilen topları gizle" : "Kesilen topları göster"}
              onClick={(e) => {
                e.stopPropagation();
                setOpen((v) => !v);
              }}
            >
              <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-90")} />
            </button>
          ) : null}
          {item.barcode ?? "—"}
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 font-mono">{item.batchNumber ?? "—"}</td>
        <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{fmtDateTime(item.exitAt)}</td>
        <td className="whitespace-nowrap px-2 py-1.5">{item.exitQualityLabel}</td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{formatNumber(item.exitQtyM, 1)}</td>
        <td className="px-2 py-1.5">
          <NowCell now={item.now} />
        </td>
      </tr>
      {open &&
        sub.map(({ node, depth }) => (
          <tr
            key={node.id}
            className={cn("bg-muted/20 text-muted-foreground", clickable && "cursor-pointer hover:bg-muted/40")}
            onClick={clickable ? () => onOpenRoll(node.id) : undefined}
            data-testid="output-roll-subrow"
          >
            <td className="whitespace-nowrap py-1 pr-2 font-mono" style={{ paddingLeft: `${0.5 + depth}rem` }}>
              <CornerDownRight className="mr-1 inline h-3 w-3" />
              {node.barcode ?? "—"}
            </td>
            <td className="px-2 py-1" colSpan={3}>
              Kesimden
            </td>
            <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{formatNumber(node.qtyM, 1)}</td>
            <td className="px-2 py-1 text-foreground">
              <NowCell now={node.now} />
            </td>
          </tr>
        ))}
    </Fragment>
  );
}

export function OutputRollsTable({ items, sortBy, sortOrder, onSort, onOpenRoll }: Props) {
  return (
    <div className="overflow-x-auto rounded-md border border-border/50">
      <table className="w-full text-xs">
        <thead className="bg-muted/30 text-left text-muted-foreground">
          <tr>
            {COLUMNS.slice(0, 3).map((c) => (
              <SortHeader key={c.key} col={c} sortBy={sortBy} sortOrder={sortOrder} onSort={onSort} />
            ))}
            <th className="whitespace-nowrap px-2 py-1.5 font-medium">Kalite</th>
            <SortHeader col={COLUMNS[3]!} sortBy={sortBy} sortOrder={sortOrder} onSort={onSort} />
            <SortHeader col={{ key: "now", label: "Şu an" }} sortBy={sortBy} sortOrder={sortOrder} onSort={onSort} />
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <RollRow key={it.id} item={it} onOpenRoll={onOpenRoll} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
