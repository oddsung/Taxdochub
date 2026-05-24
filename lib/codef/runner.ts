import {
  getSessionById,
  listJobsForSession,
  getJobById,
  updateJob,
  updateSessionStatus,
  logEvent,
} from "@/lib/db/repos/collection-session";
import { getDb } from "@/lib/db/client";
import { getCodefProvider } from "@/lib/codef/provider";
import { notifySessionCompleted } from "@/lib/email/notifier";
import type { Category, CollectionJob } from "@/lib/db/types";

/**
 * Auto jobs run via CODEF (mock) automatically.
 * Manual jobs wait for the client to upload a file via /api/collect/[token]/upload.
 */
function isAutoJob(job: CollectionJob): boolean {
  return job.category !== "manual";
}

/**
 * Runs all pending AUTO jobs in the given session. Manual jobs are left as 'pending'
 * until the client uploads files.
 * Designed to be invoked as fire-and-forget after consent: caller does NOT await.
 */
export async function runSessionJobs(sessionId: string): Promise<void> {
  const session = getSessionById(sessionId);
  if (!session) return;

  const db = getDb();
  const client = db
    .prepare(`SELECT name FROM client WHERE id = ?`)
    .get(session.client_id) as { name: string } | undefined;
  const clientName = client?.name ?? "(unknown)";

  const jobs = listJobsForSession(sessionId).filter(
    (j) => j.status === "pending" && isAutoJob(j)
  );

  const provider = await getCodefProvider();

  for (const job of jobs) {
    const startedAt = Date.now();
    updateJob(job.id, { status: "running", startedAt });
    logEvent("job_started", sessionId, {
      jobId: job.id,
      category: job.category,
      provider: provider.name,
    });

    try {
      const result = await provider.collect({
        sessionId,
        taxYear: session.tax_year,
        clientName,
        category: job.category as Category,
        documentType: job.document_type,
      });

      if (result.kind === "awaiting_2way") {
        updateJob(job.id, {
          status: "awaiting_2way",
          twoWayInfo: JSON.stringify(result.twoWayInfo),
          codefMeta: result.meta ? JSON.stringify(result.meta) : null,
        });
        logEvent("job_awaiting_2way", sessionId, {
          jobId: job.id,
          method: (result.twoWayInfo as Record<string, unknown>).method,
        });
        continue;
      }

      updateJob(job.id, {
        status: "success",
        filePath: result.filePath,
        fileSize: result.fileSize,
        finishedAt: Date.now(),
        codefMeta: JSON.stringify(result.meta),
      });
      logEvent("job_succeeded", sessionId, {
        jobId: job.id,
        elapsedMs: Date.now() - startedAt,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      updateJob(job.id, {
        status: "failed",
        errorMessage: message,
        finishedAt: Date.now(),
      });
      logEvent("job_failed", sessionId, { jobId: job.id, error: message });
    }
  }

  tryCompleteSession(sessionId);
}

/**
 * Continues a single job after the client confirmed the 2-step auth on their phone.
 * Fire-and-forget — caller should not await.
 */
export async function confirmTwoWayForJob(jobId: string): Promise<void> {
  const job = getJobById(jobId);
  if (!job) return;
  if (job.status !== "awaiting_2way") return;
  if (!job.two_way_info) return;

  const session = getSessionById(job.session_id);
  if (!session) return;

  const db = getDb();
  const client = db
    .prepare(`SELECT name FROM client WHERE id = ?`)
    .get(session.client_id) as { name: string } | undefined;

  const provider = await getCodefProvider();
  if (!provider.confirmTwoWay) {
    updateJob(jobId, {
      status: "failed",
      errorMessage: "현재 provider는 2-step 인증을 지원하지 않습니다.",
      finishedAt: Date.now(),
    });
    tryCompleteSession(session.id);
    return;
  }

  let twoWayInfo: Record<string, unknown>;
  try {
    twoWayInfo = JSON.parse(job.two_way_info);
  } catch {
    updateJob(jobId, {
      status: "failed",
      errorMessage: "two_way_info JSON 파싱 실패",
      finishedAt: Date.now(),
    });
    tryCompleteSession(session.id);
    return;
  }

  updateJob(jobId, { status: "running" });
  logEvent("job_2way_confirmed", session.id, { jobId });

  try {
    const result = await provider.confirmTwoWay(
      {
        sessionId: session.id,
        taxYear: session.tax_year,
        clientName: client?.name ?? "(unknown)",
        category: job.category as Category,
        documentType: job.document_type,
      },
      twoWayInfo
    );

    if (result.kind === "awaiting_2way") {
      updateJob(jobId, {
        status: "awaiting_2way",
        twoWayInfo: JSON.stringify(result.twoWayInfo),
      });
    } else {
      updateJob(jobId, {
        status: "success",
        filePath: result.filePath,
        fileSize: result.fileSize,
        finishedAt: Date.now(),
        codefMeta: JSON.stringify(result.meta),
        twoWayInfo: null,
      });
      logEvent("job_succeeded", session.id, { jobId, source: "2way" });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    updateJob(jobId, {
      status: "failed",
      errorMessage: message,
      finishedAt: Date.now(),
    });
    logEvent("job_failed", session.id, { jobId, error: message, source: "2way" });
  }

  tryCompleteSession(session.id);
}

/**
 * Marks the session as completed once no jobs remain in 'pending' or 'running' state.
 * Called by runSessionJobs() after auto jobs finish AND by upload route after each
 * manual upload, so the session naturally closes when the last item lands.
 */
export function tryCompleteSession(sessionId: string): void {
  const session = getSessionById(sessionId);
  if (!session) return;
  if (session.status === "completed") return;

  const jobs = listJobsForSession(sessionId);
  const stillBusy = jobs.some(
    (j) =>
      j.status === "pending" ||
      j.status === "running" ||
      j.status === "awaiting_2way"
  );
  if (stillBusy) return;

  const failed = jobs.filter((j) => j.status === "failed").length;
  const completedAt = Date.now();
  updateSessionStatus(sessionId, "completed", { completed_at: completedAt });

  if (failed === 0) {
    logEvent("session_completed", sessionId, { jobCount: jobs.length });
  } else {
    logEvent("session_completed_with_failures", sessionId, {
      total: jobs.length,
      failed,
    });
  }

  // Fire-and-forget: notifier swallows its own errors and never throws.
  void notifySessionCompleted(sessionId);
}
