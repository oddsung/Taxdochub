export interface BetaApplicationInput {
  name: string;
  email: string;
  firmName: string | null;
  expectedClients: string | null;
  message: string | null;
  submittedAt: Date;
}

export function renderBetaApplicationEmail(input: BetaApplicationInput): {
  subject: string;
  html: string;
  text: string;
} {
  const ts = input.submittedAt.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  const subject = `[베타 신청] ${input.name}${input.firmName ? ` · ${input.firmName}` : ""}`;

  const fields: Array<[string, string]> = [
    ["이름", input.name],
    ["이메일", input.email],
    ["세무법인", input.firmName ?? "(미입력)"],
    ["예상 클라이언트 수", input.expectedClients ?? "(미입력)"],
    ["메모", input.message ?? "(없음)"],
    ["접수 시각", `${ts} (KST)`],
  ];

  const text = [
    `새 베타 신청이 접수되었습니다.`,
    ``,
    ...fields.map(([k, v]) => `${k}: ${v}`),
    ``,
    `회신: ${input.email}`,
  ].join("\n");

  const rows = fields
    .map(
      ([k, v]) => `<tr>
        <td style="padding:8px 12px;font-size:12px;color:#71717a;width:120px;border-bottom:1px solid #f4f4f5">${escapeHtml(k)}</td>
        <td style="padding:8px 12px;font-size:13px;color:#18181b;border-bottom:1px solid #f4f4f5">${escapeHtml(v).replace(/\n/g, "<br>")}</td>
      </tr>`
    )
    .join("");

  const html = `<!doctype html>
<html lang="ko">
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#18181b">
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;border:1px solid #e4e4e7">
    <tr><td style="padding:24px 24px 8px">
      <p style="margin:0;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#059669">TaxDocHub · 베타 신청</p>
      <h1 style="margin:8px 0 0;font-size:16px;font-weight:600">새 베타 신청이 접수되었습니다</h1>
    </td></tr>
    <tr><td style="padding:8px 12px 16px">
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="border-collapse:collapse">${rows}</table>
    </td></tr>
    <tr><td style="padding:12px 24px 24px;border-top:1px solid #f4f4f5">
      <a href="mailto:${escapeHtml(input.email)}" style="display:inline-block;padding:8px 14px;background:#18181b;color:#fafafa;font-size:13px;font-weight:500;text-decoration:none;border-radius:6px">회신하기</a>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
