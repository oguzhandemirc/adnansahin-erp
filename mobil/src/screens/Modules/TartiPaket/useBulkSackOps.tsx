import React, { useState } from 'react';
import type { PoolSack } from '../../../services/packing.service';
import SackActionsSheet, { type SackAction } from './SackActionsSheet';
import { BulkSacksDistributeSheet } from './SackDistributeSheets';
import { SackTagsSheet } from './SackTagsSheet';
import { bulkOps, bulkOpsTitle, type BulkMode, type BulkOpKey } from './sackOps';
import { bulkDocItems } from './sackDocs';
import { useSackDocs } from './SackDocSheet';

// =============================================================================
// Seçili çuvallar için TOPLU işlemler (masaüstü `SackBulkActions` ③ + İz): "İşlemler (n)" →
// Dağıt (yalnız dolu) · Sil · İz bırak / kaldır. Parti içi görünüm (`useSackOps`) ve "Tüm
// Çuvallar" aynı hook'u kullanır — kararlar `sackOps.bulkOps`ta, pencereler tek yerde.
// Tek çuval ⋮ "İz bırak / kaldır" da aynı iz penceresini açar (`openTags`).
// =============================================================================

/** Toplu işlemin okuduğu çuval alanları (havuz çuvalı da liste satırı da karşılar). */
export type BulkSack = Pick<PoolSack, 'id' | 'sackNo' | 'rollCount' | 'swatchCount' | 'tags'>;

const BULK_OP_ICON: Record<BulkOpKey, string> = { distribute: 'package-variant', delete: 'trash-can-outline', tags: 'bookmark-outline' };

export function useBulkSackOps(p: { onChanged: () => void; onBulkDone: () => void }) {
  const [bulkMenu, setBulkMenu] = useState<BulkSack[] | null>(null);
  const [bulkJob, setBulkJob] = useState<{ mode: BulkMode; sackIds: string[] } | null>(null);
  const [tagSacks, setTagSacks] = useState<BulkSack[] | null>(null);
  const [tagsFromBulk, setTagsFromBulk] = useState(false);
  const docs = useSackDocs();

  const openTags = (sacks: BulkSack[], fromBulk: boolean) => {
    setTagsFromBulk(fromBulk);
    setTagSacks(sacks);
  };
  const actions: SackAction[] = bulkMenu
    ? bulkOps(bulkMenu).map((o) => ({
        key: `bulk-${o.key}`,
        icon: BULK_OP_ICON[o.key],
        label: o.label,
        hint: o.hint,
        danger: o.key === 'delete',
        disabled: o.disabled,
        onPress: () => {
          if (o.key === 'tags') openTags(bulkMenu.filter((s) => o.sackIds.includes(s.id)), true);
          else setBulkJob({ mode: o.key === 'delete' ? 'sil' : 'dagit', sackIds: o.sackIds });
        },
      }))
    : [];
  // ② ÇIKTI (masaüstü `SackBulkActions`): Çeki listesi · İçerik dökümü — seçimden sonra, yıkıcılardan önce.
  const docActions: SackAction[] = bulkMenu
    ? bulkDocItems(bulkMenu).map((d) => ({ key: d.key, icon: d.icon, label: d.label, hint: d.hint, onPress: () => docs.open(d.job) }))
    : [];

  const overlays = (
    <>
      <SackActionsSheet target={bulkMenu ? { id: 'bulk', label: bulkOpsTitle(bulkMenu.length) } : null} actions={[...docActions, ...actions]} onDismiss={() => setBulkMenu(null)} />
      {docs.sheet}
      <BulkSacksDistributeSheet
        job={bulkJob}
        onDismiss={() => setBulkJob(null)}
        onDone={() => {
          p.onChanged();
          p.onBulkDone();
        }}
      />
      <SackTagsSheet
        sacks={tagSacks}
        onDismiss={() => setTagSacks(null)}
        onDone={() => {
          p.onChanged();
          if (tagsFromBulk) p.onBulkDone();
        }}
      />
    </>
  );

  return {
    openBulk: (selected: BulkSack[]) => selected.length > 0 && setBulkMenu(selected),
    openTags,
    /** Tek çuval ⋮ "İçerik dökümü" de aynı belge penceresini açar. */
    openDoc: docs.open,
    overlays,
  };
}
