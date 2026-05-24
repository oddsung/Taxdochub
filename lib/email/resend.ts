import type { EmailMessage, EmailProvider, EmailSendResult } from "@/lib/email/provider";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

/**
 * Resend HTTPS API client. No SDK dep — POST JSON with Bearer auth.
 * Requires RESEND_API_KEY + EMAIL_FROM (verified sender on Resend).
 */
export class ResendEmailProvider implements EmailProvider {
  readonly name = "resend";

  async send(msg: EmailMessage): Promise<EmailSendResult> {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!apiKey) {
      return { ok: false, provider: this.name, error: "RESEND_API_KEY not set" };
    }
    if (!from) {
      return { ok: false, provider: this.name, error: "EMAIL_FROM not set" };
    }

    try {
      const res = await fetch(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
        }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return {
          ok: false,
          provider: this.name,
          error: `HTTP ${res.status}: ${body.slice(0, 300)}`,
        };
      }

      const data = (await res.json().catch(() => ({}))) as { id?: string };
      return { ok: true, provider: this.name, id: data.id ?? null };
    } catch (err) {
      return {
        ok: false,
        provider: this.name,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
