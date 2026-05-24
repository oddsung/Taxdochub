import { DOCUMENT_CATALOG } from "@/lib/documents/catalog";
import type { CollectionJob } from "@/lib/db/types";

export interface SessionCompletedInput {
  accountantName: string;
  clientId: string;
  clientName: string;
  taxYear: number;
  jobs: CollectionJob[];
  appUrl: string;
}

export function renderSessionCompletedEmail(input: SessionCompletedInput): {
  subject: string;
  html: string;
  text: string;
} {
  const auto = input.jobs.filter((j) => j.category !== "manual");
  const manual = input.jobs.filter((j) => j.category === "manual");
  const autoSuccess = auto.filter((j) => j.status === "success").length;
  const manualSuccess = manual.filter((j) => j.status === "success").length;
  const failedJobs = input.jobs.filter((j) => j.status === "failed");

  const summaryParts: string[] = [];
  if (auto.length > 0) summaryParts.push(`자동 ${autoSuccess}/${auto.length}`);
  if (manual.length > 0) summaryParts.push(`수동 ${manualSuccess}/${manual.length}`);
  const summary = summaryParts.join(" · ") || "수집 항목 없음";

  const subject = `[${input.clientName}님 ${input.taxYear}년 귀속] 자료 수집 완료 (${summary})`;
  const detailUrl = `${input.appUrl.replace(/\/$/, "")}/dashboard/clients/${input.clientId}`;

  const failureLines = failedJobs.length === 0 ? null : failedJobs.map((j) => {
    const def = DOCUMENT_CATALOG.find(
      (d) => d.category === j.category && d.documentType === j.document_type
    );
    const label = def?.label ?? `${j.category}.${j.document_type}`;
    const reason = j.error_message ?? "원인 미상";
    return `- ${label}: ${reason}`;
  });

  const text = [
    `안녕하세요, ${input.accountantName}님.`,
    ``,
    `${input.clientName}님의 ${input.taxYear}년 귀속 자료 수집이 완료되었습니다.`,
    `결과 요약: ${summary}${failedJobs.length > 0 ? ` (실패 ${failedJobs.length}건)` : ""}`,
    ``,
    `대시보드에서 ZIP 다운로드:`,
    detailUrl,
    ...(failureLines
      ? ["", "실패 항목:", ...failureLines, "", "실패 항목은 대시보드에서 개별 재시도 가능합니다."]
      : []),
    ``,
    `※ 보안 정책에 따라 수집 자료는 일정 시간 경과 후 자동 파기됩니다. 가능한 빨리 다운로드해 주세요.`,
    ``,
    `— TaxDocHub`,
  ].join("\n");

  const html = renderHtml({
    accountantName: input.accountantName,
    clientName: input.clientName,
    taxYear: input.taxYear,
    summary,
    failedCount: failedJobs.length,
    detailUrl,
    failureLines,
  });

  return { subject, html, text };
}

function renderHtml(args: {
  accountantName: string;
  clientName: string;
  taxYear: number;
  summary: string;
  failedCount: number;
  detailUrl: string;
  failureLines: string[] | null;
}): string {
  const failureBlock = args.failureLines
    ? `<p style="margin:20px 0 6px;font-weight:600;color:#b91c1c">실패 항목 (${args.failedCount}건)</p>
       <ul style="margin:0;padding-left:18px;color:#52525b;font-size:13px;line-height:1.6">
         ${args.failureLines.map((l) => `<li>${escapeHtml(l.replace(/^- /, ""))}</li>`).join("")}
       </ul>
       <p style="margin:10px 0 0;font-size:12px;color:#71717a">실패 항목은 대시보드에서 개별 재시도 가능합니다.</p>`
    : "";

  return `<!doctype html>
<html lang="ko">
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#18181b">
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;border:1px solid #e4e4e7">
    <tr><td style="padding:28px 28px 8px">
      <p style="margin:0;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#059669">TaxDocHub</p>
      <h1 style="margin:8px 0 0;font-size:18px;font-weight:600">자료 수집이 완료되었습니다</h1>
    </td></tr>
    <tr><td style="padding:16px 28px 4px;font-size:14px;line-height:1.6;color:#3f3f46">
      안녕하세요, ${escapeHtml(args.accountantName)}님.<br>
      <strong>${escapeHtml(args.clientName)}</strong>님의 <strong>${args.taxYear}년 귀속</strong> 자료 수집이 완료되었습니다.
    </td></tr>
    <tr><td style="padding:12px 28px 0">
      <div style="padding:12px 14px;background:#f4f4f5;border-radius:6px;font-size:13px;color:#27272a">
        결과 요약: <strong>${escapeHtml(args.summary)}</strong>${args.failedCount > 0 ? ` <span style="color:#b91c1c">· 실패 ${args.failedCount}건</span>` : ""}
      </div>
    </td></tr>
    <tr><td style="padding:20px 28px 0">
      <a href="${args.detailUrl}" style="display:inline-block;padding:10px 18px;background:#18181b;color:#fafafa;font-size:14px;font-weight:500;text-decoration:none;border-radius:6px">대시보드에서 ZIP 다운로드</a>
    </td></tr>
    <tr><td style="padding:8px 28px 0">${failureBlock}</td></tr>
    <tr><td style="padding:24px 28px;border-top:1px solid #f4f4f5;margin-top:20px">
      <p style="margin:16px 0 0;font-size:12px;color:#71717a;line-height:1.6">
        ※ 보안 정책에 따라 수집 자료는 일정 시간 경과 후 자동 파기됩니다. 가능한 빨리 다운로드해 주세요.
      </p>
    </td></tr>
  </table>
</body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
