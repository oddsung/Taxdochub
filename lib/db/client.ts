import Database from "better-sqlite3";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

let db: Database.Database | null = null;

function getDbPath(): string {
  const raw = process.env.DATABASE_PATH ?? "./data/taxdochub.db";
  return resolve(process.cwd(), raw);
}

interface AddColumnSpec {
  table: string;
  column: string;
  type: string;
}

/**
 * Best-effort column-level migrations for SQLite (which doesn't have
 * IF NOT EXISTS on ADD COLUMN). Idempotent: silently skips columns that
 * already exist. List of additions grows over time.
 */
const ADD_COLUMNS: AddColumnSpec[] = [
  { table: "collection_session", column: "addr_sido", type: "TEXT" },
  { table: "collection_session", column: "addr_sigungu", type: "TEXT" },
  { table: "collection_job", column: "two_way_info", type: "TEXT" },
];

function applyColumnMigrations(d: Database.Database) {
  for (const m of ADD_COLUMNS) {
    const cols = d.prepare(`PRAGMA table_info(${m.table})`).all() as Array<{
      name: string;
    }>;
    if (cols.length === 0) continue; // table doesn't exist yet (will be created by schema.sql)
    if (cols.some((c) => c.name === m.column)) continue;
    d.exec(`ALTER TABLE ${m.table} ADD COLUMN ${m.column} ${m.type}`);
  }
}

export function getDb(): Database.Database {
  if (db) return db;

  const dbPath = getDbPath();
  const dir = dirname(dbPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  // Resolve schema.sql relative to *this* file, not cwd — survives Docker
  // standalone builds where the runtime cwd differs from the source root.
  const schemaPath = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "schema.sql"
  );
  const schema = readFileSync(schemaPath, "utf8");
  db.exec(schema);

  applyColumnMigrations(db);

  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
