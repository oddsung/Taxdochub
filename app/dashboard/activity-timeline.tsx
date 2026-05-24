import type { RecentActivity } from "@/lib/db/repos/stats";

const EVENT_LABEL: Record<
  string,
  { label: string; tone: string }
> = {
  session_created: { label: "자료 요청 링크 생성", tone: "text-zinc-700 dark:text-zinc-200" },
  consent_given: { label: "클라이언트 동의·수집 시작", tone: "text-amber-600" },
  job_started: { label: "작업 시작", tone: "text-zinc-500" },
  job_succeeded: { label: "수집 성공", tone: "text-emerald-600" },
  job_failed: { label: "수집 실패", tone: "text-red-600" },
  manual_upload: { label: "수동 업로드 수신", tone: "text-sky-600" },
  session_completed: { label: "세션 완료", tone: "text-emerald-600" },
  session_completed_with_failures: {
    label: "세션 완료 (부분 실패)",
    tone: "text-amber-600",
  },
  zip_downloaded: { label: "ZIP 다운로드", tone: "text-zinc-700 dark:text-zinc-200" },
};

export function ActivityTimeline({ events }: { events: RecentActivity[] }) {
  if (events.length === 0) {
    return (
      <p className="text-sm text-zinc-500">
        아직 기록된 활동이 없습니다. 첫 자료 요청을 보내보세요.
      </p>
    );
  }

  return (
    <ol className="space-y-3">
      {events.map((e, i) => {
        const meta = EVENT_LABEL[e.eventType] ?? {
          label: e.eventType,
          tone: "text-zinc-700 dark:text-zinc-200",
        };
        const when = new Date(e.createdAt);
        return (
          <li key={`${e.sessionId ?? "x"}-${i}`} className="flex gap-3 text-sm">
            <span className="mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-300 dark:bg-zinc-600" />
            <div className="min-w-0 flex-1">
              <p className={meta.tone}>
                <span className="font-medium">{meta.label}</span>
                {e.clientName ? (
                  <span className="text-zinc-500"> · {e.clientName}</span>
                ) : null}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                {when.toLocaleString("ko-KR", {
                  month: "2-digit",
                  day: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {detailLine(e)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function detailLine(e: RecentActivity): string {
  const p = e.payload ?? {};
  const parts: string[] = [];

  if (e.eventType === "session_created" && typeof p.taxYear === "number") {
    parts.push(`${p.taxYear}년 귀속 · ${p.count}개 항목`);
  }
  if (
    e.eventType === "job_succeeded" &&
    typeof p.elapsedMs === "number"
  ) {
    parts.push(`${(p.elapsedMs / 1000).toFixed(1)}초`);
  }
  if (e.eventType === "session_completed_with_failures") {
    parts.push(`${p.failed}/${p.total} 실패`);
  }
  if (e.eventType === "zip_downloaded" && typeof p.jobCount === "number") {
    parts.push(`${p.jobCount}개 파일`);
  }
  if (e.eventType === "manual_upload" && typeof p.bytes === "number") {
    parts.push(`${(Number(p.bytes) / 1024).toFixed(1)}KB`);
  }

  return parts.length > 0 ? ` · ${parts.join(" · ")}` : "";
}
