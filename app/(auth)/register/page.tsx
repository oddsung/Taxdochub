import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/lib/auth/session";
import { RegisterForm } from "./register-form";

export default async function RegisterPage() {
  const session = await getSession();
  if (session.accountantId) {
    redirect("/dashboard");
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">세무사 가입</h1>
        <p className="mt-1 text-sm text-zinc-500">
          이메일과 비밀번호로 가입하시면 클라이언트 관리가 시작됩니다.
        </p>
      </header>

      <Suspense>
        <RegisterForm />
      </Suspense>

      <p className="text-center text-sm text-zinc-500">
        이미 가입하셨나요?{" "}
        <Link href="/login" className="font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100">
          로그인
        </Link>
      </p>
    </div>
  );
}
