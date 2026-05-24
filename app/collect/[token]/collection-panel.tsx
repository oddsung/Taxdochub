"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CollectionJob, CollectionStatus } from "@/lib/db/types";
import type { DocumentDefinition } from "@/lib/documents/catalog";
import { AUTH_METHODS_BY_CATEGORY } from "@/lib/documents/auth-methods";
import { startCollectionAction, confirmTwoWayAction } from "./actions";
import {
  CredentialsForm,
  type CredentialsPayload,
} from "./credentials-form";

interface Props {
  token: string;
  sessionId: string;
  status: CollectionStatus;
  docs: DocumentDefinition[];
  initialJobs: CollectionJob[];
}

interface StatusPayload {
  session: { status: CollectionStatus; completed_at: number | null };
  jobs: CollectionJob[];
}

export function CollectionPanel({
  token,
  sessionId: _sessionId,
  status: initialStatus,
  docs,
  initialJobs,
}: Props) {
  const [status, setStatus] = useState<CollectionStatus>(initialStatus);
  const [jobs, setJobs] = useState<CollectionJob[]>(initialJobs);
  const [consent, setConsent] = useState(false);
  /** "consent" → "credentials" → after start: collecting/completed */
  const [pendingStep, setPendingStep] = useState<"consent" | "credentials">(
    "consent"
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const autoDocs = docs.filter((d) => d.mode === "auto");
  const manualDocs = docs.filter((d) => d.mode === "manual");

  // 요청된 자동 카테고리들이 허용하는 인증 수단 합집합 (단순화: union)
  const allowedAuthMethods = (() => {
    const set = new Set<"simple_auth" | "cert">();
    for (const d of autoDocs) {
      const methods = AUTH_METHODS_BY_CATEGORY[d.category] ?? [];
      for (const m of methods) set.add(m);
    }
    return Array.from(set);
  })();
  // 정부24 / 홈택스 비회원 간편인증은 주소 필수
  const needsAddress = autoDocs.some(
    (d) => d.category === "gov24" || d.category === "hometax"
  );

  // 폴링: 자동 작업이 백그라운드에서 진행되는 동안 (collecting),
  // 그리고 수동 업로드만 남았을 때도 다른 탭에서의 진행을 반영하기 위해 유지
  useEffect(() => {
    if (status === "pending") return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/collect/${token}/status`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as StatusPayload;
        if (cancelled) return;
        setJobs(data.jobs);
        if (data.session.status !== status) {
          setStatus(data.session.status);
        }
      } catch {
        /* ignore transient errors */
      }
    };
    const id = setInterval(tick, 1500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [status, token]);

  function onCredentialsSubmit(payload: CredentialsPayload) {
    setError(null);
    startTransition(async () => {
      const res = await startCollectionAction(token, payload);
      if (!res.ok) {
        setError(res.error ?? "시작에 실패했습니다.");
        return;
      }
      setStatus("collecting");
    });
  }

  if (status === "pending") {
    return (
      <section className="mt-8 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">요청된 자료</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {autoDocs.length > 0 ? (
              <DocList
                title="자동 수집"
                badge="간편인증 1회"
                docs={autoDocs}
              />
            ) : null}
            {manualDocs.length > 0 ? (
              <DocList
                title="직접 업로드"
                badge="PDF·사진 등"
                docs={manualDocs}
              />
            ) : null}
          </CardContent>
        </Card>

        {pendingStep === "consent" ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">개인정보 수집·이용 동의</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="text-zinc-700 dark:text-zinc-300">
                  위 자료를 수집·전달하기 위해 본 서비스가 세무사 대신 각
                  기관에 접근하거나, 귀하가 업로드한 파일을 보관합니다.
                </p>
                <ul className="list-inside list-disc text-xs text-zinc-500">
                  <li>수집 항목: 위 서류 목록 + 본인 확인용 인증 정보</li>
                  <li>이용 목적: 종합소득세 신고 자료 정리·전달</li>
                  <li>제공받는 자: 위 세무사 1인</li>
                  <li>
                    보유 기간: 세무사가 다운로드 직후 또는 7일 후 자동 파기.
                    인증 정보는 수집 종료 직후 메모리에서 폐기.
                  </li>
                </ul>
                <label className="flex items-center gap-2 pt-2 text-sm">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  위 내용에 동의합니다.
                </label>
              </CardContent>
            </Card>

            <Button
              onClick={() => setPendingStep("credentials")}
              disabled={!consent}
              className="w-full"
            >
              다음: 본인 인증
            </Button>
          </>
        ) : (
          <>
            {allowedAuthMethods.length === 0 ? (
              <Card>
                <CardContent className="pt-6 text-sm text-zinc-500">
                  자동 수집 항목이 없어 인증이 필요하지 않습니다. 아래 수동
                  업로드 항목만 진행해주세요.
                </CardContent>
              </Card>
            ) : (
              <CredentialsForm
                allowedMethods={allowedAuthMethods}
                requireAddress={needsAddress}
                autoDocCount={autoDocs.length}
                onSubmit={onCredentialsSubmit}
                pending={pending}
              />
            )}

            {error ? (
              <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            ) : null}

            <button
              type="button"
              onClick={() => setPendingStep("consent")}
              className="text-xs text-zinc-500 underline-offset-2 hover:underline"
            >
              ← 동의 단계로 돌아가기
            </button>
          </>
        )}
      </section>
    );
  }

  // collecting / completed / failed — 진행 화면
  const autoJobs = jobs.filter((j) => j.category !== "manual");
  const manualJobs = jobs.filter((j) => j.category === "manual");

  return (
    <section className="mt-8 space-y-4">
      <ProgressHeader status={status} jobs={jobs} />

      {autoJobs.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">자동 수집</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <PendingAuthBanner autoJobs={autoJobs} />
            <ul className="space-y-2 text-sm">
              {autoJobs.map((j) => (
                <AutoJobRow key={j.id} job={j} docs={docs} token={token} />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {manualJobs.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">직접 업로드</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3 text-sm">
              {manualJobs.map((j) => (
                <ManualJobRow
                  key={j.id}
                  job={j}
                  docs={docs}
                  token={token}
                  onUploaded={(updated) => {
                    setJobs((prev) =>
                      prev.map((p) => (p.id === updated.id ? updated : p))
                    );
                  }}
                />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {(() => {
        if (status !== "completed") {
          return (
            <p className="text-xs text-zinc-500">
              자동 수집이 끝난 뒤에도 직접 업로드 항목이 남아있으면 위에서
              파일을 올려주세요. 모두 끝나면 자동으로 완료 처리됩니다.
            </p>
          );
        }
        const successCount = jobs.filter((j) => j.status === "success").length;
        const failureCount = jobs.filter((j) => j.status === "failed").length;
        if (successCount === 0 && failureCount > 0) {
          return (
            <div className="rounded-md border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
              ⚠️ 모든 항목이 실패했습니다. 세무사가 항목별 오류를 확인 후 새
              자료 요청을 보낼 수 있습니다.
            </div>
          );
        }
        if (failureCount > 0) {
          return (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              ⚠️ {successCount}건 성공 / {failureCount}건 실패. 세무사가 실패
              항목 재시도 후 다운로드합니다.
            </div>
          );
        }
        return (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
            🎉 모든 자료가 준비되었습니다. 세무사가 결과를 확인 후 다운로드합니다.
            이제 이 페이지를 닫으셔도 됩니다.
          </div>
        );
      })()}
    </section>
  );
}

function DocList({
  title,
  badge,
  docs,
}: {
  title: string;
  badge: string;
  docs: DocumentDefinition[];
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <p className="text-sm font-medium">{title}</p>
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          {badge}
        </span>
      </div>
      <ul className="mt-1.5 space-y-1 text-sm">
        {docs.map((d) => (
          <li key={`${d.category}.${d.documentType}`}>
            <span className="font-medium">{d.label}</span>
            <span className="ml-2 text-xs text-zinc-500">
              {d.institution} · {d.description}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProgressHeader({
  status,
  jobs,
}: {
  status: CollectionStatus;
  jobs: CollectionJob[];
}) {
  const total = jobs.length;
  const done = jobs.filter((j) => j.status === "success" || j.status === "failed").length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <div>
      <p className="text-sm font-medium">
        {status === "completed" ? "완료" : "진행 중..."}
      </p>
      <div className="mt-2 h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div
          className="h-2 rounded-full bg-zinc-900 transition-all dark:bg-zinc-100"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        {done} / {total} ({pct}%)
      </p>
    </div>
  );
}

function PendingAuthBanner({ autoJobs }: { autoJobs: CollectionJob[] }) {
  const pending = autoJobs.filter((j) => j.status === "awaiting_2way").length;
  if (pending === 0) return null;

  // 비회원 간편인증은 endpoint마다 별도 인증 토큰이 필요해서 자료 수만큼 카카오 푸시가
  // 옵니다. 클라이언트가 미리 알면 5개 동시 푸시에 당황하는 일이 줄어듭니다.
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
      <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
        📱 카카오톡에 인증 요청 {pending}건이 옵니다
      </p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-amber-900/90 dark:text-amber-100/90">
        <li>각 요청을 <strong>4분 30초 안에</strong> 차례로 승인해주세요.</li>
        {pending >= 2 ? (
          <li>
            카카오 인증 앱의 <strong>&quot;전체 승인&quot;</strong> 기능을 쓰시면 한 번에
            처리할 수 있습니다.
          </li>
        ) : null}
        <li>승인 후 아래 각 항목의 <strong>&quot;폰에서 인증 완료했어요&quot;</strong> 버튼을 눌러주세요.</li>
      </ul>
    </div>
  );
}

function AutoJobRow({
  job,
  docs,
  token,
}: {
  job: CollectionJob;
  docs: DocumentDefinition[];
  token: string;
}) {
  const def = docs.find(
    (d) => d.category === job.category && d.documentType === job.document_type
  );
  const [pending, setPending] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onConfirm() {
    setErr(null);
    setPending(true);
    try {
      const res = await confirmTwoWayAction(token, job.id);
      if (!res.ok) setErr(res.error ?? "확인 실패");
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="space-y-1">
      <div className="flex items-center justify-between">
        <span>
          <JobIcon status={job.status} />
          <span className="ml-2 font-medium">{def?.label ?? job.document_type}</span>
          <span className="ml-2 text-xs text-zinc-500">{def?.institution}</span>
        </span>
        <span className="text-xs text-zinc-500">{jobLabel(job)}</span>
      </div>
      {job.status === "awaiting_2way" ? (
        <div className="ml-5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950">
          <p className="text-xs text-amber-800 dark:text-amber-200">
            이 항목 폰 승인이 끝났다면 아래 버튼을 눌러주세요.
          </p>
          {err ? (
            <p className="mt-1 text-xs text-red-600">{err}</p>
          ) : null}
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="mt-2 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {pending ? "확인 중…" : "✅ 폰에서 인증 완료했어요"}
          </button>
        </div>
      ) : null}
    </li>
  );
}

function ManualJobRow({
  job,
  docs,
  token,
  onUploaded,
}: {
  job: CollectionJob;
  docs: DocumentDefinition[];
  token: string;
  onUploaded: (updated: CollectionJob) => void;
}) {
  const def = docs.find(
    (d) => d.category === job.category && d.documentType === job.document_type
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onPick(file: File) {
    setErr(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("jobId", job.id);
      fd.append("file", file);
      const res = await fetch(`/api/collect/${token}/upload`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        setErr(json.message ?? json.error ?? `업로드 실패 (HTTP ${res.status})`);
        return;
      }
      onUploaded({
        ...job,
        status: "success",
        file_size: json.fileSize ?? job.file_size,
        finished_at: Date.now(),
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const accept = (def?.acceptedMime ?? []).join(",") + ",.pdf,.jpg,.jpeg,.png,.xlsx,.xls";

  return (
    <li className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="flex items-baseline justify-between">
        <div>
          <p>
            <JobIcon status={job.status} />
            <span className="ml-2 font-medium">{def?.label ?? job.document_type}</span>
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">{def?.description}</p>
        </div>
        <span className="text-xs text-zinc-500">{jobLabel(job)}</span>
      </div>

      {job.status === "success" ? (
        <p className="mt-2 text-xs text-emerald-600">업로드 완료</p>
      ) : (
        <div className="mt-2">
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onPick(f);
            }}
            className="block w-full text-xs file:mr-2 file:rounded-md file:border file:border-zinc-200 file:bg-white file:px-2.5 file:py-1.5 file:text-xs file:font-medium hover:file:bg-zinc-50 dark:file:border-zinc-700 dark:file:bg-zinc-900 dark:hover:file:bg-zinc-800"
          />
          {busy ? (
            <p className="mt-1 text-xs text-amber-600">업로드 중…</p>
          ) : null}
          {err ? (
            <p className="mt-1 text-xs text-red-600">{err}</p>
          ) : null}
          <p className="mt-1 text-[11px] text-zinc-400">
            PDF·JPG·PNG·XLSX · 최대 15MB
          </p>
        </div>
      )}
    </li>
  );
}

function JobIcon({ status }: { status: CollectionJob["status"] }) {
  if (status === "success") return <span className="text-emerald-600">✓</span>;
  if (status === "failed") return <span className="text-red-600">✕</span>;
  if (status === "running") return <span className="text-amber-600">●</span>;
  if (status === "awaiting_2way") return <span className="text-amber-600">📱</span>;
  return <span className="text-zinc-400">○</span>;
}

function jobLabel(j: CollectionJob) {
  if (j.status === "success") {
    const kb = j.file_size ? (j.file_size / 1024).toFixed(1) : "?";
    return `완료 (${kb}KB)`;
  }
  if (j.status === "failed") return j.error_message ?? "실패";
  if (j.status === "running") return "진행 중…";
  if (j.status === "awaiting_2way") return "폰 인증 대기";
  if (j.category === "manual") return "업로드 대기";
  return "대기 중";
}
