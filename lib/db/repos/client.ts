import { nanoid } from "nanoid";
import { getDb } from "@/lib/db/client";
import type { Client } from "@/lib/db/types";

export interface CreateClientInput {
  taxAccountantId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  businessNumber?: string | null;
  notes?: string | null;
}

export function createClient(input: CreateClientInput): Client {
  const db = getDb();
  const id = nanoid();
  const now = Date.now();

  db.prepare(
    `INSERT INTO client
     (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.taxAccountantId,
    input.name.trim(),
    input.email?.trim() ?? null,
    input.phone?.trim() ?? null,
    input.businessNumber?.trim() ?? null,
    input.notes?.trim() ?? null,
    now,
    now
  );

  return getClientById(id, input.taxAccountantId)!;
}

export function listClients(taxAccountantId: string): Client[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM client WHERE tax_accountant_id = ? ORDER BY created_at DESC`
    )
    .all(taxAccountantId) as Client[];
}

export function getClientById(
  id: string,
  taxAccountantId: string
): Client | undefined {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM client WHERE id = ? AND tax_accountant_id = ?`
    )
    .get(id, taxAccountantId) as Client | undefined;
}

export function deleteClient(id: string, taxAccountantId: string): boolean {
  const db = getDb();
  const res = db
    .prepare(`DELETE FROM client WHERE id = ? AND tax_accountant_id = ?`)
    .run(id, taxAccountantId);
  return res.changes > 0;
}
