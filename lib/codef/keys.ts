import { publicEncrypt, constants } from "node:crypto";

/**
 * Returns the CODEF public key wrapped as a proper PEM string.
 * Accepts either raw base64 (no headers) or full PEM in the env value.
 */
export function getCodefPublicKeyPem(): string {
  const raw = process.env.CODEF_PUBLIC_KEY?.trim();
  if (!raw) {
    throw new Error(
      "CODEF_PUBLIC_KEY is not set. Copy the public_key from CODEF console (키 관리) into .env.local."
    );
  }
  if (raw.includes("BEGIN PUBLIC KEY")) {
    return raw; // already PEM
  }

  // Wrap raw base64 at 64 chars per line as required by PEM.
  const wrapped = raw.match(/.{1,64}/g)?.join("\n") ?? raw;
  return `-----BEGIN PUBLIC KEY-----\n${wrapped}\n-----END PUBLIC KEY-----\n`;
}

/**
 * Encrypts user credentials (password, cert password, etc.) with CODEF public key
 * before sending. CODEF docs specify RSA/ECB/PKCS1Padding.
 */
export function encryptForCodef(plain: string): string {
  if (!plain) return "";
  const buf = publicEncrypt(
    {
      key: getCodefPublicKeyPem(),
      padding: constants.RSA_PKCS1_PADDING,
    },
    Buffer.from(plain, "utf8")
  );
  return buf.toString("base64");
}
