/**
 * End-to-end Resend send test.
 *
 * Usage:
 *   node scripts/smoke-email-send.mjs <recipient@example.com>
 *
 * Reads RESEND_API_KEY + EMAIL_FROM + (optional) EMAIL_PROVIDER from .env.local.
 * Sends one short test email via the Resend HTTPS API. Prints the message ID
 * on success or the parsed error on failure.
 *
 * Safe to run repeatedly — does NOT touch SQLite or any other env path.
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");

// Lightweight .env.local loader (no dependency on dotenv) — only sets
// vars not already present in the process environment.
const envPath = resolve(projectRoot, ".env.local");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    const [, key, rawVal] = m;
    if (process.env[key]) continue;
    let v = rawVal.trim();
    // strip surrounding quotes if present
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[key] = v;
  }
}

const recipient = process.argv[2];
if (!recipient) {
  console.error("Usage: node scripts/smoke-email-send.mjs <recipient@example.com>");
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
  console.error(`❌ '${recipient}' is not a valid email address.`);
  process.exit(1);
}

const apiKey = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM;
const provider = process.env.EMAIL_PROVIDER ?? "console";

console.log("=== env ===");
console.log(`  EMAIL_PROVIDER : ${provider}`);
console.log(`  RESEND_API_KEY : ${apiKey ? apiKey.slice(0, 6) + "…" + apiKey.slice(-4) : "(not set)"}`);
console.log(`  EMAIL_FROM     : ${from ?? "(not set)"}`);
console.log(`  recipient      : ${recipient}`);
console.log("");

if (provider !== "resend") {
  console.warn(
    "⚠ EMAIL_PROVIDER is not 'resend' — your app will route through the console provider in dev."
  );
  console.warn("  (This script still attempts a real Resend send to validate the API key.)\n");
}
if (!apiKey) {
  console.error("❌ RESEND_API_KEY not set. See docs/resend-setup.md step 1.");
  process.exit(1);
}
if (!from) {
  console.error("❌ EMAIL_FROM not set. See docs/resend-setup.md step 3.");
  process.exit(1);
}

const now = new Date().toLocaleString("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

const res = await fetch("https://api.resend.com/emails", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify({
    from,
    to: [recipient],
    subject: `[TaxDocHub] Resend 발송 테스트 (${now} KST)`,
    html: `<p>TaxDocHub Resend 연동 테스트입니다.</p>
           <p>스크립트: <code>scripts/smoke-email-send.mjs</code></p>
           <p>발송 시각: ${now} (KST)</p>
           <p>이 메일을 수신하셨다면 EMAIL_PROVIDER=resend 전환 준비가 완료된 것입니다.</p>`,
    text: `TaxDocHub Resend 연동 테스트입니다.\n` +
          `스크립트: scripts/smoke-email-send.mjs\n` +
          `발송 시각: ${now} (KST)\n\n` +
          `이 메일을 수신하셨다면 EMAIL_PROVIDER=resend 전환 준비가 완료된 것입니다.`,
  }),
});

const bodyText = await res.text();
let bodyJson = null;
try { bodyJson = JSON.parse(bodyText); } catch { /* keep null */ }

if (res.ok) {
  console.log(`✅ HTTP ${res.status} — message queued`);
  if (bodyJson?.id) console.log(`   id: ${bodyJson.id}`);
  console.log(`\n📥 ${recipient} 메일함에서 도착을 확인하세요 (보통 30초 이내).`);
  console.log(`   안 보이면 스팸함 / Resend Dashboard → Emails 에서 상태 확인.`);
  process.exit(0);
}

console.error(`❌ HTTP ${res.status}`);
if (bodyJson) {
  console.error("   response:", JSON.stringify(bodyJson, null, 2));
} else {
  console.error("   response:", bodyText.slice(0, 500));
}
console.error("\n자주 보는 오류는 docs/resend-setup.md 마지막 표 참조.");
process.exit(1);
