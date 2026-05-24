import type { CollectionJob, CollectionSession } from "@/lib/db/types";
import { DOCUMENT_CATALOG } from "@/lib/documents/catalog";

export interface ReadmeContext {
  session: CollectionSession;
  jobs: CollectionJob[];
  clientName: string;
  businessNumber: string | null;
  accountantName: string;
  firmName: string | null;
}

/**
 * Builds the human-readable index that goes in at "00_README.txt" inside
 * the ZIP. Filename starts with "00_" so Windows / macOS file managers
 * sort it on top regardless of locale.
 *
 * Korean text → UTF-8 with BOM so Windows Notepad opens cleanly.
 */
export function buildReadme(ctx: ReadmeContext): Buffer {
  const lines: string[] = [];
  const now = new Date();

  const formatTime = (ts: number | null) => {
    if (!ts) return "—";
    const d = new Date(ts);
    return d.toLocaleString("ko-KR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatSize = (bytes: number | null) => {
    if (bytes == null) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  // ---------- header ----------
  lines.push("=".repeat(60));
  lines.push("  TaxDocHub — 종합소득세 신고 자료");
  lines.push("=".repeat(60));
  lines.push("");
  lines.push(`발급일시:   ${now.toLocaleString("ko-KR")}`);
  lines.push(
    `클라이언트: ${ctx.clientName}${ctx.businessNumber ? `  (사업자번호 ${ctx.businessNumber})` : ""}`
  );
  lines.push(`귀속연도:   ${ctx.session.tax_year}년`);
  lines.push(
    `세무사:     ${ctx.accountantName}${ctx.firmName ? `  (${ctx.firmName})` : ""}`
  );
  lines.push(`요청 ID:    ${ctx.session.id}`);
  lines.push("");

  // 자동 vs 수동 분리
  const successJobs = ctx.jobs.filter((j) => j.status === "success");
  const failedJobs = ctx.jobs.filter((j) => j.status === "failed");
  const pendingJobs = ctx.jobs.filter(
    (j) => j.status === "pending" || j.status === "running" || j.status === "awaiting_2way"
  );

  const autoSuccess = successJobs.filter((j) => j.category !== "manual");
  const manualSuccess = successJobs.filter((j) => j.category === "manual");

  // ---------- 자동 ----------
  lines.push("-".repeat(60));
  lines.push(`[자동 수집 자료]  ${autoSuccess.length}건  (각 기관 API로 자동 수집)`);
  lines.push("-".repeat(60));
  lines.push("");
  if (autoSuccess.length === 0) {
    lines.push("  (자동 수집된 자료 없음)");
  } else {
    for (const j of autoSuccess) {
      const def = DOCUMENT_CATALOG.find(
        (d) => d.category === j.category && d.documentType === j.document_type
      );
      const folder = def?.institution ?? j.category;
      const label = def?.label ?? j.document_type;
      const ext = j.file_path?.split(".").pop() ?? "bin";
      lines.push(`  ✓ ${label}`);
      lines.push(`     기관:    ${j.institution ?? def?.institution ?? "—"}`);
      lines.push(`     위치:    ${folder}/${label}.${ext}`);
      lines.push(`     크기:    ${formatSize(j.file_size)}`);
      lines.push(`     수집시각: ${formatTime(j.finished_at)}`);
      lines.push("");
    }
  }

  // ---------- 수동 ----------
  lines.push("-".repeat(60));
  lines.push(`[수동 업로드 자료]  ${manualSuccess.length}건  (클라이언트 직접 업로드)`);
  lines.push("-".repeat(60));
  lines.push("");
  if (manualSuccess.length === 0) {
    lines.push("  (수동 업로드 자료 없음)");
  } else {
    for (const j of manualSuccess) {
      const def = DOCUMENT_CATALOG.find(
        (d) => d.category === j.category && d.documentType === j.document_type
      );
      const label = def?.label ?? j.document_type;
      const ext = j.file_path?.split(".").pop() ?? "bin";
      lines.push(`  ✓ ${label}`);
      lines.push(`     위치:      수동 업로드/${label}.${ext}`);
      lines.push(`     크기:      ${formatSize(j.file_size)}`);
      lines.push(`     업로드시각: ${formatTime(j.finished_at)}`);
      lines.push("");
    }
  }

  // ---------- 실패 / 누락 ----------
  if (failedJobs.length > 0 || pendingJobs.length > 0) {
    lines.push("-".repeat(60));
    lines.push(
      `[누락 / 미완료]  ${failedJobs.length + pendingJobs.length}건  (별도 확보 필요)`
    );
    lines.push("-".repeat(60));
    lines.push("");
    for (const j of failedJobs) {
      const def = DOCUMENT_CATALOG.find(
        (d) => d.category === j.category && d.documentType === j.document_type
      );
      lines.push(`  ✕ ${def?.label ?? j.document_type}  [실패]`);
      lines.push(`     기관:  ${j.institution ?? def?.institution ?? "—"}`);
      lines.push(`     사유:  ${j.error_message ?? "원인 불명"}`);
      lines.push("");
    }
    for (const j of pendingJobs) {
      const def = DOCUMENT_CATALOG.find(
        (d) => d.category === j.category && d.documentType === j.document_type
      );
      lines.push(`  ○ ${def?.label ?? j.document_type}  [미완료]`);
      lines.push(`     기관:  ${j.institution ?? def?.institution ?? "—"}`);
      lines.push(`     상태:  ${j.status}`);
      lines.push("");
    }
  }

  // ---------- 안내 ----------
  lines.push("-".repeat(60));
  lines.push("[안내]");
  lines.push("-".repeat(60));
  lines.push("");
  lines.push("- 본 ZIP은 TaxDocHub이 자동/수동으로 수집한 종합소득세 신고 자료입니다.");
  lines.push(
    "- 자동 수집된 자료는 각 발급기관(국세청·정부24·위택스 등)의 공식 자료입니다."
  );
  lines.push(
    "- 수집된 자료는 세무사 다운로드 직후 또는 7일 후 서버에서 자동 파기됩니다."
  );
  lines.push("- 본 서비스는 자료 수집·정리만 제공하며, 세무 대리·신고 업무는 제공하지 않습니다.");
  lines.push("");
  lines.push("=".repeat(60));

  const text = lines.join("\r\n");
  // UTF-8 BOM (﻿) → Windows 메모장에서 한글 정상 표시
  return Buffer.from("﻿" + text, "utf8");
}
