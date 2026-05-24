/**
 * CODEF endpoint paths per (category, documentType).
 * Add more as we wire each P0 document.
 */

export interface CodefEndpoint {
  category: string;
  documentType: string;
  /** Path relative to CODEF base URL. Demo and prod paths are identical. */
  path: string;
  /** Default organization code (CODEF spec) */
  organization: string;
}

export const CODEF_ENDPOINTS: CodefEndpoint[] = [
  {
    category: "gov24",
    documentType: "resident_registration",
    path: "/v1/kr/public/mw/resident-registration-copy/issuance",
    organization: "0001",
  },
  {
    category: "hometax",
    documentType: "filing_guide",
    path: "/v1/kr/public/nt/tax-return/aggregate-income-tax",
    organization: "0004",
  },
  {
    category: "hometax",
    documentType: "payment_record",
    path: "/v1/kr/public/nt/proof-issue/paystatement-income",
    organization: "0001",
  },
  {
    category: "hometax",
    documentType: "earnings_proof",
    path: "/v1/kr/public/nt/proof-issue/proof-income",
    organization: "0001",
  },
  {
    category: "hometax",
    documentType: "year_end_simplified",
    path: "/v1/kr/public/nt/etc-yearend-tax/income-tax-credit",
    organization: "0004",
  },
  {
    category: "witax",
    documentType: "imposition_details",
    path: "/v1/kr/public/wt/local-tax/imposition-details",
    organization: "0001",
  },
  {
    category: "nhis",
    documentType: "insurance_payment",
    path: "/v1/kr/public/pp/nhis-insurance-payment/confirmation",
    organization: "0002",
  },
  // To be added in subsequent rounds:
  //  - bank   / transaction_history
  //  - card   / billing_history
];

export function getEndpoint(
  category: string,
  documentType: string
): CodefEndpoint | undefined {
  return CODEF_ENDPOINTS.find(
    (e) => e.category === category && e.documentType === documentType
  );
}
