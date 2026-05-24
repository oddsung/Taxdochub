import { nanoid } from "nanoid";
import { getDb } from "@/lib/db/client";
import type {
  CollectionSession,
  CollectionJob,
  CollectionStatus,
  JobStatus,
} from "@/lib/db/types";
import { DOCUMENT_CATALOG, documentKey } from "@/lib/documents/catalog";

const TOKEN_LENGTH = 32;
const DEFAULT_EXPIRY_DAYS = 7;

export interface CreateSessionInput {
  clientId: string;
  taxYear: number;
  /** keys like "hometax.payment_record" */
  requestedDocumentKeys: string[];
  expiryDays?: number;
}

export function createSession(input: CreateSessionInput): CollectionSession {
  const db = getDb();
  const id = nanoid();
  const accessToken = nanoid(TOKEN_LENGTH);
  const now = Date.now();
  const expiresAt = now + (input.expiryDays ?? DEFAULT_EXPIRY_DAYS) * 86400000;

  db.prepare(
    `INSERT INTO collection_session
     (id, client_id, access_token, tax_year, status, requested_categories, created_at, expires_at)
     VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`
  ).run(
    id,
    input.clientId,
    accessToken,
    input.taxYear,
    JSON.stringify(input.requestedDocumentKeys),
    now,
    expiresAt
  );

  return getSessionById(id)!;
}

export function getSessionById(id: string): CollectionSession | undefined {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM collection_session WHERE id = ?`)
    .get(id) as CollectionSession | undefined;
}

export function getSessionByToken(token: string): CollectionSession | undefined {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM collection_session WHERE access_token = ?`)
    .get(token) as CollectionSession | undefined;
}

export function listSessionsForClient(clientId: string): CollectionSession[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM collection_session WHERE client_id = ? ORDER BY created_at DESC`
    )
    .all(clientId) as CollectionSession[];
}

export function updateSessionStatus(
  id: string,
  status: CollectionStatus,
  patch: Partial<
    Pick<
      CollectionSession,
      "consent_given_at" | "completed_at" | "addr_sido" | "addr_sigungu"
    >
  > = {}
): void {
  const db = getDb();
  const fields: string[] = ["status = ?"];
  const values: unknown[] = [status];
  if (patch.consent_given_at !== undefined) {
    fields.push("consent_given_at = ?");
    values.push(patch.consent_given_at);
  }
  if (patch.completed_at !== undefined) {
    fields.push("completed_at = ?");
    values.push(patch.completed_at);
  }
  if (patch.addr_sido !== undefined) {
    fields.push("addr_sido = ?");
    values.push(patch.addr_sido);
  }
  if (patch.addr_sigungu !== undefined) {
    fields.push("addr_sigungu = ?");
    values.push(patch.addr_sigungu);
  }
  values.push(id);
  db.prepare(
    `UPDATE collection_session SET ${fields.join(", ")} WHERE id = ?`
  ).run(...values);
}

export function isExpired(session: CollectionSession, now = Date.now()): boolean {
  return session.expires_at < now;
}

export function parseRequestedKeys(session: CollectionSession): string[] {
  try {
    const arr = JSON.parse(session.requested_categories);
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}

// ----- Collection Jobs (서류 1건 = 1 job) -----

export function createJobsForSession(sessionId: string): CollectionJob[] {
  const db = getDb();
  const session = getSessionById(sessionId);
  if (!session) throw new Error("session not found");
  const keys = parseRequestedKeys(session);

  const insert = db.prepare(
    `INSERT INTO collection_job
     (id, session_id, category, document_type, institution, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?)`
  );

  const now = Date.now();
  const created: CollectionJob[] = [];
  const tx = db.transaction(() => {
    for (const key of keys) {
      const def = DOCUMENT_CATALOG.find((d) => documentKey(d) === key);
      if (!def) continue;
      const id = nanoid();
      insert.run(id, sessionId, def.category, def.documentType, def.institution, now);
      created.push(getJobById(id)!);
    }
  });
  tx();

  return created;
}

export function listJobsForSession(sessionId: string): CollectionJob[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT * FROM collection_job WHERE session_id = ? ORDER BY created_at ASC`
    )
    .all(sessionId) as CollectionJob[];
}

export function getJobById(id: string): CollectionJob | undefined {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM collection_job WHERE id = ?`)
    .get(id) as CollectionJob | undefined;
}

export function updateJob(
  id: string,
  patch: {
    status?: JobStatus;
    filePath?: string | null;
    fileSize?: number | null;
    errorMessage?: string | null;
    startedAt?: number | null;
    finishedAt?: number | null;
    codefMeta?: string | null;
    twoWayInfo?: string | null;
  }
): void {
  const db = getDb();
  const fields: string[] = [];
  const values: unknown[] = [];
  if (patch.status !== undefined) {
    fields.push("status = ?");
    values.push(patch.status);
  }
  if (patch.filePath !== undefined) {
    fields.push("file_path = ?");
    values.push(patch.filePath);
  }
  if (patch.fileSize !== undefined) {
    fields.push("file_size = ?");
    values.push(patch.fileSize);
  }
  if (patch.errorMessage !== undefined) {
    fields.push("error_message = ?");
    values.push(patch.errorMessage);
  }
  if (patch.startedAt !== undefined) {
    fields.push("started_at = ?");
    values.push(patch.startedAt);
  }
  if (patch.finishedAt !== undefined) {
    fields.push("finished_at = ?");
    values.push(patch.finishedAt);
  }
  if (patch.codefMeta !== undefined) {
    fields.push("codef_meta = ?");
    values.push(patch.codefMeta);
  }
  if (patch.twoWayInfo !== undefined) {
    fields.push("two_way_info = ?");
    values.push(patch.twoWayInfo);
  }
  if (fields.length === 0) return;
  values.push(id);
  db.prepare(
    `UPDATE collection_job SET ${fields.join(", ")} WHERE id = ?`
  ).run(...values);
}

/**
 * Resets a failed job back to 'pending' so it can be re-attempted, and reopens
 * the session if it was already marked completed.
 *
 * Throws if the job is not in the failed state — retrying succeeded or in-flight
 * jobs would clobber existing data.
 */
export function resetJobForRetry(jobId: string): void {
  const db = getDb();
  const job = getJobById(jobId);
  if (!job) throw new Error("job not found");
  if (job.status !== "failed") {
    throw new Error(`job is not in failed state (${job.status})`);
  }

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE collection_job
         SET status = 'pending',
             error_message = NULL,
             started_at = NULL,
             finished_at = NULL,
             file_path = NULL,
             file_size = NULL,
             codef_meta = NULL
         WHERE id = ?`
    ).run(jobId);

    // Reopen the parent session so runner picks it up and tryCompleteSession
    // closes it again when this job lands.
    db.prepare(
      `UPDATE collection_session
         SET status = 'collecting',
             completed_at = NULL
         WHERE id = ?
           AND status = 'completed'`
    ).run(job.session_id);
  });
  tx();
}

// ----- KPI Event Log -----

export function logEvent(eventType: string, sessionId: string | null, payload?: unknown): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO event_log (id, session_id, event_type, payload, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(
    nanoid(),
    sessionId,
    eventType,
    payload ? JSON.stringify(payload) : null,
    Date.now()
  );
}
