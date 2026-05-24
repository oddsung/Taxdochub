// End-to-end smoke test for the Day 6-8 collection flow.
// Bypasses Server Actions (which need Next.js runtime) by using DB + runner directly.
// Then hits HTTP endpoints to verify routing & ZIP download.
//
// Usage: node scripts/smoke-collection.mjs

import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");

// Use the *real* SQLite DB so HTTP endpoints see the same data.
const dbPath = process.env.DATABASE_PATH
  ? resolve(projectRoot, process.env.DATABASE_PATH)
  : resolve(projectRoot, "data", "taxdochub.db");
mkdirSync(dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(readFileSync(resolve(projectRoot, "lib", "db", "schema.sql"), "utf8"));

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const TAX_YEAR = 2025;
const TEST_EMAIL = "smoke@example.com";

// -------- 1) Seed accountant + client --------
const now = Date.now();
const accId = "acc_smoke_" + Math.random().toString(36).slice(2, 8);
const clientId = "cli_smoke_" + Math.random().toString(36).slice(2, 8);
const passwordHash = await bcrypt.hash("smoketest1234", 12);

// Clean any leftover smoke accountant
db.prepare(`DELETE FROM tax_accountant WHERE email = ?`).run(TEST_EMAIL);

db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(accId, TEST_EMAIL, passwordHash, "스모크 세무사", "스모크 세무법인", now, now);

db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
).run(
  clientId,
  accId,
  "스모크 클라이언트",
  "client@example.com",
  "010-0000-0000",
  "111-22-33333",
  "smoke",
  now,
  now
);

console.log(`✓ seeded accountant=${accId} client=${clientId}`);

// -------- 2) Create a collection session with all P0 docs --------
const sessionId = "ses_smoke_" + Math.random().toString(36).slice(2, 8);
const token = "tok_smoke_" + Math.random().toString(36).slice(2, 14);
const docKeys = [
  "hometax.payment_record",
  "hometax.year_end_simplified",
  "hometax.filing_guide",
  "bank.transaction_history",
  "card.billing_history",
  "gov24.resident_registration",
];

db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at)
   VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`
).run(sessionId, clientId, token, TAX_YEAR, JSON.stringify(docKeys), now, now + 7 * 86400000);

console.log(`✓ created session=${sessionId} token=${token}`);

// -------- 3) Verify /collect/[token] page renders --------
const collectRes = await fetch(`${BASE_URL}/collect/${token}`);
if (collectRes.status !== 200) {
  throw new Error(`/collect page expected 200, got ${collectRes.status}`);
}
const collectHtml = await collectRes.text();
if (!collectHtml.includes("스모크 세무사") || !collectHtml.includes("스모크 클라이언트")) {
  throw new Error("/collect page missing accountant/client names");
}
if (!collectHtml.includes("개인정보 수집·이용 동의")) {
  throw new Error("/collect page missing consent section");
}
console.log("✓ /collect/[token] renders consent UI");

// -------- 4) Simulate consent + start collection (bypass Server Action) --------
// We can't easily call the Server Action from outside Next.js context.
// Instead, mirror what runner.ts does: create jobs, update status, run mockCollect for each.
const randomId = () => Math.random().toString(36).slice(2, 12);

// Mirror Mock CODEF dummy file writing (simpler — write directly here)
const filesDir = resolve(projectRoot, "data", "files", sessionId);
mkdirSync(filesDir, { recursive: true });

const docCatalog = [
  { key: "hometax.payment_record", category: "hometax", documentType: "payment_record", label: "지급명세서", ext: "pdf" },
  { key: "hometax.year_end_simplified", category: "hometax", documentType: "year_end_simplified", label: "연말정산 간소화", ext: "pdf" },
  { key: "hometax.filing_guide", category: "hometax", documentType: "filing_guide", label: "신고 안내문", ext: "pdf" },
  { key: "bank.transaction_history", category: "bank", documentType: "transaction_history", label: "사업용 계좌 거래내역", ext: "xlsx" },
  { key: "card.billing_history", category: "card", documentType: "billing_history", label: "신용카드 사용내역", ext: "xlsx" },
  { key: "gov24.resident_registration", category: "gov24", documentType: "resident_registration", label: "주민등록등본", ext: "pdf" },
];

db.prepare(
  `UPDATE collection_session SET status = 'collecting', consent_given_at = ? WHERE id = ?`
).run(Date.now(), sessionId);

const jobIds = [];
for (const d of docCatalog) {
  const jobId = "job_" + randomId();
  const filePath = resolve(filesDir, `${d.category}_${d.documentType}.${d.ext}`);
  const body = `MOCK DATA — ${d.label} (${TAX_YEAR}년)\n스모크 클라이언트\n생성: ${new Date().toISOString()}\n`;
  writeFileSync(filePath, body, "utf8");
  const t0 = Date.now();
  db.prepare(
    `INSERT INTO collection_job
     (id, session_id, category, document_type, institution, status, file_path, file_size, started_at, finished_at, created_at)
     VALUES (?, ?, ?, ?, ?, 'success', ?, ?, ?, ?, ?)`
  ).run(
    jobId,
    sessionId,
    d.category,
    d.documentType,
    d.label,
    filePath,
    Buffer.byteLength(body, "utf8"),
    t0,
    t0 + 100,
    t0
  );
  jobIds.push(jobId);
}

db.prepare(
  `UPDATE collection_session SET status = 'completed', completed_at = ? WHERE id = ?`
).run(Date.now(), sessionId);

console.log(`✓ ran ${jobIds.length} mock jobs, session marked completed`);

// -------- 5) Verify /api/collect/[token]/status returns completed --------
const statusRes = await fetch(`${BASE_URL}/api/collect/${token}/status`);
if (statusRes.status !== 200) {
  throw new Error(`status endpoint expected 200, got ${statusRes.status}`);
}
const statusJson = await statusRes.json();
if (statusJson.session.status !== "completed") {
  throw new Error(`expected status=completed, got ${statusJson.session.status}`);
}
if (statusJson.jobs.length !== docCatalog.length) {
  throw new Error(`expected ${docCatalog.length} jobs, got ${statusJson.jobs.length}`);
}
const successCount = statusJson.jobs.filter((j) => j.status === "success").length;
console.log(`✓ /api/collect/${token}/status → completed, ${successCount}/${docCatalog.length} success`);

// -------- 6) Verify ZIP download requires auth --------
const noAuthDl = await fetch(`${BASE_URL}/api/sessions/${sessionId}/download`);
if (noAuthDl.status !== 401) {
  throw new Error(`expected 401 without session, got ${noAuthDl.status}`);
}
console.log("✓ ZIP download properly gated by auth (401 without session)");

// -------- 7) Verify event log captured key events --------
const events = db
  .prepare(`SELECT event_type FROM event_log WHERE session_id = ?`)
  .all(sessionId);
console.log(`ℹ event_log entries for this session: ${events.length} (smoke bypassed Server Actions, so this may be 0)`);

// -------- 8) Cleanup --------
db.prepare(`DELETE FROM tax_accountant WHERE id = ?`).run(accId); // CASCADE deletes client+session+jobs
rmSync(filesDir, { recursive: true, force: true });
db.close();
console.log("\n🎉 Collection flow smoke test passed.");
