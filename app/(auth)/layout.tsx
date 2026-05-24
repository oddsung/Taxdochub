import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-12">
      <Link
        href="/"
        className="text-sm font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
      >
        TaxDocHub
      </Link>
      <div className="mt-8 w-full max-w-md">{children}</div>
    </div>
  );
}
