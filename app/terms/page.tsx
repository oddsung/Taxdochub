import Link from "next/link";

export const metadata = { title: "이용약관 — TaxDocHub" };

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-2xl space-y-6 px-6 py-12 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
      <header>
        <Link
          href="/"
          className="text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          TaxDocHub
        </Link>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          이용약관
        </h1>
        <p className="mt-2 text-xs text-zinc-500">최종 수정: 2026-05-24 (베타)</p>
      </header>

      <Section title="1. 서비스 소개">
        TaxDocHub(이하 “서비스”)는 세무사가 위임받은 클라이언트의 종합소득세 신고
        자료를 공공 API를 통해 자동 수집·정리하기 위한 도구입니다. 본 서비스는
        베타 단계로, 기능과 약관이 사전 고지 없이 변경될 수 있습니다.
      </Section>

      <Section title="2. 이용 자격">
        본 서비스는 한국세무사회에 등록된 세무사를 주된 이용자로 하며, 가입 시
        제공한 정보가 사실임을 전제로 합니다. 허위 가입이 확인될 경우 즉시 계정이
        삭제될 수 있습니다.
      </Section>

      <Section title="3. 클라이언트 동의 책임">
        세무사 이용자는 본 서비스를 통해 클라이언트의 인증 정보·금융 자료·세무
        자료를 수집하기 전, <strong>클라이언트로부터 자료 수집 위임에 대한
        서면 또는 전자적 동의</strong>를 직접 받을 책임이 있습니다. 운영자는
        해당 동의 절차의 적법성에 관여하지 않습니다.
      </Section>

      <Section title="4. 베타 단계 제한">
        <ul className="list-disc space-y-1 pl-5">
          <li>가동률(SLA)을 보장하지 않으며 예고 없는 중단·재시작이 있을 수 있습니다.</li>
          <li>일부 자료는 자동 수집 실패 시 클라이언트의 직접 업로드로 대체됩니다.</li>
          <li>저장된 데이터는 보안 정책에 따라 단기간만 유지됩니다 (개인정보처리방침 참조).</li>
        </ul>
      </Section>

      <Section title="5. 금지 행위">
        타인 명의 도용, 권한 없는 자료 수집, 자동화된 대량 호출, 서비스 무단 복제·재배포
        는 금지되며 위반 시 계정이 즉시 정지됩니다.
      </Section>

      <Section title="6. 면책">
        본 서비스는 공공 API의 응답을 가공·중개하며, 원천 데이터의 오류·지연으로
        인한 손해에 대해서는 책임지지 않습니다. 또한 수집된 자료를 바탕으로 한
        세무 신고의 최종 책임은 이용자(세무사)에게 있습니다.
      </Section>

      <Section title="7. 약관 변경">
        본 약관이 변경되는 경우 변경 사항을 서비스 내 공지로 7일 전 안내합니다.
        변경 이후 서비스 이용은 변경된 약관에 대한 동의로 간주됩니다.
      </Section>

      <p className="border-t border-zinc-200 pt-6 text-xs text-zinc-500 dark:border-zinc-800">
        문의는 <a href="mailto:beta@taxdochub.io" className="underline">beta@taxdochub.io</a>로
        부탁드립니다.
      </p>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{title}</h2>
      <div>{children}</div>
    </section>
  );
}
