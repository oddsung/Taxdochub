/**
 * CODEF OAuth2 (client_credentials grant).
 * Single in-process token cache; refresh ~60s before expiry to avoid races.
 */

const OAUTH_URL = "https://oauth.codef.io/oauth/token";
let cached: { token: string; expiresAt: number } | null = null;

function basicAuthHeader(): string {
  const id = process.env.CODEF_CLIENT_ID;
  const secret = process.env.CODEF_CLIENT_SECRET;
  if (!id || !secret) {
    throw new Error(
      "CODEF_CLIENT_ID / CODEF_CLIENT_SECRET not set. See .env.example."
    );
  }
  return "Basic " + Buffer.from(`${id}:${secret}`).toString("base64");
}

export async function getCodefAccessToken(): Promise<string> {
  const now = Date.now();
  if (cached && cached.expiresAt - 60_000 > now) {
    return cached.token;
  }

  const res = await fetch(OAUTH_URL, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(),
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: "grant_type=client_credentials&scope=read",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`CODEF token request failed: HTTP ${res.status} ${text}`);
  }

  const json = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    token_type?: string;
  };

  if (!json.access_token) {
    throw new Error(`CODEF token response missing access_token: ${JSON.stringify(json)}`);
  }

  const ttlMs = (json.expires_in ?? 86_399) * 1000;
  cached = { token: json.access_token, expiresAt: Date.now() + ttlMs };
  return cached.token;
}

/** For tests/debugging: drop the cached token so the next call hits the network. */
export function resetCodefTokenCache(): void {
  cached = null;
}
