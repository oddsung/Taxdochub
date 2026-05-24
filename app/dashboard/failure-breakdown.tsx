import type { DocFailureBucket } from "@/lib/db/repos/stats";

export function FailureBreakdown({ buckets }: { buckets: DocFailureBucket[] }) {
  if (buckets.length === 0) {
    return (
      <p className="text-sm text-zinc-500">
        자동 수집 시도 데이터가 아직 없습니다. 첫 자료 요청이 완료되면 여기서
        서류별 안정성을 확인할 수 있습니다.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {buckets.map((b) => {
        const successRate = 1 - b.failRate;
        const ok = b.attempts - b.failures;
        return (
          <li key={`${b.category}.${b.documentType}`} className="space-y-1">
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium">{b.label}</span>
              <span className="tabular-nums text-xs text-zinc-500">
                {ok}/{b.attempts} 성공 ·{" "}
                <span
                  className={
                    b.failures === 0
                      ? "text-emerald-600"
                      : b.failRate < 0.3
                      ? "text-amber-600"
                      : "text-red-600"
                  }
                >
                  {Math.round(successRate * 100)}%
                </span>
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div
                className={
                  b.failures === 0
                    ? "h-full bg-emerald-500"
                    : b.failRate < 0.3
                    ? "h-full bg-amber-500"
                    : "h-full bg-red-500"
                }
                style={{ width: `${Math.round(successRate * 100)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
