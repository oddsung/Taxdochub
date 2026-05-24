/**
 * Pre-beta data cleanup.
 *
 * Wipes verification leftovers (test accountants/clients/sessions/files)
 * so the system starts from a clean state.
 *
 * Usage:
 *   node scripts/wipe-data.mjs                              # dry-run
 *   node scripts/wipe-data.mjs --yes                        # wipe everything
 *   node scripts/wipe-data.mjs --yes --keep-email me@x      # keep account + its data
 *   node scripts/wipe-data.mjs --yes --keep-email-only me@x # keep account only (wipe its data too)
 *
 * What it does:
 *   - DELETE all rows in tax_accountant (CASCADE deletes client/session/job)
 *   - DELETE all rows in event_log (may contain address/PII fragments)
 *   - Empty data/files/ directory entirely
 *
 * Modes:
 *   --keep-email <email>      : preserves that account AND its clients/sessions/files
 *   --keep-email-only <email> : preserves that account ONLY; wipes its clients/sessions/files
 *                               (recommended for the project owner — keeps login but
 *                               removes all verification leftovers including own real data)
 *
 * What it does NOT touch:
 *   - .env.local (CODEF credentials preserved)
 *   - SQLite schema, code, node_modules
 *
 * Production safety: in NODE_ENV=production, requires --i-know-this-is-production
 * in addition to --yes.
 */

import { createRequire } from "node:module";
import { existsSync, rmSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");
const dbPath = resolve(projectRoot, "data", "taxdochub.db");
const filesRoot = resolve(projectRoot, "data", "files");

// --- arg parse ---
const args = process.argv.slice(2);
const yes = args.includes("--yes");
const prodOk = args.includes("--i-know-this-is-production");
const keepEmailIdx = args.indexOf("--keep-email");
const keepEmail =
  keepEmailIdx >= 0 && args[keepEmailIdx + 1]
    ? args[keepEmailIdx + 1].toLowerCase().trim()
    : null;
const keepEmailOnlyIdx = args.indexOf("--keep-email-only");
const keepEmailOnly =
  keepEmailOnlyIdx >= 0 && args[keepEmailOnlyIdx + 1]
    ? args[keepEmailOnlyIdx + 1].toLowerCase().trim()
    : null;

if (keepEmail && keepEmailOnly) {
  console.error("❌ --keep-email and --keep-email-only are mutually exclusive.");
  process.exit(1);
}
const preservedEmail = keepEmail ?? keepEmailOnly;
const wipeKeptAccountData = !!keepEmailOnly;

if (process.env.NODE_ENV === "production" && yes && !prodOk) {
  console.error(
    "❌ NODE_ENV=production. Refusing to wipe without --i-know-this-is-production."
  );
  process.exit(1);
}

if (!existsSync(dbPath)) {
  console.log("ℹ no database at", dbPath, "— nothing to wipe.");
  process.exit(0);
}

const db = new Database(dbPath);
db.pragma("foreign_keys = ON");

// --- inventory ---
const accountantRows = db
  .prepare(`SELECT id, email, name, firm_name, created_at FROM tax_accountant`)
  .all();
const clientCount = db.prepare(`SELECT COUNT(*) AS n FROM client`).get().n;
const sessionCount = db
  .prepare(`SELECT COUNT(*) AS n FROM collection_session`)
  .get().n;
const jobCount = db.prepare(`SELECT COUNT(*) AS n FROM collection_job`).get().n;
const eventCount = db.prepare(`SELECT COUNT(*) AS n FROM event_log`).get().n;

let fileDirs = [];
let totalFileBytes = 0;
if (existsSync(filesRoot)) {
  fileDirs = readdirSync(filesRoot).filter((n) => {
    try {
      return statSync(resolve(filesRoot, n)).isDirectory();
    } catch {
      return false;
    }
  });
  for (const d of fileDirs) {
    const dirPath = resolve(filesRoot, d);
    for (const f of readdirSync(dirPath)) {
      try {
        totalFileBytes += statSync(resolve(dirPath, f)).size;
      } catch {
        /* ignore */
      }
    }
  }
}

console.log("=== inventory ===");
console.log(`accountants:  ${accountantRows.length}`);
for (const a of accountantRows) {
  let tag = "";
  if (preservedEmail && a.email.toLowerCase() === preservedEmail) {
    tag = wipeKeptAccountData ? " [KEEP ACCOUNT, WIPE DATA]" : " [KEEP]";
  }
  console.log(
    `  - ${a.email} (${a.name}${a.firm_name ? ` · ${a.firm_name}` : ""})${tag}`
  );
}
console.log(`clients:      ${clientCount}`);
console.log(`sessions:     ${sessionCount}`);
console.log(`jobs:         ${jobCount}`);
console.log(`event_log:    ${eventCount}`);
console.log(
  `file dirs:    ${fileDirs.length} (${(totalFileBytes / 1024).toFixed(1)} KB total)`
);

if (!yes) {
  console.log("\n(dry-run) add --yes to actually wipe. add --keep-email <email> to preserve an account.");
  db.close();
  process.exit(0);
}

console.log("\n=== wiping ===");

// --- wipe DB rows ---
const tx = db.transaction(() => {
  if (preservedEmail) {
    const kept = db
      .prepare(`SELECT id FROM tax_accountant WHERE LOWER(email) = ?`)
      .get(preservedEmail);
    if (!kept) {
      console.warn(
        `⚠ ${wipeKeptAccountData ? "--keep-email-only" : "--keep-email"} ${preservedEmail} not found in DB; nothing kept.`
      );
      db.exec(`DELETE FROM tax_accountant`);
      db.exec(`DELETE FROM event_log`);
    } else {
      const accRes = db
        .prepare(`DELETE FROM tax_accountant WHERE id != ?`)
        .run(kept.id);
      console.log(`✓ deleted ${accRes.changes} other accountants (kept ${preservedEmail})`);

      if (wipeKeptAccountData) {
        // Option C: also wipe the kept account's clients/sessions/jobs/files
        const cliRes = db
          .prepare(`DELETE FROM client WHERE tax_accountant_id = ?`)
          .run(kept.id);
        console.log(
          `✓ deleted ${cliRes.changes} clients of kept account (cascade: sessions/jobs)`
        );
        const evRes = db.prepare(`DELETE FROM event_log`).run();
        console.log(`✓ deleted ${evRes.changes} event_log rows`);
      } else {
        // Option B: kept account's data is preserved; only orphan events cleaned
        const evRes = db
          .prepare(
            `DELETE FROM event_log
             WHERE session_id IS NOT NULL
               AND session_id NOT IN (SELECT id FROM collection_session)`
          )
          .run();
        console.log(`✓ deleted ${evRes.changes} orphan event_log rows`);
      }
    }
  } else {
    const res = db.prepare(`DELETE FROM tax_accountant`).run();
    console.log(`✓ deleted ${res.changes} accountants (cascade: client/session/job)`);
    const evRes = db.prepare(`DELETE FROM event_log`).run();
    console.log(`✓ deleted ${evRes.changes} event_log rows`);
  }
});
tx();

// --- wipe files ---
// Option C wipes ALL file dirs (kept account's data is also gone after DB wipe).
// Option B preserves the kept account's session dirs.
let purgedDirs = 0;
if (existsSync(filesRoot)) {
  for (const d of readdirSync(filesRoot)) {
    const dirPath = resolve(filesRoot, d);
    try {
      if (!statSync(dirPath).isDirectory()) continue;
    } catch {
      continue;
    }
    if (keepEmail && !wipeKeptAccountData) {
      // Option B: preserve sessions tied to the kept account
      const row = db
        .prepare(
          `SELECT s.id FROM collection_session s
           JOIN client c ON c.id = s.client_id
           JOIN tax_accountant a ON a.id = c.tax_accountant_id
           WHERE s.id = ? AND LOWER(a.email) = ?`
        )
        .get(d, keepEmail);
      if (row) continue;
    }
    rmSync(dirPath, { recursive: true, force: true });
    purgedDirs++;
  }
}
console.log(`✓ purged ${purgedDirs} file directories`);

// Ensure data/files/ still exists for next run
if (!existsSync(filesRoot)) mkdirSync(filesRoot, { recursive: true });

db.close();
console.log("\n🎉 done.");
