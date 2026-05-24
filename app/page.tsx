import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DOCUMENT_CATALOG } from "@/lib/documents/catalog";
import { BetaForm } from "./beta-form";

export default function Home() {
  const autoCount = DOCUMENT_CATALOG.filter((d) => d.mode === "auto").length;
  const manualCount = DOCUMENT_CATALOG.filter((d) => d.mode === "manual").length;

  return (
    <main className="flex flex-1 flex-col items-center">
      {/* ---------- Hero ---------- */}
      <section className="w-full max-w-3xl px-6 py-20">
        <p className="text-sm font-medium uppercase tracking-wider text-zinc-500">
          TaxDocHub · 베타
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
          매년 5월,
          <br />
          클라이언트 자료 독촉은 그만.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-zinc-600 dark:text-zinc-400">
          세무사가 링크 한 번 보내면, 클라이언트(개인사업자)가 종합소득세 신고에
          필요한 자료를 직접 수집해 보내드립니다. 누락 추적, 표준 폴더 정리,
          ZIP 다운로드까지 한 곳에서.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <a
            href="#beta"
            className={cn(buttonVariants({ size: "lg" }))}
          >
            베타 신청
          </a>
          <Link
            href="/login"
            className={cn(buttonVariants({ size: "lg", variant: "outline" }))}
          >
            세무사 로그인
          </Link>
        </div>
        <p className="mt-12 text-xs text-zinc-500">
          ⓘ 본 서비스는 세무 신고 자료의 수집·정리만 제공합니다. 세무 대리·신고
          업무는 제공하지 않습니다.
        </p>
      </section>

      {/* ---------- Pain ---------- */}
      <section className="w-full border-y border-zinc-100 bg-zinc-50/50 dark:border-zinc-900 dark:bg-zinc-950/50">
        <div className="mx-auto max-w-4xl px-6 py-16">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            왜 필요한가
          </h2>
          <p className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            매년 5월, 동일한 작업이 반복됩니다.
          </p>
          <div className="mt-10 grid gap-6 sm:grid-cols-3">
            <Pain
              title="개별 독촉"
              body="클라이언트마다 카카오·문자·전화로 자료 요청을 반복합니다. 누가 무엇을 보냈는지 추적도 수기로."
            />
            <Pain
              title="파편화된 형식"
              body="홈택스 PDF, 위택스 캡처, 은행 엑셀… 받아도 정리하는 데 또 시간이 듭니다."
            />
            <Pain
              title="누락 발견의 늦음"
              body="신고 직전에야 빠진 항목이 보이고, 다시 클라이언트에게 연락하는 악순환."
            />
          </div>
        </div>
      </section>

      {/* ---------- How it works ---------- */}
      <section className="w-full max-w-4xl px-6 py-20">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          어떻게 동작하나
        </h2>
        <p className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
          링크 한 번이면 끝납니다.
        </p>
        <div className="mt-10 grid gap-6 sm:grid-cols-3">
          <Step n="01" title="클라이언트 등록">
            이름·연락처·사업자번호만으로 1분 안에 등록.
          </Step>
          <Step n="02" title="자료 요청 링크 발송">
            클라이언트가 클릭만 하면 카카오톡 간편인증으로 자동 수집을 시작합니다.
          </Step>
          <Step n="03" title="결과 자동 정리">
            발급기관별 폴더 + 인덱스 README가 포함된 ZIP을 즉시 다운로드.
          </Step>
        </div>
      </section>

      {/* ---------- Coverage ---------- */}
      <section className="w-full border-t border-zinc-100 bg-zinc-50/50 dark:border-zinc-900 dark:bg-zinc-950/50">
        <div className="mx-auto max-w-4xl px-6 py-16">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            지원 자료
          </h2>
          <p className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
            종소세 신고에 필요한 {DOCUMENT_CATALOG.length}개 자료.
          </p>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-600 dark:text-zinc-400">
            자동 수집 <strong>{autoCount}개</strong>,
            직접 업로드 <strong>{manualCount}개</strong>.
            정부24·홈택스·위택스 등 공공기관 자료는 클라이언트의 카카오톡 간편인증으로 수집되며,
            자동이 어려운 임대차계약서·재고현황 등은 클라이언트가 직접 업로드합니다.
          </p>
          <p className="mt-4 text-xs text-zinc-500">
            전체 목록은 가입 후 대시보드에서 확인하실 수 있습니다.
          </p>
        </div>
      </section>

      {/* ---------- Trust ---------- */}
      <section className="w-full max-w-4xl px-6 py-20">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          보안 원칙
        </h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Trust title="평문 저장 금지">
            인증 정보·주민번호는 RSA 암호화 후 메모리에서만 임시 사용,
            디스크·로그에 기록하지 않습니다.
          </Trust>
          <Trust title="다운로드 즉시 파기">
            세무사가 ZIP을 받은 직후 원본 파일은 디스크에서 자동 삭제됩니다.
          </Trust>
          <Trust title="세션 만료 후 자동 정리">
            세무사가 받지 않은 자료도 7일 후 sweeper로 자동 파기됩니다.
          </Trust>
        </div>
      </section>

      {/* ---------- Beta form ---------- */}
      <section
        id="beta"
        className="w-full border-t border-zinc-100 bg-zinc-50/50 dark:border-zinc-900 dark:bg-zinc-950/50"
      >
        <div className="mx-auto max-w-2xl px-6 py-20">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            베타 모집 중
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            첫 베타 세무사를 찾고 있습니다.
          </h2>
          <p className="mt-4 text-sm leading-7 text-zinc-600 dark:text-zinc-400">
            베타 기간 무료로 제공되며, 함께 사용 흐름을 다듬어주실 분을
            찾습니다. 신청서를 남겨주시면 영업일 기준 2일 내로 회신드립니다.
          </p>
          <div className="mt-8">
            <BetaForm />
          </div>
        </div>
      </section>

      {/* ---------- Footer ---------- */}
      <footer className="w-full border-t border-zinc-100 dark:border-zinc-900">
        <div className="mx-auto flex max-w-4xl flex-col gap-4 px-6 py-10 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 TaxDocHub · 베타</p>
          <nav className="flex gap-4">
            <Link href="/terms" className="hover:text-zinc-900 dark:hover:text-zinc-100">
              이용약관
            </Link>
            <Link href="/privacy" className="hover:text-zinc-900 dark:hover:text-zinc-100">
              개인정보처리방침
            </Link>
            <a
              href="mailto:beta@taxdochub.io"
              className="hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              문의
            </a>
          </nav>
        </div>
      </footer>
    </main>
  );
}

function Pain({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
        {title}
      </p>
      <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        {body}
      </p>
    </div>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
        Step {n}
      </p>
      <h3 className="mt-2 text-base font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-400">
        {children}
      </p>
    </div>
  );
}

function Trust({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        {title}
      </p>
      <p className="mt-2 text-xs leading-5 text-zinc-600 dark:text-zinc-400">
        {children}
      </p>
    </div>
  );
}
