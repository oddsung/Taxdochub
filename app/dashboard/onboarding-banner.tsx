import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { OnboardingStep } from "@/lib/db/repos/stats";

interface StepDef {
  key: Exclude<OnboardingStep, "done">;
  label: string;
}

const STEPS: StepDef[] = [
  { key: "add_client", label: "클라이언트 등록" },
  { key: "send_request", label: "자료 요청 보내기" },
  { key: "wait_for_client", label: "클라이언트 인증·수집" },
  { key: "download_zip", label: "ZIP 다운로드" },
];

const CTA: Record<
  Exclude<OnboardingStep, "done">,
  { href: string; label: string; hint: string }
> = {
  add_client: {
    href: "/dashboard/clients/new",
    label: "+ 클라이언트 추가",
    hint: "먼저 자료를 받을 클라이언트를 등록하세요.",
  },
  send_request: {
    href: "/dashboard/clients",
    label: "자료 요청 만들기",
    hint: "클라이언트를 골라 자료 요청 링크를 생성하세요.",
  },
  wait_for_client: {
    href: "/dashboard/clients",
    label: "진행 상황 보기",
    hint: "클라이언트의 인증·업로드를 기다리는 중입니다.",
  },
  download_zip: {
    href: "/dashboard/clients",
    label: "완료 세션 확인",
    hint: "수집 완료된 세션에서 ZIP을 내려받으세요.",
  },
};

export function OnboardingBanner({ step }: { step: OnboardingStep }) {
  if (step === "done") return null;
  const cta = CTA[step];
  const activeIdx = STEPS.findIndex((s) => s.key === step);

  return (
    <Card className="border-emerald-200 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20">
      <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            시작 가이드
          </p>
          <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-200">
            {cta.hint}
          </p>
          <ol className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {STEPS.map((s, i) => {
              const done = i < activeIdx;
              const active = i === activeIdx;
              return (
                <li key={s.key} className="flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-medium tabular-nums",
                      done &&
                        "border-emerald-500 bg-emerald-500 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-emerald-950",
                      active &&
                        "border-emerald-600 bg-white text-emerald-700 dark:border-emerald-400 dark:bg-zinc-900 dark:text-emerald-300",
                      !done &&
                        !active &&
                        "border-zinc-300 bg-white text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-500"
                    )}
                  >
                    {done ? "✓" : i + 1}
                  </span>
                  <span
                    className={cn(
                      done && "text-zinc-500 line-through",
                      active &&
                        "font-medium text-zinc-900 dark:text-zinc-100",
                      !done &&
                        !active &&
                        "text-zinc-400 dark:text-zinc-500"
                    )}
                  >
                    {s.label}
                  </span>
                  {i < STEPS.length - 1 ? (
                    <span className="text-zinc-300 dark:text-zinc-700">→</span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
        <Link
          href={cta.href}
          className={cn(buttonVariants(), "shrink-0")}
        >
          {cta.label}
        </Link>
      </CardContent>
    </Card>
  );
}
