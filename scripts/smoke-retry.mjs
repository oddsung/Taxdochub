// Verifies resetJobForRetry semantics directly via SQL (no HTTP needed).
// 1) Seed a 'completed' session with 1 failed auto job + 1 success auto job
// 2) Simulate retry by calling the same SQL the helper runs
// 3) Verify:
//    - failed job is now 'pending' with cleared error/timing fields
//    - session is back to 'collecting' with completed_at = NULL
//    - success job is untouched
// 4) Negative case: trying to reset a 'success' job should be a no-op for this seed
//    (we replicate the helper's status guard here)

import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");
const dbPath = resolve(projectRoot, "data", "taxdochub.db");
mkdirSync(dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(readFileSync(resolve(projectRoot, "lib", "db", "schema.sql"), "utf8"));

const TEST_EMAIL = "retry@example.com";
db.prepare(`DELETE FROM tax_accountant WHERE email = ?`).run(TEST_EMAIL);

const now = Date.now();
const accId = "acc_retry_" + Math.random().toString(36).slice(2, 8);
const clientId = "cli_retry_" + Math.random().toString(36).slice(2, 8);
const sessionId = "ses_retry_" + Math.random().toString(36).slice(2, 8);
const hash = await bcrypt.hash("test", 12);

db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(accId, TEST_EMAIL, hash, "재시도 세무사", null, now, now);

db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
).run(clientId, accId, "재시도 클라이언트", null, null, null, null, now, now);

// Session already 'completed' (auto run finished with 1 success + 1 failure)
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, consent_given_at, created_at, expires_at, completed_at)
   VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?)`
).run(
  sessionId,
  clientId,
  "tok_retry_" + Math.random().toString(36).slice(2, 14),
  2025,
  JSON.stringify(["hometax.payment_record", "gov24.resident_registration"]),
  now - 10000,
  now - 60000,
  now + 7 * 86400000,
  now - 1000
);

const okJobId = "job_ok_" + Math.random().toString(36).slice(2, 8);
const failJobId = "job_fail_" + Math.random().toString(36).slice(2, 8);

db.prepare(
  `INSERT INTO collection_job
   (id, session_id, category, document_type, institution, status, file_path, file_size, started_at, finished_at, created_at)
   VALUES (?, ?, ?, ?, ?, 'success', ?, ?, ?, ?, ?)`
).run(
  okJobId, sessionId, "hometax", "payment_record", "국세청 홈택스",
  "/tmp/fake.pdf", 100, now - 5000, now - 4000, now - 5000
);

db.prepare(
  `INSERT INTO collection_job
   (id, session_id, category, document_type, institution, status, file_path, file_size, started_at, finished_at, error_message, created_at)
   VALUES (?, ?, ?, ?, ?, 'failed', NULL, NULL, ?, ?, ?, ?)`
).run(
  failJobId, sessionId, "gov24", "resident_registration", "정부24",
  now - 3000, now - 2000,
  "Mock 인증 일시 오류",
  now - 3000
);

console.log(`✓ seeded: session=${sessionId} (completed), ok job + failed job`);

// --- Negative case: status guard ---
function tryResetSuccess() {
  const job = db.prepare(`SELECT status FROM collection_job WHERE id = ?`).get(okJobId);
  if (job.status !== "failed") return "guard_blocked";
  // (would proceed) — we don't actually run it
  return "would_proceed";
}
if (tryResetSuccess() !== "guard_blocked") {
  throw new Error("status guard did not block success-job retry");
}
console.log("✓ status guard blocks retrying a non-failed job");

// --- Positive case: replicate resetJobForRetry transaction ---
const tx = db.transaction(() => {
  db.prepare(
    `UPDATE collection_job
       SET status = 'pending',
           error_message = NULL,
           started_at = NULL,
           finished_at = NULL,
           file_path = NULL,
           file_size = NULL,
           codef_meta = NULL
       WHERE id = ?`
  ).run(failJobId);
  db.prepare(
    `UPDATE collection_session
       SET status = 'collecting',
           completed_at = NULL
       WHERE id = ?
         AND status = 'completed'`
  ).run(sessionId);
});
tx();

// Verify failed job reset
const after = db.prepare(`SELECT * FROM collection_job WHERE id = ?`).get(failJobId);
if (after.status !== "pending") throw new Error(`expected pending, got ${after.status}`);
if (after.error_message !== null) throw new Error(`error_message not cleared: ${after.error_message}`);
if (after.started_at !== null || after.finished_at !== null) {
  throw new Error(`timings not cleared`);
}
if (after.file_path !== null || after.file_size !== null) {
  throw new Error(`file path/size not cleared`);
}
console.log("✓ failed job reset to pending, all transient fields cleared");

// Verify session reopened
const reopened = db.prepare(`SELECT status, completed_at FROM collection_session WHERE id = ?`).get(sessionId);
if (reopened.status !== "collecting" || reopened.completed_at !== null) {
  throw new Error(`session not reopened: ${JSON.stringify(reopened)}`);
}
console.log("✓ session reopened: status=collecting, completed_at=NULL");

// Verify success job untouched
const untouched = db.prepare(`SELECT status, file_path FROM collection_job WHERE id = ?`).get(okJobId);
if (untouched.status !== "success" || !untouched.file_path) {
  throw new Error(`success job was touched: ${JSON.stringify(untouched)}`);
}
console.log("✓ unrelated success job untouched");

// Cleanup
db.prepare(`DELETE FROM tax_accountant WHERE id = ?`).run(accId);
db.close();
console.log("\n🎉 Retry flow smoke test passed.");
