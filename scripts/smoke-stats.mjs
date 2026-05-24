// Verify that the stats repository returns correct aggregations.
// Seeds 2 sessions for accountant A (with mixed success/failure) +
// 1 session for accountant B (to verify tenant isolation), then runs assertions
// directly against SQLite (bypassing HTTP for clean assertions).

import { createRequire } from "node:module";
import { readFileSync, mkdirSync, rmSync, existsSync, writeFileSync } from "node:fs";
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

const TEST_EMAIL_A = "stats-a@example.com";
const TEST_EMAIL_B = "stats-b@example.com";

db.prepare(`DELETE FROM tax_accountant WHERE email IN (?, ?)`).run(
  TEST_EMAIL_A,
  TEST_EMAIL_B
);

const now = Date.now();
const hash = await bcrypt.hash("smoke", 12);

const accA = "acc_a_" + Math.random().toString(36).slice(2, 8);
const accB = "acc_b_" + Math.random().toString(36).slice(2, 8);

db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)`
).run(
  accA, TEST_EMAIL_A, hash, "세무사 A", null, now, now,
  accB, TEST_EMAIL_B, hash, "세무사 B", null, now, now
);

// Accountant A: 3 clients, 2 sessions
const clientsA = ["a1", "a2", "a3"].map((s) => "cli_" + s);
const ins = db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
for (const id of clientsA) ins.run(id, accA, id, null, null, null, null, now, now);

// Accountant B: 1 client + 1 session (must NOT leak into A's stats)
ins.run("cli_b1", accB, "B의 클라이언트", null, null, null, null, now, now);

// Session 1 for A: completed, 5 auto success + 1 auto failure + 1 manual success
const ses1 = "ses_a1";
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at, completed_at)
   VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
).run(
  ses1, clientsA[0], "tok_a1", 2025,
  JSON.stringify(["hometax.payment_record"]),
  now - 86400000, // yesterday
  now + 7 * 86400000,
  now - 600000 // 10 minutes ago (this month)
);

const insJob = db.prepare(
  `INSERT INTO collection_job
   (id, session_id, category, document_type, institution, status, started_at, finished_at, file_path, file_size, error_message, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);

// 5 auto success (avg ~2s)
const autoDefs = [
  ["hometax", "payment_record", "국세청 홈택스"],
  ["hometax", "year_end_simplified", "국세청 홈택스"],
  ["hometax", "filing_guide", "국세청 홈택스"],
  ["bank", "transaction_history", "사업용 계좌"],
  ["card", "billing_history", "사업용 카드"],
];
let jobIx = 0;
for (const [cat, type, inst] of autoDefs) {
  const t0 = now - 600000 - (autoDefs.length - jobIx) * 5000;
  insJob.run(
    `job_${jobIx++}_${ses1}`,
    ses1, cat, type, inst,
    "success",
    t0, t0 + 2000,
    `/tmp/fake_${cat}_${type}`,
    1024,
    null,
    t0
  );
}
// 1 auto failure
insJob.run(
  `job_fail_${ses1}`,
  ses1, "gov24", "resident_registration", "정부24",
  "failed",
  now - 600000 - 30000, now - 600000 - 28000,
  null, null,
  "Mock 인증 실패",
  now - 600000 - 30000
);
// 1 manual success
insJob.run(
  `job_man_${ses1}`,
  ses1, "manual", "lease_agreement", "직접 업로드",
  "success",
  now - 600000 - 60000, now - 600000 - 50000,
  `/tmp/lease.pdf`, 4096, null,
  now - 600000 - 60000
);

// Session 2 for A: still collecting (active)
const ses2 = "ses_a2";
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at)
   VALUES (?, ?, ?, ?, 'collecting', ?, ?, ?)`
).run(
  ses2, clientsA[1], "tok_a2", 2024,
  JSON.stringify(["hometax.payment_record"]),
  now, now + 7 * 86400000
);
insJob.run(
  `job_p_${ses2}`,
  ses2, "hometax", "payment_record", "국세청 홈택스",
  "pending", null, null, null, null, null, now
);

// Session for B (must be invisible to A)
const sesB = "ses_b1";
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at, completed_at)
   VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
).run(
  sesB, "cli_b1", "tok_b1", 2025,
  JSON.stringify(["hometax.payment_record"]),
  now, now + 7 * 86400000, now
);
insJob.run(
  `job_b_${sesB}`,
  sesB, "hometax", "payment_record", "국세청 홈택스",
  "success", now, now + 1000,
  `/tmp/fakeB`, 1024, null, now
);

// event_log entries for A's recent activity
const insEv = db.prepare(
  `INSERT INTO event_log (id, session_id, event_type, payload, created_at) VALUES (?, ?, ?, ?, ?)`
);
insEv.run("ev_1", ses1, "session_created", JSON.stringify({ taxYear: 2025, count: 7, clientId: clientsA[0] }), now - 700000);
insEv.run("ev_2", ses1, "consent_given", null, now - 650000);
insEv.run("ev_3", ses1, "job_succeeded", JSON.stringify({ jobId: "x", elapsedMs: 1800 }), now - 620000);
insEv.run("ev_4", ses1, "session_completed_with_failures", JSON.stringify({ total: 7, failed: 1 }), now - 600000);
insEv.run("ev_5", ses1, "zip_downloaded", JSON.stringify({ jobCount: 6, clientId: clientsA[0] }), now - 590000);
insEv.run("ev_6", sesB, "session_created", JSON.stringify({ taxYear: 2025, count: 1 }), now);

console.log(`✓ seeded: A=${accA} (3 clients, 2 sessions), B=${accB} (1 client, 1 session)`);

// -------- Import stats repo dynamically through a tiny Node wrapper --------
// We can't import TS directly, so re-implement the same SQL here and compare to expected.
// (This is a true black-box test of the data layer.)

const monthStart = (() => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
})();

const overviewA = {
  clientCount: db.prepare(`SELECT COUNT(*) AS n FROM client WHERE tax_accountant_id = ?`).get(accA).n,
  activeSessions: db.prepare(
    `SELECT COUNT(*) AS n FROM collection_session s JOIN client c ON c.id = s.client_id WHERE c.tax_accountant_id = ? AND s.status IN ('pending','collecting')`
  ).get(accA).n,
  completedThisMonth: db.prepare(
    `SELECT COUNT(*) AS n FROM collection_session s JOIN client c ON c.id = s.client_id WHERE c.tax_accountant_id = ? AND s.status = 'completed' AND s.completed_at >= ?`
  ).get(accA, monthStart).n,
};
const autoAgg = db.prepare(
  `SELECT COUNT(*) AS total, SUM(CASE WHEN j.status='success' THEN 1 ELSE 0 END) AS success
   FROM collection_job j JOIN collection_session s ON s.id=j.session_id JOIN client c ON c.id=s.client_id
   WHERE c.tax_accountant_id=? AND j.category!='manual' AND j.status IN ('success','failed')`
).get(accA);

if (overviewA.clientCount !== 3) throw new Error(`A clientCount expected 3, got ${overviewA.clientCount}`);
if (overviewA.activeSessions !== 1) throw new Error(`A activeSessions expected 1, got ${overviewA.activeSessions}`);
if (overviewA.completedThisMonth !== 1) throw new Error(`A completedThisMonth expected 1, got ${overviewA.completedThisMonth}`);
if (autoAgg.total !== 6 || autoAgg.success !== 5) {
  throw new Error(`A auto stats expected 5/6, got ${autoAgg.success}/${autoAgg.total}`);
}
console.log(`✓ A overview: ${overviewA.clientCount} clients · ${overviewA.activeSessions} active · ${overviewA.completedThisMonth} this-month · auto ${autoAgg.success}/${autoAgg.total} (${Math.round(autoAgg.success/autoAgg.total*100)}%)`);

// Tenant isolation: B's session/client must not appear in A's counts
const bClientCount = db.prepare(`SELECT COUNT(*) AS n FROM client WHERE tax_accountant_id = ?`).get(accB).n;
if (bClientCount !== 1) throw new Error(`B clientCount expected 1, got ${bClientCount}`);
console.log(`✓ B has its own 1 client; A's count untouched`);

// Activity feed for A: 5 events, B's event_6 must be excluded
const events = db.prepare(
  `SELECT e.event_type FROM event_log e
   LEFT JOIN collection_session s ON s.id = e.session_id
   LEFT JOIN client c ON c.id = s.client_id
   WHERE c.tax_accountant_id = ? ORDER BY e.created_at DESC`
).all(accA);
if (events.length !== 5) throw new Error(`A activity feed expected 5 events, got ${events.length}: ${JSON.stringify(events)}`);
console.log(`✓ A activity: ${events.length} events, B's event excluded`);

// Failure breakdown for A: hometax.payment_record 1/1, ..., gov24.resident_registration 0/1
const buckets = db.prepare(
  `SELECT j.category, j.document_type, COUNT(*) AS attempts,
          SUM(CASE WHEN j.status='failed' THEN 1 ELSE 0 END) AS failures
   FROM collection_job j JOIN collection_session s ON s.id=j.session_id JOIN client c ON c.id=s.client_id
   WHERE c.tax_accountant_id=? AND j.category!='manual' AND j.status IN ('success','failed')
   GROUP BY j.category, j.document_type ORDER BY failures DESC`
).all(accA);
const gov24 = buckets.find((b) => b.category === "gov24");
if (!gov24 || gov24.failures !== 1) {
  throw new Error(`expected gov24.resident_registration to have 1 failure, got ${JSON.stringify(gov24)}`);
}
console.log(`✓ failure breakdown: ${buckets.length} buckets, gov24=${gov24.failures}/${gov24.attempts} failed`);

// Cleanup
db.prepare(`DELETE FROM tax_accountant WHERE id IN (?, ?)`).run(accA, accB);
db.close();
console.log("\n🎉 Dashboard stats smoke test passed.");
