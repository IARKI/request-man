import { useRef, useState, type ReactNode } from "react";

const MIN = 35;
const MAX = 65;
const KEY = "requestman:split";
const clamp = (percent: number) => Math.min(MAX, Math.max(MIN, percent));

/** Two stacked panels. Drag the line between them: the top one takes 35–65% of the height. */
export default function SplitPane({ top, bottom }: { top: ReactNode; bottom: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [percent, setPercent] = useState(() => clamp(Number(localStorage.getItem(KEY)) || 50));
  const resize = (next: number) => {
    setPercent(clamp(next));
    localStorage.setItem(KEY, String(clamp(next)));
  };

  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col">
      {/* The floor keeps a whole body editor, and the space under it, visible in small windows. */}
      <div className="flex min-h-84 shrink-0 flex-col" style={{ height: `${percent}%` }}>
        {top}
      </div>
      <div className="relative z-10 h-0">
        <div
          role="separator"
          aria-label="Resize request and response"
          aria-orientation="horizontal"
          aria-valuenow={Math.round(percent)}
          aria-valuemin={MIN}
          aria-valuemax={MAX}
          tabIndex={0}
          onPointerDown={(e) => {
            e.preventDefault(); // no text selection while dragging
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const r = box.current!.getBoundingClientRect();
            resize(((e.clientY - r.top) / r.height) * 100);
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            resize(percent + (e.key === "ArrowUp" ? -5 : 5));
          }}
          className="absolute inset-x-0 -top-1 h-2 cursor-row-resize touch-none outline-none after:absolute after:inset-x-0 after:top-[3px] after:h-0.5 hover:after:bg-accent/60 focus-visible:after:bg-accent/60 active:after:bg-accent"
        />
      </div>
      {bottom}
    </div>
  );
}
