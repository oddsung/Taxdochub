import { notFound } from "next/navigation";
import {
  getSessionByToken,
  isExpired,
  listJobsForSession,
  parseRequestedKeys,
} from "@/lib/db/repos/collection-session";
import { getClientById } from "@/lib/db/repos/client";
import { getDb } from "@/lib/db/client";
import { DOCUMENT_CATALOG, documentKey } from "@/lib/documents/catalog";
import { CollectionPanel } from "./collection-panel";

export default async function CollectPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const session = getSessionByToken(token);
  if (!session) notFound();

  const db = getDb();
  const client = db
    .prepare(`SELECT * FROM client WHERE id = ?`)
    .get(session.client_id) as { id: string; name: string; tax_accountant_id: string } | undefined;
  if (!client) notFound();

  const accountant = db
    .prepare(`SELECT name, firm_name FROM tax_accountant WHERE id = ?`)
    .get(client.tax_accountant_id) as { name: string; firm_name: string | null } | undefined;

  const expired = isExpired(session);
  const keys = parseRequestedKeys(session);
  const docs = DOCUMENT_CATALOG.filter((d) => keys.includes(documentKey(d)));
  const initialJobs = listJobsForSession(session.id);

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          TaxDocHub
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {accountant?.name ?? "세무사"}님이{" "}
          <span className="text-zinc-500">{client.name}</span>님께
          <br />
          종합소득세 신고 자료를 요청했습니다.
        </h1>
        <p className="mt-2 text-sm text-zinc-500">
          귀속 연도: <strong>{session.tax_year}년</strong>
          {accountant?.firm_name ? ` · ${accountant.firm_name}` : ""}
        </p>
      </header>

      {expired ? (
        <div className="mt-8 rounded-md border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          이 링크는 만료되었습니다. 세무사에게 새 링크를 요청해주세요.
        </div>
      ) : (
        <CollectionPanel
          token={token}
          sessionId={session.id}
          status={session.status}
          docs={docs}
          initialJobs={initialJobs}
        />
      )}

      <footer className="mt-12 border-t border-zinc-200 pt-6 text-xs text-zinc-500 dark:border-zinc-800">
        ⓘ 본 서비스는 자료 수집·정리만 제공합니다. 세무 대리·신고 업무는
        제공하지 않습니다.
        <br />
        수집된 자료는 위 세무사에게만 전달되며, ZIP 다운로드 직후 또는 7일 후
        서버에서 자동 파기됩니다.
      </footer>
    </main>
  );
}
