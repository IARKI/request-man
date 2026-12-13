export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

export interface KeyValue {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export interface RequestItem {
  id: string;
  name: string;
  method: Method;
  url: string;
  params: KeyValue[];
  headers: KeyValue[];
  body: Body;
  auth: Auth;
  /** JavaScript run before the request is built. Undefined means none. */
  preScript?: string;
  /** JavaScript run after the response arrives. */
  postScript?: string;
  /** A flow to run before this request is sent, for example to sign in. */
  preFlow?: PreFlow;
}

export interface PreFlow {
  flowId: string;
  /** every: each send. session: first send after the app starts. missing: only while `variable` has no value. */
  when: "every" | "session" | "missing";
  /** The variable checked when `when` is "missing". */
  variable?: string;
  /** What to do if the flow ends in failure or errors. */
  onFailure: "stop" | "continue";
}

export type BodyType = "none" | "json" | "text" | "xml" | "urlencoded" | "form-data";

/** A row of an urlencoded or form-data body. For kind "file", `value` is a path on disk. */
export interface BodyField extends KeyValue {
  kind: "text" | "file";
}

export interface Body {
  type: BodyType;
  /** Raw text for json, text and xml. */
  content: string;
  /** Rows for urlencoded and form-data. */
  fields: BodyField[];
}

export type Auth =
  | { type: "none" }
  | { type: "bearer"; token: string }
  | { type: "basic"; username: string; password: string }
  | { type: "apikey"; key: string; value: string; in: "header" | "query" }
  | { type: "oauth2"; tokenUrl: string; clientId: string; clientSecret: string; scope: string; accessToken: string };

/** Request collection: folders may nest. */
export interface Folder {
  id: string;
  name: string;
  /** Variables shared by every request in a top-level collection. Environments override them. */
  variables?: Variable[];
  folders: Folder[];
  requests: RequestItem[];
}

export interface Variable {
  key: string;
  value: string;
  secret: boolean;
}

export interface Environment {
  id: string;
  name: string;
  color: string;
  variables: Variable[];
}

/**
 * User-defined group of environments.
 * - "one": at most one environment active (selecting is never forced).
 * - "many": any number active.
 * Collection order is merge priority: later collections override earlier ones,
 * and within a collection later environments override earlier ones.
 * Deleting a collection deletes its environments.
 */
export interface EnvCollection {
  id: string;
  name: string;
  mode: "one" | "many";
  environments: Environment[];
}

/** Saved selection of environments, stored by id. */
export interface Combo {
  id: string;
  name: string;
  envIds: string[];
}

export interface EnvStore {
  collections: EnvCollection[];
  combos: Combo[];
  /** Currently active environment ids. May be empty. */
  selected: string[];
}

export interface HttpResponse {
  status: number;
  statusText: string;
  headers: [string, string][];
  body: string;
  /** True when the body is not text. Then `body` is empty and `bodyBase64` holds the bytes. */
  isBinary: boolean;
  bodyBase64: string | null;
  /** Too large to hold in full: text was cut, or a binary body was not transferred. */
  truncated: boolean;
  timeMs: number;
  sizeBytes: number;
}

/** One sent request. Bodies of responses are deliberately not stored. */
export interface HistoryEntry {
  id: string;
  /** Epoch milliseconds. */
  at: number;
  /** The request as it was in the editor, with {{variables}} unresolved. */
  request: RequestItem;
  /** The URL that was actually sent. */
  url: string;
  status: number | null;
  statusText: string;
  error: string | null;
  timeMs: number | null;
  sizeBytes: number | null;
  /** Names of the environments that were active. */
  environments: string[];
}
