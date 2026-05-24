// Verifies the 5-state onboarding-step decision tree.
// Seeds a fresh accountant and walks them through each step,
// asserting the expected OnboardingStep at every stage.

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

const EMAIL = "onboarding@example.com";
db.prepare(`DELETE FROM tax_accountant WHERE email = ?`).run(EMAIL);

const now = Date.now();
const hash = await bcrypt.hash("smoke", 12);
const accId = "acc_ob_" + Math.random().toString(36).slice(2, 8);
db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(accId, EMAIL, hash, "온보딩 테스트", null, now, now);

// Mirror lib/db/repos/stats.ts:getOnboardingStep — keep in sync if SQL changes there.
function computeStep(accountantId) {
  const c = db
    .prepare(`SELECT COUNT(*) AS n FROM client WHERE tax_accountant_id = ?`)
    .get(accountantId).n;
  if (c === 0) return "add_client";

  const s = db
    .prepare(
      `SELECT COUNT(*) AS n FROM collection_session s
       JOIN client c ON c.id = s.client_id
       WHERE c.tax_accountant_id = ?`
    )
    .get(accountantId).n;
  if (s === 0) return "send_request";

  const completed = db
    .prepare(
      `SELECT COUNT(*) AS n FROM collection_session s
       JOIN client c ON c.id = s.client_id
       WHERE c.tax_accountant_id = ? AND s.status = 'completed'`
    )
    .get(accountantId).n;
  if (completed === 0) return "wait_for_client";

  const downloaded = db
    .prepare(
      `SELECT COUNT(*) AS n FROM event_log e
       JOIN collection_session s ON s.id = e.session_id
       JOIN client c ON c.id = s.client_id
       WHERE c.tax_accountant_id = ? AND e.event_type = 'zip_downloaded'`
    )
    .get(accountantId).n;
  if (downloaded === 0) return "download_zip";

  return "done";
}

function assertStep(expected, label) {
  const got = computeStep(accId);
  if (got !== expected) {
    throw new Error(`[${label}] expected '${expected}', got '${got}'`);
  }
  console.log(`✓ ${label}: ${got}`);
}

// State 1: brand new accountant — no clients
assertStep("add_client", "fresh accountant");

// State 2: add a client, no sessions yet
const cliId = "cli_ob_" + Math.random().toString(36).slice(2, 6);
db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
).run(cliId, accId, "테스트 클라이언트", null, null, null, null, now, now);
assertStep("send_request", "client added");

// State 3: create a pending session — still waiting on client
const sesId = "ses_ob_" + Math.random().toString(36).slice(2, 6);
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at)
   VALUES (?, ?, ?, ?, 'collecting', ?, ?, ?)`
).run(
  sesId, cliId, "tok_ob_" + Math.random().toString(36).slice(2, 8), 2025,
  JSON.stringify(["hometax.payment_record"]),
  now, now + 7 * 86400000
);
assertStep("wait_for_client", "session created, not completed");

// State 4: session completed but no zip download event yet
db.prepare(
  `UPDATE collection_session SET status = 'completed', completed_at = ? WHERE id = ?`
).run(now, sesId);
assertStep("download_zip", "session completed");

// State 5: zip_downloaded event logged — fully onboarded
db.prepare(
  `INSERT INTO event_log (id, session_id, event_type, payload, created_at) VALUES (?, ?, ?, ?, ?)`
).run("ev_ob_" + Math.random().toString(36).slice(2, 6), sesId, "zip_downloaded", null, now);
assertStep("done", "zip downloaded");

// Cleanup
db.prepare(`DELETE FROM tax_accountant WHERE id = ?`).run(accId);
db.close();
console.log("\n🎉 Onboarding step smoke test passed (5/5 states).");
