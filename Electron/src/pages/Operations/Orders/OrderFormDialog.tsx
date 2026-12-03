import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/ui/info-hint";
import { FormField } from "@/components/forms/FormField";
import { DatePickerInput } from "@/components/forms/DatePickerInput";
import { CustomerPickerField } from "@/components/forms/CustomerPickerField";
import { BranchSelect } from "@/pages/Customers/BranchSelect";
import { usePricingEnabled, useCustomerBranchesEnabled } from "@/hooks/usePricingEnabled";
import { usePulseSync } from "@/hooks/usePulseSync";
import { currencyService } from "@/services/featureFlagService";
import { OrderLinesEditor, type OrderLineErrors } from "./OrderLinesEditor";
import { OrderNumberField, apiErrorMessage, orderNumberConflictMessage } from "./OrderNumberField";
import type { Order } from "./types";
import { SPLIT_MANUAL_NUMBER_ERROR, splitNotice, type SplitResult } from "./order-split";
import { SplitReportBox, type SplitReportState } from "./SplitReportBox";
import {
  newLineClientId,
  orderFormDefaults,
  orderFormSchema,
  type OrderFormValues,
} from "./schema";
import { useUnsavedChanges } from "@/components/layout/tabs/unsaved-changes";
import { askUnsaved } from "@/components/layout/tabs/unsaved-prompt";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit mode: doluysa pre-fill + header-only update. Yoksa create. */
  order?: Order | null;
  /** Bölme kipinde (yeni sipariş + `oneLinePerOrder`) kalem başına sonuç döner; aksi hâlde void. */
  onSubmit: (values: OrderFormValues) => Promise<void | SplitResult[]>;
  /** `order.oneLinePerOrder`: yeni siparişte her kalem ayrı sipariş; düzenlemede yeni kalem eklenmez. */
  oneLinePerOrder?: boolean;
  isSubmitting?: boolean;
}

/** Düzenlemede "Her kalem ayrı sipariş" açıkken yeni kalem düğmesinin açıklaması. */
export const EDIT_ADD_LINE_BLOCKED = "Her kalem ayrı sipariş — yeni kalem için yeni sipariş açın.";

function orderToFormValues(order: Order): OrderFormValues {
  return {
    // Düzenlemede numara salt-okunur gösterilir (backend update'te zaten yazmaz).
    orderNumber: order.orderNumber ?? "",
    customerId: order.customerId,
    branchId: order.branchId,
    currency: order.currency,
    deadline: order.deadline ? order.deadline.slice(0, 10) : "",
    lines: order.lines.map((l) => ({
      clientId: l.id ?? newLineClientId(),
      itemId: l.itemId,
      colorId: l.colorId,
      quantity: l.quantity,
      unit: l.unit,
      width: l.width,
      unitPrice: l.unitPrice ?? "",
      customerItemName: l.customerItemName ?? "",
      customerColorName: l.customerColorName ?? "",
      requiredPropertyIds: (l.requiredProperties ?? []).map((p) => p.propertyId),
      cutNote: l.cutNote ?? "",
    })),
  };
}

export function OrderFormDialog({ open, onOpenChange, order, onSubmit, isSubmitting, oneLinePerOrder = false }: Props) {
  // Müşteri seçici, kalem alanları ve "Kalem Ekle" butonu aynı paylaşılan saatten
  // beslenir ([[usePulseSync]]) — hepsi aynı hız + aynı fazda yanıp söner.
  const dim = usePulseSync();

  const isEdit = Boolean(order);
  const partialShipped = order?.status === "PARTIAL_SHIPPED";
  const headerLocked = partialShipped;
  // Kalem düzenleme: PARTIAL_SHIPPED değil + hiçbir kalem aktif (CANCELLED dışı)
  // bir WO'ya bağlı değil. Aksi halde kalemler kilitli — bilgi notu gösterilir.
  const linesEditable =
    !isEdit ||
    (!partialShipped &&
      (order?.lines ?? []).every((l) =>
        (l.workOrderLinks ?? []).every((link) => link.workOrder.status === "CANCELLED"),
      ));
  const pricingEnabled = usePricingEnabled();
  const branchesEnabled = useCustomerBranchesEnabled();

  const currenciesQ = useQuery({
    queryKey: ["currencies"],
    queryFn: () => currencyService.list(),
    enabled: pricingEnabled,
    staleTime: 60 * 60 * 1000,
  });

  const form = useForm<OrderFormValues>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(orderFormSchema as any) as unknown as Resolver<OrderFormValues>,
    defaultValues: orderFormDefaults,
  });
  // "Her kalem ayrı sipariş" (yalnız YENİ siparişte bölünür; düzenlemede yalnız yeni kalem eklenmez).
  const splitMode = !isEdit && oneLinePerOrder;
  const [splitReport, setSplitReport] = useState<SplitReportState | null>(null);
  const watchedLines = form.watch("lines");
  const lineCount = watchedLines?.length ?? 0;

  // Kirlilik: RHF `isDirty` ya da kalem listesi açılıştakinden (JSON tabanı) farklı.
  const [initialLinesJson, setInitialLinesJson] = useState("[]");
  const dirty = form.formState.isDirty || JSON.stringify(watchedLines ?? []) !== initialLinesJson;
  // Yerinde gezinme / sekme kapatma bu formu sormadan ezmesin (`unsaved-guard.ts`).
  useUnsavedChanges(open && dirty, "Sipariş formu");

  useEffect(() => {
    if (!open) return;
    const initial = order ? orderToFormValues(order) : orderFormDefaults;
    form.reset(initial);
    setInitialLinesJson(JSON.stringify(initial.lines ?? []));
    setSplitReport(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order?.id]);

  // Kapatma isteği — X, Esc, karartılmış arka plana tık, İptal — HEPSİ bu tek
  // noktadan geçer. Kirliyse sekme kapatma uyarısının AYNI diyaloğu sorar
  // (`UnsavedChangesDialog`, tür "dismiss": "Formda kal" odaklı). Başarılı kayıt
  // kapanışı üst bileşenin kendi `setFormOpen(false)`'ıyla olur, buradan geçmez.
  const requestClose = (next: boolean) => {
    if (next || !dirty) {
      onOpenChange(next);
      return;
    }
    void askUnsaved({ kind: "dismiss", labels: ["Sipariş formu"] }).then((choice) => {
      if (choice === "discard") onOpenChange(false);
    });
  };

  /** Bölme sonucu: kaydedilenler özete, kaydedilemeyenler formda kalır (yeniden deneme yalnız onlar için). */
  const applySplitResults = (v: OrderFormValues, results: SplitResult[]) => {
    const failedKeys = new Set(results.filter((r) => !r.ok).map((r) => r.key));
    const remaining = v.lines.filter((l) => failedKeys.has(l.clientId));
    const failed = results.flatMap((r) => (r.ok ? [] : [{ key: r.key, message: r.message, code: r.code }]));
    setSplitReport((prev) => ({
      created: [...(prev?.created ?? []), ...results.flatMap((r) => (r.ok ? [r.orderNumber ?? "—"] : []))],
      failed: failed.map((f) => ({ ...f, position: remaining.findIndex((l) => l.clientId === f.key) + 1 })),
    }));
    if (remaining.length === 0) return;
    form.setValue("lines", remaining);
    // Tek kalemde elle numara çakışması bugünkü gibi ALAN hatasıdır.
    const only = failed.length === 1 && remaining.length === 1 ? failed[0] : undefined;
    if (only && /numaralı sipariş zaten var/.test(only.message)) {
      form.setError("orderNumber", { type: "manual", message: only.message });
    }
  };

  const lineSummary = useMemo(() => {
    if (!order) return "";
    // Özet AKTİF kalemleri anlatır — iptal edilmiş kalemin metrajı üretilecek
    // işe dahil değildir ve toplamı şişirirdi.
    const active = order.lines.filter((l) => l.cancelledAt == null);
    const totalQty = active.reduce((acc, l) => acc + Number(l.quantity), 0);
    const cancelled = order.lines.length - active.length;
    return (
      `${active.length} kalem · toplam ${totalQty.toLocaleString("tr-TR", { useGrouping: false })} m` +
      (cancelled > 0 ? ` (${cancelled} iptal)` : "")
    );
  }, [order]);

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      {/* ⑤ Boyut SABİT (h-[88vh], max-w-6xl): başlık + üst alanlar sabit, kalem listesi kendi kaydırıcısında,
          alt düğmeler sabit — kalem sayısı değişince modal büyüyüp küçülmez. */}
      <DialogContent className="flex h-[88vh] max-w-6xl flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle>{isEdit ? "Sipariş Düzenle" : "Yeni Sipariş"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? partialShipped
                ? "Sipariş kısmi sevk edilmiş — sadece termin güncellenebilir."
                : linesEditable
                  ? "İş emri açılmadığı için kalemler hâlâ düzenlenebilir."
                  : "İş emri açılmış — sadece üst-düzey alanlar güncellenebilir."
              : "Müşteri sipariş bilgisi + en az bir kalem. Sipariş numarası otomatik atanır."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={form.handleSubmit(async (v) => {
            if (splitMode && v.lines.length > 1 && v.orderNumber?.trim()) {
              form.setError("orderNumber", { type: "manual", message: SPLIT_MANUAL_NUMBER_ERROR });
              return;
            }
            try {
              const results = await onSubmit(v);
              if (splitMode && Array.isArray(results)) applySplitResults(v, results);
            } catch (err) {
              // ② Sipariş no çakışması ALAN hatasıdır (toast değil). Elle numarada servis genel toast'ı
              // bastırdığı için öteki hataları burada toast'larız; otomatik numarada genel toast zaten çıktı.
              const msg = orderNumberConflictMessage(err);
              if (msg) {
                form.setError("orderNumber", { type: "manual", message: msg });
                return;
              }
              if (v.orderNumber?.trim()) toast.error(apiErrorMessage(err));
              throw err;
            }
          })}
          className="flex min-h-0 flex-1 flex-col gap-3"
        >
          <div className="shrink-0 space-y-3 px-2 py-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField
              label="Müşteri"
              error={form.formState.errors.customerId}
              required
            >
              <Controller
                control={form.control}
                name="customerId"
                render={({ field }) => (
                  // ① Tedarikçi modalının müşteri kipi: tam liste (CUSTOMER sonra BOTH), rol, Şehir, "Yeni müşteri".
                  <CustomerPickerField
                    value={field.value || null}
                    onChange={(id) => {
                      field.onChange(id);
                      form.setValue("branchId", null);
                    }}
                    disabled={headerLocked}
                    triggerClassName={!field.value ? `h-9 border-primary shadow-lg shadow-primary/50 ring-2 ring-primary/30 transition-all duration-700 ${dim ? "opacity-50" : "opacity-100"}` : "h-9"}
                  />
                )}
              />
            </FormField>
            {branchesEnabled && (
              <FormField label="Şube" error={form.formState.errors.branchId}>
                <Controller
                  control={form.control}
                  name="branchId"
                  render={({ field }) => (
                    <BranchSelect
                      customerId={form.watch("customerId") || null}
                      value={field.value}
                      onChange={field.onChange}
                      disabled={headerLocked}
                    />
                  )}
                />
              </FormField>
            )}
          </div>

          {/* Saha #16 + ②: sipariş no "Parti kodu" kalıbı — otomatik/kilitli, tıklayınca yazılır, boş bırakınca
              otomatiğe döner. Termin ile aynı satırı yarı yarıya paylaşır. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <OrderNumberField form={form} isEdit={isEdit} />
            <FormField label="Termin" error={form.formState.errors.deadline}>
              <Controller
                control={form.control}
                name="deadline"
                render={({ field }) => (
                  <DatePickerInput
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    placeholder="Boş = varsayılan"
                  />
                )}
              />
            </FormField>
          </div>

          {pricingEnabled && (
            <FormField
              label="Para Birimi"
              htmlFor="currency"
              error={form.formState.errors.currency}
              required
            >
              <Controller
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <select
                    id="currency"
                    value={field.value}
                    onChange={field.onChange}
                    disabled={headerLocked}
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm sm:max-w-[220px]"
                  >
                    {(currenciesQ.data?.data ?? [{ code: "TRY", name: "TRY", symbol: "₺" }]).map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                )}
              />
            </FormField>
          )}

          </div>

          {linesEditable ? (
            <div className="min-h-0 flex-1 overflow-y-auto border-t px-2 pt-3">
              <Controller
                control={form.control}
                name="lines"
                render={({ field, fieldState }) => (
                  <OrderLinesEditor
                    value={field.value}
                    onChange={field.onChange}
                    error={fieldState.error?.message}
                    // RHF dizi alanının hata tipi `Merge<FieldError, …>[]`
                    // birleşimidir; editör yalnız `itemId`/`quantity` mesajını
                    // okur. Daraltma `any` değil ADI OLAN bir tipe yapılır.
                    lineErrors={form.formState.errors.lines as unknown as OrderLineErrors}
                    customerId={form.watch("customerId") || null}
                    // SALE fiyat önerisinin para birimi bağlamı (F2 dikişi 2026-08-14).
                    currency={form.watch("currency")}
                    addDisabledReason={isEdit && oneLinePerOrder ? EDIT_ADD_LINE_BLOCKED : undefined}
                  />
                )}
              />
            </div>
          ) : (
            <div className="mx-2 flex items-center gap-1.5 rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Kalemler kilitli</span> · {lineSummary}
              <InfoHint text="İş emri açılmış kalemleri değiştirmek için önce iş emrini iptal edin." />
            </div>
          )}

          {splitReport && <SplitReportBox report={splitReport} />}
          {splitMode && lineCount > 1 && (
            <p className="mx-2 flex shrink-0 items-center gap-1.5 rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-xs" data-testid="split-notice">
              {splitNotice(lineCount)}
              <InfoHint text="Müşteri, şube ve termin her siparişe kopyalanır." />
            </p>
          )}

          <DialogFooter className="shrink-0 border-t pt-3">
            <Button type="button" variant="outline" onClick={() => requestClose(false)} className="border-destructive text-destructive hover:bg-destructive/10 hover:text-destructive">
              İptal
            </Button>
            <Button type="submit" disabled={isSubmitting} className="bg-emerald-600 text-white shadow-sm hover:bg-emerald-500 hover:shadow-emerald-500/40 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 transition-all duration-150">
              {isSubmitting
                ? isEdit
                  ? "Güncelleniyor..."
                  : "Oluşturuluyor..."
                : isEdit
                  ? "Güncelle"
                  : splitMode && lineCount > 1
                    ? `${lineCount} Sipariş Oluştur`
                    : "Sipariş Oluştur"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
