import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSession } from "@/lib/auth/session";
import { maybeSweep } from "@/lib/cleanup/sweeper";
import { Toaster } from "@/components/ui/sonner";
import { LogoutButton } from "./logout-button";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getSession();
  if (!session.accountantId) {
    redirect("/login");
  }

  // Lazy sweep: 만료된 세션 + 오래된 파일 정리 (5분 throttle). 페이지 로드에 무영향.
  try {
    maybeSweep();
  } catch (err) {
    console.error("[dashboard] sweep failed:", err);
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-950">
        <Link href="/dashboard" className="text-sm font-semibold tracking-wide">
          TaxDocHub
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-zinc-500">{session.name}</span>
          <LogoutButton />
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="hidden w-56 border-r border-zinc-200 bg-white px-4 py-6 dark:border-zinc-800 dark:bg-zinc-950 sm:block">
          <nav className="space-y-1 text-sm">
            <NavItem href="/dashboard" label="개요" />
            <NavItem href="/dashboard/clients" label="클라이언트" />
          </nav>
        </aside>

        <main className="flex-1 px-6 py-8">{children}</main>
      </div>

      <Toaster position="top-right" />
    </div>
  );
}

function NavItem({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="block rounded-md px-3 py-2 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
    >
      {label}
    </Link>
  );
}
