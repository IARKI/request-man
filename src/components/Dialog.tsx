import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Modal shell: Escape closes, Tab stays inside, focus returns to where it came from. */
export default function Dialog({ label, onClose, width = 440, children }: { label: string; onClose: () => void; width?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current!;
    if (!box.contains(document.activeElement)) (box.querySelector<HTMLElement>("input,select,textarea") ?? box.querySelector<HTMLElement>(FOCUSABLE) ?? box).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "Tab") {
        const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, [onClose]);

  // Rendered on <body> so no panel or canvas, however it is stacked, can sit on top of the dialog or take its scrolling.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-24" onMouseDown={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} onMouseDown={(e) => e.stopPropagation()} style={{ width }} className="max-h-[80vh] overflow-auto rounded-2xl border border-line bg-panel shadow-2xl outline-none">
        {children}
      </div>
    </div>,
    document.body,
  );
}
