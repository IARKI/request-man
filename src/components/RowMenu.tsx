import { useEffect, useRef, useState } from "react";

export interface MenuItem {
  label: string;
  /** Not used when `submenu` is set. */
  onSelect?: () => void;
  /** Opens a second menu to the side instead of acting. */
  submenu?: { label: string; onSelect: () => void }[];
  danger?: boolean;
  /** Draw a divider above this item. */
  separated?: boolean;
}

/** A ⋯ button that opens a menu of actions. The menu is fixed-positioned so scrolling lists cannot clip it. */
export default function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [sub, setSub] = useState<{ index: number; x: number; y: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const subMenu = useRef<HTMLDivElement>(null);
  const subRef = useRef(sub);
  subRef.current = sub;

  const close = (refocus = false) => {
    setAt(null);
    setSub(null);
    if (refocus) button.current?.focus();
  };

  useEffect(() => {
    if (!at) return;
    menu.current?.querySelector<HTMLElement>("button")?.focus();
    const down = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !subMenu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (subRef.current) {
          // Escape closes the side menu first and returns to the item that opened it.
          const i = subRef.current.index;
          setSub(null);
          menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')[i]?.focus();
        } else close(true);
      }
    };
    const scroll = () => close();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", scroll);
    window.addEventListener("blur", scroll);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", scroll);
      window.removeEventListener("blur", scroll);
    };
  }, [at]);

  const openSub = (index: number, el: HTMLElement, focus: boolean) => {
    const r = el.getBoundingClientRect();
    const room = window.innerWidth - r.right > 200;
    setSub({ index, x: room ? r.right + 4 : r.left - 196, y: r.top - 4 });
    if (focus) requestAnimationFrame(() => subMenu.current?.querySelector<HTMLElement>("button")?.focus());
  };

  const onMenuKey = (e: React.KeyboardEvent) => {
    const inSub = subMenu.current?.contains(document.activeElement);
    if (e.key === "ArrowRight" && !inSub) {
      const el = document.activeElement as HTMLElement;
      const index = Number(el?.dataset.index);
      if (items[index]?.submenu) {
        e.preventDefault();
        openSub(index, el, true);
      }
      return;
    }
    if (e.key === "ArrowLeft" && inSub) {
      e.preventDefault();
      const i = sub?.index ?? 0;
      setSub(null);
      menu.current?.querySelector<HTMLElement>(`[data-index="${i}"]`)?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const scope = inSub ? subMenu.current : menu.current;
    const all = [...(scope?.querySelectorAll<HTMLElement>("button") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
  };

  return (
    <>
      <button
        ref={button}
        aria-label={label}
        title="More actions"
        aria-haspopup="menu"
        aria-expanded={at !== null}
        onClick={(e) => {
          e.stopPropagation();
          if (at) return close();
          const r = e.currentTarget.getBoundingClientRect();
          // Open to the left of the button, below it, and keep it on screen.
          setAt({ x: Math.max(8, r.right - 192), y: Math.min(r.bottom + 4, window.innerHeight - 8 - items.length * 32 - 8) });
        }}
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted hover:bg-raised hover:text-fg ${at ? "bg-raised text-fg" : ""}`}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <circle cx="3.5" cy="8" r="1.3" />
          <circle cx="8" cy="8" r="1.3" />
          <circle cx="12.5" cy="8" r="1.3" />
        </svg>
      </button>
      {at && (
        <div
          ref={menu}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          style={{ left: at.x, top: at.y }}
          className="fixed z-30 w-48 rounded-xl border border-line bg-panel py-1 shadow-2xl"
        >
          {items.map((it, index) => (
            <div key={it.label}>
              {it.separated && <div className="my-1 border-t border-raised" />}
              <button
                role="menuitem"
                data-index={index}
                aria-haspopup={it.submenu ? "menu" : undefined}
                aria-expanded={it.submenu ? sub?.index === index : undefined}
                onMouseEnter={(e) => (it.submenu ? openSub(index, e.currentTarget, false) : setSub(null))}
                onClick={(e) => {
                  if (it.submenu) return openSub(index, e.currentTarget, false);
                  close();
                  it.onSelect?.();
                }}
                className={`flex h-8 w-full items-center justify-between px-3 text-left hover:bg-raised focus:bg-raised focus:outline-none ${it.danger ? "text-danger" : ""} ${sub?.index === index ? "bg-raised" : ""}`}
              >
                {it.label}
                {it.submenu && (
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted" aria-hidden="true">
                    <path d="M5.5 3l5 5-5 5" />
                  </svg>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
      {at && sub && items[sub.index]?.submenu && (
        <div
          ref={subMenu}
          role="menu"
          aria-label={items[sub.index].label}
          onKeyDown={onMenuKey}
          style={{ left: sub.x, top: sub.y }}
          className="fixed z-30 w-48 rounded-xl border border-line bg-panel py-1 shadow-2xl"
        >
          {items[sub.index].submenu!.map((o) => (
            <button
              key={o.label}
              role="menuitem"
              onClick={() => {
                close();
                o.onSelect();
              }}
              className="flex h-8 w-full items-center px-3 text-left hover:bg-raised focus:bg-raised focus:outline-none"
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
