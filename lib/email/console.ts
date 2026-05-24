import type { EmailMessage, EmailProvider, EmailSendResult } from "@/lib/email/provider";

/**
 * No-network dev provider. Logs the rendered email so the wiring is verifiable
 * before the user signs up for a real SMTP service.
 */
export class ConsoleEmailProvider implements EmailProvider {
  readonly name = "console";

  async send(msg: EmailMessage): Promise<EmailSendResult> {
    const id = `console_${Date.now().toString(36)}`;
    console.log(
      `[email:console] → ${msg.to} | ${msg.subject}\n--- text ---\n${msg.text}\n--- end ---`
    );
    return { ok: true, provider: this.name, id };
  }
}
