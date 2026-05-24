/**
 * Per-session in-memory store for end-client credentials.
 * Sensitive fields are pre-encrypted with CODEF public key before storage,
 * so they're already in the format CODEF expects when the runner uses them.
 *
 * - Lives in process memory only (no disk, no log).
 * - TTL of 30 minutes; runner is expected to consume + delete much sooner.
 * - Multi-worker deploys would need to swap this for a shared store.
 */

export interface StoredSimpleAuthCreds {
  /** UI provider id ("kakao", "pass", ...) */
  providerId: string;
  /** Real CODEF loginTypeLevel string ("1"/"3"/.../"10") */
  codefLoginTypeLevel: string;
  name: string;
  /** birthDate in yymmdd form (앞 6자리) — kept plaintext for CODEF API */
  birthDate: string;
  /**
   * RSA-encrypted base64 of 주민번호 뒤 7자리.
   * For endpoints that accept `identityEncYn="Y"` (e.g. 등본).
   */
  identityEncrypted: string;
  /**
   * Plain text 주민번호 뒤 7자리.
   * For endpoints that don't support encryption (e.g. 종소세 신고 안내문).
   * Held only in process memory; never persisted or logged.
   */
  identityTailPlain: string;
  phoneNo: string;
  /** CODEF telecom code "0"/"1"/"2", empty if not applicable (non-PASS providers) */
  telecom: string;
}

export interface StoredCertCreds {
  /** raw base64 of .p12/.pfx file bytes */
  fileBase64: string;
  fileName: string;
  /** RSA-encrypted base64 of password */
  passwordEncrypted: string;
}

export interface StoredCredentials {
  sessionId: string;
  simpleAuth?: StoredSimpleAuthCreds;
  cert?: StoredCertCreds;
  storedAt: number;
}

const TTL_MS = 30 * 60 * 1000;
const store = new Map<string, StoredCredentials>();

function gc(now = Date.now()) {
  for (const [k, v] of store) {
    if (now - v.storedAt > TTL_MS) store.delete(k);
  }
}

export function putCredentials(creds: StoredCredentials): void {
  gc();
  store.set(creds.sessionId, { ...creds, storedAt: Date.now() });
}

export function getCredentials(sessionId: string): StoredCredentials | undefined {
  gc();
  return store.get(sessionId);
}

export function dropCredentials(sessionId: string): void {
  store.delete(sessionId);
}

export function hasCredentials(sessionId: string): boolean {
  gc();
  return store.has(sessionId);
}
