"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { getClientById } from "@/lib/db/repos/client";
import {
  createSession,
  getJobById,
  getSessionById,
  logEvent,
  resetJobForRetry,
} from "@/lib/db/repos/collection-session";
import { runSessionJobs } from "@/lib/codef/runner";
import { getDb } from "@/lib/db/client";
import { DOCUMENT_CATALOG, documentKey } from "@/lib/documents/catalog";

const CreateRequestSchema = z.object({
  clientId: z.string().min(1),
  taxYear: z
    .number()
    .int()
    .min(2000)
    .max(new Date().getFullYear()),
  documentKeys: z.array(z.string()).min(1, "최소 1개 이상의 서류를 선택하세요."),
});

export type RequestFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
};

export async function createRequestAction(
  _prev: RequestFormState,
  formData: FormData
): Promise<RequestFormState> {
  const session = await requireSession();

  const clientId = String(formData.get("clientId") ?? "");
  const taxYearRaw = String(formData.get("taxYear") ?? "");
  const documentKeys = formData.getAll("documentKeys").map((v) => String(v));

  const parsed = CreateRequestSchema.safeParse({
    clientId,
    taxYear: Number(taxYearRaw),
    documentKeys,
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  // 보안: 본인 소유 클라이언트인지 확인
  const client = getClientById(parsed.data.clientId, session.accountantId);
  if (!client) {
    return { error: "클라이언트를 찾을 수 없습니다." };
  }

  // 카탈로그에 정의된 키만 허용
  const validKeys = new Set(DOCUMENT_CATALOG.map(documentKey));
  const filteredKeys = parsed.data.documentKeys.filter((k) => validKeys.has(k));
  if (filteredKeys.length === 0) {
    return { fieldErrors: { documentKeys: "유효한 서류를 선택하세요." } };
  }

  const created = createSession({
    clientId: client.id,
    taxYear: parsed.data.taxYear,
    requestedDocumentKeys: filteredKeys,
  });

  logEvent("session_created", created.id, {
    clientId: client.id,
    taxYear: parsed.data.taxYear,
    count: filteredKeys.length,
  });

  revalidatePath(`/dashboard/clients/${client.id}`);
  redirect(`/dashboard/clients/${client.id}?created=${created.id}`);
}

export type RetryResult = { ok: boolean; error?: string };

export async function retryJobAction(jobId: string): Promise<RetryResult> {
  const accountant = await requireSession();

  const job = getJobById(jobId);
  if (!job) return { ok: false, error: "작업을 찾을 수 없습니다." };

  // Ownership check: job → session → client → accountant
  const session = getSessionById(job.session_id);
  if (!session) return { ok: false, error: "세션을 찾을 수 없습니다." };

  const db = getDb();
  const owner = db
    .prepare(`SELECT tax_accountant_id FROM client WHERE id = ?`)
    .get(session.client_id) as { tax_accountant_id: string } | undefined;
  if (!owner || owner.tax_accountant_id !== accountant.accountantId) {
    return { ok: false, error: "권한이 없습니다." };
  }

  if (job.status !== "failed") {
    return {
      ok: false,
      error: `재시도는 실패한 작업에만 가능합니다 (현재: ${job.status}).`,
    };
  }
  if (job.category === "manual") {
    return {
      ok: false,
      error: "수동 업로드 항목은 클라이언트가 새 파일을 올려야 합니다.",
    };
  }

  resetJobForRetry(jobId);
  logEvent("job_retry_requested", session.id, {
    jobId,
    category: job.category,
    documentType: job.document_type,
  });

  // Fire-and-forget; same pattern as initial collection.
  runSessionJobs(session.id).catch((err) => {
    console.error("[retry] runSessionJobs failed:", err);
  });

  revalidatePath(`/dashboard/clients/${session.client_id}`);
  return { ok: true };
}
