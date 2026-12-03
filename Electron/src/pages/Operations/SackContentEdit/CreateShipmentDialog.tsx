import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageSquareText, Truck, UserRound } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Callout } from "@/components/ui/callout";
import { InfoHint } from "@/components/ui/info-hint";
import { SelectionConflictCallout, UnweighedCallout } from "./CreateShipmentNotices";
import { ShipmentMismatchSummary } from "./ContentMismatchBanner";
import { ReferenceSelect } from "@/components/forms/ReferenceSelect";
import { customerService } from "@/pages/Customers/service";
import { BranchSelect } from "@/pages/Customers/BranchSelect";
import {
  useCustomerBranchesEnabled,
  useShippingOrderRequirement,
  useShippingWeighRequiredEnabled,
} from "@/hooks/usePricingEnabled";
import { sackHubService } from "./service";
import { invalidateSackHub } from "./useSackData";
import { ShipmentOrderSelect } from "./ShipmentOrderSelect";
import { toggleInSet } from "./shipmentOrderRows";
import { ShipmentPreviewPanel } from "./ShipmentPreviewPanel";
import type { SackSearchRow, ShipmentDestination } from "./types";
import { resolveDestination, useDestinationLock } from "./destinationDefault";
import { DestinationLockField } from "./DestinationLockField";
import { shipmentService } from "@/pages/Operations/Shipments/service";
import { ShipmentSackCountField } from "./ShipmentSackCountField";
import { serverSuccessText } from "@/lib/serverNotes";
import { useAttemptToken } from "@/lib/attemptToken";
import { OtherCustomerProducedFor, useProducedForOrders } from "./ProducedForNotice";

/**
 * Diyaloğun GERÇEKTEN okuduğu çuval alanları.
 *
 * ⚠️ Bilerek `SackSearchRow`ın DAR bir alt kümesi: liste ekranı tam satırı
 * verir (yapısal olarak atanabilir), çuval EDİTÖRÜ ise elindeki tek çuvaldan
 * bu nesneyi kurar. Tam satır istenseydi editörün `createdAt`/`rollCount`/
 * `matchQty` gibi LİSTEYE ait alanları UYDURMASI gerekirdi — bugün kullanılmadığı
 * için zararsız görünen, yarın diyalog o alanı okuduğu gün sessizce yanlış
 * rakam basacak bir dolgu. Tip, "bu diyalog neye bakar" sorusunun cevabıdır.
 */
export type ShipmentDialogSack = Pick<
  SackSearchRow,
  "id" | "sackNo" | "weightKg" | "customer" | "branch" | "hasNote" | "notePreview"
>;

interface Props {
  /** Sevk edilecek DEPO çuvalları (seçim); null = kapalı. */
  sacks: ShipmentDialogSack[] | null;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

/**
 * Seçili depo çuvallarından sevkiyat kur — müşteri/şube çöz (çuvallar bir müşteriye
 * bağlıysa kilitli, değilse seçilir) → (opsiyonel) sipariş seç → CANLI önizleme
 * (fazla/mükerrer/siparişsiz uyarıları) → yurtiçi/dışı + kod → PLANNED sevkiyat.
 */
export function CreateShipmentDialog({ sacks, onOpenChange, onCreated }: Props) {
  const qc = useQueryClient();
  const open = !!sacks && sacks.length > 0;
  const rows = useMemo(() => sacks ?? [], [sacks]);
  // Yorumlu çuvallar — sevk kurulurken operatörün görmesi gereken notlar.
  const notedRows = useMemo(() => rows.filter((s) => s.hasNote), [rows]);
  const sackIds = useMemo(() => rows.map((s) => s.id), [rows]);
  const sackKey = sackIds.join(",");

  // Çuvallardaki (null-olmayan) müşteri/şube → kilit veya çakışma.
  const distinctCustomers = useMemo(() => [...new Set(rows.filter((s) => s.customer).map((s) => s.customer!.id))], [rows]);
  const distinctBranches = useMemo(() => [...new Set(rows.filter((s) => s.branch).map((s) => s.branch!.id))], [rows]);
  const lockedCustomerId = distinctCustomers.length === 1 ? distinctCustomers[0]! : null;
  const lockedCustomerName = rows.find((s) => s.customer?.id === lockedCustomerId)?.customer?.name ?? null;
  const lockedBranchId = distinctBranches.length === 1 ? distinctBranches[0]! : null;
  const customerConflict = distinctCustomers.length > 1;
  const branchConflict = distinctBranches.length > 1;

  const [customerId, setCustomerId] = useState<string | undefined>();
  const [branchId, setBranchId] = useState<string | null>(null);
  const branchesEnabled = useCustomerBranchesEnabled();
  const orderRequirement = useShippingOrderRequirement();
  const weighRequired = useShippingWeighRequiredEnabled();
  /** Sunucunun döndüğü engel-olmayan notlar — sevkiyat KURULDUKTAN sonra. */
  const [postWarnings, setPostWarnings] = useState<string[]>([]);
  const [orderless, setOrderless] = useState(false);
  const [orderIds, setOrderIds] = useState<Set<string>>(new Set());
  /** Yalnız zincir boşken (ilk sevk) operatörün seçimi; kilitliyken yok sayılır. */
  const [picked, setPicked] = useState<ShipmentDestination | null>(null);
  // İdempotency (A4) — token mantıksal deneme başına (kk1.md), deneme içinde sabit
  // → timeout-retry kurulmuş sevkiyatı geri alır (kör 409 yerine).
  const attempt = useAttemptToken();

  useEffect(() => {
    if (!open) return;
    setCustomerId(lockedCustomerId ?? undefined);
    setBranchId(lockedBranchId ?? null);
    setOrderless(false);
    setOrderIds(new Set());
    setPicked(null);
    setPostWarnings([]);
    attempt.renew(); // yeni açılış = yeni mantıksal deneme
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sackKey]);

  const effCustomerId = lockedCustomerId ?? customerId;
  const effBranchId = lockedBranchId ?? branchId;
  const lockQ = useDestinationLock(effCustomerId, effBranchId, open);
  const { destination, chosen } = resolveDestination({ lock: lockQ.data, picked });
  const activeOrderIds = orderless ? [] : [...orderIds];

  const previewQ = useQuery({
    queryKey: ["shipment-preview", sackKey, effCustomerId ?? null, effBranchId ?? null, orderless ? "none" : activeOrderIds.slice().sort().join(",")],
    queryFn: () =>
      sackHubService.previewShipment({ sackIds, customerId: effCustomerId ?? null, branchId: effBranchId ?? null, orderIds: activeOrderIds }),
    enabled: open,
    staleTime: 3_000,
  });

  // İş emri siparişleri ("Bu çuvallar için üretildi") + bayrak açıkken ön-seçim — `ProducedForNotice`.
  const producedFor = useProducedForOrders({ open, sackIds, sackKey, customerId: effCustomerId, branchId: effBranchId ?? null, setOrderIds });

  const unweighed = rows.filter((s) => s.weightKg == null).length;

  // Araca yüklenen gerçek çuval adedi — gerekçe `ShipmentSackCountField` başlığında.
  const [manualSackText, setManualSackText] = useState("");
  const manualSack = manualSackText.trim() === "" ? null : Number.parseInt(manualSackText.trim(), 10);
  const manualSackGecersiz =
    manualSackText.trim() !== "" && (!Number.isFinite(manualSack) || manualSack! < 1 || manualSack! > 9999);

  const createMut = useMutation({
    mutationFn: () =>
      sackHubService.createShipment({
        sackIds,
        customerId: effCustomerId!,
        branchId: effBranchId ?? null,
        orderIds: activeOrderIds,
        destination: destination ?? undefined,
        ...(chosen ? { destinationChosen: true as const } : {}),
        clientToken: attempt.token(),
        orderless,
      }),
    onError: (e) => attempt.onFailure(e),
    onSuccess: async (res) => {
      attempt.onSuccess();
      // Beyan AYRI uçtan yazılır: `createShipment` sözleşmesine alan eklemek
      // Zod'un iki ucunu birden değiştirmeyi gerektirirdi ve bu alan bir
      // ANNOTATION'dır (belge çekirdeğine girmez, sürüm doğurmaz). Kurulum
      // başarılı olduktan sonra yazılır; yazım düşse bile sevkiyat sağlamdır.
      if (manualSack != null && !manualSackGecersiz) {
        try {
          await shipmentService.setManualSackCount(res.data.id, manualSack);
        } catch {
          toast.warning("Sevkiyat kuruldu ama çuval adedi yazılamadı — detaydan girebilirsiniz.");
        }
      }
      // Sevk onayı KAPALIYKEN (varsayılan) backend oluşturur oluşturmaz sevk eder
      // (dispatched=true, stok düştü); AÇIKKEN yalnız PLANNED kurulur.
      toast.success(
        serverSuccessText(
          res,
          res.data.dispatched
            ? `Sevk edildi: ${res.data.shipmentNo}`
            : `Sevkiyat kuruldu — onay bekliyor: ${res.data.shipmentNo}`,
        ),
      );
      invalidateSackHub(qc, { shipment: true });
      onCreated();
      // ⚠️ UYARI TOAST DEĞİL, LİSTE — ve diyalog AÇIK KALIR. Sunucunun
      // `warnings`i (bugün: "bu sevkiyat hiçbir siparişe yazılmadı") 2026-09-03'e
      // kadar HİÇ gösterilmiyordu: `warn` rejimi kâğıt üzerinde vardı, ekranda
      // yoktu. Toast 4 saniyede kaybolur ve tam da bu uyarı bir DÜZELTME
      // çağrısıdır ("sevkiyat detayından Siparişe Bağla") — okunacak zaman ister.
      const w = res.warnings ?? [];
      if (w.length > 0) setPostWarnings(w);
      else onOpenChange(false);
    },
  });

  const blocked = customerConflict || branchConflict;
  const canCreate = !!effCustomerId && !blocked && !createMut.isPending && destination != null;

  const toggleOrder = (id: string) => setOrderIds((prev) => toggleInSet(prev, id));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !createMut.isPending && onOpenChange(false)}>
      {/* Geniş (sipariş tablosu 7 sütun) ama yükseklik İÇERİK KADAR: sabit `h-[90vh]`
          az siparişte altta boşluk bırakıyordu (inceleme 2026-12-03). Üst sınır
          DialogContent varsayılanıdır (`max-h-[90vh]`, sekmeye gömülüde
          `calc(100%-1.5rem)`) — burada `max-h` verilmez ki o ezilmesin. Gövde
          `min-h-0 flex-1` ile kayar, sipariş tablosu kendi `max-h`'ıyla; düğmeler altta. */}
      {/* Açılış odağı pencerenin kendisi: müşteri çuvaldan kilitliyken ilk odaklanabilir öğe
          "Çuval adedi ⓘ" idi — odak oraya düşüp balonu açıyor, X'i örtüyordu (görsel tur 2026-12-03).
          Tab ilk öğeden devam eder. */}
      <DialogContent
        className="flex max-w-6xl flex-col overflow-hidden focus:outline-none"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-primary" /> Sevkiyat Kur — {rows.length} çuval
          </DialogTitle>
          {/* Görünür açıklama paragrafı kaldırıldı (sade ekran isteği); erişilebilir ad kalır. */}
          <DialogDescription className="sr-only">Seçili çuvallardan sevkiyat kurulur.</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1 py-1">
          {blocked && <SelectionConflictCallout customerConflict={customerConflict} />}

          {/* Yorumlu çuval uyarısı — sevk kurmadan ÖNCE görülmesi en değerli yer
              ("bu çuvalı sevke koymayın" gibi notlar). Not sevki ENGELLEMEZ. */}
          {notedRows.length > 0 && (
            <Callout tone="warning" icon={MessageSquareText} title={`${notedRows.length} çuvalda not var`}>
              <ul className="mt-1 max-h-24 space-y-0.5 overflow-auto text-xs">
                {notedRows.map((s) => (
                  <li key={s.id}>
                    <span className="font-mono">{s.sackNo}</span> <span className="text-muted-foreground">— {s.notePreview}</span>
                  </li>
                ))}
              </ul>
            </Callout>
          )}

          {/* İçerik uyuşmazlığı — sevk kurmadan ÖNCEKİ SON kapı (2026-08-09).
              Notlarla aynı gerekçe: burada görülmesi en değerli, çünkü mal henüz
              araca yüklenmedi. ⚠️ Sevki ENGELLEMEZ — kural gereği uyarıdır. */}
          <ShipmentMismatchSummary sackIds={sackIds} />

          {/* Müşteri · şube · çuval adedi — TEK satır (çuval adedi küçük input). */}
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-[16rem] flex-1">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">Müşteri</span>
              {lockedCustomerId ? (
                <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm">
                  <UserRound className="h-4 w-4 text-primary" />
                  <span className="truncate font-medium">{lockedCustomerName}</span>
                  <span className="ml-auto text-[10px] text-muted-foreground">çuvaldan</span>
                </div>
              ) : (
                /* ⚠️ ARAMALI picker (2026-09-04 saha isteği) — eski düz `Select`
                   TÜM cariyi tek listede basıyordu ve arama kutusu YOKTU; operatör
                   43 satırlık (bugün) bir açılır listede kaydırarak cari arıyordu.
                   `ReferenceSelect` süzmeyi SUNUCUDA yapar (debounce'lı `search`),
                   yani liste büyüdükçe bozulmaz — kardeşi `ReassignCustomerDialog`
                   aynı çuval klasöründe bu deseni zaten kullanıyor.
                   ⚠️ `nullable` VERİLMEZ: sevkiyatın müşterisi zorunludur
                   (irsaliye/`SackAllocation` cari ister); çuvalın müşterisiz
                   olabilmesi ÇUVALIN kuralı, sevkiyatın değil. */
                <ReferenceSelect
                  value={customerId ?? null}
                  onChange={(v) => {
                    setCustomerId(v ?? undefined);
                    setBranchId(null);
                    setPicked(null); // ilk seçim sevk adresine aittir
                    setOrderIds(new Set()); // cari değişti → eski siparişler geçersiz
                  }}
                  service={customerService}
                  queryKey="customers"
                  getLabel={(c) => (c.code ? `${c.code} — ${c.name}` : c.name)}
                  placeholder="Hedef müşteri ara/seç…"
                />
              )}
            </div>
            {(branchesEnabled || lockedBranchId) && (
            <div className="min-w-[12rem] flex-1">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">Şube</span>
              {lockedBranchId ? (
                <div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">
                  {(() => {
                    const b = rows.find((s) => s.branch?.id === lockedBranchId)?.branch;
                    return b ? (b.code ? `${b.name} (${b.code})` : b.name) : "Şube (çuvaldan)";
                  })()}
                </div>
              ) : (
                <BranchSelect
                  customerId={effCustomerId ?? null}
                  value={branchId}
                  onChange={(v) => { setBranchId(v); setPicked(null); }}
                />
              )}
            </div>
            )}
            <ShipmentSackCountField
              value={manualSackText}
              onChange={setManualSackText}
              systemCount={sackIds.length}
              invalid={manualSackGecersiz}
            />
          </div>

          {/* Toplar BAŞKA müşterinin siparişi için üretildi — ayrı ve belirgin; engel değil. */}
          <OtherCustomerProducedFor list={producedFor} customerId={effCustomerId} />

          {/* Sipariş seçimi */}
          <div className="rounded-md border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">Siparişler</span>
              <div className="flex items-center gap-1.5">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={orderless} onCheckedChange={(v) => setOrderless(!!v)} />
                  Siparişsiz devam et
                </label>
                <InfoHint text="Mal hiçbir siparişe sayılmaz." />
              </div>
            </div>
            {/* `block` rejiminde bu kutu bir tercih değil TEK KAÇIŞ YOLUDUR —
                sunucu siparişsiz kurulumu 400 ile reddeder. Kuralı burada
                söylemek, kullanıcıyı 400'e kadar götürmekten iyidir. */}
            {orderRequirement === "block" && !orderless && orderIds.size === 0 && (
              <p className="mb-2 flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-500">
                Sipariş seçin ya da siparişsiz devam edin
                <InfoHint text="Bu kurulumda sevkiyat siparişe bağlanmalı; sipariş seçin ya da “Siparişsiz devam et”i işaretleyin." />
              </p>
            )}
            {!orderless &&
              (effCustomerId ? (
                <ShipmentOrderSelect customerId={effCustomerId} branchId={effBranchId ?? null} selectedIds={orderIds} onToggle={toggleOrder} producedFor={producedFor} />
              ) : (
                <p className="py-2 text-center text-xs text-muted-foreground">Sipariş seçmek için önce müşteri seçin.</p>
              ))}
          </div>

          {/* Canlı önizleme + uyarılar */}
          <ShipmentPreviewPanel preview={previewQ.data?.data} isLoading={previewQ.isLoading} />

          {/* Sevk yönü cariden/şubeden KİLİTLİ gelir; yalnız ilk sevkte bir kez seçilir. */}
          {effCustomerId && (
            <DestinationLockField lock={lockQ.data} isLoading={lockQ.isLoading} picked={picked} onPick={setPicked} hasBranch={!!effBranchId} />
          )}
          {(destination === "EXPORT" || weighRequired) && unweighed > 0 && (
            <UnweighedCallout count={unweighed} destination={destination} />
          )}
          {/* Sunucunun engel-olmayan notları — sevkiyat KURULDU, ama bir şey
              söylenmesi gerekiyor. Diyalog bu liste görünürken kapanmaz. */}
          {postWarnings.length > 0 && (
            <Callout tone="warning" title="Sevkiyat kuruldu — dikkat">
              <ul className="list-disc space-y-1 pl-4">
                {postWarnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            </Callout>
          )}
        </div>

        <DialogFooter className="border-t pt-3">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={createMut.isPending}>
            {postWarnings.length > 0 ? "Kapat" : "Vazgeç"}
          </Button>
          {/* Sevkiyat kurulduktan sonra "Sevk Et" ÇİZİLMEZ: ikinci tık yeni bir
              mantıksal denemedir ve aynı çuvalları arayıp 409 alırdı. */}
          {postWarnings.length === 0 && (
            <Button
              onClick={() => createMut.mutate()}
              disabled={!canCreate}
              className="gap-2 bg-primary font-semibold shadow-md shadow-primary/30"
            >
              <Truck className="h-4 w-4" /> {createMut.isPending ? "İşleniyor…" : "Sevk Et"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
