import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from "react";
import { parseMoney } from "@/lib/parse-money";

type Props = ComponentPropsWithoutRef<"input"> & {
  minorUnit?: number;
  allowZero?: boolean;
};

function validate(
  text: string,
  unit: number,
  required: boolean,
  allowZero: boolean,
) {
  if (!text.trim()) return required ? "Indiquez un montant." : "";
  try {
    const value = BigInt(parseMoney(text, unit));
    if (value < 0n || (!allowZero && value === 0n))
      return allowZero
        ? "Le plafond ne peut pas être négatif."
        : "Le montant doit être supérieur à zéro.";
    return "";
  } catch (cause) {
    return cause instanceof Error ? cause.message : "Montant invalide.";
  }
}

export function MoneyInput({
  minorUnit = 2,
  allowZero = false,
  onChange,
  onBlur,
  onInvalid,
  ...props
}: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState(() => String(props.defaultValue ?? ""));
  const [touched, touch] = useState(false);
  const text = String(props.value ?? typed);
  const error = props.disabled
    ? ""
    : validate(text, minorUnit, !!props.required, allowZero);
  const visible = !!error && (touched || !!text);
  useLayoutEffect(() => {
    input.current?.setCustomValidity(error);
  }, [error]);
  return (
    <>
      <input
        {...props}
        ref={input}
        maxLength={30}
        inputMode="decimal"
        aria-invalid={visible}
        aria-describedby={visible ? id : undefined}
        onChange={(event) => {
          setTyped(event.target.value);
          onChange?.(event);
        }}
        onBlur={(event) => {
          touch(true);
          onBlur?.(event);
        }}
        onInvalid={(event) => {
          touch(true);
          onInvalid?.(event);
        }}
      />
      <span
        id={id}
        aria-live="polite"
        className="mt-1 block text-xs font-medium text-destructive empty:hidden"
      >
        {visible && error}
      </span>
    </>
  );
}
