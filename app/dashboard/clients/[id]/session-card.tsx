"use client";

import { useState, useTransition } from "react";
import type { CollectionJob, CollectionSession } from "@/lib/db/types";
import { DOCUMENT_CATALOG } from "@/lib/documents/catalog";
import { retryJobAction } from "./session-actions";

const STATUS_LABEL: Record<string, { label: string; tone: string }> = {
  pending: { label: "대기 중 (링크 미사용)", tone: "text-zinc-500" },
  collecting: { label: "진행 중", tone: "text-amber-600" },
  completed: { label: "완료", tone: "text-emerald-600" },
  failed: { label: "실패", tone: "text-red-600" },
  expired: { label: "만료됨", tone: "text-zinc-400" },
};

export function SessionCard({
  session,
  jobs,
  link,
  expiresInDays,
}: {
  session: CollectionSession;
  jobs: CollectionJob[];
  /** Pre-computed absolute collect link (server side) — avoids touching window in client render. */
  link: string;
  /** Pre-computed days-until-expiry (server side) — avoids Date.now() during render. */
  expiresInDays: number;
}) {
  const status = STATUS_LABEL[session.status] ?? {
    label: session.status,
    tone: "",
  };

  const autoJobs = jobs.filter((j) => j.category !== "manual");
  const manualJobs = jobs.filter((j) => j.category === "manual");
  const autoDone = autoJobs.filter((j) => j.status === "success").length;
  const manualDone = manualJobs.filter((j) => j.status === "success").length;
  const successCount = autoDone + manualDone;
  const canDownload = successCount > 0;

  // 재시도 가능한 실패 (자동만 — 수동은 클라이언트가 재업로드)
  const retriableFailures = autoJobs.filter((j) => j.status === "failed");
  const pendingManualUploads = manualJobs.filter((j) => j.status !== "success");
  const awaiting2Way = autoJobs.filter((j) => j.status === "awaiting_2way");

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      alert("링크를 복사했습니다.");
    } catch {
      alert("복사에 실패했습니다. 직접 선택해서 복사해주세요.");
    }
  }

  return (
    <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium">{session.tax_year}년 귀속</p>
        <p className={`text-xs ${status.tone}`}>{status.label}</p>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        생성: {new Date(session.created_at).toLocaleString("ko-KR")} · 만료까지{" "}
        {expiresInDays}일
      </p>

      {jobs.length > 0 ? (
        <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
          {autoJobs.length > 0 ? (
            <span>
              자동 <strong>{autoDone}</strong>/{autoJobs.length}
            </span>
          ) : null}
          {autoJobs.length > 0 && manualJobs.length > 0 ? (
            <span className="mx-1 text-zinc-400">·</span>
          ) : null}
          {manualJobs.length > 0 ? (
            <span>
              수동 <strong>{manualDone}</strong>/{manualJobs.length}
            </span>
          ) : null}
        </p>
      ) : null}

      <div className="mt-3 flex items-center gap-2">
        <input
          readOnly
          value={link}
          className="flex-1 truncate rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        />
        <button
          type="button"
          onClick={copy}
          className="rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          복사
        </button>
        {link ? (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            열기 ↗
          </a>
        ) : null}
      </div>

      {awaiting2Way.length > 0 ? (
        <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
          📱 클라이언트가 휴대폰에서 {awaiting2Way.length}건 간편인증 대기 중입니다.
        </p>
      ) : null}

      {retriableFailures.length > 0 ? (
        <FailureList jobs={retriableFailures} />
      ) : null}

      {pendingManualUploads.length > 0 ? (
        <p className="mt-3 text-xs text-zinc-500">
          수동 업로드 대기 {pendingManualUploads.length}건 — 클라이언트가 직접
          파일을 올려야 합니다.
        </p>
      ) : null}

      {canDownload ? (
        <a
          href={`/api/sessions/${session.id}/download`}
          className="mt-3 inline-block rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900"
        >
          📦 ZIP 다운로드 ({successCount}개 파일)
        </a>
      ) : null}
    </div>
  );
}

function FailureList({ jobs }: { jobs: CollectionJob[] }) {
  return (
    <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950">
      <p className="text-xs font-medium text-red-800 dark:text-red-200">
        실패한 항목 {jobs.length}건
      </p>
      <ul className="mt-2 space-y-2">
        {jobs.map((j) => (
          <FailureRow key={j.id} job={j} />
        ))}
      </ul>
    </div>
  );
}

function FailureRow({ job }: { job: CollectionJob }) {
  const [pending, startTransition] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const def = DOCUMENT_CATALOG.find(
    (d) => d.category === job.category && d.documentType === job.document_type
  );

  function onRetry() {
    setErr(null);
    startTransition(async () => {
      const res = await retryJobAction(job.id);
      if (!res.ok) setErr(res.error ?? "재시도에 실패했습니다.");
      // 성공 시 revalidatePath가 부모를 새로고침해 자동으로 사라짐
    });
  }

  return (
    <li className="flex items-center justify-between gap-2 text-xs">
      <div className="min-w-0">
        <p className="truncate font-medium text-red-900 dark:text-red-100">
          {def?.label ?? `${job.category}.${job.document_type}`}
        </p>
        {job.error_message ? (
          <p className="truncate text-red-700/80 dark:text-red-300/80">
            {job.error_message}
          </p>
        ) : null}
        {err ? <p className="text-red-700 dark:text-red-300">{err}</p> : null}
      </div>
      <button
        type="button"
        onClick={onRetry}
        disabled={pending}
        className="shrink-0 rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-800 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900"
      >
        {pending ? "재시도 중…" : "재시도"}
      </button>
    </li>
  );
}
