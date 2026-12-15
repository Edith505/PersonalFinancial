import { Check, CreditCard } from "lucide-react";

const themes = [
  ["blue", "Bleu", "from-blue-950 to-blue-700"],
  ["emerald", "Émeraude", "from-emerald-950 to-emerald-700"],
  ["purple", "Violet", "from-violet-950 to-violet-700"],
  ["rose", "Rose", "from-pink-950 to-pink-700"],
  ["red", "Rouge", "from-red-950 to-red-700"],
  ["orange", "Orange", "from-orange-950 to-orange-700"],
  ["teal", "Turquoise", "from-cyan-950 to-teal-700"],
  ["slate", "Ardoise", "from-slate-950 to-slate-600"],
] as const;

export type CardColor = (typeof themes)[number][0];

export function getCardTheme(value: string | null) {
  return themes.find(([id]) => id === value) ?? themes[0];
}

type Props = {
  value: CardColor;
  onChange: (color: CardColor) => void;
  nickname: string;
  last4: string;
};

export function CardColorPicker({ value, onChange, nickname, last4 }: Props) {
  const [, name, gradient] = getCardTheme(value);
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-medium">Couleur de la carte · {name}</legend>
      <div className="flex flex-wrap gap-2">
        {themes.map(([id, label, colors]) => (
          <label key={id} title={label} className="cursor-pointer p-1">
            <input type="radio" name="visualTheme" value={id} aria-label={label}
              className="peer sr-only" checked={value === id} onChange={() => onChange(id)} />
            <span className={`flex size-9 items-center justify-center rounded-full bg-linear-to-br ${colors} text-white ring-offset-background peer-checked:ring-2 peer-checked:ring-foreground peer-checked:ring-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-5 peer-focus-visible:outline-blue-500`}>
              {value === id && <Check aria-hidden="true" className="size-5" />}
            </span>
          </label>
        ))}
      </div>
      <div aria-hidden="true" className={`max-w-80 rounded-2xl bg-linear-to-br ${gradient} p-5 text-white shadow-sm`}>
        <CreditCard className="size-6" />
        <p className="mt-4 break-words font-semibold">{nickname.trim() || "Ma carte"}</p>
        <p className="mt-3 font-mono text-lg tracking-widest">•••• {last4.padEnd(4, "•")}</p>
      </div>
    </fieldset>
  );
}
