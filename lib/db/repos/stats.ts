import { getDb } from "@/lib/db/client";
import { DOCUMENT_CATALOG } from "@/lib/documents/catalog";

export interface DashboardOverview {
  clientCount: number;
  activeSessions: number;
  completedThisMonth: number;
  autoSuccessRate: number | null; // 0–1, null when no auto jobs yet
  autoAvgElapsedMs: number | null;
}

export type OnboardingStep =
  | "add_client" // 클라이언트 0
  | "send_request" // 클라이언트 ≥1, 세션 0
  | "wait_for_client" // 세션 ≥1, 다운로드 0
  | "download_zip" // 완료 세션 ≥1, 다운로드 0
  | "done"; // 다운로드 ≥1

export function getOnboardingStep(accountantId: string): OnboardingStep {
  const db = getDb();
  const c = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM client WHERE tax_accountant_id = ?`)
      .get(accountantId) as { n: number }
  ).n;
  if (c === 0) return "add_client";

  const s = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM collection_session s
         JOIN client c ON c.id = s.client_id
         WHERE c.tax_accountant_id = ?`
      )
      .get(accountantId) as { n: number }
  ).n;
  if (s === 0) return "send_request";

  const completed = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM collection_session s
         JOIN client c ON c.id = s.client_id
         WHERE c.tax_accountant_id = ? AND s.status = 'completed'`
      )
      .get(accountantId) as { n: number }
  ).n;
  if (completed === 0) return "wait_for_client";

  const downloaded = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM event_log e
         JOIN collection_session s ON s.id = e.session_id
         JOIN client c ON c.id = s.client_id
         WHERE c.tax_accountant_id = ? AND e.event_type = 'zip_downloaded'`
      )
      .get(accountantId) as { n: number }
  ).n;
  if (downloaded === 0) return "download_zip";

  return "done";
}

export interface RecentActivity {
  eventType: string;
  sessionId: string | null;
  clientName: string | null;
  createdAt: number;
  payload: Record<string, unknown> | null;
}

export interface DocFailureBucket {
  category: string;
  documentType: string;
  label: string;
  attempts: number;
  failures: number;
  failRate: number;
}

function monthStart(now = new Date()): number {
  return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
}

/**
 * Aggregates the dashboard headline numbers for a single tax accountant.
 * Scoped via JOIN on client.tax_accountant_id so multi-tenant isolation holds.
 */
export function getDashboardOverview(accountantId: string): DashboardOverview {
  const db = getDb();

  const clientCount = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM client WHERE tax_accountant_id = ?`)
      .get(accountantId) as { n: number }
  ).n;

  const activeSessions = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM collection_session s
         JOIN client c ON c.id = s.client_id
         WHERE c.tax_accountant_id = ?
           AND s.status IN ('pending', 'collecting')`
      )
      .get(accountantId) as { n: number }
  ).n;

  const completedThisMonth = (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM collection_session s
         JOIN client c ON c.id = s.client_id
         WHERE c.tax_accountant_id = ?
           AND s.status = 'completed'
           AND s.completed_at >= ?`
      )
      .get(accountantId, monthStart()) as { n: number }
  ).n;

  // Auto job success rate & avg elapsed (only finished auto jobs, manual excluded)
  const autoRow = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN j.status = 'success' THEN 1 ELSE 0 END) AS success,
         AVG(CASE WHEN j.status = 'success' AND j.started_at IS NOT NULL AND j.finished_at IS NOT NULL
                  THEN (j.finished_at - j.started_at) END) AS avg_ms
       FROM collection_job j
       JOIN collection_session s ON s.id = j.session_id
       JOIN client c ON c.id = s.client_id
       WHERE c.tax_accountant_id = ?
         AND j.category != 'manual'
         AND j.status IN ('success', 'failed')`
    )
    .get(accountantId) as { total: number; success: number; avg_ms: number | null };

  const autoSuccessRate = autoRow.total > 0 ? autoRow.success / autoRow.total : null;
  const autoAvgElapsedMs = autoRow.avg_ms;

  return {
    clientCount,
    activeSessions,
    completedThisMonth,
    autoSuccessRate,
    autoAvgElapsedMs,
  };
}

/**
 * Last N events for this accountant's sessions (joined with client name for display).
 */
export function getRecentActivity(
  accountantId: string,
  limit = 10
): RecentActivity[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT e.event_type AS eventType,
              e.session_id  AS sessionId,
              e.created_at  AS createdAt,
              e.payload     AS payload,
              c.name        AS clientName
       FROM event_log e
       LEFT JOIN collection_session s ON s.id = e.session_id
       LEFT JOIN client c              ON c.id = s.client_id
       WHERE c.tax_accountant_id = ?
       ORDER BY e.created_at DESC
       LIMIT ?`
    )
    .all(accountantId, limit) as Array<{
    eventType: string;
    sessionId: string | null;
    createdAt: number;
    payload: string | null;
    clientName: string | null;
  }>;

  return rows.map((r) => ({
    eventType: r.eventType,
    sessionId: r.sessionId,
    createdAt: r.createdAt,
    clientName: r.clientName,
    payload: r.payload ? safeParse(r.payload) : null,
  }));
}

function safeParse(raw: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(raw);
    return typeof v === "object" && v ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Per-document failure breakdown so the accountant can see which P0 categories
 * are most fragile. Manual jobs are excluded (they don't "fail" in the same sense).
 */
export function getDocumentFailureBreakdown(
  accountantId: string
): DocFailureBucket[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT j.category AS category,
              j.document_type AS documentType,
              COUNT(*) AS attempts,
              SUM(CASE WHEN j.status = 'failed' THEN 1 ELSE 0 END) AS failures
       FROM collection_job j
       JOIN collection_session s ON s.id = j.session_id
       JOIN client c ON c.id = s.client_id
       WHERE c.tax_accountant_id = ?
         AND j.category != 'manual'
         AND j.status IN ('success', 'failed')
       GROUP BY j.category, j.document_type
       ORDER BY failures DESC, attempts DESC`
    )
    .all(accountantId) as Array<{
    category: string;
    documentType: string;
    attempts: number;
    failures: number;
  }>;

  return rows.map((r) => {
    const def = DOCUMENT_CATALOG.find(
      (d) => d.category === r.category && d.documentType === r.documentType
    );
    return {
      category: r.category,
      documentType: r.documentType,
      label: def?.label ?? `${r.category}.${r.documentType}`,
      attempts: r.attempts,
      failures: r.failures,
      failRate: r.attempts > 0 ? r.failures / r.attempts : 0,
    };
  });
}
