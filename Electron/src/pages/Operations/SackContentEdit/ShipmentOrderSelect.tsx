import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, EyeOff, Factory, Loader2, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { cn } from "@/lib/utils";
import { safeFormat } from "@/lib/format";
import { openOrdersQuery } from "./openOrdersQuery";
import { DEFAULT_SORT, nextSort, sortOrderRows, toOrderRow, type SortKey, type SortState } from "./shipmentOrderRows";
import { notSelectedWarnings, producedForIds } from "./producedFor";
import type { ProducedForOrder } from "./types";

const fmtM = (n: number) => `${Math.round(Number(n))} m`;

/** ReferenceSelect ile aynı gecikme — iki picker aynı ritimde yazılsın. */
const DEBOUNCE_MS = 200;
/** Uç `take: 300` ile keser (`listOpenOrdersWithCoverage`). */
const SERVER_CAP = 300;

interface Props {
  customerId: string;
  branchId: string | null;
  selectedIds: Set<string>;
  onToggle: (orderId: string) => void;
  /**
   * Seçili çuvalların toplarının iş emri siparişleri (önizleme `producedForOrders`).
   * Bu siparişler EN ÜSTTE ve rozetli; seçilmeyip aynı kumaş/renkte başka sipariş
   * seçilirse uyarı. Yoksa (eski backend) tablo bugünkü gibi.
   */
  producedFor?: readonly ProducedForOrder[];
}

/**
 * Seçili ama tabloda GÖRÜNMEYEN siparişler — kaldırılabilir çipler (inceleme 2026-12-03):
 * yalnız sayı söylemek operatörün göremediği seçimi kaldırma yolunu kapatıyordu.
 */
function HiddenSelectedChips({
  ids,
  labelOf,
  onRemove,
}: {
  ids: string[];
  labelOf: (id: string) => string;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5" aria-label="Görünmeyen seçili siparişler">
      <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-500">
        <EyeOff className="h-3.5 w-3.5 shrink-0" /> Listede görünmeyen seçim
        <InfoHint text="Filtre, arama ya da şube yüzünden tabloda görünmüyor; seçim duruyor ve sevkiyata yazılacak. Kaldırmak için ×." />
      </span>
      {ids.map((id) => {
        const no = labelOf(id);
        return (
          <span
            key={id}
            data-hidden-selected
            className="inline-flex h-6 items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 pl-2 pr-0.5 text-xs"
          >
            <span className="font-mono">{no}</span>
            <button
              type="button"
              aria-label={`${no} seçimini kaldır`}
              onClick={() => onRemove(id)}
              className="flex h-5 w-5 items-center justify-center rounded hover:bg-amber-500/20"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        );
      })}
    </div>
  );
}

/**
 * Sevkiyata sayılacak açık siparişleri seç (çoklu) — kompakt tablo, her sipariş
 * TEK satır; varsayılan sıra oluşturma tarihi eski → yeni (FIFO, 2026-12-03).
 * Boş bırakılırsa siparişsiz sevk.
 *
 * ⚠️ ARAMA SUNUCUDA (2026-09-04 saha isteği: *"sevkiyat kur modalında filtreleme
 * yok, bir müşterinin siparişini ararken zorlanıyoruz"*). `GET /open-orders`
 * `take: 300` ile keser; elde kalan diziyi istemcide metinle süzmek, 300'ü aşan
 * bir cariye ait siparişi ararken "sonuç yok" YALANI üretir (2026-08-12 dersi).
 * İstemcideki tek süzgeç "Termini geçmiş"tir — gerekçe `shipmentOrderRows.ts`.
 *
 * ⚠️ DataTable KULLANILMAZ: seçici modalı kalıbı (`docs/kurallar/raporlar.md`)
 * modal içinde DataTable'ı yasaklar; aynı görsel dilde hafif tablo.
 */
export function ShipmentOrderSelect({ customerId, branchId, selectedIds, onToggle, producedFor }: Props) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [onlySelected, setOnlySelected] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Müşteri değişince arama ve süzgeçler SIFIRLANIR: eski cariye yazılmış terim
  // yeni carinin listesini boş gösterir ve operatör "bu müşterinin siparişi yok" sanır.
  useEffect(() => {
    setSearchInput("");
    setDebouncedSearch("");
    setOnlyOverdue(false);
    setOnlySelected(false);
  }, [customerId, branchId]);

  // Anahtar ve sorgu tek tanımdan — ön-seçim (`useProducedForOrders`) aynısını okur.
  const q = useQuery(openOrdersQuery(customerId, branchId, debouncedSearch));
  const orders = useMemo(() => q.data?.data ?? [], [q.data]);
  // Görünmeyen seçimin çipine sipariş no yazabilmek için: bu açılışta görülen her
  // sipariş + iş emri siparişleri. Yalnız etiket içindir; seçim mantığına girmez.
  const seenNumbers = useRef(new Map<string, string>());
  for (const o of orders) seenNumbers.current.set(o.order.id, o.order.orderNumber);
  for (const p of producedFor ?? []) if (!seenNumbers.current.has(p.orderId)) seenNumbers.current.set(p.orderId, p.orderNumber);
  const allRows = useMemo(() => orders.map((o) => toOrderRow(o)), [orders]);
  const pinned = useMemo(() => producedForIds(producedFor), [producedFor]);
  const overdueCount = allRows.filter((r) => r.overdue).length;

  const rows = useMemo(() => {
    const filtered = allRows.filter(
      (r) => (!onlyOverdue || r.overdue) && (!onlySelected || selectedIds.has(r.id)),
    );
    return sortOrderRows(filtered, sort, pinned);
  }, [allRows, onlyOverdue, onlySelected, selectedIds, sort, pinned]);
  const notSelected = useMemo(
    () => notSelectedWarnings({ list: producedFor, customerId, branchId, selectedIds, orders }),
    [producedFor, customerId, branchId, selectedIds, orders],
  );

  // ⚠️ SEÇİM ARAMADAN VE SÜZGEÇTEN BAĞIMSIZ YAŞAR. Seçili bir sipariş görünür
  // listenin dışında kalırsa ekranda hiçbir izi kalmazdı: operatör "seçmedim"
  // sanıp sevkiyatı yanlış siparişe yazardı. Gizlenen seçim SAYIYLA söylenir.
  const visibleIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const hiddenSelected = useMemo(
    () => [...selectedIds].filter((id) => !visibleIds.has(id)),
    [selectedIds, visibleIds],
  );

  const chip = (active: boolean, label: string, onClick: () => void) => (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-8 shrink-0 rounded-md border px-2.5 text-xs transition-colors",
        active ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted/50",
      )}
    >
      {label}
    </button>
  );

  const toolbar = (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <div className="relative min-w-[14rem] flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Sipariş no, kumaş veya renk ara…"
          className="h-8 pl-8 pr-8 text-sm"
        />
        {searchInput && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-0.5 top-1/2 h-7 w-7 -translate-y-1/2"
            aria-label="Aramayı temizle"
            onClick={() => setSearchInput("")}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
      {chip(onlyOverdue, `Termini geçmiş (${overdueCount})`, () => setOnlyOverdue((v) => !v))}
      {chip(onlySelected, `Yalnız seçili (${selectedIds.size})`, () => setOnlySelected((v) => !v))}
    </div>
  );

  const th = (key: SortKey | null, label: string, align: "left" | "right" = "left") => {
    const active = key != null && sort.key === key;
    const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th
        scope="col"
        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
        className={cn("px-2 py-1.5 font-medium", align === "right" && "text-right")}
      >
        {key ? (
          <button
            type="button"
            onClick={() => setSort((s) => nextSort(s, key))}
            className={cn(
              "inline-flex items-center gap-1 uppercase tracking-wide hover:text-foreground",
              active && "text-foreground",
            )}
          >
            {label}
            <Icon className={cn("h-3 w-3", !active && "opacity-40")} />
          </button>
        ) : (
          <span className="uppercase tracking-wide">{label}</span>
        )}
      </th>
    );
  };

  let body: ReactNode;
  if (q.isLoading) {
    body = (
      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Açık siparişler yükleniyor…
      </div>
    );
  } else if (orders.length === 0) {
    // "Aramada yok" ile "hiç yok" AYRI cümleler: ikisini tek metne toplamak
    // operatöre olmayan bir gerçeği ("siparişi yok") söyler.
    body = (
      <p className="py-3 text-center text-xs text-muted-foreground">
        {debouncedSearch
          ? `"${debouncedSearch}" ile eşleşen açık sipariş yok.`
          : "Bu müşterinin açık siparişi yok."}
      </p>
    );
  } else {
    body = (
      <div className="max-h-[40vh] overflow-auto rounded-md border">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="w-8 px-2 py-1.5">
                <span className="sr-only">Seç</span>
              </th>
              {th("orderNumber", "Sipariş no")}
              {th("orderDate", "Oluşturma")}
              {th("deadline", "Termin")}
              {th(null, "Kumaş / renk")}
              {th("lineCount", "Kalem", "right")}
              {th("openMeters", "Açık", "right")}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-3 text-center text-muted-foreground">
                  Filtreye uyan sipariş yok.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const checked = selectedIds.has(r.id);
                return (
                  <tr
                    key={r.id}
                    data-state={checked ? "selected" : undefined}
                    onClick={() => onToggle(r.id)}
                    className={cn(
                      "cursor-pointer border-b transition-colors last:border-0",
                      checked ? "bg-primary/5" : "hover:bg-muted/40",
                    )}
                  >
                    <td className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => onToggle(r.id)}
                        aria-label={`${r.orderNumber} seç`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5">
                      <span className="font-mono font-medium" data-order-no>{r.orderNumber}</span>
                      {pinned.has(r.id) && (
                        <Badge variant="secondary" className="ml-1.5 gap-1 px-1.5 py-0 text-xs font-normal" title="Bu çuvallar için üretildi">
                          <Factory className="h-3 w-3" aria-hidden />
                          <span aria-hidden>Üretildi</span>
                          <span className="sr-only">Bu çuvallar için üretildi</span>
                        </Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{safeFormat(r.orderDate, "dd.MM.yyyy")}</td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-2 py-1.5 tabular-nums",
                        r.overdue ? "font-medium text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {safeFormat(r.deadline, "dd.MM.yyyy")}
                    </td>
                    {/* `w-full max-w-0`: kalan genişliği bu sütun alır ve kısaltır — tablo yatay kaymaz (1280 + Çok büyük). */}
                    <td className="w-full max-w-0 px-2 py-1.5" title={r.firstLine}>
                      <div className="flex max-w-[14rem] items-center">
                        <span className="min-w-0 truncate">{r.firstLine}</span>
                        {r.lineCount > 1 && <span className="ml-1 shrink-0 text-muted-foreground">+{r.lineCount - 1}</span>}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{r.lineCount}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{fmtM(r.openMeters)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div>
      {toolbar}
      {hiddenSelected.length > 0 && (
        <HiddenSelectedChips ids={hiddenSelected} labelOf={(id) => seenNumbers.current.get(id) ?? "Sipariş"} onRemove={onToggle} />
      )}
      {body}
      {orders.length >= SERVER_CAP && (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          İlk {SERVER_CAP} açık sipariş gösteriliyor
          <InfoHint text="Aradığınız sipariş listede yoksa arama kutusunu kullanın." />
        </p>
      )}
      {notSelected.length > 0 && (
        <ul className="mt-1.5 space-y-0.5" aria-label="İş emri siparişi uyarıları">
          {notSelected.map((w) => (
            <li key={w} className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-500">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {w}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
