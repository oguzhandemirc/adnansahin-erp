import React, { useMemo, useState } from 'react';
import Toast from 'react-native-toast-message';
import * as Haptics from 'expo-haptics';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { packingService, type PoolSack } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import SackActionsSheet, { type SackAction } from './SackActionsSheet';
import { BulkSacksDistributeSheet, SingleDistributeSheet } from './SackDistributeSheets';
import { MoveRollsSheet, type MoveRollsJob } from './MoveRollsSheet';
import { ReassignCustomerSheet, type ReassignJob } from './ReassignCustomerSheet';
import { SackTagsSheet } from './SackTagsSheet';
import {
  SACK_OP_LABEL,
  bulkOps,
  bulkOpsTitle,
  pruneRollSelection,
  rollOps,
  rollOpsTitle,
  sackOpKeys,
  toggleRoll,
  type BulkMode,
  type BulkOpKey,
  type RollOpKey,
  type RollSelection,
  type SackOpKey,
} from './sackOps';

// =============================================================================
// Parti görünümünün ÇUVAL İŞLEMLERİ (Dilim C) — ekran-hook: durum + mutasyon + pencereler;
// kararlar `sackOps.ts`te. Üç giriş:
//  · çuval ⋮ → `menuActions(sack)`: Dağıt · Cariyi değiştir · İz bırak / kaldır
//  · seçili çuvallar → alt menü "İşlemler (n)" → `openBulk(sacks)`: Dağıt (dolu) · Sil · İz
//  · açık çuvalda top seçimi → "İşlemler" → `openRollOps(sack)`: Depoya Çıkar · Başka Çuvala Aktar ·
//    Seçilenlerden Yeni Çuval
// Uçların hiçbiri `clientToken` almaz (sunucu sözleşmesi; masaüstü de göndermez). Sunucunun hata
// mesajı aynen gösterilir.
// =============================================================================

const SACK_OP_ICON: Record<SackOpKey, string> = { distribute: 'package-variant', customer: 'account-switch-outline', tags: 'bookmark-outline' };
const BULK_OP_ICON: Record<BulkOpKey, string> = { distribute: 'package-variant', delete: 'trash-can-outline', tags: 'bookmark-outline' };
const ROLL_OP_ICON: Record<RollOpKey, string> = { distribute: 'warehouse', move: 'swap-horizontal', split: 'call-split' };

export function invalidateSackDetail(qc: ReturnType<typeof useQueryClient>): void {
  void qc.invalidateQueries({ queryKey: ['sack-contents'] });
  void qc.invalidateQueries({ queryKey: ['sack-mismatch'] });
}

interface SackOpsParams {
  customerId: string;
  customerName: string | null;
  sacks: readonly PoolSack[];
  /** Parti içinde mi (bölünen yeni çuval partisiz doğar — kullanıcıya söylenir). */
  inLot: boolean;
  /** Her başarılı işlemden sonra (havuz listesini tazele). */
  onChanged: () => void;
  /** Toplu işlem bitince (çuval seçimini temizle). */
  onBulkDone: () => void;
}

/** Pencerelerin ve top seçiminin ham durumu. */
function useSackOpsState() {
  const [rawRollSel, setRawRollSel] = useState<RollSelection>(null);
  const [bulkMenu, setBulkMenu] = useState<PoolSack[] | null>(null);
  const [rollMenu, setRollMenu] = useState<PoolSack | null>(null);
  const [single, setSingle] = useState<PoolSack | null>(null);
  const [bulkJob, setBulkJob] = useState<{ mode: BulkMode; sackIds: string[] } | null>(null);
  const [moveJob, setMoveJob] = useState<MoveRollsJob | null>(null);
  const [reassignJob, setReassignJob] = useState<ReassignJob | null>(null);
  const [tagSacks, setTagSacks] = useState<PoolSack[] | null>(null);
  const [tagsFromBulk, setTagsFromBulk] = useState(false);
  return {
    rawRollSel, setRawRollSel, bulkMenu, setBulkMenu, rollMenu, setRollMenu, single, setSingle,
    bulkJob, setBulkJob, moveJob, setMoveJob, reassignJob, setReassignJob,
    tagSacks, setTagSacks, tagsFromBulk, setTagsFromBulk,
  };
}
type SackOpsState = ReturnType<typeof useSackOpsState>;

/** Açık çuvaldaki seçili toplar için iki mutasyon: depoya çıkar · yeni çuvala böl. */
function useRollMutations(inLot: boolean, st: SackOpsState, changed: () => void, onErr: (title: string) => (e: Error) => void) {
  const distributeRollsMut = useMutation({
    mutationFn: (v: { sackId: string; rollIds: string[] }) => packingService.distributeSack(v.sackId, { rollIds: v.rollIds }),
    onSuccess: (res, v) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({ type: 'success', text1: res.message ?? `${v.rollIds.length} top depoya çıkarıldı` });
      st.setRawRollSel(null);
      changed();
    },
    onError: onErr('Toplar depoya çıkarılamadı'),
  });

  const splitMut = useMutation({
    mutationFn: (v: { sackId: string; rollIds: string[] }) => packingService.splitSack(v.sackId, v.rollIds),
    onSuccess: (res) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Toast.show({
        type: 'success',
        text1: res.message ?? `Yeni çuval: ${res.data.sackNo}`,
        text2: inLot ? `${res.data.sackNo} partisiz doğdu — carinin havuzunda; gerekirse "Partiye Al".` : undefined,
        visibilityTime: 6000,
      });
      st.setRawRollSel(null);
      changed();
    },
    onError: onErr('Çuval bölünemedi'),
  });
  return { distributeRollsMut, splitMut };
}
type RollMutations = ReturnType<typeof useRollMutations>;

/** Çuval ⋮ menüsüne eklenen maddeler. */
function buildMenuActions(sk: PoolSack, p: SackOpsParams, st: SackOpsState): SackAction[] {
  return sackOpKeys(sk).map((k) => ({
    key: `op-${k}`,
    icon: SACK_OP_ICON[k],
    label: SACK_OP_LABEL[k],
    hint: k === 'distribute' ? 'Toplar serbest depoya — istenirse çuval da silinir' : k === 'customer' ? (p.customerName ?? undefined) : undefined,
    onPress: () => {
      if (k === 'distribute') st.setSingle(sk);
      else if (k === 'customer')
        st.setReassignJob({ sackId: sk.id, sackNo: sk.sackNo, customerId: p.customerId, customerName: p.customerName, branchId: sk.branch?.id ?? null });
      else {
        st.setTagsFromBulk(false);
        st.setTagSacks([sk]);
      }
    },
  }));
}

/** Seçili çuvallar için toplu işlem maddeleri. */
function buildBulkActions(st: SackOpsState): SackAction[] {
  const bulkMenu = st.bulkMenu;
  return bulkMenu
    ? bulkOps(bulkMenu).map((o) => ({
        key: `bulk-${o.key}`,
        icon: BULK_OP_ICON[o.key],
        label: o.label,
        hint: o.hint,
        danger: o.key === 'delete',
        disabled: o.disabled,
        onPress: () => {
          if (o.key === 'tags') {
            st.setTagsFromBulk(true);
            st.setTagSacks(bulkMenu.filter((s) => o.sackIds.includes(s.id)));
          } else st.setBulkJob({ mode: o.key === 'delete' ? 'sil' : 'dagit', sackIds: o.sackIds });
        },
      }))
    : [];
}

/** Açık çuvaldaki top seçimi için işlem maddeleri. */
function buildRollActions(p: SackOpsParams, st: SackOpsState, rollIdsOf: (sk: PoolSack) => string[], muts: RollMutations): SackAction[] {
  const rollMenu = st.rollMenu;
  return rollMenu
    ? rollOps(rollIdsOf(rollMenu).length, rollMenu.rolls.length).map((o) => ({
        key: `roll-${o.key}`,
        icon: ROLL_OP_ICON[o.key],
        label: o.label,
        hint: o.hint,
        disabled: o.disabled,
        onPress: () => {
          const rollIds = rollIdsOf(rollMenu);
          if (o.key === 'distribute') muts.distributeRollsMut.mutate({ sackId: rollMenu.id, rollIds });
          else if (o.key === 'split') muts.splitMut.mutate({ sackId: rollMenu.id, rollIds });
          else st.setMoveJob({ sackId: rollMenu.id, rollIds, sourceCustomerId: p.customerId, sourceCustomerName: p.customerName });
        },
      }))
    : [];
}

/** Çuval işlemlerinin bütün pencereleri. */
function SackOpsOverlays(props: {
  st: SackOpsState;
  bulkActions: SackAction[];
  rollActions: SackAction[];
  rollCount: number;
  changed: () => void;
  onBulkDone: () => void;
}) {
  const { st, bulkActions, rollActions, rollCount, changed, onBulkDone } = props;
  const { bulkMenu, rollMenu } = st;
  return (
    <>
      <SackActionsSheet target={bulkMenu ? { id: 'bulk', label: bulkOpsTitle(bulkMenu.length) } : null} actions={bulkActions} onDismiss={() => st.setBulkMenu(null)} />
      <SackActionsSheet
        target={rollMenu ? { id: rollMenu.id, label: rollOpsTitle(rollMenu.sackNo, rollCount) } : null}
        actions={rollActions}
        onDismiss={() => st.setRollMenu(null)}
      />
      <SingleDistributeSheet sack={st.single} onDismiss={() => st.setSingle(null)} onDone={changed} />
      <BulkSacksDistributeSheet
        job={st.bulkJob}
        onDismiss={() => st.setBulkJob(null)}
        onDone={() => {
          changed();
          onBulkDone();
        }}
      />
      <MoveRollsSheet
        job={st.moveJob}
        onDismiss={() => st.setMoveJob(null)}
        onDone={() => {
          st.setRawRollSel(null);
          changed();
        }}
      />
      <ReassignCustomerSheet job={st.reassignJob} onDismiss={() => st.setReassignJob(null)} onDone={changed} />
      <SackTagsSheet
        sacks={st.tagSacks}
        onDismiss={() => st.setTagSacks(null)}
        onDone={() => {
          changed();
          if (st.tagsFromBulk) onBulkDone();
        }}
      />
    </>
  );
}

export function useSackOps(p: SackOpsParams) {
  const qc = useQueryClient();
  const st = useSackOpsState();
  const rollSel = useMemo(() => pruneRollSelection(st.rawRollSel, p.sacks), [st.rawRollSel, p.sacks]);

  const changed = () => {
    invalidateSackDetail(qc);
    p.onChanged();
  };
  const onErr = (title: string) => (e: Error) => {
    if (isWorkSessionLost(e)) return;
    Toast.show({ type: 'error', text1: title, text2: e.message });
  };
  const muts = useRollMutations(p.inLot, st, changed, onErr);

  const rollIdsOf = (sk: PoolSack) => (rollSel && rollSel.sackId === sk.id ? [...rollSel.ids] : []);
  const overlays = (
    <SackOpsOverlays
      st={st}
      bulkActions={buildBulkActions(st)}
      rollActions={buildRollActions(p, st, rollIdsOf, muts)}
      rollCount={st.rollMenu ? rollIdsOf(st.rollMenu).length : 0}
      changed={changed}
      onBulkDone={p.onBulkDone}
    />
  );

  return {
    menuActions: (sk: PoolSack): SackAction[] => buildMenuActions(sk, p, st),
    openBulk: (selected: PoolSack[]) => selected.length > 0 && st.setBulkMenu(selected),
    rollSel,
    toggleRoll: (sackId: string, rollId: string) => st.setRawRollSel((prev) => toggleRoll(pruneRollSelection(prev, p.sacks), sackId, rollId)),
    clearRolls: () => st.setRawRollSel(null),
    openRollOps: (sk: PoolSack) => st.setRollMenu(sk),
    busy: muts.distributeRollsMut.isPending || muts.splitMut.isPending,
    overlays,
  };
}
