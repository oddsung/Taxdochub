"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export function RegisterLink() {
  const next = useSearchParams().get("next");
  const href = next ? `/register?next=${encodeURIComponent(next)}` : "/register";
  return (
    <Link
      href={href}
      className="font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
    >
      가입하기
    </Link>
  );
}
