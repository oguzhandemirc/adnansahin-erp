import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ReasonPreset } from "@/pages/ReasonPresets/service";
import { MIN_FINISH_REASON } from "./finish-wizard";

export interface PickedReason {
  code: string | null;
  text: string;
}

/** "Diğer" — katalogda yoksa sihirbaz kendisi ekler (kodsuz, kısa metin zorunlu). */
const OTHER = "__other__";

/**
 * Tek soru + büyük seçenek düğmeleri (sebep kataloğu). Metin istemeyen seçenek tıklanınca
 * doğrudan sonraki adıma geçer; "Diğer" / metin isteyen seçenekte kısa alan + İleri çıkar.
 */
export function FinishReasonStep({
  question,
  presets,
  value,
  addOther,
  onPick,
}: {
  question: string;
  presets: ReasonPreset[];
  value: PickedReason | null;
  /** Katalogda "Diğer" yoksa kodsuz serbest metin seçeneği eklenir. */
  addOther: boolean;
  onPick: (r: PickedReason) => void;
}) {
  const initialSel = value ? (value.code ?? OTHER) : null;
  const [sel, setSel] = useState<string | null>(initialSel);
  const [text, setText] = useState(value && (value.code === null || needsText(presets, value.code)) ? value.text : "");
  const chosen = presets.find((p) => p.code === sel) ?? null;
  const askText = sel === OTHER || Boolean(chosen?.requiresText);
  const textOk = text.trim().length >= MIN_FINISH_REASON;

  const pick = (p: ReasonPreset) => {
    setSel(p.code);
    if (!p.requiresText) onPick({ code: p.code, text: p.fullText ?? p.label });
  };
  const submitText = () => {
    if (!textOk) return;
    if (sel === OTHER) onPick({ code: null, text: text.trim() });
    else if (chosen) onPick({ code: chosen.code, text: text.trim() });
  };

  return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">{question}</h3>
      <div className="grid grid-cols-2 gap-2">
        {presets.map((p) => (
          <ChoiceButton key={p.code} selected={sel === p.code} onClick={() => pick(p)}>
            {p.label}
          </ChoiceButton>
        ))}
        {addOther && (
          <ChoiceButton selected={sel === OTHER} onClick={() => setSel(OTHER)}>
            Diğer
          </ChoiceButton>
        )}
      </div>
      {askText && (
        <div className="flex items-center gap-2">
          <Input
            autoFocus
            aria-label="Kısa açıklama"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && textOk) submitText();
            }}
            placeholder="Kısaca yaz"
          />
          <Button type="button" disabled={!textOk} onClick={submitText}>
            İleri
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Genel sebep — kısa serbest metin (katalog yok). Öneri düğmeleri YALNIZ metni doldurur;
 * kod taşımaz, doğrudan ilerlemez (operatör metni düzeltebilir).
 */
export function FinishFreeReasonStep({
  question,
  suggestions,
  value,
  onSubmit,
}: {
  question: string;
  suggestions: readonly string[];
  value: string;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState(value);
  const textOk = text.trim().length >= MIN_FINISH_REASON;
  const submit = () => {
    if (textOk) onSubmit(text.trim());
  };
  return (
    <div className="space-y-3">
      <h3 className="text-base font-semibold">{question}</h3>
      <div className="flex items-center gap-2">
        <Input
          autoFocus
          aria-label="Sebep"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder="Kısaca yaz"
        />
        <Button type="button" disabled={!textOk} onClick={submit}>
          İleri
        </Button>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Hazır sebepler">
        {suggestions.map((s) => (
          <Button
            key={s}
            type="button"
            size="sm"
            className="bg-slate-600 text-white hover:bg-slate-700"
            onClick={() => setText(s)}
          >
            {s}
          </Button>
        ))}
      </div>
    </div>
  );
}

function needsText(presets: ReasonPreset[], code: string): boolean {
  return Boolean(presets.find((p) => p.code === code)?.requiresText);
}

/** Sihirbazın büyük seçenek düğmesi — dolu; seçili olan koyu çerçeveli. */
export function ChoiceButton({
  selected,
  onClick,
  className,
  children,
}: {
  selected?: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected ?? false}
      onClick={onClick}
      className={cn(
        "min-h-12 rounded-md px-4 py-3 text-left text-sm font-semibold text-white shadow-sm transition-colors",
        selected ? "bg-primary ring-2 ring-primary ring-offset-2" : "bg-slate-600 hover:bg-slate-700",
        className,
      )}
    >
      {children}
    </button>
  );
}
