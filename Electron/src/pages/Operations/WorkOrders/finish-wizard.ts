// =============================================================================
// "İŞ EMRİNİ BİTİR" SİHİRBAZI — saf model (DB/UI yok, birim testlenebilir)
// =============================================================================
// Sözleşme: `GET /api/work-orders/:id/finish-preview` + `POST /api/work-orders/:id/finish`
// (backend `workorder-finish.service.ts`). Grup `rollIds` önizlemeden AYNEN geri gider —
// sunucu küme farkını 409 `FINISH_SCOPE_CHANGED` ile reddeder.

export type FinishMode = "CANCEL" | "CLOSE";
export type FinishAction = "STOCK" | "WAREHOUSE" | "A1_STOCK" | "SCRAP" | "CANCELLED" | "TRANSFER";
export type FinishScrapParty = "SUBCONTRACTOR" | "FACTORY";

export interface FinishGroup {
  key: string;
  place: "STATION" | "FASON";
  stepId: string;
  stationName: string;
  rollIds: string[];
  rollCount: number;
  meters: number;
  hasDyed: boolean;
  dyedCount: number;
  rolls: FinishRollRow[];
}

export interface FinishRollRow {
  id: string;
  barcode: string | null;
  qty: number;
  dyed: boolean;
  /** Ölçülmemiş (0 m) top — ham stoğa dönerse metresi sorulur (sunucu `isUnmeasuredRoll`). */
  unmeasured?: boolean;
  /** Topun ham hâlinin metresi (ipucu; bilinmiyorsa null). */
  rawQty?: number | null;
}

export interface FinishPreview {
  workOrderId: string;
  workOrderNumber: string;
  status: string;
  canCancel: boolean;
  cancelBlockReason: string | null;
  canClose: boolean;
  closeBlockReason: string | null;
  noProduction: boolean;
  orderLinked: boolean;
  remainingStepCount: number;
  travelerCardCount: number;
  groups: FinishGroup[];
  untouched: { count: number; meters: number };
}

export interface FinishDecision {
  action: FinishAction;
  scrapParty?: FinishScrapParty;
  qualityGradeId?: string | null;
}

/** Grup kararı; `action: null` = henüz seçilmedi (kapatmada istasyon grubu). */
export interface GroupChoice {
  action: FinishAction | null;
  scrapParty?: FinishScrapParty;
  qualityGradeId?: string | null;
}

export type GroupChoices = Record<string, GroupChoice>;
/** Top top ezme (ikincil "Toplar" açılırı): rollId → karar. */
export type RollOverrides = Record<string, FinishDecision>;

export interface FinishPayload {
  mode: FinishMode;
  reason: string;
  reasonCode?: string | null;
  scrapReasonCode?: string | null;
  scrapReasonText?: string | null;
  groups: Array<FinishDecision & { key: string; rollIds: string[] }>;
  rolls?: Array<FinishDecision & { rollId: string }>;
  transferOrderMode?: "stock" | "keep";
  /** Ölçülmemiş top ham stoğa dönerken girilen metre (sunucu 400 `WO_FINISH_METERS_REQUIRED`). */
  meters?: Array<{ rollId: string; qty: number }>;
}

/** Ölçülmemiş topların metre kutuları: rollId → yazılan metin (ön doldurulmaz). */
export type MeterInputs = Record<string, string>;

export const MIN_FINISH_REASON = 3;

/** "İş emrini bitir" düğmesi yalnız açık iş emrinde çizilir (Planlandı / Üretimde). */
export function canFinishWorkOrder(wo: { status: string } | null | undefined): boolean {
  return Boolean(wo && (wo.status === "PLANNED" || wo.status === "IN_PROGRESS"));
}

/** Kalite yalnız bu iki kararda anlamlı (backend diğerlerinde yok sayar). */
export const QUALITY_ACTIONS: FinishAction[] = ["WAREHOUSE", "A1_STOCK"];

const LABEL: Record<FinishMode, Record<FinishAction, string>> = {
  CANCEL: {
    STOCK: "Ham stok",
    SCRAP: "Fire",
    CANCELLED: "Hatalı kayıt",
    WAREHOUSE: "Bitmiş depo",
    A1_STOCK: "2. kalite",
    TRANSFER: "Devret",
  },
  CLOSE: {
    // Kapatmada "Stoğa geri": yarı mamul top da buraya döner (bugünkü kapatma etiketi).
    STOCK: "Stoğa geri",
    WAREHOUSE: "Bitmiş depo",
    A1_STOCK: "2. kalite",
    SCRAP: "Fire",
    CANCELLED: "Hatalı kayıt",
    TRANSFER: "Yeni iş emrine",
  },
};

export function actionLabel(mode: FinishMode, action: FinishAction): string {
  return LABEL[mode][action];
}

/** Grubun izinli kararları — sunucu `assertDecisionAllowed` aynası. */
export function optionsFor(group: Pick<FinishGroup, "place" | "dyedCount">, mode: FinishMode): FinishAction[] {
  if (group.place === "FASON" || mode === "CANCEL") return ["STOCK", "SCRAP", "CANCELLED"];
  const all: FinishAction[] = ["STOCK", "WAREHOUSE", "A1_STOCK", "SCRAP", "CANCELLED", "TRANSFER"];
  // Fasondan dönmüş (boyalı) top kapatmada ham stoğa çekilemez.
  return group.dyedCount > 0 ? all.filter((a) => a !== "STOCK") : all;
}

/** Tek topun izinli kararları (top top ezme). */
export function rollOptionsFor(group: Pick<FinishGroup, "place">, dyed: boolean, mode: FinishMode): FinishAction[] {
  return optionsFor({ place: group.place, dyedCount: dyed ? 1 : 0 }, mode);
}

/** İptalde ve fasonda varsayılan ham stok; kapatmada istasyon grubu bilinçli seçim ister. */
export function defaultChoice(group: Pick<FinishGroup, "place">, mode: FinishMode): GroupChoice {
  if (mode === "CANCEL" || group.place === "FASON") return { action: "STOCK" };
  return { action: null };
}

export function defaultChoices(groups: FinishGroup[], mode: FinishMode): GroupChoices {
  return Object.fromEntries(groups.map((g) => [g.key, defaultChoice(g, mode)]));
}

/** Karar değişince bağlı alanlar: fason firesinde taraf varsayılanı fasoncu; kalite yalnız depo/2. kalitede. */
export function applyAction(prev: GroupChoice | undefined, action: FinishAction, place: FinishGroup["place"]): GroupChoice {
  return {
    action,
    scrapParty: place === "FASON" && action === "SCRAP" ? (prev?.scrapParty ?? "SUBCONTRACTOR") : undefined,
    qualityGradeId: QUALITY_ACTIONS.includes(action) ? (prev?.qualityGradeId ?? null) : null,
  };
}

/** Bir topun etkin kararı: ezme varsa o, yoksa grubun. */
function decisionOfRoll(rollId: string, group: FinishGroup, choices: GroupChoices, overrides: RollOverrides): GroupChoice {
  return overrides[rollId] ?? choices[group.key] ?? { action: null };
}

export function allDecided(groups: FinishGroup[], choices: GroupChoices): boolean {
  return groups.every((g) => choices[g.key]?.action != null);
}

/** Grubun metresi sorulacak topları: ölçülmemiş ∧ etkin kararı ham stok (STOCK). */
export function metersNeededIn(group: FinishGroup, choices: GroupChoices, overrides: RollOverrides): FinishRollRow[] {
  return group.rolls.filter(
    (r) => r.unmeasured === true && decisionOfRoll(r.id, group, choices, overrides).action === "STOCK",
  );
}

/** "12,5" / "12.5" → 12.5; boş, sayı değil ya da ≤0 → null. */
export function parseMeters(text: string | undefined): number | null {
  const n = Number((text ?? "").trim().replace(",", "."));
  return (text ?? "").trim() !== "" && Number.isFinite(n) && n > 0 ? n : null;
}

/** Metresi sorulan her topa pozitif metre girildi mi (girilmeden bitirilmez). */
export function metersComplete(
  groups: FinishGroup[],
  choices: GroupChoices,
  overrides: RollOverrides,
  meters: MeterInputs,
): boolean {
  return groups.every((g) => metersNeededIn(g, choices, overrides).every((r) => parseMeters(meters[r.id]) !== null));
}

export function hasScrap(groups: FinishGroup[], choices: GroupChoices, overrides: RollOverrides): boolean {
  return groups.some((g) => g.rollIds.some((rid) => decisionOfRoll(rid, g, choices, overrides).action === "SCRAP"));
}

export function hasTransfer(groups: FinishGroup[], choices: GroupChoices, overrides: RollOverrides): boolean {
  return groups.some((g) => g.rollIds.some((rid) => decisionOfRoll(rid, g, choices, overrides).action === "TRANSFER"));
}

/** "Hatalı kayıt" kararı var mı — varsa ROLL_CANCEL kataloğundan ayrı sebep sorulur. */
export function hasCancelled(groups: FinishGroup[], choices: GroupChoices, overrides: RollOverrides): boolean {
  return groups.some((g) => g.rollIds.some((rid) => decisionOfRoll(rid, g, choices, overrides).action === "CANCELLED"));
}

/**
 * Genel sebep kataloğa bağlı DEĞİL (ROLL_CANCEL top odaklı, WORK_ORDER_PLAN_CHANGE renk/en
 * düzeltmesi, ORDER_CANCEL sipariş iptali — hiçbiri iş emrini bitirmenin sebebi değil).
 * Kısa serbest metin; bu öneriler yalnız metni doldurur, kod taşımaz.
 */
export const FINISH_REASON_SUGGESTIONS = ["Müşteri vazgeçti", "Yanlış açıldı", "Üretim bitti"] as const;

export type FinishStep = "mode" | "rolls" | "scrapReason" | "cancelReason" | "reason" | "summary";

/** Adım listesi — kararlara göre dinamik (fire sebebi yalnız fire varsa). */
export function stepsFor(
  preview: Pick<FinishPreview, "noProduction" | "groups">,
  choices: GroupChoices,
  overrides: RollOverrides,
): FinishStep[] {
  const steps: FinishStep[] = [];
  if (!preview.noProduction) steps.push("mode");
  if (preview.groups.length > 0) steps.push("rolls");
  if (hasScrap(preview.groups, choices, overrides)) steps.push("scrapReason");
  if (hasCancelled(preview.groups, choices, overrides)) steps.push("cancelReason");
  steps.push("reason", "summary");
  return steps;
}

function decisionPayload(c: GroupChoice, place: FinishGroup["place"]): FinishDecision {
  const action = c.action as FinishAction;
  const d: FinishDecision = { action };
  if (place === "FASON" && action === "SCRAP") d.scrapParty = c.scrapParty ?? "SUBCONTRACTOR";
  if (QUALITY_ACTIONS.includes(action) && c.qualityGradeId) d.qualityGradeId = c.qualityGradeId;
  return d;
}

export function buildFinishPayload(a: {
  mode: FinishMode;
  preview: Pick<FinishPreview, "groups" | "orderLinked">;
  choices: GroupChoices;
  overrides: RollOverrides;
  reason: string;
  /** "Hatalı kayıt" topların ROLL_CANCEL kodu — yalnız öyle bir karar varsa gider. */
  reasonCode: string | null;
  scrapReasonCode: string | null;
  scrapReasonText: string | null;
  keepOrderLink?: boolean;
  /** Ölçülmemiş topların metre kutuları — yalnız metresi sorulan toplarınki gider. */
  meters?: MeterInputs;
}): FinishPayload {
  const placeOf = new Map<string, FinishGroup["place"]>();
  for (const g of a.preview.groups) for (const rid of g.rollIds) placeOf.set(rid, g.place);
  const payload: FinishPayload = {
    mode: a.mode,
    reason: a.reason.trim(),
    reasonCode: hasCancelled(a.preview.groups, a.choices, a.overrides) ? a.reasonCode : null,
    // Önizlemedeki küme AYNEN — sunucu farkı 409 FINISH_SCOPE_CHANGED ile yakalar.
    groups: a.preview.groups.map((g) => ({
      key: g.key,
      rollIds: g.rollIds,
      ...decisionPayload(a.choices[g.key] ?? { action: null }, g.place),
    })),
  };
  const rolls = Object.entries(a.overrides)
    .filter(([rid]) => placeOf.has(rid))
    .map(([rollId, d]) => ({ rollId, ...decisionPayload(d, placeOf.get(rollId)!) }));
  if (rolls.length > 0) payload.rolls = rolls;
  if (hasScrap(a.preview.groups, a.choices, a.overrides)) {
    payload.scrapReasonCode = a.scrapReasonCode;
    if (a.scrapReasonText?.trim()) payload.scrapReasonText = a.scrapReasonText.trim();
  }
  if (a.mode === "CLOSE" && hasTransfer(a.preview.groups, a.choices, a.overrides)) {
    payload.transferOrderMode = (a.keepOrderLink ?? a.preview.orderLinked) ? "keep" : "stock";
  }
  const meters = a.preview.groups.flatMap((g) =>
    metersNeededIn(g, a.choices, a.overrides).flatMap((r) => {
      const qty = parseMeters(a.meters?.[r.id]);
      return qty === null ? [] : [{ rollId: r.id, qty }];
    }),
  );
  if (meters.length > 0) payload.meters = meters;
  return payload;
}

const SUMMARY_TEXT: Record<FinishMode, Record<FinishAction, string>> = {
  CANCEL: {
    STOCK: "ham stoğa",
    SCRAP: "fire",
    CANCELLED: "hatalı kayıt",
    WAREHOUSE: "bitmiş depoya",
    A1_STOCK: "2. kaliteye",
    TRANSFER: "yeni iş emrine",
  },
  CLOSE: {
    STOCK: "stoğa geri",
    SCRAP: "fire",
    CANCELLED: "hatalı kayıt",
    WAREHOUSE: "bitmiş depoya",
    A1_STOCK: "2. kaliteye",
    TRANSFER: "yeni iş emrine",
  },
};

/** Özet satırları: "12 top ham stoğa", "3 top fire (fasoncu)". Sıfırlar yazılmaz. */
export function summaryLines(
  mode: FinishMode,
  groups: FinishGroup[],
  choices: GroupChoices,
  overrides: RollOverrides,
): string[] {
  const counts = new Map<string, number>();
  for (const g of groups) {
    for (const rid of g.rollIds) {
      const d = decisionOfRoll(rid, g, choices, overrides);
      if (!d.action) continue;
      let text = SUMMARY_TEXT[mode][d.action];
      if (d.action === "SCRAP" && g.place === "FASON") {
        text += (d.scrapParty ?? "SUBCONTRACTOR") === "SUBCONTRACTOR" ? " (fasoncu)" : " (fabrika)";
      }
      counts.set(text, (counts.get(text) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([text, n]) => `${n} top ${text}`);
}

/** Hata gövdesinden `details.code` (body.code DEĞİL — zarf sözleşmesi). */
export function finishErrorCode(err: unknown): string | null {
  const code = (err as { response?: { data?: { details?: { code?: unknown } } } }).response?.data?.details?.code;
  return typeof code === "string" ? code : null;
}

export function finishErrorMessage(err: unknown): string {
  const msg = (err as { response?: { data?: { message?: unknown } } }).response?.data?.message;
  return typeof msg === "string" && msg ? msg : "İş emri bitirilemedi.";
}
