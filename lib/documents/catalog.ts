import type { Category } from "@/lib/db/types";

export type CollectionMode = "auto" | "manual";

export interface DocumentDefinition {
  category: Category;
  documentType: string;
  institution: string;
  label: string;
  description: string;
  fileExtension: "pdf" | "xlsx" | "txt";
  /** auto = CODEF/스크래핑 자동 수집, manual = 클라이언트 PDF 업로드 */
  mode: CollectionMode;
  /** 수동 업로드 허용 MIME 타입 (mode==='manual' only) */
  acceptedMime?: readonly string[];
}

// MVP P0 — 자동 수집을 검증할 6종 서류 (계획서 3.1)
const AUTO_DOCUMENTS: DocumentDefinition[] = [
  // ⚠️ 근로소득 지급명세서는 CODEF 비회원 모드 미지원 (검증: CF-11021).
  // MVP 범위에선 자동 불가 → 수동 업로드로 분류.
  // (장기적으로 CODEF 회원 모드 도입 시 자동 전환 가능 — endpoints.ts에 매핑 보존)
  {
    category: "hometax",
    documentType: "earnings_proof",
    institution: "국세청 홈택스",
    label: "소득금액증명원",
    description: "본인의 모든 소득 유형(근로·사업·연금 등) 합산본 (XML/JSON)",
    fileExtension: "pdf",
    mode: "auto",
  },
  {
    category: "hometax",
    documentType: "year_end_simplified",
    institution: "국세청 홈택스",
    label: "연말정산 간소화 자료",
    description: "의료비·보험료·교육비 등 공제 항목",
    fileExtension: "pdf",
    mode: "auto",
  },
  {
    category: "hometax",
    documentType: "filing_guide",
    institution: "국세청 홈택스",
    label: "종합소득세 신고 안내문",
    description: "신고 유형 안내",
    fileExtension: "pdf",
    mode: "auto",
  },
  {
    category: "bank",
    documentType: "transaction_history",
    institution: "사업용 계좌",
    label: "사업용 계좌 거래내역",
    description: "1년치 입출금 내역 (엑셀)",
    fileExtension: "xlsx",
    mode: "auto",
  },
  {
    category: "card",
    documentType: "billing_history",
    institution: "사업용 카드",
    label: "사업용 신용카드 사용내역",
    description: "1년치 청구·승인 내역 (엑셀)",
    fileExtension: "xlsx",
    mode: "auto",
  },
  {
    category: "gov24",
    documentType: "resident_registration",
    institution: "정부24",
    label: "주민등록등본",
    description: "기본증명서",
    fileExtension: "pdf",
    mode: "auto",
  },
  {
    category: "witax",
    documentType: "imposition_details",
    institution: "위택스",
    label: "지방세 부과내역",
    description: "취득세·재산세·자동차세 등 본인 부과 지방세 일람",
    fileExtension: "pdf",
    mode: "auto",
  },
  // ⚠️ 건강보험공단 보험료 납부확인은 CODEF 비회원 모드 미지원 (검증: CF-11021).
  // MANUAL_DOCUMENTS로 이전. endpoints.ts 매핑은 보존 (회원 모드 도입 시 재활용).
];

// 계획서 3.3 — 자동 수집 불가, 클라이언트가 직접 PDF/엑셀 업로드
const MANUAL_DOCUMENTS: DocumentDefinition[] = [
  {
    category: "manual",
    documentType: "payment_record_work",
    institution: "직접 업로드 (홈택스)",
    label: "근로소득 지급명세서",
    description:
      "CODEF 비회원 모드 미지원. 홈택스 → 지급명세서 메뉴에서 직접 PDF 다운로드 후 업로드",
    fileExtension: "pdf",
    mode: "manual",
    acceptedMime: ["application/pdf", "image/jpeg", "image/png"],
  },
  {
    category: "manual",
    documentType: "nhis_insurance_payment",
    institution: "직접 업로드 (건강보험공단)",
    label: "보험료 납부확인서 (종소세용)",
    description:
      "CODEF 비회원 모드 미지원. 건강보험공단 사이트 → 증명서 발급 → 보험료 납부확인서 (사용목적: 종합소득세 신고용)",
    fileExtension: "pdf",
    mode: "manual",
    acceptedMime: ["application/pdf", "image/jpeg", "image/png"],
  },
  {
    category: "manual",
    documentType: "lease_agreement",
    institution: "직접 업로드",
    label: "사업장 임대차계약서",
    description: "임대 계약 PDF 또는 사진 (JPG/PNG)",
    fileExtension: "pdf",
    mode: "manual",
    acceptedMime: [
      "application/pdf",
      "image/jpeg",
      "image/png",
    ],
  },
  {
    category: "manual",
    documentType: "year_end_inventory",
    institution: "직접 업로드",
    label: "12월 31일 재고현황",
    description: "재고 수량·평가액 엑셀 또는 PDF",
    fileExtension: "xlsx",
    mode: "manual",
    acceptedMime: [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
      "application/pdf",
    ],
  },
  {
    category: "manual",
    documentType: "asset_acquisition",
    institution: "직접 업로드",
    label: "자산취득 계약서",
    description: "고정자산 취득 관련 계약서 (해당 시)",
    fileExtension: "pdf",
    mode: "manual",
    acceptedMime: [
      "application/pdf",
      "image/jpeg",
      "image/png",
    ],
  },
  {
    category: "manual",
    documentType: "other",
    institution: "직접 업로드",
    label: "기타 첨부 자료",
    description: "벤처인증서·정부지원금 약정서 등 (선택)",
    fileExtension: "pdf",
    mode: "manual",
    acceptedMime: [
      "application/pdf",
      "image/jpeg",
      "image/png",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
  },
];

export const DOCUMENT_CATALOG: DocumentDefinition[] = [
  ...AUTO_DOCUMENTS,
  ...MANUAL_DOCUMENTS,
];

export const AUTO_DOCUMENT_KEYS = AUTO_DOCUMENTS.map(documentKey);
export const MANUAL_DOCUMENT_KEYS = MANUAL_DOCUMENTS.map(documentKey);

export function getDocumentByKey(
  category: Category,
  documentType: string
): DocumentDefinition | undefined {
  return DOCUMENT_CATALOG.find(
    (d) => d.category === category && d.documentType === documentType
  );
}

export function documentKey(d: { category: string; documentType: string }) {
  return `${d.category}.${d.documentType}`;
}
