import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/lib/auth/session";
import { LoginForm } from "./login-form";
import { RegisterLink } from "./register-link";

export default async function LoginPage() {
  const session = await getSession();
  if (session.accountantId) {
    redirect("/dashboard");
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">세무사 로그인</h1>
        <p className="mt-1 text-sm text-zinc-500">
          가입하신 이메일과 비밀번호를 입력해주세요.
        </p>
      </header>

      <Suspense fallback={<LoginFormSkeleton />}>
        <LoginForm />
      </Suspense>

      <p className="text-center text-sm text-zinc-500">
        아직 가입하지 않으셨나요?{" "}
        <Suspense fallback={
          <Link href="/register" className="font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100">
            가입하기
          </Link>
        }>
          <RegisterLink />
        </Suspense>
      </p>
    </div>
  );
}

function LoginFormSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-16 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900" />
      <div className="h-16 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-900" />
      <div className="h-9 animate-pulse rounded-md bg-zinc-200 dark:bg-zinc-800" />
    </div>
  );
}
