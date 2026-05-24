import { nanoid } from "nanoid";
import { getDb } from "@/lib/db/client";
import type { TaxAccountant } from "@/lib/db/types";

export interface CreateAccountantInput {
  email: string;
  passwordHash: string;
  name: string;
  firmName?: string | null;
}

export function createAccountant(input: CreateAccountantInput): TaxAccountant {
  const db = getDb();
  const id = nanoid();
  const now = Date.now();

  db.prepare(
    `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.email.toLowerCase().trim(),
    input.passwordHash,
    input.name.trim(),
    input.firmName?.trim() ?? null,
    now,
    now
  );

  return getAccountantById(id)!;
}

export function getAccountantByEmail(email: string): TaxAccountant | undefined {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM tax_accountant WHERE email = ?`)
    .get(email.toLowerCase().trim()) as TaxAccountant | undefined;
}

export function getAccountantById(id: string): TaxAccountant | undefined {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM tax_accountant WHERE id = ?`)
    .get(id) as TaxAccountant | undefined;
}
