/**
 * Authentication methods supported per document category.
 * Mirrors what CODEF accepts for each institution.
 *
 * loginTypeLevel mapping verified from official CODEF docs
 * (주민등록등본 교부 API, 2026-05-15 spec).
 */

export type AuthMethod = "simple_auth" | "cert";

export interface SimpleAuthProvider {
  /** UI/internal id */
  id: string;
  /** CODEF loginTypeLevel value */
  codefLoginTypeLevel: string;
  label: string;
  description?: string;
  /** true ⇒ telecom field is required (CODEF spec) */
  needsTelecom?: boolean;
  /**
   * 실 CODEF 호출로 검증 완료된 수단인지 표시.
   * false인 수단은 UI에 "베타" 배지로 표시되며, 검증되는 즉시 true로 전환.
   * 모든 수단이 같은 코드 경로(loginTypeLevel만 다름)라 동작할 가능성이 크지만,
   * 첫 베타 클라이언트가 실패 경험하는 걸 막기 위해 명시.
   */
  verified: boolean;
}

/**
 * 간편인증 제공자.
 *
 * 1~8은 CODEF의 모든 공공 API에서 동일 매핑.
 * 9·10·11번은 endpoint별로 의미가 달라(예: gov24 9=하나, hometax 9=뱅크샐러드),
 * MVP에선 endpoint-agnostic하게 안전한 7개만 노출. 하나/NH/우리/뱅크샐러드는
 * 각 endpoint를 본격 운영할 때 endpoint-별 매핑 테이블로 분리.
 *
 * 검증 현황: 카카오톡만 등본·신고안내문·소득금액증명원·연말정산·지방세 5종에서
 * 실 CODEF 호출 성공 확인 (2026-05-24). 나머지 6종은 코드 경로 존재하지만 미검증.
 */
export const SIMPLE_AUTH_PROVIDERS: SimpleAuthProvider[] = [
  { id: "kakao", codefLoginTypeLevel: "1", label: "카카오톡 인증", description: "가장 많이 쓰이는 방식", verified: true },
  { id: "samsungpass", codefLoginTypeLevel: "3", label: "삼성패스", verified: false },
  { id: "kbmobile", codefLoginTypeLevel: "4", label: "KB모바일 인증서", verified: false },
  { id: "pass", codefLoginTypeLevel: "5", label: "PASS (통신3사)", description: "SKT·KT·LG U+", needsTelecom: true, verified: false },
  { id: "naver", codefLoginTypeLevel: "6", label: "네이버 인증서", verified: false },
  { id: "shinhan", codefLoginTypeLevel: "7", label: "신한인증서", verified: false },
  { id: "toss", codefLoginTypeLevel: "8", label: "토스 인증서", verified: false },
];

export interface Telecom {
  id: string;
  /** CODEF telecom value */
  codefValue: string;
  label: string;
}

export const TELECOMS: Telecom[] = [
  { id: "skt", codefValue: "0", label: "SKT (알뜰폰 포함)" },
  { id: "kt", codefValue: "1", label: "KT (알뜰폰 포함)" },
  { id: "lgu", codefValue: "2", label: "LG U+ (알뜰폰 포함)" },
];

/**
 * 카테고리별 지원 인증 수단.
 * - hometax/gov24/witax/nhis: 간편인증 가능 (대부분 공동인증서도 가능)
 * - bank/card: 보통 공동인증서 또는 ID/PW (간편인증 미지원 기관 많음)
 */
export const AUTH_METHODS_BY_CATEGORY: Record<string, AuthMethod[]> = {
  hometax: ["simple_auth", "cert"],
  gov24: ["simple_auth", "cert"],
  witax: ["simple_auth", "cert"],
  nhis: ["simple_auth", "cert"],
  bank: ["cert"],
  card: ["cert"],
  manual: [],
};

export function getSimpleAuthProvider(id: string): SimpleAuthProvider | undefined {
  return SIMPLE_AUTH_PROVIDERS.find((p) => p.id === id);
}

export function getTelecom(id: string): Telecom | undefined {
  return TELECOMS.find((t) => t.id === id);
}
