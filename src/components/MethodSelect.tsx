import { useEffect, useRef, useState } from "react";
import type { Method } from "../lib/types";
import { METHOD_TEXT } from "./Sidebar";

export const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/** A dropdown whose options are each drawn in their method's colour (a native select cannot do that). */
export default function MethodSelect({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [open]);

  const choose = (m: Method) => {
    onChange(m);
    setOpen(false);
    wrap.current?.querySelector("button")?.focus();
  };
  const move = (d: number) => onChange(METHODS[(METHODS.indexOf(value) + d + METHODS.length) % METHODS.length]);

  return (
    <div
      ref={wrap}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (!open) setOpen(true);
          else move(e.key === "ArrowDown" ? 1 : -1);
        }
      }}
    >
      <button
        aria-label="Method"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-10 w-28 items-center justify-between rounded-lg border border-raised bg-panel px-3 font-mono font-semibold ${METHOD_TEXT[value] ?? ""}`}
      >
        {value}
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" className="text-muted" aria-hidden="true">
          <path d="M1.5 3.5l3.5 3.5 3.5-3.5" />
        </svg>
      </button>
      {open && (
        <div role="listbox" aria-label="Method" className="absolute top-11 left-0 z-30 w-40 rounded-xl border border-line bg-panel py-1 shadow-2xl">
          {METHODS.map((m) => (
            <button
              key={m}
              role="option"
              aria-selected={m === value}
              onClick={() => choose(m)}
              className={`flex h-8 w-full items-center justify-between px-3 text-left font-mono font-semibold hover:bg-raised ${METHOD_TEXT[m] ?? ""} ${m === value ? "bg-raised/60" : ""}`}
            >
              {m}
              {m === value && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
