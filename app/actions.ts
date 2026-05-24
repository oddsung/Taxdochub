"use server";

import { z } from "zod";
import { notifyBetaApplication } from "@/lib/email/leads";

const BetaApplicationSchema = z.object({
  name: z.string().min(1, "이름을 입력해주세요.").max(60),
  email: z.string().email("이메일 형식이 올바르지 않습니다."),
  firmName: z.string().max(120).optional().or(z.literal("")),
  expectedClients: z.string().max(40).optional().or(z.literal("")),
  message: z.string().max(1000).optional().or(z.literal("")),
});

export type BetaFormState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
};

export async function submitBetaApplicationAction(
  _prev: BetaFormState,
  formData: FormData
): Promise<BetaFormState> {
  const raw = {
    name: String(formData.get("name") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
    firmName: String(formData.get("firmName") ?? "").trim(),
    expectedClients: String(formData.get("expectedClients") ?? "").trim(),
    message: String(formData.get("message") ?? "").trim(),
  };

  const parsed = BetaApplicationSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  const result = await notifyBetaApplication({
    name: parsed.data.name,
    email: parsed.data.email,
    firmName: parsed.data.firmName || null,
    expectedClients: parsed.data.expectedClients || null,
    message: parsed.data.message || null,
    submittedAt: new Date(),
  });

  if (!result.ok) {
    return { error: "신청 접수에 실패했습니다. 잠시 후 다시 시도해주세요." };
  }
  return { ok: true };
}
