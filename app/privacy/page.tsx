import Link from "next/link";

export const metadata = { title: "개인정보처리방침 — TaxDocHub" };

export default function PrivacyPage() {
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
          개인정보처리방침
        </h1>
        <p className="mt-2 text-xs text-zinc-500">최종 수정: 2026-05-24 (베타)</p>
      </header>

      <Section title="1. 수집 항목">
        <p className="font-medium">세무사 (가입자)</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>이름, 이메일, 소속(선택), 비밀번호(해시)</li>
        </ul>
        <p className="mt-3 font-medium">클라이언트 (개인사업자)</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>이름, 연락처(선택), 사업자번호(선택), 메모(선택)</li>
          <li>자료 수집 과정에서 일시적으로: 주민등록번호(앞 6자리 + 뒤 7자리 RSA 암호화), 주소, 간편인증/공동인증서 식별 정보</li>
          <li>공공 API에서 수신한 자료 파일 (PDF·JSON·XLSX 등)</li>
        </ul>
      </Section>

      <Section title="2. 수집 목적">
        <ul className="list-disc space-y-1 pl-5">
          <li>세무사 계정 인증 및 클라이언트 자료 수집 위임 처리</li>
          <li>공공 API 호출을 통한 종합소득세 신고 보조 자료 자동 수집</li>
          <li>수집 결과의 통계·실패 진단 (사업 운영 목적)</li>
        </ul>
      </Section>

      <Section title="3. 보유 및 파기">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>인증 정보 (간편인증·인증서)</strong>: 메모리 내에서만 RSA 암호화 상태로 30분간 유지, 디스크·로그에 기록되지 않습니다.</li>
          <li><strong>주민등록번호 뒤 7자리</strong>: 수집 호출 시점에만 RSA 암호화 상태로 사용, 호출 종료 시 메모리에서 제거.</li>
          <li><strong>수집된 자료 파일</strong>: 세무사가 ZIP을 다운로드한 직후 즉시 파기. 다운로드 없이 방치된 경우에도 세션 만료(기본 7일) 후 자동 파기.</li>
          <li><strong>이벤트 로그 (수집 시간·성공/실패·발급기관)</strong>: PII를 제외한 운영 통계 목적으로 보관.</li>
          <li>세무사 계정은 가입자가 탈퇴 요청 시 즉시 삭제됩니다.</li>
        </ul>
      </Section>

      <Section title="4. 제3자 제공·위탁">
        <p>자료 수집을 위해 다음 외부 서비스에 호출이 발생합니다:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>CODEF (㈜쿠콘)</strong>: 정부24·국세청 홈택스·위택스·건강보험공단 등 공공 API에 대한 통합 호출 위임. 인증 정보와 주민등록번호는 CODEF의 공개키로 암호화되어 전달됩니다.</li>
          <li><strong>Resend</strong>: 세션 완료 알림 이메일 발송. 세무사 이메일과 클라이언트 이름·세션 요약만 전달됩니다.</li>
        </ul>
        <p className="mt-3">위 외에 광고·분석 등 다른 목적의 제3자 제공은 일절 없습니다.</p>
      </Section>

      <Section title="5. 이용자의 권리">
        세무사는 언제든지 자신과 자신이 등록한 클라이언트의 정보 열람·수정·삭제를 요청할 수
        있습니다. 클라이언트 본인이 자신의 자료 삭제를 요청하는 경우에는 위임 세무사를 통해
        요청해주시기 바랍니다.
      </Section>

      <Section title="6. 보안 조치">
        <ul className="list-disc space-y-1 pl-5">
          <li>비밀번호는 bcrypt(12라운드)로 해시 저장</li>
          <li>인증 정보·주민번호는 평문 디스크 저장 금지, 메모리 내 RSA 암호화</li>
          <li>세션 쿠키는 HttpOnly + SameSite=Lax + Secure(운영) 설정</li>
          <li>수집 자료는 다운로드 직후 + 정기 sweeper(30분 주기)로 다중 파기</li>
        </ul>
      </Section>

      <Section title="7. 베타 단계 고지">
        본 서비스는 베타 단계로, 처리방침이 변경될 수 있습니다. 중요한 변경 사항(보유
        기간·제3자 제공 범위 등)은 변경 7일 전 이메일로 안내합니다.
      </Section>

      <p className="border-t border-zinc-200 pt-6 text-xs text-zinc-500 dark:border-zinc-800">
        개인정보 관련 문의:{" "}
        <a href="mailto:privacy@taxdochub.io" className="underline">
          privacy@taxdochub.io
        </a>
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
