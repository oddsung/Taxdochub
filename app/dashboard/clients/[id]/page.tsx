import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { getClientById } from "@/lib/db/repos/client";
import {
  listSessionsForClient,
  listJobsForSession,
} from "@/lib/db/repos/collection-session";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { deleteClientAction } from "../actions";
import { RequestForm } from "./request-form";
import { SessionCard } from "./session-card";

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const session = await requireSession();
  const client = getClientById(id, session.accountantId);

  if (!client) notFound();

  const sessions = listSessionsForClient(client.id);
  const sessionJobs = Object.fromEntries(
    sessions.map((s) => [s.id, listJobsForSession(s.id)])
  );

  // Compute presentation values on the server so the client component never
  // touches `window.location` or `Date.now()` during render (React 19 strict).
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  // Server components render once per request; "now" is intentional and safe here.
  // eslint-disable-next-line react-hooks/purity
  const renderNow = Date.now();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <Link
          href="/dashboard/clients"
          className="text-xs text-zinc-500 underline-offset-2 hover:underline"
        >
          ← 클라이언트 목록
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {client.name}
        </h1>
        {client.business_number ? (
          <p className="mt-1 text-sm text-zinc-500">{client.business_number}</p>
        ) : null}
      </header>

      {sp.created ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          ✅ 자료 요청 링크가 생성되었습니다. 아래 세션 카드에서 링크를 복사해
          클라이언트에게 전달하세요.
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">기본 정보</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-3 gap-y-3 text-sm">
            <Row label="이메일" value={client.email} />
            <Row label="연락처" value={client.phone} />
            <Row label="메모" value={client.notes} />
            <Row
              label="등록일"
              value={new Date(client.created_at).toLocaleDateString("ko-KR")}
            />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">자료 요청 보내기</CardTitle>
        </CardHeader>
        <CardContent>
          <RequestForm clientId={client.id} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            수집 세션 ({sessions.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="text-sm text-zinc-500">
              아직 생성된 자료 요청이 없습니다.
            </p>
          ) : (
            <ul className="space-y-3">
              {sessions.map((s) => (
                <li key={s.id}>
                  <SessionCard
                    session={s}
                    jobs={sessionJobs[s.id] ?? []}
                    link={`${appUrl}/collect/${s.access_token}`}
                    expiresInDays={Math.max(
                      0,
                      Math.floor((s.expires_at - renderNow) / 86400000)
                    )}
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <form action={deleteClientAction} className="flex justify-end">
        <input type="hidden" name="id" value={client.id} />
        <Button type="submit" variant="outline" size="sm">
          클라이언트 삭제
        </Button>
      </form>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <>
      <dt className="col-span-1 text-zinc-500">{label}</dt>
      <dd className="col-span-2">{value ?? "—"}</dd>
    </>
  );
}
