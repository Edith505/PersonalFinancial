import { Check, Wifi } from "lucide-react";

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

type Face = {
  nickname: string;
  last4: string;
  holder: string;
  brand: string;
  month: string;
  year: string;
};

export function CardFace({
  color,
  nickname,
  last4,
  holder,
  brand,
  month,
  year,
}: Face & { color: string | null }) {
  const [id, , gradient] = getCardTheme(color);
  return (
    <span className={`bank-face bg-linear-to-br ${gradient}`} data-tone={id}>
      <svg viewBox="0 0 340 210" preserveAspectRatio="none" aria-hidden="true">
        {id === "teal" || id === "orange" || id === "blue" ? (
          <>
            <path fill="#ffc09b" d="M138 210 290 0H340V210Z" />
            <circle
              cx="201"
              cy="245"
              r="171"
              fill={id === "orange" ? "#fd8946" : "#56c0dc"}
            />
            <circle cx="325" cy="230" r="128" fill="#fff" opacity=".14" />
          </>
        ) : id === "slate" || id === "emerald" ? (
          <>
            {[0, 1, 2, 3].map((i) => (
              <path
                key={i}
                d={`M-40 ${145 + i * 26} Q215 ${172 + i * 37} 380 ${-8 + i * 10} L390 250 H-40Z`}
                fill="#99aaff"
                opacity=".12"
              />
            ))}
          </>
        ) : (
          <>
            <path
              d="M30 210 Q175 180 210 50 T390 0 V230Z"
              fill="#fff"
              opacity=".12"
            />
            {Array.from({ length: 25 }, (_, i) => (
              <path
                key={i}
                d={`M${92 + i * 6} 226 Q${62 + i * 6} ${120 - i * 3} 240 ${106 - i * 4} T365 -48`}
                stroke="#fff"
                fill="none"
                opacity=".21"
                strokeWidth=".85"
              />
            ))}
          </>
        )}
      </svg>
      <span className="flex items-center justify-between gap-3">
        <span className="truncate font-semibold">
          {nickname.trim() || "Ma carte"}
        </span>
        {brand === "MASTERCARD" ? (
          <span aria-label="Mastercard" className="flex shrink-0">
            <span className="size-6 rounded-full bg-red-500" />
            <span className="-ml-2 size-6 rounded-full bg-amber-400/90" />
          </span>
        ) : (
          <b className="text-[1.25em] font-black italic tracking-tight">
            {brand === "OTHER" ? "PF" : brand}
          </b>
        )}
      </span>
      <span className="flex items-center gap-2">
        <span className="bank-chip" />
        <Wifi aria-hidden="true" className="size-[1.2em] rotate-90" />
      </span>
      <span className="bank-number">•••• •••• •••• {last4.padEnd(4, "•")}</span>
      <span className="flex justify-between gap-4 text-[.9em] font-medium">
        <span className="min-w-0">
          <small>Titulaire</small>
          <span className="block truncate">{holder.trim() || "Votre nom"}</span>
        </span>
        <span className="shrink-0 text-right">
          <small>Expiration</small>
          {month && year
            ? month.padStart(2, "0") + "/" + year.slice(-2)
            : "N/D"}
        </span>
      </span>
    </span>
  );
}

type Props = Face & {
  value: CardColor;
  onChange: (color: CardColor) => void;
};

export function CardColorPicker({ value, onChange, ...face }: Props) {
  const [, name] = getCardTheme(value);
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-medium">
        Couleur de la carte · {name}
      </legend>
      <div className="flex flex-wrap gap-2">
        {themes.map(([id, label, colors]) => (
          <label key={id} title={label} className="cursor-pointer p-1">
            <input
              type="radio"
              name="visualTheme"
              value={id}
              aria-label={label}
              className="peer sr-only"
              checked={value === id}
              onChange={() => onChange(id)}
            />
            <span
              className={`flex size-9 items-center justify-center rounded-full bg-linear-to-br ${colors} text-white ring-offset-background peer-checked:ring-2 peer-checked:ring-foreground peer-checked:ring-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-5 peer-focus-visible:outline-blue-500`}
            >
              {value === id && <Check aria-hidden="true" className="size-5" />}
            </span>
          </label>
        ))}
      </div>
      <div aria-hidden="true" className="bank-frame max-w-80">
        <CardFace color={value} {...face} />
      </div>
    </fieldset>
  );
}
