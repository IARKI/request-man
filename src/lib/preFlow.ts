import type { PreFlow } from "./types";

/** Ids of requests whose pre-flow already ran since the app started. */
export const ranThisSession = new Set<string>();

/** Should the flow run before this send? `value` is what the policy's variable currently resolves to. */
export function shouldRunPreFlow(pf: PreFlow, requestId: string, value: string | undefined, ran: Set<string> = ranThisSession): boolean {
  switch (pf.when) {
    case "every":
      return true;
    case "session":
      return !ran.has(requestId);
    case "missing":
      // With no variable named there is nothing to check, so play safe and run.
      return !pf.variable?.trim() || !value;
  }
}
