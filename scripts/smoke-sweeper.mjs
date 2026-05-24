// Verifies the cleanup sweeper end-to-end.
// 1) Seed 3 sessions: (a) expired pending, (b) old completed, (c) recent completed
// 2) Place dummy files in each session's directory + 1 orphan dir
// 3) Run sweeper SQL directly (mirrors lib/cleanup/sweeper.ts behavior)
// 4) Assert: a is now expired, b's files purged, c untouched, orphan removed

import { createRequire } from "node:module";
import {
  readFileSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  rmSync,
} from "node:fs";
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

// Apply column migrations (mirrors lib/db/client.ts)
const ADD_COLUMNS = [
  { table: "collection_session", column: "addr_sido", type: "TEXT" },
  { table: "collection_session", column: "addr_sigungu", type: "TEXT" },
  { table: "collection_job", column: "two_way_info", type: "TEXT" },
];
for (const m of ADD_COLUMNS) {
  const cols = db.prepare(`PRAGMA table_info(${m.table})`).all();
  if (cols.length === 0) continue;
  if (cols.some((c) => c.name === m.column)) continue;
  db.exec(`ALTER TABLE ${m.table} ADD COLUMN ${m.column} ${m.type}`);
}

const TEST_EMAIL = "sweep-smoke@example.com";
db.prepare(`DELETE FROM tax_accountant WHERE email = ?`).run(TEST_EMAIL);

const now = Date.now();
const accId = "acc_sw_" + Math.random().toString(36).slice(2, 8);
const cliId = "cli_sw_" + Math.random().toString(36).slice(2, 8);
const hash = await bcrypt.hash("smoke", 12);

db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(accId, TEST_EMAIL, hash, "Sweep 세무사", null, now, now);

db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
).run(cliId, accId, "Sweep Client", null, null, null, null, now, now);

const ONE_HOUR = 60 * 60 * 1000;

// Session A: pending, expires_at 1초 전 → 만료되어야 함
const sesA = "ses_sw_a_" + Math.random().toString(36).slice(2, 6);
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at)
   VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`
).run(sesA, cliId, "tok_a_" + Math.random(), 2025, "[]", now - 86400000, now - 1000);

// Session B: completed 2시간 전 → 파일 삭제되어야 함
const sesB = "ses_sw_b_" + Math.random().toString(36).slice(2, 6);
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at, completed_at)
   VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
).run(sesB, cliId, "tok_b_" + Math.random(), 2025, "[]", now - 10800000, now + 86400000, now - 2 * ONE_HOUR);

// Session C: completed 10분 전 → 파일 보존되어야 함 (정책상 1시간 후 삭제)
const sesC = "ses_sw_c_" + Math.random().toString(36).slice(2, 6);
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at, completed_at)
   VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?)`
).run(sesC, cliId, "tok_c_" + Math.random(), 2025, "[]", now - 600000, now + 86400000, now - 600000);

// 각 세션마다 dummy file
const filesRoot = resolve(projectRoot, "data", "files");
mkdirSync(filesRoot, { recursive: true });
for (const sid of [sesA, sesB, sesC]) {
  const dir = resolve(filesRoot, sid);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "dummy.txt"), `seeded for ${sid}`);
}

// Orphan dir: DB에 없는 세션 디렉토리
const orphan = "ses_orphan_" + Math.random().toString(36).slice(2, 6);
const orphanDir = resolve(filesRoot, orphan);
mkdirSync(orphanDir, { recursive: true });
writeFileSync(resolve(orphanDir, "leftover.txt"), "from a crashed run");

console.log(`✓ seeded: A=${sesA} (expired pending), B=${sesB} (old completed), C=${sesC} (recent completed), orphan=${orphan}`);

// --- Run sweeper logic (mirrors lib/cleanup/sweeper.ts) ---
function markExpired(now) {
  const rows = db
    .prepare(
      `SELECT id FROM collection_session
       WHERE status IN ('pending', 'collecting') AND expires_at < ?`
    )
    .all(now);
  for (const r of rows) {
    db.prepare(`UPDATE collection_session SET status='expired' WHERE id=?`).run(r.id);
  }
  return rows.length;
}

function findStale(now) {
  return db
    .prepare(
      `SELECT id FROM collection_session
       WHERE (status='completed' AND completed_at IS NOT NULL AND completed_at < ?)
          OR status='expired'`
    )
    .all(now - ONE_HOUR)
    .map((r) => r.id);
}

function purge(sid) {
  const dir = resolve(filesRoot, sid);
  if (!existsSync(dir)) return false;
  rmSync(dir, { recursive: true, force: true });
  db.prepare(`UPDATE collection_job SET file_path=NULL, file_size=NULL WHERE session_id=? AND file_path IS NOT NULL`).run(sid);
  return true;
}

function purgeOrphans() {
  const { readdirSync, statSync } = require("node:fs");
  const dirs = readdirSync(filesRoot).filter((n) => {
    try {
      return statSync(resolve(filesRoot, n)).isDirectory();
    } catch {
      return false;
    }
  });
  let n = 0;
  for (const d of dirs) {
    const row = db.prepare(`SELECT id FROM collection_session WHERE id=?`).get(d);
    if (row) continue;
    rmSync(resolve(filesRoot, d), { recursive: true, force: true });
    n++;
  }
  return n;
}

const expiredN = markExpired(now);
const targets = findStale(now);
let purgedN = 0;
for (const sid of targets) if (purge(sid)) purgedN++;
const orphanN = purgeOrphans();

console.log(`✓ sweep ran: expired=${expiredN}, files purged=${purgedN}, orphan dirs=${orphanN}`);

// --- Assertions ---
const aStatus = db.prepare(`SELECT status FROM collection_session WHERE id=?`).get(sesA).status;
if (aStatus !== "expired") throw new Error(`A: expected 'expired', got '${aStatus}'`);
console.log("✓ A: pending+expires_at past → marked expired");

const aDirGone = !existsSync(resolve(filesRoot, sesA));
if (!aDirGone) throw new Error(`A: dir should be gone (was just expired this run)`);
console.log("✓ A: files purged");

const bDirGone = !existsSync(resolve(filesRoot, sesB));
if (!bDirGone) throw new Error(`B: dir should be gone (completed 2h ago)`);
console.log("✓ B: completed >1h ago → files purged");

const cDirThere = existsSync(resolve(filesRoot, sesC));
if (!cDirThere) throw new Error(`C: dir should be preserved (completed only 10min ago)`);
console.log("✓ C: completed 10min ago → files preserved");

const orphanGone = !existsSync(orphanDir);
if (!orphanGone) throw new Error(`orphan: dir should be gone`);
console.log("✓ orphan dir purged");

// Cleanup
db.prepare(`DELETE FROM tax_accountant WHERE id=?`).run(accId);
rmSync(resolve(filesRoot, sesC), { recursive: true, force: true });
db.close();

console.log("\n🎉 Sweeper smoke test passed.");
