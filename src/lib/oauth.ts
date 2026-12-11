import { sendRequest } from "./ipc";

/** Fetch an access token with the OAuth 2.0 client-credentials grant. Values must already be resolved. */
export async function fetchClientCredentialsToken(a: { tokenUrl: string; clientId: string; clientSecret: string; scope: string }): Promise<string> {
  const form = new URLSearchParams({ grant_type: "client_credentials", client_id: a.clientId, client_secret: a.clientSecret });
  if (a.scope.trim()) form.set("scope", a.scope.trim());
  const res = await sendRequest({
    requestId: `oauth-${crypto.randomUUID()}`,
    method: "POST",
    url: a.tokenUrl.trim(),
    headers: [
      { key: "Content-Type", value: "application/x-www-form-urlencoded" },
      { key: "Accept", value: "application/json" },
    ],
    body: form.toString(),
    timeoutMs: 30_000,
  });
  let json: { access_token?: unknown; error_description?: unknown; error?: unknown } = {};
  try {
    json = JSON.parse(res.body);
  } catch {
    /* not JSON: reported below */
  }
  if (res.status >= 400 || typeof json.access_token !== "string") {
    const why = String(json.error_description ?? json.error ?? `the server answered ${res.status} ${res.statusText}`);
    throw new Error(`No token received: ${why}`);
  }
  return json.access_token;
}
