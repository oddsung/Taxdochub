"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { evaluatePassword } from "@/lib/auth/password-strength";
import { registerAction, type AuthFormState } from "../actions";

const initialState: AuthFormState = {};

export function RegisterForm() {
  const [state, action, pending] = useActionState(registerAction, initialState);
  const [password, setPassword] = useState("");
  const strength = evaluatePassword(password);
  const next = useSearchParams().get("next") ?? "";

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field
        id="name"
        label="이름"
        type="text"
        autoComplete="name"
        required
        error={state.fieldErrors?.name}
      />
      <Field
        id="firmName"
        label="소속 세무법인 (선택)"
        type="text"
        autoComplete="organization"
        error={state.fieldErrors?.firmName}
      />
      <Field
        id="email"
        label="이메일"
        type="email"
        autoComplete="email"
        required
        error={state.fieldErrors?.email}
      />

      <div className="space-y-1.5">
        <Label htmlFor="password">비밀번호 (8자 이상)</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-describedby="password-strength"
        />
        <StrengthMeter id="password-strength" score={strength.score} label={strength.label} />
        {state.fieldErrors?.password ? (
          <p className="text-xs text-red-600 dark:text-red-400">
            {state.fieldErrors.password}
          </p>
        ) : null}
      </div>

      <Field
        id="confirmPassword"
        label="비밀번호 확인"
        type="password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.confirmPassword}
      />

      <div className="space-y-1.5">
        <label className="flex items-start gap-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
          <input
            type="checkbox"
            name="termsAccepted"
            required
            className="mt-1 h-4 w-4 shrink-0 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-400 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <span>
            <Link
              href="/terms"
              target="_blank"
              className="font-medium underline-offset-4 hover:underline"
            >
              이용약관
            </Link>
            {" 및 "}
            <Link
              href="/privacy"
              target="_blank"
              className="font-medium underline-offset-4 hover:underline"
            >
              개인정보처리방침
            </Link>
            에 동의합니다.
          </span>
        </label>
        {state.fieldErrors?.termsAccepted ? (
          <p className="text-xs text-red-600 dark:text-red-400">
            {state.fieldErrors.termsAccepted}
          </p>
        ) : null}
      </div>

      {state.error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>
      ) : null}

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "가입 중..." : "가입하기"}
      </Button>
    </form>
  );
}

function StrengthMeter({
  id,
  score,
  label,
}: {
  id: string;
  score: number;
  label: string;
}) {
  if (score === 0) {
    return <div id={id} aria-live="polite" className="h-4" />;
  }
  const color =
    score >= 4
      ? "bg-emerald-500"
      : score === 3
      ? "bg-lime-500"
      : score === 2
      ? "bg-amber-500"
      : "bg-red-500";
  return (
    <div id={id} aria-live="polite" className="space-y-1">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={`h-1 flex-1 rounded-full ${i <= score ? color : "bg-zinc-200 dark:bg-zinc-800"}`}
          />
        ))}
      </div>
      <p
        className={`text-[11px] ${
          score >= 3
            ? "text-emerald-600 dark:text-emerald-400"
            : score === 2
            ? "text-amber-600 dark:text-amber-400"
            : "text-red-600 dark:text-red-400"
        }`}
      >
        비밀번호 강도: {label}
      </p>
    </div>
  );
}

function Field({
  id,
  label,
  error,
  ...rest
}: {
  id: string;
  label: string;
  error?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} {...rest} />
      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : null}
    </div>
  );
}
