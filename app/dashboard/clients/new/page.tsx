import Link from "next/link";
import { NewClientForm } from "./new-client-form";

export default function NewClientPage() {
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <header>
        <Link
          href="/dashboard/clients"
          className="text-xs text-zinc-500 underline-offset-2 hover:underline"
        >
          ← 클라이언트 목록
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          클라이언트 추가
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          이름만 필수입니다. 나머지는 자료 요청 시 채워도 됩니다.
        </p>
      </header>

      <NewClientForm />
    </div>
  );
}
