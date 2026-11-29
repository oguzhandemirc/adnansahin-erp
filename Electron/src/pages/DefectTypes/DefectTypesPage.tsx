import { CrudPage } from "@/components/layout/CrudPage";
import { defectTypeColumns } from "./columns";
import { defectTypeService } from "./service";
import { DefectTypeFormDialog } from "./DefectTypeFormDialog";
import type { DefectType } from "./types";
import type { DefectTypeFormValues } from "./schema";

const buildPayload = (
  v: DefectTypeFormValues,
  initial: DefectType | null,
): Partial<DefectType> => ({
  // Kod backend'de üretilir (HATA+GGAAYY+NNNN); create'te gönderilmez, edit'te korunur.
  ...(initial?.code ? { code: initial.code } : {}),
  name: v.name,
  description: v.description || null,
  severity: (v.severity || null) as DefectType["severity"],
  isActive: v.isActive,
  // `true` backend'de tek-varsayılan tx'inden geçer (eskisi düşer); `false` düz yazılır.
  isDefault: v.isDefault,
});

/** `hideHeader`/`actionsPortal`: "Hatalar ve Sebepler" sekmesine gömülürken (tek başlık). */
export function DefectTypesPage({
  hideHeader,
  actionsPortal,
}: { hideHeader?: boolean; actionsPortal?: HTMLElement | null } = {}) {
  return (
    <CrudPage<DefectType>
      title="Kumaş Hataları"
      description="Kumaşta görülen kusurlar — kalite kontrolde ve tabletteki “Sorun” tuşlarında seçilir."
      entityName="Kumaş hatası"
      hideHeader={hideHeader}
      actionsPortal={actionsPortal}
      importEntity="defectType"
      queryKey="defect-types"
      service={defectTypeService}
      columns={defectTypeColumns}
      writePermission="quality:write"
      searchPlaceholder="Kod veya ad ara..."
      renderForm={({ open, onOpenChange, initial, onSubmit, isSubmitting }) => (
        <DefectTypeFormDialog
          open={open}
          onOpenChange={onOpenChange}
          initial={initial}
          isSubmitting={isSubmitting}
          onSubmit={(values) => onSubmit(buildPayload(values, initial))}
        />
      )}
    />
  );
}
