export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type EmailSendResult =
  | { ok: true; provider: string; id: string | null }
  | { ok: false; provider: string; error: string };

export interface EmailProvider {
  readonly name: string;
  send(msg: EmailMessage): Promise<EmailSendResult>;
}

let cached: EmailProvider | null = null;

/**
 * Returns the active email provider.
 * EMAIL_PROVIDER=resend → real Resend HTTP send (needs RESEND_API_KEY)
 * EMAIL_PROVIDER=console (default) → no network call, logs payload to stdout
 */
export async function getEmailProvider(): Promise<EmailProvider> {
  if (cached) return cached;
  const choice = (process.env.EMAIL_PROVIDER ?? "console").toLowerCase();
  if (choice === "resend") {
    const { ResendEmailProvider } = await import("@/lib/email/resend");
    cached = new ResendEmailProvider();
  } else {
    const { ConsoleEmailProvider } = await import("@/lib/email/console");
    cached = new ConsoleEmailProvider();
  }
  return cached;
}

export function resetEmailProvider(): void {
  cached = null;
}
