import type { VisibilityState } from "@tanstack/react-table";

/**
 * Sütun görünürlüğünün kullanıcı tercihindeki saklı hâli — saf kurallar (`useDataTable`).
 *
 * SORUN (ölçüldü 2026-11-29): hook bir sütun değişince TAM durumu yazar
 * (`{...varsayılan, ...saklı}`), yani o gün varsayılanı kapalı olan sütun da `false`
 * olarak saklanır. Varsayılanı sonradan AÇIK yapılan sütun, herhangi bir sütunu bir
 * kez ellemiş kullanıcıya hiç ulaşmaz — saklı `false` bilinçli tercihten ayırt edilemez.
 *
 * ÇÖZÜM: bu sürümden sonra yazılan her kayıt `VISIBILITY_REV_KEY` işaretini taşır.
 * İşaretsiz (eski) kayıtta, varsayılanı kapalıdan açığa çevrilen sütunların
 * (`legacyHiddenDefaults`) saklı `false`ı eski varsayılanın kopyası sayılır ve yok
 * sayılır; işaretli kayıtta her değer kullanıcının bilinçli tercihidir.
 */
export const VISIBILITY_REV_KEY = "__visibilityRev2";

/** Varsayılan + saklı → tablonun görünürlük durumu (işaret anahtarı dışarıda kalır). */
export function resolveVisibility(
  defaults: VisibilityState | undefined,
  stored: VisibilityState | undefined,
  legacyHiddenDefaults: readonly string[] = [],
): VisibilityState {
  const own: VisibilityState = { ...(stored ?? {}) };
  const marked = own[VISIBILITY_REV_KEY] === true;
  delete own[VISIBILITY_REV_KEY];
  if (!marked) {
    for (const id of legacyHiddenDefaults) {
      if (own[id] === false) delete own[id];
    }
  }
  return { ...(defaults ?? {}), ...own };
}

/** Saklanacak hâl: tablonun yeni durumu + işaret (bundan sonra her değer bilinçli tercihtir). */
export function toStoredVisibility(next: VisibilityState): VisibilityState {
  return { ...next, [VISIBILITY_REV_KEY]: true };
}
