"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  SIMPLE_AUTH_PROVIDERS,
  TELECOMS,
  getSimpleAuthProvider,
  type AuthMethod,
} from "@/lib/documents/auth-methods";

export interface CredentialsPayload {
  simpleAuth?: {
    providerId: string;
    name: string;
    residentNumber: string; // 13-digit, dash-stripped
    phoneNo: string; // 11-digit, dash-stripped
    telecom: string;
    addrSido?: string;
    addrSiGunGu?: string;
  };
  cert?: {
    fileBase64: string;
    fileName: string;
    password: string;
  };
}

interface Props {
  /** 어떤 인증 수단을 노출할지 — 카테고리별 union */
  allowedMethods: AuthMethod[];
  /** true ⇒ 비회원 간편인증 사용 시 주소 입력 필드 노출 (정부24 등). */
  requireAddress?: boolean;
  /** 자동 수집 자료 개수 — 3개 이상이면 공동인증서를 기본으로 추천 (간편인증 푸시 N번 vs 인증서 1번). */
  autoDocCount: number;
  /** 클라이언트가 모두 입력 후 호출. submit 자체는 부모가 처리. */
  onSubmit: (payload: CredentialsPayload) => void | Promise<void>;
  pending?: boolean;
}

export function CredentialsForm({
  allowedMethods,
  requireAddress,
  autoDocCount,
  onSubmit,
  pending,
}: Props) {
  const certRecommended =
    autoDocCount >= 3 && allowedMethods.includes("cert");
  const defaultMethod: AuthMethod = certRecommended
    ? "cert"
    : allowedMethods.includes("simple_auth")
    ? "simple_auth"
    : "cert";
  const [method, setMethod] = useState<AuthMethod>(defaultMethod);

  // simple_auth state
  const [providerId, setProviderId] = useState(SIMPLE_AUTH_PROVIDERS[0].id);
  const [name, setName] = useState("");
  const [resident, setResident] = useState("");
  const [phone, setPhone] = useState("");
  const [telecom, setTelecom] = useState(TELECOMS[0].id);
  const [addrSido, setAddrSido] = useState("");
  const [addrSiGunGu, setAddrSiGunGu] = useState("");

  // cert state
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPw, setCertPw] = useState("");

  const [err, setErr] = useState<string | null>(null);
  const selectedProvider = getSimpleAuthProvider(providerId);
  const needsTelecom = !!selectedProvider?.needsTelecom;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);

    if (method === "simple_auth") {
      const cleanResident = resident.replace(/\D/g, "");
      const cleanPhone = phone.replace(/\D/g, "");
      if (!name.trim()) return setErr("이름을 입력해주세요.");
      if (cleanResident.length !== 13)
        return setErr("주민등록번호 13자리를 입력해주세요.");
      if (cleanPhone.length < 10 || cleanPhone.length > 11)
        return setErr("휴대폰번호 10~11자리를 입력해주세요.");
      if (requireAddress && (!addrSido.trim() || !addrSiGunGu.trim())) {
        return setErr(
          "정부24·홈택스 자동 수집은 거주지 시/도와 시/군/구가 필요합니다."
        );
      }

      await onSubmit({
        simpleAuth: {
          providerId,
          name: name.trim(),
          residentNumber: cleanResident,
          phoneNo: cleanPhone,
          telecom: needsTelecom ? telecom : "",
          addrSido: requireAddress ? addrSido.trim() : undefined,
          addrSiGunGu: requireAddress ? addrSiGunGu.trim() : undefined,
        },
      });
      return;
    }

    // cert
    if (!certFile) return setErr("공동인증서 파일(.p12 또는 .pfx)을 선택해주세요.");
    if (!certPw) return setErr("인증서 비밀번호를 입력해주세요.");
    if (certFile.size > 1024 * 1024)
      return setErr("인증서 파일이 너무 큽니다 (1MB 이하).");

    const ab = await certFile.arrayBuffer();
    const b64 = bufferToBase64(new Uint8Array(ab));
    await onSubmit({
      cert: {
        fileBase64: b64,
        fileName: certFile.name,
        password: certPw,
      },
    });
  }

  const showSimple = allowedMethods.includes("simple_auth");
  const showCert = allowedMethods.includes("cert");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">본인 인증 정보</CardTitle>
      </CardHeader>
      <CardContent>
        {showSimple && showCert && autoDocCount >= 2 ? (
          <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs leading-relaxed dark:border-sky-900 dark:bg-sky-950/40">
            <p className="font-medium text-sky-900 dark:text-sky-100">
              💡 자료 {autoDocCount}개 수집 — 인증 방식을 고르세요
            </p>
            <ul className="mt-1.5 space-y-0.5 text-sky-900/90 dark:text-sky-100/90">
              <li>
                <strong>공동인증서</strong>: 한 번 업로드로 {autoDocCount}개 자료
                모두 수집 {certRecommended ? "(추천 ⭐)" : ""}
              </li>
              <li>
                <strong>간편인증</strong>: 카카오톡 등 푸시를 <strong>{autoDocCount}번</strong> 차례로 승인하셔야 합니다
              </li>
            </ul>
          </div>
        ) : null}

        {showSimple && showCert ? (
          <div className="mb-4 flex gap-2 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
            <MethodTab
              active={method === "simple_auth"}
              onClick={() => setMethod("simple_auth")}
            >
              간편인증
            </MethodTab>
            <MethodTab active={method === "cert"} onClick={() => setMethod("cert")}>
              공동인증서
              {certRecommended ? (
                <span
                  className={
                    "ml-1.5 rounded-sm px-1 py-0.5 text-[9px] font-medium " +
                    (method === "cert"
                      ? "bg-emerald-300 text-emerald-950"
                      : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200")
                  }
                >
                  추천
                </span>
              ) : null}
            </MethodTab>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          {method === "simple_auth" ? (
            <SimpleAuthFields
              providerId={providerId}
              setProviderId={setProviderId}
              name={name}
              setName={setName}
              resident={resident}
              setResident={setResident}
              phone={phone}
              setPhone={setPhone}
              telecom={telecom}
              setTelecom={setTelecom}
              needsTelecom={needsTelecom}
              requireAddress={!!requireAddress}
              addrSido={addrSido}
              setAddrSido={setAddrSido}
              addrSiGunGu={addrSiGunGu}
              setAddrSiGunGu={setAddrSiGunGu}
            />
          ) : (
            <CertFields
              certFile={certFile}
              setCertFile={setCertFile}
              certPw={certPw}
              setCertPw={setCertPw}
            />
          )}

          {err ? <p className="text-sm text-red-600">{err}</p> : null}

          <p className="text-[11px] text-zinc-500">
            입력하신 인증 정보는 RSA로 암호화되어 CODEF API 호출에만 사용되며,
            서버 디스크나 로그에 저장되지 않습니다.
          </p>

          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "진행 중…" : "다음: 수집 시작"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function MethodTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition " +
        (active
          ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100"
          : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100")
      }
    >
      {children}
    </button>
  );
}

function SimpleAuthFields(props: {
  providerId: string;
  setProviderId: (v: string) => void;
  name: string;
  setName: (v: string) => void;
  resident: string;
  setResident: (v: string) => void;
  phone: string;
  setPhone: (v: string) => void;
  telecom: string;
  setTelecom: (v: string) => void;
  needsTelecom: boolean;
  requireAddress: boolean;
  addrSido: string;
  setAddrSido: (v: string) => void;
  addrSiGunGu: string;
  setAddrSiGunGu: (v: string) => void;
}) {
  return (
    <>
      <div className="space-y-1.5">
        <Label>인증 수단</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {/* 검증된 수단을 앞에 배치해 클라이언트가 자연스럽게 선택하도록 함 */}
          {[...SIMPLE_AUTH_PROVIDERS]
            .sort((a, b) => Number(b.verified) - Number(a.verified))
            .map((p) => {
              const active = props.providerId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => props.setProviderId(p.id)}
                  className={
                    "relative rounded-md border px-2.5 py-2 text-xs " +
                    (active
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900")
                  }
                >
                  {p.label}
                  {!p.verified ? (
                    <span
                      className={
                        "ml-1 rounded-sm px-1 py-0.5 text-[9px] font-medium " +
                        (active
                          ? "bg-amber-300 text-amber-950"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200")
                      }
                    >
                      베타
                    </span>
                  ) : null}
                </button>
              );
            })}
        </div>
        {SIMPLE_AUTH_PROVIDERS.some((p) => p.id === props.providerId && !p.verified) ? (
          <p className="text-[11px] text-amber-700 dark:text-amber-400">
            ⚠️ 이 인증 수단은 실 데이터로 검증되지 않았습니다. 실패 시 카카오톡 인증을 권장드립니다.
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="name">이름</Label>
        <Input
          id="name"
          value={props.name}
          onChange={(e) => props.setName(e.target.value)}
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="resident">주민등록번호 (13자리)</Label>
        <Input
          id="resident"
          value={props.resident}
          onChange={(e) => props.setResident(e.target.value)}
          inputMode="numeric"
          maxLength={14}
          placeholder="900101-1234567"
          required
        />
        <p className="text-[11px] text-zinc-400">
          앞 6자리는 평문, 뒤 7자리는 RSA 암호화되어 CODEF에 전송됩니다.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="phone">휴대폰번호</Label>
          <Input
            id="phone"
            value={props.phone}
            onChange={(e) => props.setPhone(e.target.value)}
            inputMode="numeric"
            maxLength={13}
            placeholder="010-1234-5678"
            required
          />
        </div>
        {props.needsTelecom ? (
          <div className="space-y-1.5">
            <Label htmlFor="telecom">통신사 (PASS 필수)</Label>
            <select
              id="telecom"
              value={props.telecom}
              onChange={(e) => props.setTelecom(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {TELECOMS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {props.requireAddress ? (
        <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950">
          <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
            정부24·홈택스에 등록된 거주지를 입력해주세요 (공식 명칭).
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Input
              value={props.addrSido}
              onChange={(e) => props.setAddrSido(e.target.value)}
              placeholder="서울특별시"
              required
            />
            <Input
              value={props.addrSiGunGu}
              onChange={(e) => props.setAddrSiGunGu(e.target.value)}
              placeholder="영등포구"
              required
            />
          </div>
          <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80">
            예: 서울특별시 영등포구 / 경기도 성남시 분당구
          </p>
        </div>
      ) : null}
    </>
  );
}

function CertFields(props: {
  certFile: File | null;
  setCertFile: (f: File | null) => void;
  certPw: string;
  setCertPw: (v: string) => void;
}) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="cert">공동인증서 파일 (.p12 / .pfx)</Label>
        <input
          id="cert"
          type="file"
          accept=".p12,.pfx,application/x-pkcs12"
          onChange={(e) => props.setCertFile(e.target.files?.[0] ?? null)}
          required
          className="block w-full text-xs file:mr-2 file:rounded-md file:border file:border-zinc-200 file:bg-white file:px-2.5 file:py-1.5 file:text-xs file:font-medium hover:file:bg-zinc-50 dark:file:border-zinc-700 dark:file:bg-zinc-900 dark:hover:file:bg-zinc-800"
        />
        <p className="text-[11px] text-zinc-400">
          개인용/사업자용 공동인증서 (.p12 또는 .pfx 파일). NPKI 폴더에서 찾으실
          수 있습니다.
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="certPw">인증서 비밀번호</Label>
        <Input
          id="certPw"
          type="password"
          value={props.certPw}
          onChange={(e) => props.setCertPw(e.target.value)}
          required
        />
      </div>
    </>
  );
}

function bufferToBase64(buf: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < buf.length; i += chunk) {
    s += String.fromCharCode(...buf.subarray(i, i + chunk));
  }
  return btoa(s);
}
