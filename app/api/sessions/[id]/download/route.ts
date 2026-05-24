import { NextResponse } from "next/server";
import { ZipArchive } from "archiver";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { requireSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import {
  getSessionById,
  listJobsForSession,
  logEvent,
} from "@/lib/db/repos/collection-session";
import { DOCUMENT_CATALOG } from "@/lib/documents/catalog";
import { purgeSessionFiles } from "@/lib/cleanup/sweeper";
import { buildReadme } from "@/lib/zip/readme";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  let accountantId: string;
  try {
    const sess = await requireSession();
    accountantId = sess.accountantId;
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const session = getSessionById(id);
  if (!session) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  // 본인 소유 클라이언트의 세션인지 확인 (멀티테넌트 격리)
  const db = getDb();
  const client = db
    .prepare(
      `SELECT id, name, business_number, tax_accountant_id FROM client WHERE id = ?`
    )
    .get(session.client_id) as
    | { id: string; name: string; business_number: string | null; tax_accountant_id: string }
    | undefined;
  if (!client || client.tax_accountant_id !== accountantId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Accountant info for the README header
  const accountant = db
    .prepare(`SELECT name, firm_name FROM tax_accountant WHERE id = ?`)
    .get(accountantId) as { name: string; firm_name: string | null } | undefined;

  const jobs = listJobsForSession(session.id);
  const successJobs = jobs.filter((j) => j.status === "success" && j.file_path);
  if (successJobs.length === 0) {
    return NextResponse.json(
      { error: "no files to download" },
      { status: 404 }
    );
  }

  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const safeName = client.name.replace(/[\\/:*?"<>|]/g, "_");
  const filename = `종소세_${safeName}_${session.tax_year}귀속_${today}.zip`;

  const archive = new ZipArchive({ zlib: { level: 9 } });
  // ReadableStream 어댑터 (web stream)
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      archive.on("data", (chunk: Buffer) => {
        controller.enqueue(new Uint8Array(chunk));
      });
      archive.on("end", () => {
        controller.close();
        // archive.finalize() ⇒ on('end')는 모든 파일을 읽어 enqueue한 시점.
        // 이 시점 이후 file system의 원본 파일은 더 이상 필요 없음.
        // 보안 원칙 (계획서 10·12장) 에 따라 즉시 파기.
        setImmediate(() => {
          try {
            purgeSessionFiles(session.id);
          } catch (err) {
            console.error("[download] post-purge failed:", err);
          }
        });
      });
      archive.on("error", (err: Error) => {
        controller.error(err);
      });

      // 00_README.txt — 세무사가 ZIP 열자마자 보는 인덱스 (UTF-8 BOM 포함)
      const readme = buildReadme({
        session,
        jobs,
        clientName: client.name,
        businessNumber: client.business_number,
        accountantName: accountant?.name ?? "—",
        firmName: accountant?.firm_name ?? null,
      });
      archive.append(readme, { name: "00_README.txt" });

      // 자동 수집은 발급기관별 폴더, 수동 업로드는 통합 "수동 업로드/" 폴더.
      // PDF+JSON 듀얼 출력 endpoint(소득금액증명원·지방세 등)는 .pdf 와 형제 .json 을
      // 함께 ZIP에 담음. JSON 단독 endpoint(신고안내문·연말정산)는 .json 만.
      for (const job of successJobs) {
        if (!job.file_path || !existsSync(job.file_path)) continue;
        const def = DOCUMENT_CATALOG.find(
          (d) =>
            d.category === job.category && d.documentType === job.document_type
        );
        const folder =
          job.category === "manual"
            ? "수동 업로드"
            : def?.institution ?? job.category;
        const label = def?.label ?? job.document_type;
        const safeLabel = label.replace(/[\\/:*?"<>|]/g, "_");

        const primaryExt =
          basename(job.file_path).split(".").pop() ?? "bin";
        archive.file(job.file_path, {
          name: `${folder}/${safeLabel}.${primaryExt}`,
        });

        // 형제 .json: PDF가 primary일 때 같은 디렉토리에 있는 동명 .json도 함께 포함.
        // 수동 업로드(.pdf/.jpg 등 사용자 파일)는 형제 검사 안 함.
        if (primaryExt.toLowerCase() === "pdf" && job.category !== "manual") {
          const jsonSibling = job.file_path.replace(/\.pdf$/i, ".json");
          if (jsonSibling !== job.file_path && existsSync(jsonSibling)) {
            archive.file(jsonSibling, {
              name: `${folder}/${safeLabel}.json`,
            });
          }
        }
      }

      archive.finalize();
    },
  });

  logEvent("zip_downloaded", session.id, {
    jobCount: successJobs.length,
    clientId: client.id,
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
