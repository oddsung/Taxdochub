"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { createClient, deleteClient } from "@/lib/db/repos/client";

const CreateClientSchema = z.object({
  name: z.string().min(1, "이름을 입력해주세요.").max(60),
  email: z
    .string()
    .email("이메일 형식이 올바르지 않습니다.")
    .optional()
    .or(z.literal("")),
  phone: z.string().max(20).optional().or(z.literal("")),
  businessNumber: z
    .string()
    .regex(/^[0-9-]*$/, "사업자번호는 숫자와 하이픈만 사용 가능합니다.")
    .max(15)
    .optional()
    .or(z.literal("")),
  notes: z.string().max(500).optional().or(z.literal("")),
});

export type ClientFormState = {
  /** Set when the create succeeded — form switches to a "client name added" toast + navigates. */
  ok?: { name: string };
  error?: string;
  fieldErrors?: Record<string, string>;
};

export async function createClientAction(
  _prev: ClientFormState,
  formData: FormData
): Promise<ClientFormState> {
  const session = await requireSession();

  const raw = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    businessNumber: String(formData.get("businessNumber") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  };

  const parsed = CreateClientSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  createClient({
    taxAccountantId: session.accountantId,
    name: parsed.data.name,
    email: parsed.data.email || null,
    phone: parsed.data.phone || null,
    businessNumber: parsed.data.businessNumber || null,
    notes: parsed.data.notes || null,
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/clients");
  return { ok: { name: parsed.data.name } };
}

export async function deleteClientAction(formData: FormData) {
  const session = await requireSession();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  deleteClient(id, session.accountantId);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/clients");
  redirect("/dashboard/clients");
}
