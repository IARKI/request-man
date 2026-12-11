/** Built-in variables like {{$guid}}. They are generated fresh each time a request is built. */
const GENERATORS: Record<string, () => string> = {
  $guid: () => crypto.randomUUID(),
  $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(),
  $randomInt: () => String(Math.floor(Math.random() * 1001)),
};

export const DYNAMIC_VARIABLES = Object.keys(GENERATORS);

export function dynamicValue(name: string): string | undefined {
  return GENERATORS[name]?.();
}

/** A short description shown in the autocomplete list. */
export function dynamicSample(name: string): string {
  return { $guid: "random UUID", $timestamp: "Unix time in seconds", $isoTimestamp: "ISO 8601 date and time", $randomInt: "random number 0–1000" }[name] ?? "";
}
