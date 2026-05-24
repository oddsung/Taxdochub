// Verifies that:
//   1) CODEF demo credentials in .env.local are valid (OAuth2 token grant works).
//   2) The public_key parses and can encrypt a sample payload.
// No document call is made — that requires the credential-capture UI (next phase).

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { publicEncrypt, constants } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");

// Minimal .env.local loader (no dotenv dependency)
function loadEnv() {
  const text = readFileSync(resolve(projectRoot, ".env.local"), "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
loadEnv();

const id = process.env.CODEF_CLIENT_ID;
const secret = process.env.CODEF_CLIENT_SECRET;
const pubRaw = process.env.CODEF_PUBLIC_KEY;
const baseUrl = process.env.CODEF_BASE_URL ?? "https://development.codef.io";

if (!id || !secret) throw new Error("CODEF_CLIENT_ID/CODEF_CLIENT_SECRET missing");
if (!pubRaw) throw new Error("CODEF_PUBLIC_KEY missing");

console.log(`✓ env loaded: base=${baseUrl}`);
console.log(`  client_id=${id.slice(0, 8)}…  secret=${secret.slice(0, 8)}…`);

// --- 1) Token grant ---
const basic = "Basic " + Buffer.from(`${id}:${secret}`).toString("base64");
const start = Date.now();
const res = await fetch("https://oauth.codef.io/oauth/token", {
  method: "POST",
  headers: {
    Authorization: basic,
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  },
  body: "grant_type=client_credentials&scope=read",
});
const elapsed = Date.now() - start;

const bodyText = await res.text();
if (!res.ok) {
  console.error(`✗ token request failed: HTTP ${res.status}`);
  console.error(bodyText);
  process.exit(1);
}
const json = JSON.parse(bodyText);
if (!json.access_token) {
  console.error(`✗ response missing access_token: ${bodyText}`);
  process.exit(1);
}
console.log(
  `✓ token issued (${elapsed}ms): type=${json.token_type}, expires_in=${json.expires_in}s, token=${json.access_token.slice(0, 16)}…`
);

// --- 2) RSA encrypt sample ---
const pem = pubRaw.includes("BEGIN PUBLIC KEY")
  ? pubRaw
  : `-----BEGIN PUBLIC KEY-----\n${pubRaw.match(/.{1,64}/g).join("\n")}\n-----END PUBLIC KEY-----\n`;

const sample = "테스트비밀번호1234!";
const enc = publicEncrypt(
  { key: pem, padding: constants.RSA_PKCS1_PADDING },
  Buffer.from(sample, "utf8")
).toString("base64");

if (enc.length < 100) throw new Error(`encrypted payload suspiciously short: ${enc.length}`);
console.log(`✓ RSA-PKCS1 encryption OK (${enc.length} base64 chars for ${sample.length}-char input)`);

console.log("\n🎉 CODEF credentials + public key verified. Ready for real API calls once credential UI lands.");
