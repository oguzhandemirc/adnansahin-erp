// Ham Giriş tablet düzeninin sağ sütunu — "Son kayıtlar" listesinin TEK BLOKLU kartı
// (2026-11-30 kullanıcı isteği: "daha kompakt, Sil/Yazdır şimdikinden küçük olmasın").
//
// Kart yüksekliği = Sil/Yazdır düğme yüksekliği + küçük iç boşluk. Solda iki kısa satır:
//   üst: desen (· renk) kalın + metraj kalın + en/ağırlık (varsa) + kalite işareti
//   alt: barkod · tarih-saat · kullanıcı · istasyon — küçük, soluk, TEK satır. Sığmazsa
//        barkod ve saat KESİLMEZ; önce kullanıcı adı kısalır (flexShrink 3), istasyon
//        daha az (flexShrink 1) — ikisi de "…" ile görünür kalır, hiçbiri tamamen düşmez.
// Sil/Yazdır ölçüsü eski iki katlı kartla AYNI (RECENT_ACTION_H × yazılı etiket) — küçülmez.
// Yalnız tablet ana listesinde kullanılır; telefon çekmecesi ve geçmiş modalı eski
// `RollListItem` düzenini korur.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Surface, Text } from 'react-native-paper';
import dayjs from 'dayjs';
import { colors, palette } from '../../../theme';
import type { Roll } from '../../../types/models';

/** Sil/Yazdır düğme yüksekliği (dp) — eski kartın `recentActionContent.height` değeri. */
export const RECENT_ACTION_H = 46;
/** Kartın dikey iç boşluğu (dp); kart ≈ RECENT_ACTION_H + 2 × bu + kenarlık. */
export const RECENT_ROW_PAD_V = 5;

/** Alt satırın parçaları: barkod · tarih-saat · kullanıcı · istasyon (yoksa null). */
export function recentRowMeta(roll: Roll): {
  barcode: string;
  at: string | null;
  operator: string;
  station: string | null;
} {
  return {
    barcode: roll.barcode ?? '—',
    at: roll.createdAt ? dayjs(roll.createdAt).format('DD.MM HH:mm') : null,
    operator: roll.createdBy?.fullName ?? roll.createdBy?.username ?? 'Bilinmiyor',
    station: roll.entryStation?.name ?? null,
  };
}

function RowActions({ roll, onPrint, onScrap }: {
  roll: Roll;
  onPrint: (roll: Roll) => void;
  onScrap?: (roll: Roll) => void;
}) {
  const isInactive = roll.status === 'SCRAP';
  return (
    <View style={s.actions}>
      {onScrap && !isInactive && (
        <Button
          mode="contained-tonal"
          icon="trash-can-outline"
          compact
          buttonColor={palette.red[50]}
          textColor={palette.red[600]}
          onPress={() => onScrap(roll)}
          accessibilityLabel="Topu iptal et / hurda"
          testID="kk1-son-kayit-sil"
          style={s.actionBtn}
          labelStyle={s.actionLabel}
          contentStyle={s.actionContent}
        >
          Sil
        </Button>
      )}
      {!!roll.barcode && (
        <Button
          mode="contained-tonal"
          icon="printer"
          compact
          buttonColor={palette.indigo[50]}
          textColor={palette.slate[800]}
          onPress={() => onPrint(roll)}
          accessibilityLabel="Etiket bas"
          testID="kk1-son-kayit-yazdir"
          style={s.actionBtn}
          labelStyle={s.actionLabel}
          contentStyle={s.actionContent}
        >
          Yazdır
        </Button>
      )}
    </View>
  );
}

export default function RecentRollRow({ roll, onPrint, onScrap, isNew }: {
  roll: Roll;
  onPrint: (roll: Roll) => void;
  onScrap?: (roll: Roll) => void;
  /** Yeni kaydedilip listeye yeni düşen top — kısa süre vurgulanır. */
  isNew?: boolean;
}) {
  const isInactive = roll.status === 'SCRAP';
  const { barcode, at, operator, station } = recentRowMeta(roll);
  const name = `${roll.item?.name ?? '—'}${roll.color?.name ? ` · ${roll.color.name}` : ''}`;
  return (
    <Surface
      style={[s.card, isInactive && s.cardScrapped, isNew && !isInactive && s.cardNew]}
      elevation={0}
      testID="kk1-son-kayit"
    >
      <View style={s.info}>
        <View style={s.topLine}>
          <Text style={[s.name, isInactive && s.struck]} numberOfLines={1}>{name}</Text>
          <Text style={s.qty}>{`${roll.initialQty} mt`}</Text>
          {roll.width != null && <Text style={s.extra}>{`${roll.width} cm`}</Text>}
          {roll.weightKg != null && <Text style={s.extra}>{`${roll.weightKg} kg`}</Text>}
          {!!roll.qualityGrade && (
            <View style={s.grade}>
              <Text style={s.gradeText}>{roll.qualityGrade}</Text>
            </View>
          )}
        </View>
        <View style={s.metaLine}>
          <Text style={s.metaFixed} numberOfLines={1}>
            <Text style={[s.barcode, isInactive && s.struck]}>{barcode}</Text>
            {at ? ` · ${at} · ` : ' · '}
          </Text>
          <Text style={[s.meta, s.metaOperator]} numberOfLines={1}>{operator}</Text>
          {station && (
            <Text style={[s.meta, s.metaStation]} numberOfLines={1}>{` · ${station}`}</Text>
          )}
        </View>
      </View>
      <RowActions roll={roll} onPrint={onPrint} onScrap={onScrap} />
    </Surface>
  );
}

const s = StyleSheet.create({
  // Gölge yok, kenarlık var — eski kartla aynı gerekçe (Android elevation kenarda kırpılır).
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.slate[50],
    borderRadius: 10,
    borderWidth: 1,
    borderColor: palette.slate[200],
    paddingVertical: RECENT_ROW_PAD_V,
    paddingLeft: 12,
    paddingRight: RECENT_ROW_PAD_V,
    marginVertical: 3,
  },
  cardScrapped: { opacity: 0.55, backgroundColor: palette.slate[100] },
  cardNew: { backgroundColor: colors.successContainer, borderColor: colors.success },
  info: { flex: 1, minWidth: 0, gap: 2 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, minWidth: 0, fontSize: 15, fontWeight: '700', color: palette.slate[900] },
  qty: { flexShrink: 0, fontSize: 15, fontWeight: '800', color: palette.slate[900] },
  extra: { flexShrink: 0, fontSize: 13, fontWeight: '600', color: palette.slate[700] },
  grade: {
    flexShrink: 0,
    backgroundColor: palette.slate[200],
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  gradeText: { fontSize: 12, fontWeight: '700', color: palette.slate[900] },
  metaLine: { flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  metaFixed: { flexShrink: 0, fontSize: 12, color: palette.slate[500] },
  meta: { fontSize: 12, color: palette.slate[500], minWidth: 0 },
  metaOperator: { flexShrink: 3 },
  metaStation: { flexShrink: 1 },
  barcode: { fontFamily: 'monospace', fontSize: 12, color: palette.slate[500] },
  struck: { textDecorationLine: 'line-through' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  // Eski kartla AYNI ölçü (styles.recentActionBtn/Content/Label) — düğme küçülmez.
  actionBtn: { margin: 0, marginLeft: 4, borderRadius: 10 },
  actionContent: { height: RECENT_ACTION_H, paddingHorizontal: 6 },
  actionLabel: { fontSize: 14, fontWeight: '700', marginHorizontal: 10, marginVertical: 0 },
});
