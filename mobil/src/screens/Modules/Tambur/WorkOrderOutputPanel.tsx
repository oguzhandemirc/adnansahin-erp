// =============================================================================
// BU İŞ EMRİNDEN ÇIKAN TOPLAR — Tambur sağ sütun paneli (2026-08-09)
// =============================================================================
// Saha isteği birebir: *"iş emri içindeki topların göründüğü bölümün birkaç
// satır altına bu iş emrinde son çıkan topları gösterdiğimiz bir alan yapalım.
// Orada KALAN değil BASTIĞIM toplam metraj, top sayısı, topların barkodu,
// saat:dk'sını göreyim, yazdırabileyim, geri alabileyim."*
//
// Kapsam kararı: **aktif iş emrinin TÜM çıkan topları** (vardiya/oturum fark
// etmez). "Ben ne yaptım" değil "bu iş ne çıkardı" sorusuna bakar — gece
// vardiyasının çıkardığı toplar da görünür.
//
// ⚠️ BACKEND ZATEN HAZIRDI: `GET /tambur/recent-output-rolls?workOrderId=`
// süzgeci vardı ama hiçbir istemci kullanmıyordu. Yeni uç YAZILMADI.
//
// ⚠️ ÜST SAYAÇ "BASILAN" METRAJDIR, kalan değil: `initialQty` toplanır,
// `currentQty` DEĞİL. Çıkan bir top sonradan kesilirse `currentQty` düşer ve
// "bu işten ne çıktı" sorusunun cevabı geriye dönük küçülürdü.
//
// ⚠️ GERİ ALMA ANA EKRANI DA DEĞİŞTİRİR (kalan metraj artar, kapanmış iş emri
// dirilebilir) → `onUndone` ile parent tazelenir. Tazelenmezse operatör elle
// "yenile"ye basmak zorunda kalır (2026-08-04'te `RecentOutputModal`'da
// birebir bu yaşandı).
// =============================================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text, Icon, IconButton, TouchableRipple, ActivityIndicator } from 'react-native-paper';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useQuery } from '@tanstack/react-query';

import { tamburService } from '../../../services/tambur.service';
import { useDeviceSettingsStore } from '../../../store/deviceSettingsStore';
import type { QualityGrade, Roll } from '../../../types/models';
import { nonFirstGradeBadge } from '../../../utils/qualityRole';
import { palette } from '../../../theme/tokens';
import { durations } from '../../../theme/motion';
import ReprintCopiesPanel from './ReprintCopiesPanel';
import ReprintPrintButton from './ReprintPrintButton';
import { useTamburReprintCopies } from './useTamburReprintCopies';

/** "SS:dd" — panelde tarih GEREKMEZ: kapsam zaten tek iş emri. */
function hhmm(v: string | Date | null | undefined): string {
  if (!v) return '—';
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function WorkOrderOutputPanel({
  workOrderId,
  onPrint,
  onUndo,
  grades,
}: {
  workOrderId: string | null;
  /** Kalite kataloğu (ekranın ZATEN çektiği) — satırdaki A1/fire rozeti için.
   *  1. kalite (rol FIRST) rozet almaz; rozet etiket durumundan bağımsızdır. */
  grades: readonly QualityGrade[];
  /** Etiketi yeniden bas — parent'ın yazıcı akışına verir. `copies` YALNIZ
   *  kullanıcının kayıtlı tekrar basma tercihi varken dolu gelir; undefined =
   *  bugünkü davranış (backend sistem ayarındaki adedi basar). */
  onPrint: (roll: Roll, copies?: number) => void;
  /** Geri alma önizlemesini aç (yıkıcı-işlem kuralı: onaysız iptal yok). */
  onUndo: (roll: Roll) => void;
}) {
  const q = useQuery({
    queryKey: ['tambur', 'wo-output', workOrderId],
    queryFn: () =>
      tamburService.recentOutputRolls({ workOrderId: workOrderId!, limit: 100, withTotal: true }),
    enabled: !!workOrderId,
    staleTime: 10_000,
    // KENDİLİĞİNDEN TAZELENİR (2026-08-12 saha şikâyeti: "sürekli refresh'e
    // basmam gerekiyor"). İki katman: bu tabletin kesimleri mutation başarısında
    // invalidate edilir (ANINDA görünür, TamburScreen), başka tablet/vardiya
    // kesimleri bu yoklamayla en geç 15 sn'de düşer. Kart kapalıyken
    // (enabled=false) yoklama hiç koşmaz.
    refetchInterval: 15_000,
  });

  const rolls: Roll[] = useMemo(() => q.data?.data ?? [], [q.data]);

  // YENİ ÇIKAN GÖRÜNÜR OLSUN (2026-08-12 saha: "son çıkanı görmek için
  // kaydırmam gerekiyor bazen"). Liste yeni-en-üstte sıralı ama ScrollView
  // piksel ofsetini KORUR: operatör daha önce aşağı kaydırdıysa yeni kesilen
  // top listenin görünmeyen tepesine eklenir ve panel "güncellenmemiş" görünür.
  // En üstteki topun KİMLİĞİ değişince (yeni kesim / geri alma) başa dön —
  // sabit aralıklı refetch'te kimlik değişmez, operatörün kaydırdığı yer durur.
  const listRef = useRef<ScrollView>(null);
  const newestId = rolls[0]?.id ?? null;
  useEffect(() => {
    listRef.current?.scrollTo({ y: 0, animated: false });
  }, [newestId]);

  const totals = useMemo(() => {
    let meters = 0;
    for (const r of rolls) meters += Number(r.initialQty ?? 0);
    return { count: rolls.length, meters };
  }, [rolls]);

  // KATLANABİLİR (2026-08-12 saha isteği): manuel metre girişi açıkken sağ
  // sütunda yer kalmıyor — başlığa dokununca liste kapanır, yalnız başlık +
  // sayaçlar kalır (tek satır). Tercih CİHAZDA kalıcı: numpad'i hep açık
  // istasyonda operatör her kartta yeniden kapatmak zorunda kalmasın.
  const collapsed = useDeviceSettingsStore((st) => st.tamburOutputCollapsed);
  const setCollapsed = useDeviceSettingsStore((st) => st.setTamburOutputCollapsed);

  // TEKRAR BASMA ADEDİ (2026-12-03): yazıcı tuşuna basılı tut → adet paneli;
  // kaydedilen adet bu KULLANICININ sonraki her kısa dokunuşunda basılır.
  const reprint = useTamburReprintCopies();
  const [copiesRollId, setCopiesRollId] = useState<string | null>(null);
  const rowY = useRef(new Map<string, number>());

  const toggleCopiesPanel = (rollId: string) => {
    const opening = copiesRollId !== rollId;
    setCopiesRollId(opening ? rollId : null);
    // Satırı listenin tepesine getir — panel altında açılır, aşağıdaki bir
    // satırda görünmeden kalmasın.
    const y = rowY.current.get(rollId);
    if (opening && y != null) listRef.current?.scrollTo({ y, animated: true });
  };
  const saveCopies = async (roll: Roll, copies: number | null, andPrint: boolean) => {
    if (!(await reprint.saveCopies(copies))) return; // hata toast'ı hook'ta; panel açık kalır
    setCopiesRollId(null);
    if (andPrint) onPrint(roll, copies ?? undefined);
  };

  if (!workOrderId) return null;

  return (
    // Adet paneli açıkken tavan geçici yükselir: 260'ta panel (≈190 px) satırla
    // birlikte sığmıyor ve "Kaydet" görünmeden kalırdı. Kapanınca eski tavan.
    <View style={[s.wrap, copiesRollId != null && s.wrapExpanded]}>
      {/* Başlık satırının TAMAMI aç/kapa tetiğidir (eldivenli parmak için
          geniş hedef); sağdaki yenile tuşu kendi dokunuşunu yutar. */}
      <TouchableRipple
        onPress={() => void setCollapsed(!collapsed)}
        rippleColor="rgba(30,64,175,0.10)"
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        accessibilityLabel={collapsed ? 'Bu işten çıkanlar — aç' : 'Bu işten çıkanlar — kapat'}
      >
        <View style={s.header}>
          <Icon source="tray-arrow-up" size={16} color="#1e40af" />
          <Text style={s.headerTitle}>Bu işten çıkanlar</Text>
          {/* KAPALIYKEN sayaçlar başlık satırına taşınır — saha isteği:
              "kapalı konumdayken top ve basılan m yine gözüksün". */}
          {collapsed ? (
            <Text style={s.headerTotals}>
              {totals.count} top · {totals.meters.toFixed(1)} m
            </Text>
          ) : null}
          <View style={{ flex: 1 }} />
          {!collapsed &&
            (q.isFetching ? (
              <ActivityIndicator size={14} color="#1e40af" />
            ) : (
              <IconButton
                icon="refresh"
                size={16}
                onPress={() => void q.refetch()}
                style={{ margin: 0 }}
                accessibilityLabel="Yenile"
              />
            ))}
          <Icon source={collapsed ? 'chevron-down' : 'chevron-up'} size={18} color="#64748b" />
        </View>
      </TouchableRipple>

      {collapsed ? null : (
        <>
      {/* ÜST SAYAÇ — operatörün en çok baktığı iki sayı. "Kalan"la
          karıştırılmasın diye etiket açıkça "Basılan". */}
      <View style={s.totals}>
        <View style={s.totalBox}>
          <Text style={s.totalValue}>{totals.count}</Text>
          <Text style={s.totalLabel}>top</Text>
        </View>
        <View style={s.totalDivider} />
        <View style={s.totalBox}>
          <Text style={s.totalValue}>{totals.meters.toFixed(1)}</Text>
          <Text style={s.totalLabel}>m basılan</Text>
        </View>
        {/* KEŞFEDİLEBİLİRLİK: basılı tutma görünmez bir jesttir. Kullanıcı kendi
            adedini kaydedene dek küçük ipucu durur; kaydedince rozet zaten
            "ayarlı" görünür ve ipucu yer kaplamaz. */}
        {reprint.source === 'system' ? (
          <View style={s.hint} testID="reprint-copies-hint">
            <Icon source="gesture-tap-hold" size={14} color={palette.slate[500]} />
            <Text style={s.hintText} numberOfLines={1}>
              Yazıcıya basılı tut: adet
            </Text>
          </View>
        ) : null}
      </View>

      {q.isLoading ? (
        <View style={s.empty}>
          <ActivityIndicator color="#94a3b8" />
        </View>
      ) : rolls.length === 0 ? (
        <View style={s.empty}>
          <Text style={s.emptyText}>Bu işten henüz top çıkmadı</Text>
        </View>
      ) : (
        <ScrollView ref={listRef} style={s.list} nestedScrollEnabled>
          {rolls.map((r) => {
            // KALİTE ROZETİ (2026-11-16 saha isteği: "fire veya a1 ise yazsın,
            // 1. kaliteyse yazmasına gerek yok"). Topun KENDİ kalite kodundan
            // çözülür, etiket basılmış olması şart DEĞİL — top çıkar çıkmaz görünür.
            const badge = nonFirstGradeBadge(grades, r.qualityGrade);
            return (
            // ⚠️ SATIRA DOKUNMAK BASKI DEĞİL (2026-08-12 saha şikâyeti: listeye
            // her dokunuş kâğıt bastırıyordu). Baskı YALNIZ yazıcı tuşundan —
            // satırın kendisi pasif; tuşlar eldiven boyuna büyütüldü.
            <Animated.View
              key={r.id}
              style={s.row}
              layout={LinearTransition.duration(durations.fast)}
              onLayout={(e) => rowY.current.set(r.id, e.nativeEvent.layout.y)}
            >
              <View style={s.rowInner}>
                <Text style={s.rowTime}>{hhmm(r.createdAt)}</Text>
                <Text style={s.rowBarcode} numberOfLines={1}>
                  {r.barcode ?? '—'}
                </Text>
                {badge && (
                  <View
                    testID={`wo-output-grade-${r.id}`}
                    style={[s.gradePill, { backgroundColor: badge.color ?? palette.slate[200] }]}
                  >
                    <Text style={s.gradePillText} numberOfLines={1}>
                      {badge.code}
                    </Text>
                  </View>
                )}
                <Text style={s.rowQty}>{Number(r.initialQty ?? 0).toFixed(1)} m</Text>
                {/* Kısa dokunuş: kayıtlı tercih varsa o adet, yoksa parametresiz
                    (sistem ayarı — bugünkü davranış). */}
                <ReprintPrintButton
                  rollId={r.id}
                  shown={reprint.shown}
                  source={reprint.source}
                  onPress={() => onPrint(r, reprint.copies)}
                  onLongPress={() => toggleCopiesPanel(r.id)}
                />
                <IconButton
                  icon="undo-variant"
                  size={26}
                  iconColor="#b45309"
                  containerColor="#fef3c7"
                  mode="contained-tonal"
                  onPress={() => onUndo(r)}
                  style={s.rowBtn}
                  accessibilityLabel="Geri al"
                />
              </View>
              {copiesRollId === r.id ? (
                <ReprintCopiesPanel
                  initial={reprint.shown}
                  systemCopies={reprint.systemCopies}
                  hasUserPref={reprint.source === 'user'}
                  saving={reprint.saving}
                  onSave={(copies, andPrint) => void saveCopies(r, copies, andPrint)}
                  onClose={() => setCopiesRollId(null)}
                />
              ) : null}
            </Animated.View>
            );
          })}
        </ScrollView>
      )}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
    // ⚠️ Yükseklik SINIRLI: panel iş emri top listesinin ALTINDA duruyor ve
    // sınırsız büyürse asıl listeyi ekrandan iter. Saha onayı: "klavyenin
    // altında kalabilir bir kısmı sorun değil".
    maxHeight: 260,
  },
  wrapExpanded: { maxHeight: 440 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 4,
    paddingVertical: 4,
  },
  headerTitle: { fontSize: 13, fontWeight: '800', color: '#1e40af' },
  headerTotals: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
    marginLeft: 8,
    fontVariant: ['tabular-nums'],
  },
  totals: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 12,
  },
  totalBox: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  totalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
    fontVariant: ['tabular-nums'],
  },
  totalLabel: { fontSize: 12, color: '#64748b', fontWeight: '600' },
  totalDivider: { width: 1, height: 18, backgroundColor: '#cbd5e1' },
  list: { flexGrow: 0 },
  row: { borderTopWidth: 1, borderTopColor: '#eef2f6', backgroundColor: '#fff' },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 6,
    minHeight: 56,
    gap: 8,
  },
  rowTime: {
    fontSize: 13,
    color: '#64748b',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    width: 44,
  },
  // min-w-0 muadili: uzun barkod komşularını ekrandan itmesin.
  rowBarcode: {
    flex: 1,
    minWidth: 0,
    fontFamily: 'monospace',
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
  },
  // Çıkanlar modalındaki kalite hapıyla (`qualityPill`) aynı dil — renk katalogdan.
  gradePill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, maxWidth: 72 },
  gradePillText: { fontSize: 12, fontWeight: '800', color: palette.slate[900] },
  rowQty: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0f172a',
    fontVariant: ['tabular-nums'],
  },
  rowBtn: { margin: 0, marginVertical: 4, width: 48, height: 48, borderRadius: 10 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto', flexShrink: 1 },
  hintText: { fontSize: 12, color: palette.slate[500], fontWeight: '600' },
  empty: { paddingVertical: 18, alignItems: 'center' },
  emptyText: { fontSize: 13, color: '#94a3b8' },
});
