import React, { useMemo, useState } from 'react';
import Toast from 'react-native-toast-message';
import * as Haptics from 'expo-haptics';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { packingService, type PoolSack } from '../../../services/packing.service';
import { isWorkSessionLost } from '../../../services/api';
import SackActionsSheet, { type SackAction } from './SackActionsSheet';
import { SingleDistributeSheet } from './SackDistributeSheets';
import { MoveRollsSheet, type MoveRollsJob } from './MoveRollsSheet';
import { ReassignCustomerSheet, type ReassignJob } from './ReassignCustomerSheet';
import { useBulkSackOps, type BulkSack } from './useBulkSackOps';
import { singleDocItem } from './sackDocs';
import {
  SACK_OP_LABEL,
  pruneRollSelection,
  rollOps,
  rollOpsTitle,
  sackOpKeys,
  toggleRoll,
  type RollOpKey,
  type RollSelection,
  type SackOpKey,
} from './sackOps';

// =============================================================================
// Parti görünümünün ÇUVAL İŞLEMLERİ (Dilim C) — ekran-hook: durum + mutasyon + pencereler;
// kararlar `sackOps.ts`te. Üç giriş:
//  · çuval ⋮ → `menuActions(sack)`: Dağıt · Cariyi değiştir · İz bırak / kaldır
//  · seçili çuvallar → alt menü "İşlemler (n)" → `openBulk(sacks)`: Dağıt (dolu) · Sil · İz
//    (ortak `useBulkSackOps` — "Tüm Çuvallar" da aynısını kullanır)
//  · açık çuvalda top seçimi → "İşlemler" → `openRollOps(sack)`: Depoya Çıkar · Başka Çuvala Aktar ·
//    Seçilenlerden Yeni Çuval
// Uçların hiçbiri `clientToken` almaz (sunucu sözleşmesi; masaüstü de göndermez). Sunucunun hata
// mesajı aynen gösterilir.
// =============================================================================

const SACK_OP_ICON: Record<SackOpKey, string> = { distribute: 'package-variant', customer: 'account-switch-outline', tags: 'bookmark-outline' };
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
  const [rollMenu, setRollMenu] = useState<PoolSack | null>(null);
  const [single, setSingle] = useState<PoolSack | null>(null);
  const [moveJob, setMoveJob] = useState<MoveRollsJob | null>(null);
  const [reassignJob, setReassignJob] = useState<ReassignJob | null>(null);
  return { rawRollSel, setRawRollSel, rollMenu, setRollMenu, single, setSingle, moveJob, setMoveJob, reassignJob, setReassignJob };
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
function buildMenuActions(sk: PoolSack, p: SackOpsParams, st: SackOpsState, openTags: (s: BulkSack[], fromBulk: boolean) => void): SackAction[] {
  return sackOpKeys(sk).map((k) => ({
    key: `op-${k}`,
    icon: SACK_OP_ICON[k],
    label: SACK_OP_LABEL[k],
    hint: k === 'distribute' ? 'Toplar serbest depoya — istenirse çuval da silinir' : k === 'customer' ? (p.customerName ?? undefined) : undefined,
    onPress: () => {
      if (k === 'distribute') st.setSingle(sk);
      else if (k === 'customer')
        st.setReassignJob({ sackId: sk.id, sackNo: sk.sackNo, customerId: p.customerId, customerName: p.customerName, branchId: sk.branch?.id ?? null });
      else openTags([sk], false);
    },
  }));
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

/** Tek çuval ve top seçimi pencereleri (toplu pencereler `useBulkSackOps`ta). */
function SackOpsOverlays(props: { st: SackOpsState; rollActions: SackAction[]; rollCount: number; changed: () => void }) {
  const { st, rollActions, rollCount, changed } = props;
  const { rollMenu } = st;
  return (
    <>
      <SackActionsSheet
        target={rollMenu ? { id: rollMenu.id, label: rollOpsTitle(rollMenu.sackNo, rollCount) } : null}
        actions={rollActions}
        onDismiss={() => st.setRollMenu(null)}
      />
      <SingleDistributeSheet sack={st.single} onDismiss={() => st.setSingle(null)} onDone={changed} />
      <MoveRollsSheet
        job={st.moveJob}
        onDismiss={() => st.setMoveJob(null)}
        onDone={() => {
          st.setRawRollSel(null);
          changed();
        }}
      />
      <ReassignCustomerSheet job={st.reassignJob} onDismiss={() => st.setReassignJob(null)} onDone={changed} />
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
  const bulk = useBulkSackOps({ onChanged: changed, onBulkDone: p.onBulkDone });

  const rollIdsOf = (sk: PoolSack) => (rollSel && rollSel.sackId === sk.id ? [...rollSel.ids] : []);
  const overlays = (
    <>
      <SackOpsOverlays st={st} rollActions={buildRollActions(p, st, rollIdsOf, muts)} rollCount={st.rollMenu ? rollIdsOf(st.rollMenu).length : 0} changed={changed} />
      {bulk.overlays}
    </>
  );

  return {
    menuActions: (sk: PoolSack): SackAction[] => {
      // Tek çuval "İçerik dökümü" (masaüstü çuval editörü `SackContentDumpMenu`).
      const doc = singleDocItem(sk);
      return [...buildMenuActions(sk, p, st, bulk.openTags), { key: doc.key, icon: doc.icon, label: doc.label, hint: doc.hint, onPress: () => bulk.openDoc(doc.job) }];
    },
    openBulk: bulk.openBulk,
    rollSel,
    toggleRoll: (sackId: string, rollId: string) => st.setRawRollSel((prev) => toggleRoll(pruneRollSelection(prev, p.sacks), sackId, rollId)),
    clearRolls: () => st.setRawRollSel(null),
    openRollOps: (sk: PoolSack) => st.setRollMenu(sk),
    busy: muts.distributeRollsMut.isPending || muts.splitMut.isPending,
    overlays,
  };
}
