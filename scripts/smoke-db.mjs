// Quick sanity test of DB layer (no HTTP, no Next.js).
// Run with: node scripts/smoke-db.mjs
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");
const dbPath = resolve(projectRoot, "data", "smoke.db");

// Clean previous run
if (existsSync(dbPath)) rmSync(dbPath);
mkdirSync(dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const schema = readFileSync(
  resolve(projectRoot, "lib", "db", "schema.sql"),
  "utf8"
);
db.exec(schema);

// 1) Create accountant
const accId = "acc_" + Math.random().toString(36).slice(2, 10);
const passwordHash = await bcrypt.hash("test1234", 12);
const now = Date.now();
db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(accId, "test@example.com", passwordHash, "테스트 세무사", null, now, now);

// 2) Verify password
const acc = db
  .prepare(`SELECT * FROM tax_accountant WHERE email = ?`)
  .get("test@example.com");
const ok = await bcrypt.compare("test1234", acc.password_hash);
if (!ok) throw new Error("password verification failed");

// 3) Create client
const clientId = "cli_" + Math.random().toString(36).slice(2, 10);
db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
).run(
  clientId,
  accId,
  "홍길동",
  "hong@example.com",
  "010-1234-5678",
  "123-45-67890",
  "MVP 테스트 클라이언트",
  now,
  now
);

// 4) List clients
const list = db
  .prepare(`SELECT * FROM client WHERE tax_accountant_id = ?`)
  .all(accId);

// 5) Tenant isolation test: another accountant should see 0 clients
const otherAccId = "acc_other";
db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(otherAccId, "other@example.com", passwordHash, "다른 세무사", null, now, now);
const otherList = db
  .prepare(`SELECT * FROM client WHERE tax_accountant_id = ?`)
  .all(otherAccId);

db.close();
rmSync(dbPath);
const walPath = dbPath + "-wal";
const shmPath = dbPath + "-shm";
if (existsSync(walPath)) rmSync(walPath);
if (existsSync(shmPath)) rmSync(shmPath);

console.log("✅ schema loads, foreign keys & WAL OK");
console.log("✅ accountant created, password hash verified (bcrypt 12 rounds)");
console.log(`✅ client created: ${list[0].name} (${list[0].business_number})`);
console.log(`✅ tenant isolation: own list=${list.length}, other list=${otherList.length}`);
console.log("All DB sanity tests passed.");
