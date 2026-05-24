import { getDb } from "@/lib/db/client";
import {
  getSessionById,
  listJobsForSession,
  logEvent,
} from "@/lib/db/repos/collection-session";
import { getEmailProvider } from "@/lib/email/provider";
import { renderSessionCompletedEmail } from "@/lib/email/templates/session-completed";

/**
 * Fire-and-forget. Sends a "session completed" notification to the accountant
 * who owns this session's client. Failures are logged to event_log + console
 * but never throw, so they cannot block the completion path.
 */
export async function notifySessionCompleted(sessionId: string): Promise<void> {
  try {
    const session = getSessionById(sessionId);
    if (!session) return;

    const db = getDb();
    const row = db
      .prepare(
        `SELECT c.id AS clientId, c.name AS clientName,
                a.name AS accountantName, a.email AS accountantEmail
         FROM client c
         JOIN tax_accountant a ON a.id = c.tax_accountant_id
         WHERE c.id = ?`
      )
      .get(session.client_id) as
      | {
          clientId: string;
          clientName: string;
          accountantName: string;
          accountantEmail: string;
        }
      | undefined;

    if (!row || !row.accountantEmail) {
      logEvent("notification_skipped", sessionId, {
        reason: "no_recipient",
      });
      return;
    }

    const jobs = listJobsForSession(sessionId);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    const msg = renderSessionCompletedEmail({
      accountantName: row.accountantName,
      clientId: row.clientId,
      clientName: row.clientName,
      taxYear: session.tax_year,
      jobs,
      appUrl,
    });

    const provider = await getEmailProvider();
    const result = await provider.send({
      to: row.accountantEmail,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    });

    if (result.ok) {
      logEvent("notification_sent", sessionId, {
        provider: result.provider,
        id: result.id,
        to: row.accountantEmail,
      });
    } else {
      logEvent("notification_failed", sessionId, {
        provider: result.provider,
        error: result.error,
        to: row.accountantEmail,
      });
      console.error(
        `[notifier] session=${sessionId} ${result.provider} failed: ${result.error}`
      );
    }
  } catch (err) {
    console.error(`[notifier] session=${sessionId} threw:`, err);
  }
}
