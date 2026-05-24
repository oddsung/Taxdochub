"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { safeRedirectTarget } from "@/lib/auth/safe-redirect";
import {
  createAccountant,
  getAccountantByEmail,
} from "@/lib/db/repos/tax-accountant";

const RegisterSchema = z
  .object({
    email: z.string().email("이메일 형식이 올바르지 않습니다."),
    password: z
      .string()
      .min(8, "비밀번호는 최소 8자 이상이어야 합니다.")
      .max(128),
    confirmPassword: z.string(),
    name: z.string().min(1, "이름을 입력해주세요.").max(60),
    firmName: z.string().max(120).optional().or(z.literal("")),
    termsAccepted: z.literal("on", {
      message: "이용약관 및 개인정보처리방침에 동의해주세요.",
    }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "비밀번호가 일치하지 않습니다.",
    path: ["confirmPassword"],
  });

const LoginSchema = z.object({
  email: z.string().email("이메일 형식이 올바르지 않습니다."),
  password: z.string().min(1, "비밀번호를 입력해주세요."),
});

export type AuthFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
};

export async function registerAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
    name: String(formData.get("name") ?? ""),
    firmName: String(formData.get("firmName") ?? ""),
    termsAccepted: String(formData.get("termsAccepted") ?? ""),
  };

  const parsed = RegisterSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  const existing = getAccountantByEmail(parsed.data.email);
  if (existing) {
    return { fieldErrors: { email: "이미 가입된 이메일입니다." } };
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const accountant = createAccountant({
    email: parsed.data.email,
    passwordHash,
    name: parsed.data.name,
    firmName: parsed.data.firmName || null,
  });

  const session = await getSession();
  session.accountantId = accountant.id;
  session.email = accountant.email;
  session.name = accountant.name;
  await session.save();

  redirect(safeRedirectTarget(String(formData.get("next") ?? "")));
}

export async function loginAction(
  _prev: AuthFormState,
  formData: FormData
): Promise<AuthFormState> {
  const raw = {
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  };

  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  const accountant = getAccountantByEmail(parsed.data.email);
  if (!accountant) {
    return { error: "이메일 또는 비밀번호가 올바르지 않습니다." };
  }

  const ok = await verifyPassword(parsed.data.password, accountant.password_hash);
  if (!ok) {
    return { error: "이메일 또는 비밀번호가 올바르지 않습니다." };
  }

  const session = await getSession();
  session.accountantId = accountant.id;
  session.email = accountant.email;
  session.name = accountant.name;
  await session.save();

  redirect(safeRedirectTarget(String(formData.get("next") ?? "")));
}

export async function logoutAction() {
  const session = await getSession();
  session.destroy();
  redirect("/login");
}
