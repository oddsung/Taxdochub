import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { listClients } from "@/lib/db/repos/client";
import {
  getDashboardOverview,
  getRecentActivity,
  getDocumentFailureBreakdown,
  getOnboardingStep,
} from "@/lib/db/repos/stats";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ActivityTimeline } from "./activity-timeline";
import { FailureBreakdown } from "./failure-breakdown";
import { CoverageMatrix } from "./coverage-matrix";
import { OnboardingBanner } from "./onboarding-banner";

export default async function DashboardPage() {
  const session = await requireSession();
  const overview = getDashboardOverview(session.accountantId);
  const activity = getRecentActivity(session.accountantId, 12);
  const failures = getDocumentFailureBreakdown(session.accountantId);
  const clients = listClients(session.accountantId);
  const onboardingStep = getOnboardingStep(session.accountantId);

  return (
    <div className="space-y-8">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">개요</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {session.name}님, 환영합니다.
          </p>
        </div>
        <Link
          href="/dashboard/clients/new"
          className={cn(buttonVariants())}
        >
          + 클라이언트 추가
        </Link>
      </header>

      <OnboardingBanner step={onboardingStep} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="등록된 클라이언트" value={overview.clientCount} />
        <StatCard label="진행 중 수집" value={overview.activeSessions} />
        <StatCard
          label="이번 달 완료"
          value={overview.completedThisMonth}
          hint="completed_at 기준"
        />
        <StatCard
          label="자동 수집 성공률"
          value={
            overview.autoSuccessRate === null
              ? "—"
              : `${Math.round(overview.autoSuccessRate * 100)}%`
          }
          hint={
            overview.autoAvgElapsedMs
              ? `평균 ${(overview.autoAvgElapsedMs / 1000).toFixed(1)}초/건`
              : "데이터 없음"
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">최근 활동</CardTitle>
          </CardHeader>
          <CardContent>
            <ActivityTimeline events={activity} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">서류별 수집 안정성</CardTitle>
          </CardHeader>
          <CardContent>
            <FailureBreakdown buckets={failures} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">지원 자료 매트릭스</CardTitle>
          <p className="text-xs text-zinc-500">
            본 서비스가 자동/수동으로 다루는 종합소득세 신고 자료 목록입니다.
          </p>
        </CardHeader>
        <CardContent>
          <CoverageMatrix />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">최근 클라이언트</CardTitle>
        </CardHeader>
        <CardContent>
          {clients.length === 0 ? (
            <p className="text-sm text-zinc-500">
              아직 등록된 클라이언트가 없습니다. 위 버튼으로 첫 클라이언트를
              추가해보세요.
            </p>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {clients.slice(0, 5).map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <span>
                    <span className="font-medium">{c.name}</span>
                    {c.business_number ? (
                      <span className="ml-2 text-zinc-500">
                        {c.business_number}
                      </span>
                    ) : null}
                  </span>
                  <Link
                    href={`/dashboard/clients/${c.id}`}
                    className="text-xs text-zinc-500 underline-offset-2 hover:underline"
                  >
                    상세
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-medium uppercase tracking-wider text-zinc-500">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-3xl font-semibold tabular-nums">{value}</p>
        {hint ? <p className="mt-1 text-xs text-zinc-400">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}
