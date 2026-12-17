import { useEffect, useState } from "react";
import { CircleCheck, X } from "lucide-react";
import { noticeEvent } from "@/lib/notify";

type Notice = { id: number; text: string };

export function Notifications() {
  const [queue, setQueue] = useState<Notice[]>([]);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const first = queue[0];

  useEffect(() => {
    let id = 0;
    function receive(event: Event) {
      const item = { id: ++id, text: (event as CustomEvent<string>).detail };
      setQueue((items) => [...items, item]);
    }
    window.addEventListener(noticeEvent, receive);
    return () => window.removeEventListener(noticeEvent, receive);
  }, []);

  function dismiss() {
    setHover(false);
    setFocused(false);
    setQueue((items) => items.slice(1));
  }

  useEffect(() => {
    if (!first || hover || focused) return;
    const timer = window.setTimeout(dismiss, 5500);
    return () => window.clearTimeout(timer);
  }, [first, hover, focused]);

  return (
    <div role="status" aria-atomic="true" className="pointer-events-none fixed inset-x-4 bottom-5 z-50 sm:left-auto sm:w-96 print:hidden">
      {first && (
        <div
          key={first.id}
          className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 text-sm text-slate-950 shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 dark:border-emerald-800 dark:bg-slate-900 dark:text-white"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        >
          <CircleCheck
            aria-hidden
            className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
          />
          <span className="min-w-0 flex-1 wrap-anywhere">
            {first.text}
          </span>
          <button
            type="button"
            className="-m-2 rounded-lg p-2 hover:bg-muted"
            aria-label="Fermer la notification"
            onClick={dismiss}
          >
            <X aria-hidden size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
