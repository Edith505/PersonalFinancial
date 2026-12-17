import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export type Confirmation = {
  title: string;
  details: string[];
  destructive?: boolean;
};

export function useConfirmation() {
  const [options, setOptions] = useState<Confirmation>();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<((accepted: boolean) => void) | null>(null);

  useEffect(
    () => () => {
      pending.current?.(false);
      pending.current = null;
    },
    [],
  );

  useEffect(() => {
    if (options) dialog.current?.showModal();
  }, [options]);

  function ask(request: Confirmation) {
    if (pending.current) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      pending.current = resolve;
      setOptions(request);
    });
  }

  function finish(accepted: boolean) {
    dialog.current?.close();
    pending.current?.(accepted);
    pending.current = null;
    setOptions(undefined);
  }

  const modal =
    options &&
    createPortal(
      <dialog
        ref={dialog}
        aria-labelledby={title}
        aria-describedby={title + "-details"}
        onCancel={(event) => {
          event.preventDefault();
          finish(false);
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border bg-card p-6 text-card-foreground shadow-xl backdrop:bg-slate-950/50 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95"
      >
        <h2
          id={title}
          className="flex items-center gap-3 text-lg font-semibold"
        >
          <ShieldCheck
            aria-hidden
            className="shrink-0 text-blue-600 dark:text-blue-400"
          />
          {options.title}
        </h2>
        <div
          id={title + "-details"}
          className="my-5 space-y-2 rounded-xl bg-muted p-4 text-sm wrap-anywhere"
        >
          {options.details.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => finish(false)}>
            Retour
          </Button>
          <Button
            type="button"
            variant={options.destructive ? "destructive" : "default"}
            onClick={() => finish(true)}
          >
            Confirmer
          </Button>
        </div>
      </dialog>,
      document.body,
    );
  return { ask, modal };
}
