"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitBetaApplicationAction, type BetaFormState } from "./actions";

const initial: BetaFormState = {};

export function BetaForm() {
  const [state, action, pending] = useActionState(
    submitBetaApplicationAction,
    initial
  );

  if (state.ok) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-6 text-sm leading-relaxed dark:border-emerald-900 dark:bg-emerald-950/20">
        <p className="font-medium text-emerald-700 dark:text-emerald-300">
          신청이 접수되었습니다.
        </p>
        <p className="mt-2 text-zinc-700 dark:text-zinc-300">
          영업일 기준 2일 안에 입력하신 이메일로 베타 초대장을 보내드립니다.
          기다리시는 동안 데모 계정으로 미리 둘러보실 수 있습니다.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="name"
          label="이름"
          type="text"
          autoComplete="name"
          required
          error={state.fieldErrors?.name}
        />
        <Field
          id="email"
          label="이메일"
          type="email"
          autoComplete="email"
          required
          error={state.fieldErrors?.email}
        />
        <Field
          id="firmName"
          label="소속 세무법인 (선택)"
          type="text"
          autoComplete="organization"
          error={state.fieldErrors?.firmName}
        />
        <Field
          id="expectedClients"
          label="예상 클라이언트 수 (선택)"
          type="text"
          placeholder="예: 20~30명"
          error={state.fieldErrors?.expectedClients}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="message">메모 (선택)</Label>
        <textarea
          id="message"
          name="message"
          rows={3}
          maxLength={1000}
          placeholder="자주 받는 자료, 현재 사용 중인 도구, 궁금한 점 등 자유롭게."
          className="flex w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:border-zinc-700 dark:focus:ring-zinc-600"
        />
        {state.fieldErrors?.message ? (
          <p className="text-xs text-red-600 dark:text-red-400">
            {state.fieldErrors.message}
          </p>
        ) : null}
      </div>

      {state.error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>
      ) : null}

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? "신청 중..." : "베타 신청"}
      </Button>
      <p className="text-xs text-zinc-500">
        신청 시 입력한 정보는 베타 초대 발송 외 용도로 사용되지 않으며 60일 후 파기됩니다.
      </p>
    </form>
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
