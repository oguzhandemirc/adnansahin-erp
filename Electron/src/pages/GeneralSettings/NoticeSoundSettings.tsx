import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { playNoticeSound } from "@/components/layout/notifications/notice-sound";
import { noticeSoundEnabled } from "@/components/layout/notifications/useNoticeSound";
import { FlagToggle } from "./SettingRow";
import { useDeviceDraft } from "./useDeviceDraft";
import { useRegisterSettingsDirty } from "./settings-dirty";
import { SettingsSaveBar } from "./SettingsSaveBar";

/**
 * Bildirim sesi — bu bilgisayara özel (yerel `machine-config`, sunucuya yazmaz). Açıkken zilin altında
 * yeni bildirim baloncuğu çıktığında kısa bir "ding-dong" çalar. Varsayılan AÇIK.
 */
export function NoticeSoundSettings() {
  const draft = useDeviceDraft("notifications");
  useRegisterSettingsDirty(draft.dirty);
  const on = noticeSoundEnabled({ notifications: draft.draft });

  return (
    <div className="space-y-5">
      <FlagToggle
        title="Bildirim sesi"
        desc="Açıkken, uygulama öndeyken yeni bir bildirim baloncuğu çıktığında kısa ve yumuşak bir ses çalar. Aynı anda gelen bildirimler için tek ses çalar; birkaç saniye içinde art arda gelenlerde tekrarlanmaz. Bu ayar yalnız bu bilgisayarı etkiler."
        defaultOn
        checked={on}
        onChange={(v) => draft.patch({ sound: v })}
      />
      <div>
        <Button type="button" variant="outline" size="sm" onClick={playNoticeSound}>
          Sesi dene
        </Button>
      </div>
      <SettingsSaveBar
        dirty={draft.dirty}
        saving={false}
        onSave={() => {
          draft.save();
          toast.success("Bildirim sesi ayarı kaydedildi.");
        }}
        onReset={draft.reset}
      />
    </div>
  );
}
