import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { getCredentials } from "@/lib/codef/credentials-store";
import { getCodefAccessToken } from "@/lib/codef/auth";
import { encryptForCodef } from "@/lib/codef/keys";
import { callCodef, CodefError } from "@/lib/codef/http";
import { getEndpoint } from "@/lib/codef/endpoints";
import { getSessionById } from "@/lib/db/repos/collection-session";
import { getDocumentByKey } from "@/lib/documents/catalog";
import type {
  CodefProvider,
  CollectionInput,
  CollectionResult,
} from "@/lib/codef/provider";

const CODE_OK = "CF-00000";
const CODE_TWO_WAY = "CF-03002";

interface TwoWayResp {
  continue2Way?: boolean;
  method?: string;
  jobIndex?: number;
  threadIndex?: number;
  jti?: string;
  twoWayTimestamp?: number;
  extraInfo?: unknown;
}

export class RealCodefProvider implements CodefProvider {
  readonly name = "codef-real";

  async collect(input: CollectionInput): Promise<CollectionResult> {
    await getCodefAccessToken(); // fail fast if creds broken

    const endpoint = getEndpoint(input.category, input.documentType);
    if (!endpoint) {
      throw new Error(
        `RealCodefProvider: ${input.category}/${input.documentType}는 아직 연동되지 않았습니다.`
      );
    }

    const body = buildRequestBody(input, endpoint.organization, false, undefined);

    const { resultCode, resultMessage, resultExtra, data } = await callCodef<
      TwoWayResp | Record<string, unknown>
    >(endpoint.path, body);

    if (resultCode === CODE_OK) {
      return persistResult(input, data as Record<string, unknown>);
    }

    if (resultCode === CODE_TWO_WAY) {
      const tw = data as TwoWayResp;
      if (!tw.jti || tw.jobIndex === undefined || tw.threadIndex === undefined) {
        throw new CodefError(
          "추가인증 응답에 필수 필드(jti/jobIndex/threadIndex)가 없습니다.",
          resultCode,
          resultExtra,
          undefined,
          data
        );
      }
      return {
        kind: "awaiting_2way",
        twoWayInfo: {
          jobIndex: tw.jobIndex,
          threadIndex: tw.threadIndex,
          jti: tw.jti,
          twoWayTimestamp: tw.twoWayTimestamp,
          method: tw.method,
          extraInfo: tw.extraInfo,
        },
      };
    }

    console.error(
      `[codef] ${resultCode} ${resultMessage} ${resultExtra}`,
      JSON.stringify(data).slice(0, 500)
    );
    throw new CodefError(
      formatCodefError(resultCode, resultMessage, resultExtra),
      resultCode,
      resultExtra,
      undefined,
      data
    );
  }

  async confirmTwoWay(
    input: CollectionInput,
    twoWayInfo: Record<string, unknown>
  ): Promise<CollectionResult> {
    const endpoint = getEndpoint(input.category, input.documentType);
    if (!endpoint) {
      throw new Error(
        `RealCodefProvider: ${input.category}/${input.documentType}는 아직 연동되지 않았습니다.`
      );
    }

    const body = buildRequestBody(input, endpoint.organization, true, twoWayInfo);

    const { resultCode, resultMessage, resultExtra, data } = await callCodef<
      Record<string, unknown>
    >(endpoint.path, body);

    if (resultCode === CODE_OK) {
      return persistResult(input, data);
    }
    if (resultCode === CODE_TWO_WAY) {
      // 드물지만 두 번째 추가인증 — 재대기
      const tw = data as TwoWayResp;
      return {
        kind: "awaiting_2way",
        twoWayInfo: {
          jobIndex: tw.jobIndex,
          threadIndex: tw.threadIndex,
          jti: tw.jti,
          twoWayTimestamp: tw.twoWayTimestamp,
          method: tw.method,
          extraInfo: tw.extraInfo,
        },
      };
    }
    console.error(
      `[codef:2way] ${resultCode} ${resultMessage} ${resultExtra}`,
      JSON.stringify(data).slice(0, 1500)
    );
    throw new CodefError(
      formatCodefError(resultCode, resultMessage, resultExtra) + " (2차)",
      resultCode,
      resultExtra,
      undefined,
      data
    );
  }
}

const ERROR_HINTS: Record<string, string> = {
  "CF-13002":
    "주소(시·도/시·군·구) 표기가 정부24 등록 주소와 다릅니다. 예: '서울특별시 영등포구' 형식.",
  "CF-12872": "간편인증을 너무 늦게 승인하셨습니다 (4분 30초 초과). 새 요청을 만들어 다시 시도하세요.",
  "CF-12100": "본인 정보 입력값이 올바르지 않습니다 (이름·주민번호·휴대폰 확인).",
  // CF-12701은 공식 정의 미확인. 관찰된 패턴: 2차 호출 시 발생 → 간편인증 토큰 만료 또는
  // 1차/2차 body 불일치로 추정. 다음 시도에서 새 자료 요청으로 처음부터 재진행 권장.
  "CF-12701":
    "추가인증 단계에서 거부됨. 폰 인증을 빨리 승인하거나(권장 1분 내), 새 자료 요청을 만들어 처음부터 다시 시도해보세요.",
  // CF-11021: 검증 (2026-05-24) — 근로소득 지급명세서 endpoint에 비회원 모드(loginType="6")로
  // 호출 시 발생. 해당 endpoint는 회원 모드만 지원 (loginType="0"/"5"). MVP에선 수동 업로드.
  "CF-11021":
    "이 자료는 CODEF 비회원 모드를 지원하지 않습니다. 해당 기관 사이트(홈택스·건강보험공단 등)에서 직접 다운로드하여 수동 업로드해주세요.",
};

function formatCodefError(code: string, message: string, extra: string): string {
  const hint = ERROR_HINTS[code];
  const parts = [`CODEF ${code}`];
  if (message) parts.push(message);
  if (extra && extra !== message) parts.push(extra);
  if (hint) parts.push(`👉 ${hint}`);
  return parts.join(" · ");
}

function buildRequestBody(
  input: CollectionInput,
  organization: string,
  is2Way: boolean,
  twoWayInfo: Record<string, unknown> | undefined
): Record<string, unknown> {
  const session = getSessionById(input.sessionId);
  const creds = getCredentials(input.sessionId);
  if (!creds) {
    throw new Error("자격증명이 만료되었습니다. 다시 시작해주세요.");
  }

  const base: Record<string, unknown> = {
    organization,
    timeout: "60",
  };

  if (creds.simpleAuth) {
    // identity/identityEncYn은 endpoint별 차이가 커서 base에서는 빼고
    // ENDPOINT_EXTRAS에서 endpoint마다 직접 채움.
    Object.assign(base, {
      loginType: "6", // 비회원 간편인증
      loginTypeLevel: creds.simpleAuth.codefLoginTypeLevel,
      userName: creds.simpleAuth.name,
      birthDate: creds.simpleAuth.birthDate,
      phoneNo: creds.simpleAuth.phoneNo,
    });
    if (creds.simpleAuth.telecom) {
      // PASS 외 provider는 telecom 보내지 않음 (스펙: loginTypeLevel="5" 필수)
      base.telecom = creds.simpleAuth.telecom;
    }
  } else if (creds.cert) {
    Object.assign(base, {
      loginType: "3", // 비회원 인증서
      certType: "pfx",
      certFile: creds.cert.fileBase64,
      certPassword: creds.cert.passwordEncrypted,
    });
  }

  // Endpoint-specific fields are added by a dispatch below so each new API
  // stays a small addition rather than a growing if/else.
  // Note: identity & identityEncYn are filled here because each endpoint
  // expects them differently (encrypted-with-Y vs plain).
  const extras = ENDPOINT_EXTRAS[`${input.category}.${input.documentType}`];
  if (extras) {
    Object.assign(base, extras(input, session, creds));
  }

  if (is2Way && twoWayInfo) {
    base.is2Way = true;
    base.twoWayInfo = twoWayInfo;
    // 간편인증의 경우 사용자가 폰에서 OK를 누른 후 호출 → "1"
    base.simpleAuth = "1";
  }

  // Debug: masked body log (one-shot debugging — remove once filing-guide works).
  // Logged after the is2Way merge so 2nd-call bodies are visible.
  if (process.env.CODEF_DEBUG_BODY === "1") {
    const masked: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(base)) {
      if (typeof v === "string" && v.length > 12) {
        masked[k] = `${v.slice(0, 4)}…${v.slice(-2)} (${v.length})`;
      } else {
        masked[k] = v;
      }
    }
    console.log(
      "[codef:body]",
      `${input.category}/${input.documentType}`,
      is2Way ? "(2nd)" : "(1st)",
      masked
    );
  }

  return base;
}

type SessionRow = ReturnType<typeof getSessionById>;
type CredsRow = ReturnType<typeof getCredentials>;
type ExtrasBuilder = (
  input: CollectionInput,
  session: SessionRow,
  creds: CredsRow
) => Record<string, unknown>;

const ENDPOINT_EXTRAS: Record<string, ExtrasBuilder> = {
  // 정부24 — 주민등록등본 (RSA-encrypted identity with identityEncYn=Y)
  "gov24.resident_registration": (_input, session, creds) => ({
    addrSido: session?.addr_sido ?? "",
    addrSiGunGu: session?.addr_sigungu ?? "",
    identityEncYn: "Y",
    identity: creds?.simpleAuth?.identityEncrypted ?? "",
    pastAddrChangeYN: "0",
    inmateYN: "0",
    relationWithHHYN: "1",
    changeDateYN: "0",
    compositionReasonYN: "0",
    isIdentityViewYn: "1",
    isNameViewYn: "1",
    originDataYN: "1",
  }),

  // 홈택스 — 종합소득세 신고 안내문
  // CODEF docs: identityEncYn 필드 없음, identity는 평문 (birthDate 입력 시 뒤7자리)
  // 응답은 JSON (PDF 원본 없음)
  "hometax.filing_guide": (input, _session, creds) => ({
    year: String(input.taxYear),
    identity: creds?.simpleAuth?.identityTailPlain ?? "",
  }),

  // 홈택스 — 근로소득 지급명세서
  // CODEF docs: loginType "0"/"5"만 명시 (비회원 모드 불명확). 비회원 간편인증("6")으로 시도.
  // identity가 yyyymmdd 8자리 생년월일을 기대 — 주민번호 앞자리로 세기 추론.
  "hometax.payment_record": (input, _session, creds) => ({
    identity: birthDateYYYYMMDD(creds),
    inquiryType: "1", // 귀속년도+사업자번호로 조회
    year: String(input.taxYear),
    originDataYN: "1",
  }),

  // 홈택스 — 소득금액증명원
  // (docs상 "사업자 발급 불가 CF-12040" 표기 있으나 실제 검증 시 발급 성공함)
  // loginIdentity 필드(다른 endpoint의 identity와 같은 의미). 평문 뒤7자리 + birthDate.
  // originDataYN="1": 세무사가 홈택스 첨부·보관용 PDF가 필요해서 켬. JSON 데이터도 같이 옴.
  "hometax.earnings_proof": (input, _session, creds) => ({
    loginIdentity: creds?.simpleAuth?.identityTailPlain ?? "",
    startYear: String(input.taxYear),
    endYear: String(input.taxYear),
    usePurposes: "99", // 기타 (종소세 신고용 옵션 명시 없음)
    submitTargets: "02", // 관공서
    isIdentityViewYn: "1",
    isAddrViewYn: "1",
    originDataYN: "1",
    sourceIncomeYN: "1",
    originDataYN1: "1",
  }),

  // 홈택스 — 연말정산 간소화 (소득세액공제자료)
  // 비회원 간편인증("6") 지원. 응답은 JSON (PDF 원본 없음).
  // inquiryTypeCD 15비트: 모두 1로 두면 15개 공제 카테고리 (건강보험·국민연금·보험료·의료비·교육비·신용카드·직불카드·현금영수증·연금저축·주택자금·주택마련저축·장기집합투자·소상공인공제·기부금·전세이자상환) 전체 조회.
  // 이용 불가 시간: 매일 01:00~06:00 (CODEF docs 명시).
  "hometax.year_end_simplified": (input, _session, creds) => ({
    identity: creds?.simpleAuth?.identityTailPlain ?? "",
    searchStartYear: String(input.taxYear),
    inquiryTypeCD: "111111111111111",
  }),

  // 위택스 — 지방세 부과내역
  // 비회원 간편인증("6") 지원. 등본과 동일한 identity 패턴 (identityEncYn=Y + RSA 뒤7자리).
  // 위택스 부과내역 조회는 기간 필터가 "부과일" 기준인지 모호 → 직전 3년치로 넉넉히.
  // originDataYN="1": PDF 원본 동봉 시도. CODEF가 미지원이면 그냥 JSON만 옴 (에러 X).
  "witax.imposition_details": (input, _session, creds) => ({
    identityEncYn: "Y",
    identity: creds?.simpleAuth?.identityEncrypted ?? "",
    startDate: `${input.taxYear - 2}0101`,
    endDate: `${input.taxYear}1231`,
    originDataYN: "1",
  }),

  // 건강보험공단 — 보험료 납부확인 (종소세 소득공제용)
  // ⚠️ docs상 loginType "0"/"5"만 명시 (비회원 모드 "6" 표기 없음).
  // 근로소득 지급명세서와 같은 패턴 → CF-11021 거부될 가능성. 시도해서 확인.
  // startDate/endDate는 yyyyMM (월 단위, 일 X).
  "nhis.insurance_payment": (input, _session, creds) => ({
    identityEncYn: "Y",
    identity: creds?.simpleAuth?.identityEncrypted ?? "",
    startDate: `${input.taxYear}01`,
    endDate: `${input.taxYear}12`,
    usePurposes: "8", // 종합소득세신고용
    useType: "00", // 건강보험 + 장기요양 통합
    originDataYN: "0",
    originDataYN1: "0",
  }),
};

/**
 * 주민번호 앞 6자리(yymmdd) + 뒤 7자리 첫 글자(성별)로 YYYYMMDD 8자리 생년월일 생성.
 * 1/2: 1900년대 / 3/4: 2000년대 / 5/6: 1900년대 외국인 / 7/8: 2000년대 외국인 / 9/0: 1800년대.
 */
function birthDateYYYYMMDD(creds: CredsRow): string {
  const sa = creds?.simpleAuth;
  if (!sa?.birthDate || sa.birthDate.length !== 6) return "";
  const yy = sa.birthDate.slice(0, 2);
  const mmdd = sa.birthDate.slice(2);
  const sex = sa.identityTailPlain?.[0] ?? "";
  let century: string;
  if (sex === "1" || sex === "2" || sex === "5" || sex === "6") century = "19";
  else if (sex === "3" || sex === "4" || sex === "7" || sex === "8") century = "20";
  else if (sex === "9" || sex === "0") century = "18";
  else century = "19"; // fallback
  return `${century}${yy}${mmdd}`;
}

function persistResult(
  input: CollectionInput,
  data: Record<string, unknown> | unknown
): CollectionResult {
  const dir = resolve(process.cwd(), "data", "files", input.sessionId);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const dataObj =
    data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  const pdfBase64 = dataObj?.["resOriGinalData"];
  const hasPdf = typeof pdfBase64 === "string" && pdfBase64.length > 0;

  const baseName = `${input.category}_${input.documentType}`;
  const def = getDocumentByKey(input.category, input.documentType);

  // Always write the JSON sibling — even when PDF is present, the structured
  // data is useful for tax software import and is what we currently consume
  // for the README summary. Strip the bulky base64 PDF from the JSON to keep
  // it readable.
  const jsonBody = JSON.stringify(
    {
      _meta: {
        source: "CODEF",
        category: input.category,
        documentType: input.documentType,
        label: def?.label,
        taxYear: input.taxYear,
        clientName: input.clientName,
        fetchedAt: new Date().toISOString(),
        hasPdfSibling: hasPdf,
      },
      data: hasPdf && dataObj ? stripBase64Fields(dataObj) : data,
    },
    null,
    2
  );
  const jsonPath = join(dir, `${baseName}.json`);
  writeFileSync(jsonPath, jsonBody, "utf8");

  if (hasPdf) {
    const buf = Buffer.from(pdfBase64 as string, "base64");
    const pdfPath = join(dir, `${baseName}.pdf`);
    writeFileSync(pdfPath, buf);
    // file_path = PDF (primary), JSON is auto-included by the download route
    // when it finds a sibling .json next to a .pdf.
    return {
      kind: "success",
      filePath: pdfPath,
      fileSize: buf.length,
      meta: {
        source: "codef",
        encoding: "pdf+json",
        pdfBytes: buf.length,
        jsonBytes: Buffer.byteLength(jsonBody, "utf8"),
        parsedFieldCount: dataObj ? Object.keys(dataObj).length - 1 : 0,
      },
    };
  }

  // JSON-only endpoints (filing_guide, year_end_simplified, etc.)
  return {
    kind: "success",
    filePath: jsonPath,
    fileSize: Buffer.byteLength(jsonBody, "utf8"),
    meta: {
      source: "codef",
      encoding: "json",
      fieldCount: dataObj ? Object.keys(dataObj).length : 0,
    },
  };
}

/** Removes large base64 blob fields so the JSON sibling stays small/readable. */
function stripBase64Fields(
  data: Record<string, unknown>
): Record<string, unknown> {
  const skip = new Set(["resOriGinalData", "resOriGinalData1"]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (skip.has(k)) continue;
    out[k] = v;
  }
  return out;
}

export { getCodefAccessToken } from "@/lib/codef/auth";
export { encryptForCodef, getCodefPublicKeyPem } from "@/lib/codef/keys";
