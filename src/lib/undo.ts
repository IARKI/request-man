/** Undo history for the body editor. It lives outside the component, so it survives switching tabs. */
interface State {
  value: string;
  caret: number;
}

interface History {
  past: State[];
  present: State;
  future: State[];
  /** When the last edit was a single keystroke: its time and direction, so a run of typing is one step. */
  typing: { at: number; grew: boolean } | null;
}

const LIMIT = 200;
const PAUSE = 600;
const histories = new Map<string, History>();

/** Note the text as it is now. Call after every change; repeating the same text does nothing. */
export function record(key: string, value: string, caret: number, now = Date.now()) {
  const h = histories.get(key);
  if (!h) {
    histories.set(key, { past: [], present: { value, caret }, future: [], typing: null });
    return;
  }
  if (value === h.present.value) return;

  const change = value.length - h.present.value.length;
  const small = Math.abs(change) <= 2; // a character, or a bracket pair
  const grew = change >= 0;
  // A space or a new line starts a new step, so undo takes back about a word at a time.
  const boundary = grew && /\s/.test(value[caret - 1] ?? "");
  const merge = small && !boundary && h.typing !== null && h.typing.grew === grew && now - h.typing.at < PAUSE;
  if (!merge) h.past = [...h.past, h.present].slice(-LIMIT);
  h.present = { value, caret };
  h.future = [];
  h.typing = small ? { at: now, grew } : null;
}

function step(key: string, from: "past" | "future"): State | null {
  const h = histories.get(key);
  const next = h?.[from].pop();
  if (!h || !next) return null;
  h[from === "past" ? "future" : "past"].push(h.present);
  h.present = next;
  h.typing = null;
  return next;
}

export const undo = (key: string) => step(key, "past");
export const redo = (key: string) => step(key, "future");
