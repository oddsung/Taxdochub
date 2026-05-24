"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  createRequestAction,
  type RequestFormState,
} from "./session-actions";
import {
  DOCUMENT_CATALOG,
  AUTO_DOCUMENT_KEYS,
  documentKey,
  type DocumentDefinition,
} from "@/lib/documents/catalog";

const initialState: RequestFormState = {};
const currentYear = new Date().getFullYear();

export function RequestForm({ clientId }: { clientId: string }) {
  const [state, action, pending] = useActionState(
    createRequestAction,
    initialState
  );
  // 기본: 자동 6종 모두 체크, 수동은 비체크 (세무사가 필요한 것만 선택)
  const [selected, setSelected] = useState<Set<string>>(
    new Set(AUTO_DOCUMENT_KEYS)
  );

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const autoDocs = DOCUMENT_CATALOG.filter((d) => d.mode === "auto");
  const manualDocs = DOCUMENT_CATALOG.filter((d) => d.mode === "manual");

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="clientId" value={clientId} />

      <div className="space-y-1.5">
        <Label htmlFor="taxYear">귀속 연도</Label>
        <Input
          id="taxYear"
          name="taxYear"
          type="number"
          min={2000}
          max={currentYear}
          defaultValue={currentYear - 1}
          required
          className="w-32"
        />
        {state.fieldErrors?.taxYear ? (
          <p className="text-xs text-red-600">{state.fieldErrors.taxYear}</p>
        ) : null}
      </div>

      <DocSection
        title="자동 수집 (CODEF 연동)"
        hint="클라이언트가 간편인증 한 번이면 자동으로 수집됩니다."
        docs={autoDocs}
        selected={selected}
        toggle={toggle}
      />

      <DocSection
        title="수동 업로드 요청"
        hint="자동 수집이 불가능한 항목입니다. 클라이언트가 PDF·엑셀·사진을 직접 업로드합니다."
        docs={manualDocs}
        selected={selected}
        toggle={toggle}
      />

      {state.fieldErrors?.documentKeys ? (
        <p className="text-xs text-red-600">
          {state.fieldErrors.documentKeys}
        </p>
      ) : null}
      {state.error ? (
        <p className="text-sm text-red-600">{state.error}</p>
      ) : null}

      <Button type="submit" disabled={pending || selected.size === 0}>
        {pending ? "생성 중..." : `자료 요청 링크 생성 (${selected.size}개 항목)`}
      </Button>
    </form>
  );
}

function DocSection({
  title,
  hint,
  docs,
  selected,
  toggle,
}: {
  title: string;
  hint: string;
  docs: DocumentDefinition[];
  selected: Set<string>;
  toggle: (key: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-zinc-500">{hint}</p>
      </div>
      <div className="space-y-1.5 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
        {docs.map((d) => {
          const key = documentKey(d);
          const isChecked = selected.has(key);
          return (
            <label
              key={key}
              className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-900"
            >
              <input
                type="checkbox"
                name="documentKeys"
                value={key}
                checked={isChecked}
                onChange={() => toggle(key)}
                className="mt-1"
              />
              <span className="flex-1 text-sm">
                <span className="font-medium">{d.label}</span>
                <span className="ml-2 text-xs text-zinc-500">
                  {d.institution}
                </span>
                <span className="block text-xs text-zinc-500">
                  {d.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
