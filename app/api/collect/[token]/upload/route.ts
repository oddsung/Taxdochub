import { NextResponse } from "next/server";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, join, extname } from "node:path";
import {
  getSessionByToken,
  isExpired,
  getJobById,
  updateJob,
  logEvent,
} from "@/lib/db/repos/collection-session";
import { tryCompleteSession } from "@/lib/codef/runner";
import { getDocumentByKey } from "@/lib/documents/catalog";

export const dynamic = "force-dynamic";

const MAX_BYTES = 15 * 1024 * 1024; // 15MB
const SAFE_EXT = /\.(pdf|jpe?g|png|xlsx|xls)$/i;

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const session = getSessionByToken(token);
  if (!session) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (isExpired(session)) {
    return NextResponse.json({ error: "expired" }, { status: 410 });
  }
  if (session.status !== "collecting" && session.status !== "completed") {
    return NextResponse.json(
      { error: "not_started", message: "수집을 먼저 시작해주세요." },
      { status: 409 }
    );
  }

  const form = await req.formData();
  const jobId = String(form.get("jobId") ?? "");
  const file = form.get("file");

  if (!jobId || !(file instanceof File)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const job = getJobById(jobId);
  if (!job || job.session_id !== session.id) {
    return NextResponse.json({ error: "job_not_in_session" }, { status: 400 });
  }

  const def = getDocumentByKey(
    job.category as "manual",
    job.document_type
  );
  if (!def || def.mode !== "manual") {
    return NextResponse.json(
      { error: "not_manual_job", message: "이 항목은 자동 수집 항목입니다." },
      { status: 400 }
    );
  }

  if (file.size === 0) {
    return NextResponse.json({ error: "empty_file" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "too_large", message: `최대 ${MAX_BYTES / (1024 * 1024)}MB 까지 업로드 가능합니다.` },
      { status: 413 }
    );
  }

  const safeExt = SAFE_EXT.exec(file.name)?.[0] ?? "";
  if (!safeExt) {
    return NextResponse.json(
      { error: "unsupported_extension", message: "PDF·JPG·PNG·XLSX 만 업로드 가능합니다." },
      { status: 415 }
    );
  }

  if (def.acceptedMime && !def.acceptedMime.includes(file.type)) {
    // 일부 브라우저가 type을 비워서 보내는 경우를 위해 확장자 통과를 신뢰
    if (file.type !== "") {
      return NextResponse.json(
        { error: "unsupported_mime", message: `허용된 형식이 아닙니다: ${file.type}` },
        { status: 415 }
      );
    }
  }

  const dir = resolve(process.cwd(), "data", "files", session.id);
  mkdirSync(dir, { recursive: true });
  const sanitizedName = `${job.category}_${job.document_type}${safeExt.toLowerCase()}`;
  const filePath = join(dir, sanitizedName);

  const buf = Buffer.from(await file.arrayBuffer());
  writeFileSync(filePath, buf);

  const now = Date.now();
  updateJob(jobId, {
    status: "success",
    filePath,
    fileSize: buf.length,
    startedAt: job.started_at ?? now,
    finishedAt: now,
    codefMeta: JSON.stringify({
      uploaded: true,
      originalName: file.name,
      uploadedAt: new Date(now).toISOString(),
      mime: file.type || null,
    }),
  });

  logEvent("manual_upload", session.id, {
    jobId,
    bytes: buf.length,
    extension: safeExt,
  });

  tryCompleteSession(session.id);

  return NextResponse.json({
    ok: true,
    jobId,
    fileSize: buf.length,
  });
}
