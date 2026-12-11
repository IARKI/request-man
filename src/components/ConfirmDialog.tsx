import { useEffect } from "react";

export interface ConfirmItem {
  name: string;
  color: string;
  detail: string;
}

export default function ConfirmDialog(props: {
  title: string;
  description: string;
  itemsLabel: string;
  items: ConfirmItem[];
  warnings: string[];
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { onCancel } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-30 flex items-start justify-center bg-black/60 pt-36" onMouseDown={onCancel}>
      <div
        role="alertdialog"
        aria-label={props.title}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-[500px] rounded-2xl border border-line bg-panel shadow-2xl"
      >
        <div className="px-5 pt-5 pb-1.5">
          <div className="text-base font-semibold">{props.title}</div>
          <div className="mt-1.5 leading-relaxed text-muted">{props.description}</div>
        </div>
        <div className="flex flex-col gap-3.5 px-5 py-3.5">
          {props.items.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="text-[11px] tracking-wide text-muted uppercase">{props.itemsLabel}</div>
              <div className="overflow-hidden rounded-lg border border-raised">
                {props.items.map((i, n) => (
                  <div key={n} className="flex items-center gap-2.5 border-b border-raised px-3 py-2 last:border-b-0">
                    <span className="h-2 w-2 rounded-full" style={{ background: i.color }} />
                    <span className="flex-1">{i.name}</span>
                    <span className="text-xs text-muted">{i.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {props.warnings.map((w) => (
            <div key={w} className="leading-relaxed text-warn">
              ⚠ {w}
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 border-t border-raised px-5 py-3.5">
          <button autoFocus onClick={props.onCancel} className="h-9 rounded-lg border border-line px-4">
            Cancel
          </button>
          <button onClick={props.onConfirm} className="h-9 rounded-lg bg-danger px-4 font-semibold text-bg">
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
