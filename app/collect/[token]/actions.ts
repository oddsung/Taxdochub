"use server";

import { revalidatePath } from "next/cache";
import {
  getSessionByToken,
  isExpired,
  updateSessionStatus,
  createJobsForSession,
  listJobsForSession,
  logEvent,
} from "@/lib/db/repos/collection-session";
import { runSessionJobs, confirmTwoWayForJob } from "@/lib/codef/runner";
import { getJobById } from "@/lib/db/repos/collection-session";
import { encryptForCodef } from "@/lib/codef/keys";
import { putCredentials } from "@/lib/codef/credentials-store";
import {
  getSimpleAuthProvider,
  getTelecom,
} from "@/lib/documents/auth-methods";

export interface CredentialsInput {
  simpleAuth?: {
    providerId: string;
    name: string;
    /** 13 digits, no dashes */
    residentNumber: string;
    phoneNo: string;
    /** UI telecom id ("skt"/"kt"/"lgu") */
    telecom: string;
    /** Optional 거주지 (비회원 간편인증 필수) */
    addrSido?: string;
    addrSiGunGu?: string;
  };
  cert?: {
    fileBase64: string;
    fileName: string;
    password: string;
  };
}

export interface StartResult {
  ok: boolean;
  error?: string;
}

export async function startCollectionAction(
  token: string,
  credentials: CredentialsInput
): Promise<StartResult> {
  const session = getSessionByToken(token);
  if (!session) return { ok: false, error: "유효하지 않은 링크입니다." };
  if (isExpired(session))
    return {
      ok: false,
      error: "링크가 만료되었습니다. 세무사에게 새 링크를 요청해주세요.",
    };

  if (session.status === "collecting" || session.status === "completed") {
    return { ok: true };
  }

  if (!credentials.simpleAuth && !credentials.cert) {
    return { ok: false, error: "인증 정보를 입력해주세요." };
  }

  try {
    if (credentials.simpleAuth) {
      const sa = credentials.simpleAuth;
      const cleanResident = sa.residentNumber.replace(/\D/g, "");
      if (cleanResident.length !== 13) {
        return { ok: false, error: "주민등록번호는 13자리여야 합니다." };
      }
      const provider = getSimpleAuthProvider(sa.providerId);
      if (!provider) {
        return { ok: false, error: "지원하지 않는 간편인증 수단입니다." };
      }

      const telecomCode = provider.needsTelecom
        ? (getTelecom(sa.telecom)?.codefValue ?? "")
        : "";
      if (provider.needsTelecom && !telecomCode) {
        return { ok: false, error: "PASS 인증은 통신사 선택이 필요합니다." };
      }

      const birthDate = cleanResident.slice(0, 6); // yymmdd
      const identityTail = cleanResident.slice(6); // 7자리

      putCredentials({
        sessionId: session.id,
        simpleAuth: {
          providerId: provider.id,
          codefLoginTypeLevel: provider.codefLoginTypeLevel,
          name: sa.name,
          birthDate,
          identityEncrypted: encryptForCodef(identityTail),
          identityTailPlain: identityTail,
          phoneNo: sa.phoneNo.replace(/\D/g, ""),
          telecom: telecomCode,
        },
        storedAt: Date.now(),
      });

      // 비회원 간편인증은 주소가 필수 — 세션에 저장 (status는 다음 단계에서 update)
      if (sa.addrSido || sa.addrSiGunGu) {
        updateSessionStatus(session.id, session.status, {
          addr_sido: sa.addrSido ?? null,
          addr_sigungu: sa.addrSiGunGu ?? null,
        });
      }
    } else if (credentials.cert) {
      putCredentials({
        sessionId: session.id,
        cert: {
          fileBase64: credentials.cert.fileBase64,
          fileName: credentials.cert.fileName,
          passwordEncrypted: encryptForCodef(credentials.cert.password),
        },
        storedAt: Date.now(),
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `인증 정보 처리 실패: ${msg}` };
  }

  const now = Date.now();
  updateSessionStatus(session.id, "collecting", { consent_given_at: now });
  logEvent("consent_given", session.id, {
    authMethod: credentials.simpleAuth ? "simple_auth" : "cert",
    providerId: credentials.simpleAuth?.providerId,
  });

  if (listJobsForSession(session.id).length === 0) {
    createJobsForSession(session.id);
  }

  // Fire-and-forget. Runner picks up auto jobs; manual jobs wait for upload.
  runSessionJobs(session.id).catch((err) => {
    console.error("[collect] runSessionJobs failed:", err);
  });

  revalidatePath(`/collect/${token}`);
  return { ok: true };
}

export async function confirmTwoWayAction(
  token: string,
  jobId: string
): Promise<StartResult> {
  const session = getSessionByToken(token);
  if (!session) return { ok: false, error: "유효하지 않은 링크입니다." };
  if (isExpired(session))
    return { ok: false, error: "링크가 만료되었습니다." };

  const job = getJobById(jobId);
  if (!job || job.session_id !== session.id) {
    return { ok: false, error: "해당 작업을 찾을 수 없습니다." };
  }
  if (job.status !== "awaiting_2way") {
    return {
      ok: false,
      error: `재시도 대상이 아닙니다 (현재 상태: ${job.status}).`,
    };
  }

  // Fire-and-forget; UI polls /api/collect/[token]/status for progress
  confirmTwoWayForJob(jobId).catch((err) => {
    console.error("[collect] confirmTwoWayForJob failed:", err);
  });
  revalidatePath(`/collect/${token}`);
  return { ok: true };
}
