"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createClientAction,
  type ClientFormState,
} from "../actions";

const initialState: ClientFormState = {};

export function NewClientForm() {
  const [state, action, pending] = useActionState(
    createClientAction,
    initialState
  );
  const router = useRouter();

  // useActionState produces a fresh state object only when the action returns,
  // so this effect fires exactly once per successful submission.
  useEffect(() => {
    if (!state.ok) return;
    toast.success(`${state.ok.name}님이 추가되었습니다.`);
    router.push("/dashboard/clients");
  }, [state.ok, router]);

  return (
    <form action={action} className="space-y-4">
      <Field
        id="name"
        label="이름 (필수)"
        type="text"
        required
        error={state.fieldErrors?.name}
      />
      <Field
        id="businessNumber"
        label="사업자등록번호"
        type="text"
        placeholder="000-00-00000"
        error={state.fieldErrors?.businessNumber}
      />
      <Field
        id="email"
        label="이메일 (자료 요청 링크 발송용)"
        type="email"
        error={state.fieldErrors?.email}
      />
      <Field
        id="phone"
        label="연락처"
        type="tel"
        error={state.fieldErrors?.phone}
      />

      <div className="space-y-1.5">
        <Label htmlFor="notes">메모</Label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {state.fieldErrors?.notes ? (
          <p className="text-xs text-red-600 dark:text-red-400">
            {state.fieldErrors.notes}
          </p>
        ) : null}
      </div>

      {state.error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>
      ) : null}

      <div className="flex gap-2 pt-2">
        <Button type="submit" disabled={pending}>
          {pending ? "저장 중..." : "저장"}
        </Button>
      </div>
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
