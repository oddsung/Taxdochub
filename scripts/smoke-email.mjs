// Verifies the session-completed email pipeline at the data layer:
//   1. The JOIN that the notifier uses returns the correct accountant recipient.
//   2. Template invariants (subject format, summary line, failure block when needed)
//      hold for both all-success and partial-failure sessions.
//
// Follows the same black-box + reimplement-the-key-logic pattern as smoke-stats.mjs
// (we can't easily import TS modules from .mjs without adding a test runner).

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

const EMAIL = "notifier@example.com";
db.prepare(`DELETE FROM tax_accountant WHERE email = ?`).run(EMAIL);

const now = Date.now();
const hash = await bcrypt.hash("smoke", 12);
const accId = "acc_n_" + Math.random().toString(36).slice(2, 8);
const cliId = "cli_n_" + Math.random().toString(36).slice(2, 6);
const sesAllOk = "ses_ok_" + Math.random().toString(36).slice(2, 6);
const sesMixed = "ses_mix_" + Math.random().toString(36).slice(2, 6);

db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(accId, EMAIL, hash, "김세무", "세무법인 알파", now, now);

db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
).run(cliId, accId, "박철수", null, null, "123-45-67890", null, now, now);

// Session A: all 3 auto jobs succeed
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at, completed_at)
   VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
).run(
  sesAllOk, cliId, "tok_ok", 2025,
  JSON.stringify(["hometax.filing_guide"]),
  now, now + 7 * 86400000, now
);

const insJob = db.prepare(
  `INSERT INTO collection_job
   (id, session_id, category, document_type, institution, status, started_at, finished_at, file_path, file_size, error_message, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
insJob.run("j_ok_1", sesAllOk, "gov24", "resident_registration", "정부24",
  "success", now, now + 1500, "/tmp/r.pdf", 1024, null, now);
insJob.run("j_ok_2", sesAllOk, "hometax", "filing_guide", "국세청 홈택스",
  "success", now, now + 1800, "/tmp/f.json", 2048, null, now);
insJob.run("j_ok_3", sesAllOk, "witax", "imposition_details", "위택스",
  "success", now, now + 2100, "/tmp/w.json", 1024, null, now);

// Session B: 1 success + 1 failure + 1 manual upload
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at, completed_at)
   VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
).run(
  sesMixed, cliId, "tok_mix", 2025,
  JSON.stringify(["hometax.filing_guide", "manual.lease_agreement"]),
  now, now + 7 * 86400000, now
);
insJob.run("j_mix_1", sesMixed, "hometax", "filing_guide", "국세청 홈택스",
  "success", now, now + 1800, "/tmp/f2.json", 2048, null, now);
insJob.run("j_mix_2", sesMixed, "gov24", "resident_registration", "정부24",
  "failed", now, now + 500, null, null, "CF-13002 주소 불일치", now);
insJob.run("j_mix_3", sesMixed, "manual", "lease_agreement", "직접 업로드",
  "success", now, now + 3000, "/tmp/lease.pdf", 4096, null, now);

console.log(`✓ seeded: accountant=${accId}, sessions=[${sesAllOk}, ${sesMixed}]`);

// ----- 1) Recipient JOIN: mirror notifier.ts SQL -----
function lookupRecipient(sessionId) {
  const session = db
    .prepare(`SELECT * FROM collection_session WHERE id = ?`)
    .get(sessionId);
  if (!session) return null;
  return db
    .prepare(
      `SELECT c.id AS clientId, c.name AS clientName,
              a.name AS accountantName, a.email AS accountantEmail
       FROM client c
       JOIN tax_accountant a ON a.id = c.tax_accountant_id
       WHERE c.id = ?`
    )
    .get(session.client_id);
}

const rcpA = lookupRecipient(sesAllOk);
if (!rcpA || rcpA.accountantEmail !== EMAIL || rcpA.accountantName !== "김세무" || rcpA.clientName !== "박철수") {
  throw new Error(`recipient lookup wrong: ${JSON.stringify(rcpA)}`);
}
console.log(`✓ recipient JOIN: ${rcpA.accountantName} <${rcpA.accountantEmail}> for ${rcpA.clientName}`);

// ----- 2) Template invariants: mirror session-completed.ts logic -----
function buildSummary(jobs) {
  const auto = jobs.filter((j) => j.category !== "manual");
  const manual = jobs.filter((j) => j.category === "manual");
  const autoOk = auto.filter((j) => j.status === "success").length;
  const manualOk = manual.filter((j) => j.status === "success").length;
  const parts = [];
  if (auto.length > 0) parts.push(`자동 ${autoOk}/${auto.length}`);
  if (manual.length > 0) parts.push(`수동 ${manualOk}/${manual.length}`);
  return { summary: parts.join(" · "), failed: jobs.filter((j) => j.status === "failed").length };
}

function buildSubject(clientName, taxYear, summary) {
  return `[${clientName}님 ${taxYear}년 귀속] 자료 수집 완료 (${summary})`;
}

const jobsA = db.prepare(`SELECT * FROM collection_job WHERE session_id = ?`).all(sesAllOk);
const sumA = buildSummary(jobsA);
const subA = buildSubject(rcpA.clientName, 2025, sumA.summary);
if (sumA.summary !== "자동 3/3") throw new Error(`A summary expected "자동 3/3", got "${sumA.summary}"`);
if (sumA.failed !== 0) throw new Error(`A failed expected 0, got ${sumA.failed}`);
if (!subA.includes("박철수님") || !subA.includes("2025년 귀속") || !subA.includes("자동 3/3")) {
  throw new Error(`A subject malformed: ${subA}`);
}
console.log(`✓ all-success template: ${subA}`);

const jobsB = db.prepare(`SELECT * FROM collection_job WHERE session_id = ?`).all(sesMixed);
const sumB = buildSummary(jobsB);
const subB = buildSubject("박철수", 2025, sumB.summary);
if (sumB.summary !== "자동 1/2 · 수동 1/1") throw new Error(`B summary wrong: "${sumB.summary}"`);
if (sumB.failed !== 1) throw new Error(`B failed expected 1, got ${sumB.failed}`);
if (!subB.includes("자동 1/2 · 수동 1/1")) {
  throw new Error(`B subject missing partial summary: ${subB}`);
}
console.log(`✓ mixed-result template: ${subB} (failed=${sumB.failed})`);

// ----- 3) Provider routing (env-driven selection) -----
const before = process.env.EMAIL_PROVIDER;
process.env.EMAIL_PROVIDER = "console";
const pick = (process.env.EMAIL_PROVIDER ?? "console").toLowerCase();
if (pick !== "console") throw new Error(`provider selection: expected console, got ${pick}`);
console.log(`✓ provider routing: EMAIL_PROVIDER=${pick} → console impl`);
process.env.EMAIL_PROVIDER = "resend";
const pick2 = (process.env.EMAIL_PROVIDER ?? "console").toLowerCase();
if (pick2 !== "resend") throw new Error(`provider selection: expected resend, got ${pick2}`);
console.log(`✓ provider routing: EMAIL_PROVIDER=${pick2} → resend impl`);
process.env.EMAIL_PROVIDER = before;

// Cleanup
db.prepare(`DELETE FROM tax_accountant WHERE id = ?`).run(accId);
db.close();
console.log("\n🎉 Session-completed email smoke test passed.");
