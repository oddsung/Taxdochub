import { getEmailProvider } from "@/lib/email/provider";
import {
  renderBetaApplicationEmail,
  type BetaApplicationInput,
} from "@/lib/email/templates/beta-application";

export interface NotifyBetaApplicationResult {
  ok: boolean;
  error?: string;
}

/**
 * Sends a beta-interest lead to the founder's inbox.
 * Recipient is LEADS_NOTIFY_TO env (falls back to EMAIL_FROM's address).
 * Returns ok=false with a generic message on failure so the form can
 * surface "신청에 실패했습니다, 잠시 후 다시 시도해주세요" without
 * leaking provider internals to the public landing page.
 */
export async function notifyBetaApplication(
  input: BetaApplicationInput
): Promise<NotifyBetaApplicationResult> {
  const to = resolveLeadsRecipient();
  if (!to) {
    console.error("[leads] no LEADS_NOTIFY_TO or EMAIL_FROM set");
    return { ok: false, error: "notification_not_configured" };
  }

  try {
    const msg = renderBetaApplicationEmail(input);
    const provider = await getEmailProvider();
    const result = await provider.send({
      to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    });
    if (!result.ok) {
      console.error(`[leads] ${result.provider} send failed: ${result.error}`);
      return { ok: false, error: result.error };
    }
    return { ok: true };
  } catch (err) {
    console.error("[leads] threw:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** "TaxDocHub <noreply@x.io>" → "noreply@x.io" ; "x@y.io" → "x@y.io" */
function resolveLeadsRecipient(): string | null {
  const explicit = process.env.LEADS_NOTIFY_TO?.trim();
  if (explicit) return explicit;
  const from = process.env.EMAIL_FROM?.trim();
  if (!from) return null;
  const m = from.match(/<([^>]+)>/);
  return m ? m[1] : from;
}
