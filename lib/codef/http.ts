import { getCodefAccessToken } from "@/lib/codef/auth";

/**
 * CODEF expects request bodies as URL-encoded JSON, and returns responses
 * the same way. This wrapper handles both encoding directions and the
 * Bearer token attachment.
 *
 * Reference: codef-node SDK (https://github.com/codef-io/codef-node)
 */

export interface CodefResult {
  // Optional because malformed CODEF responses (proxy errors, empty bodies)
  // can parse to JSON without a `result` envelope. Runtime checks below
  // narrow this back to a present object before reading `.code`.
  result?: {
    code: string;
    extraMessage?: string;
    message?: string;
  };
  data: unknown;
}

export class CodefError extends Error {
  constructor(
    message: string,
    public code: string,
    public extra?: string,
    public httpStatus?: number,
    public raw?: unknown
  ) {
    super(message);
    this.name = "CodefError";
  }
}

function getBaseUrl(): string {
  return process.env.CODEF_BASE_URL ?? "https://development.codef.io";
}

/**
 * Reverse mojibake of the form "latin-1 view of UTF-8 bytes".
 * Heuristic: only act when the string has high-bit Latin-1 chars (mojibake
 * symptom) AND no actual Korean syllables (real Hangul means no mojibake).
 * Stays a no-op on clean UTF-8 payloads.
 */
function tryFixMojibake(s: string): string {
  const hasLatinHigh = /[¡-ÿ]/.test(s);
  const hasKorean = /[가-힯]/.test(s);
  if (process.env.CODEF_DEBUG_BODY === "1") {
    console.log(
      "[codef:mojibake]",
      `hasLatinHigh=${hasLatinHigh}`,
      `hasKorean=${hasKorean}`,
      `sample=${s.slice(0, 80)}`
    );
  }
  if (!hasLatinHigh || hasKorean) return s;
  try {
    const bytes = Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
    return new TextDecoder("utf-8").decode(bytes);
  } catch {
    return s;
  }
}

/**
 * Diagnostic: prints a hex dump around the first non-ASCII run in the response.
 * Helps distinguish "byte-loss mojibake" (CODEF dropped continuation bytes)
 * from "encoding mismatch mojibake" (we're decoding wrong).
 */
function logFirstNonAsciiBytes(buf: ArrayBuffer): void {
  const view = new Uint8Array(buf);
  let start = -1;
  for (let i = 0; i < view.length; i++) {
    if (view[i] > 0x7f) {
      start = i;
      break;
    }
  }
  if (start < 0) return;
  const end = Math.min(view.length, start + 40);
  const hex = Array.from(view.slice(start, end))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
  const ascii = Array.from(view.slice(start, end))
    .map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : "."))
    .join("");
  console.log(
    `[codef:hex] first non-ASCII @${start} (40B): ${hex}  | ${ascii}`
  );
}

export interface CodefCallResult<T> {
  resultCode: string;
  resultMessage: string;
  resultExtra: string;
  data: T;
}

export async function callCodef<T = unknown>(
  path: string,
  body: Record<string, unknown>
): Promise<CodefCallResult<T>> {
  if (!path.startsWith("/")) path = "/" + path;
  const token = await getCodefAccessToken();
  const url = getBaseUrl() + path;

  // CODEF body convention: URL-encoded JSON string.
  const encodedBody = encodeURIComponent(JSON.stringify(body));

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      Authorization: "Bearer " + token,
      Accept: "application/json",
      // Hint to CODEF that we want UTF-8 responses (some endpoints respect this).
      "Accept-Charset": "UTF-8",
    },
    body: encodedBody,
  });

  // CODEF response Content-Type lacks charset → res.text() can latin-1 decode
  // Korean bytes. Read raw bytes and decode as UTF-8 ourselves.
  const buf = await res.arrayBuffer();
  const rawUtf8 = new TextDecoder("utf-8").decode(buf);

  // Diagnostic: log a hex slice of the first non-ASCII region to confirm what
  // bytes CODEF actually sends. Once we know the pattern, the helper can be removed.
  if (process.env.CODEF_DEBUG_BODY === "1") {
    logFirstNonAsciiBytes(buf);
  }

  // Body is application/x-www-form-urlencoded style: "+" stands for space,
  // and percent-encoded bytes are UTF-8. decodeURIComponent alone leaves "+" untouched.
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawUtf8.replace(/\+/g, " "));
  } catch {
    decoded = rawUtf8; // fallback: some endpoints may not URL-encode
  }
  // CODEF (in some endpoints) appears to encode Korean as latin-1-interpreted
  // UTF-8 bytes before URL-encoding. After decodeURIComponent we still see
  // mojibake like "ì¤ëì±". Reverse it: chars → bytes → utf-8.
  decoded = tryFixMojibake(decoded);

  let parsed: CodefResult;
  try {
    parsed = JSON.parse(decoded) as CodefResult;
  } catch {
    throw new CodefError(
      `CODEF response not JSON: ${decoded.slice(0, 200)}`,
      "PARSE_ERROR",
      undefined,
      res.status,
      decoded
    );
  }

  if (!parsed.result) {
    throw new CodefError(
      `HTTP ${res.status}: CODEF response missing 'result' envelope`,
      "MALFORMED_RESPONSE",
      undefined,
      res.status,
      parsed
    );
  }

  if (!res.ok) {
    throw new CodefError(
      `HTTP ${res.status} ${parsed.result.message ?? ""}`.trim(),
      "HTTP_ERROR",
      parsed.result.extraMessage,
      res.status,
      parsed
    );
  }

  return {
    resultCode: parsed.result.code,
    resultMessage: parsed.result.message ?? "",
    resultExtra: parsed.result.extraMessage ?? "",
    data: parsed.data as T,
  };
}
