import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { listClients } from "@/lib/db/repos/client";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default async function ClientsPage() {
  const session = await requireSession();
  const clients = listClients(session.accountantId);

  return (
    <div className="space-y-6">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">클라이언트</h1>
          <p className="mt-1 text-sm text-zinc-500">
            등록된 클라이언트 {clients.length}명
          </p>
        </div>
        <Link
          href="/dashboard/clients/new"
          className={cn(buttonVariants())}
        >
          + 클라이언트 추가
        </Link>
      </header>

      {clients.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 px-6 py-16 text-center dark:border-zinc-700">
          <p className="text-sm text-zinc-500">
            아직 등록된 클라이언트가 없습니다.
          </p>
          <Link
            href="/dashboard/clients/new"
            className={cn(buttonVariants(), "mt-4")}
          >
            첫 클라이언트 추가하기
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">이름</th>
                <th className="px-4 py-3 font-medium">사업자번호</th>
                <th className="px-4 py-3 font-medium">연락처</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {clients.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                    {c.business_number ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                    {c.email ?? c.phone ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/dashboard/clients/${c.id}`}
                      className="text-xs text-zinc-500 underline-offset-2 hover:underline"
                    >
                      상세
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
