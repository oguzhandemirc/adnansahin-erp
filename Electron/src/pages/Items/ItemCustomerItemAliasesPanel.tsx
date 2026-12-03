// Kumaş kartı "Müşteri Kumaş Adları": her müşterinin bu kumaşa verdiği ad. Cari kartıyla AYNI uca yazar/siler.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/forms/ConfirmDialog";
import { CustomerPickerField } from "@/components/forms/CustomerPickerField";
import { useRoleAccess } from "@/hooks/useRoleAccess";
import { ITEM_LIFECYCLE_LABEL, type ItemLifecycleStatus } from "@/lib/item-lifecycle";
import { customerAliasService, ITEM_CUSTOMER_ALIASES_QUERY_KEY, type ItemCustomerAlias } from "@/pages/Customers/aliasService";
import { AliasEditRow } from "@/pages/Customers/AliasEditRow";
import { AliasLoadError } from "./AliasLoadError";

interface Props {
  item: { id: string; name: string; lifecycle: ItemLifecycleStatus };
}

type Key = { customerId: string; alias: string };

function useItemAliasMutations(itemId: string, onDeleted: () => void) {
  const qc = useQueryClient();
  const invalidate = (customerId: string) => {
    void qc.invalidateQueries({ queryKey: [ITEM_CUSTOMER_ALIASES_QUERY_KEY, itemId] });
    // Cari kartı listesi ve sipariş satırı adları aynı satırı okur.
    void qc.invalidateQueries({ queryKey: ["customer-item-aliases", customerId] });
    void qc.invalidateQueries({ queryKey: ["customer", customerId, "item-aliases"] });
    void qc.invalidateQueries({ queryKey: ["orders", "detail"] });
  };
  const upsert = useMutation({
    mutationFn: ({ customerId, alias }: Key) => customerAliasService.upsertItemAlias(customerId, itemId, alias),
    onSuccess: (_d, v) => {
      toast.success("Müşterideki kumaş adı kaydedildi.");
      invalidate(v.customerId);
    },
  });
  const remove = useMutation({
    mutationFn: (customerId: string) => customerAliasService.deleteItemAlias(customerId, itemId),
    onSuccess: (_d, customerId) => {
      toast.success("Müşterideki kumaş adı silindi.");
      invalidate(customerId);
      onDeleted();
    },
  });
  return { upsert, remove };
}

function AddRow({ pending, onAdd }: { pending: boolean; onAdd: (k: Key) => Promise<unknown> }) {
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [alias, setAlias] = useState("");
  const canAdd = Boolean(customerId && alias.trim()) && !pending;
  const submit = () => {
    if (!customerId || !alias.trim()) return;
    onAdd({ customerId, alias: alias.trim() })
      .then(() => {
        setCustomerId(null);
        setAlias("");
      })
      .catch(() => undefined);
  };
  return (
    <div className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 rounded-md border bg-muted/30 p-2">
      <CustomerPickerField value={customerId} onChange={setCustomerId} triggerClassName="h-9" />
      <Input
        aria-label="Müşterideki kumaş adı"
        placeholder="Müşterideki ad (örn. AKTOS)"
        value={alias}
        onChange={(e) => setAlias(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && canAdd && submit()}
      />
      <Button type="button" size="sm" onClick={submit} disabled={!canAdd} className="gap-1">
        <Plus className="h-3.5 w-3.5" /> Ekle
      </Button>
    </div>
  );
}

function CustomerLabel({ customer }: { customer: ItemCustomerAlias["customer"] }) {
  if (!customer) return <span className="text-muted-foreground">—</span>;
  return (
    <>
      <span className="font-mono text-xs text-muted-foreground">{customer.code}</span>
      <span className="truncate font-medium">{customer.name}</span>
      {!customer.isActive && <span className="text-xs text-muted-foreground">(pasif)</span>}
    </>
  );
}

export function ItemCustomerItemAliasesPanel({ item }: Props) {
  const { hasPermission } = useRoleAccess();
  const canWrite = hasPermission("customer-alias:write");
  const itemOpen = item.lifecycle === "ACTIVE";
  const [deleting, setDeleting] = useState<ItemCustomerAlias | null>(null);
  const mut = useItemAliasMutations(item.id, () => setDeleting(null));
  const q = useQuery({
    queryKey: [ITEM_CUSTOMER_ALIASES_QUERY_KEY, item.id],
    queryFn: () => customerAliasService.listItemAliasesByItem(item.id),
  });
  const rows = [...(q.data?.data ?? [])].sort((a, b) => (a.customer?.name ?? "").localeCompare(b.customer?.name ?? "", "tr"));

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Müşterinin bu kumaşa verdiği ad. Cari kartındaki “Müşterideki Kumaş Adları” ile aynı kayıttır; biri değişince öteki de değişir.
      </p>
      {/* Liste GELMEDEN ekleme yok: hata/yükleniyor iken upsert mevcut adı görmeden ezebilir. */}
      {canWrite && itemOpen && q.isSuccess && <AddRow pending={mut.upsert.isPending} onAdd={(k) => mut.upsert.mutateAsync(k)} />}
      {canWrite && !itemOpen && (
        <p className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          Kumaş “{ITEM_LIFECYCLE_LABEL[item.lifecycle]}” durumunda: yeni ad eklenemez, mevcut adlar değiştirilemez, silinebilir.
        </p>
      )}
      {q.isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : q.isError ? (
        <AliasLoadError onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">Bu kumaşa müşteriye özel ad verilmemiş.</div>
      ) : (
        <ul className="divide-y rounded-md border">
          {rows.map((r) => (
            <AliasEditRow
              key={r.id}
              label={<CustomerLabel customer={r.customer} />}
              alias={r.alias}
              // Pasif müşteri / kullanımda olmayan kumaş: sunucu yazımı reddeder — ad salt okunur, silinebilir.
              onSave={canWrite && itemOpen && r.customer?.isActive !== false ? (alias) => mut.upsert.mutate({ customerId: r.customerId, alias }) : undefined}
              onDelete={canWrite ? () => setDeleting(r) : undefined}
              lockedHint={canWrite ? "Kumaş ya da müşteri kullanımda değil — ad değiştirilemez, yalnız silinebilir." : undefined}
              saving={mut.upsert.isPending}
            />
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Müşterideki kumaş adı silinsin mi?"
        description={
          deleting
            ? `${deleting.customer?.name ?? "Müşteri"} için “${deleting.alias}” adı silinecek; bu müşteride ${item.name} için müşteriye özel ad kalmaz.`
            : ""
        }
        confirmLabel="Sil"
        destructive
        onConfirm={() => {
          if (deleting) mut.remove.mutate(deleting.customerId);
        }}
      />
    </div>
  );
}
