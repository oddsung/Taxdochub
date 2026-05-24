// Verifies the beta-application email template invariants + the
// LEADS_NOTIFY_TO / EMAIL_FROM recipient resolution fallback chain.
// Mirrors lib/email/templates/beta-application.ts + lib/email/leads.ts.

function renderText(input) {
  const ts = input.submittedAt.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
  const fields = [
    ["이름", input.name],
    ["이메일", input.email],
    ["세무법인", input.firmName ?? "(미입력)"],
    ["예상 클라이언트 수", input.expectedClients ?? "(미입력)"],
    ["메모", input.message ?? "(없음)"],
    ["접수 시각", `${ts} (KST)`],
  ];
  return [
    `새 베타 신청이 접수되었습니다.`,
    ``,
    ...fields.map(([k, v]) => `${k}: ${v}`),
    ``,
    `회신: ${input.email}`,
  ].join("\n");
}

function buildSubject(input) {
  return `[베타 신청] ${input.name}${input.firmName ? ` · ${input.firmName}` : ""}`;
}

// --- Subject formatting ---
const subFull = buildSubject({ name: "박세무", firmName: "세무법인 베타" });
if (!subFull.includes("박세무") || !subFull.includes("세무법인 베타") || !subFull.includes("베타 신청")) {
  throw new Error(`subject malformed: ${subFull}`);
}
console.log(`✓ subject (firm present): ${subFull}`);

const subNoFirm = buildSubject({ name: "김단독" });
if (subNoFirm !== "[베타 신청] 김단독") {
  throw new Error(`subject without firm wrong: ${subNoFirm}`);
}
console.log(`✓ subject (no firm): ${subNoFirm}`);

// --- Text body invariants ---
const text = renderText({
  name: "박세무",
  email: "park@example.com",
  firmName: "세무법인 알파",
  expectedClients: "20~30명",
  message: "현재 사용 중인 도구는 엑셀입니다.",
  submittedAt: new Date("2026-05-24T05:00:00Z"),
});
for (const must of [
  "박세무", "park@example.com", "세무법인 알파", "20~30명",
  "현재 사용 중인 도구는 엑셀입니다.", "회신: park@example.com",
]) {
  if (!text.includes(must)) throw new Error(`text missing '${must}': ${text}`);
}
console.log(`✓ text body contains all fields (${text.split("\n").length} lines)`);

const sparse = renderText({
  name: "김단독",
  email: "kim@example.com",
  firmName: null,
  expectedClients: null,
  message: null,
  submittedAt: new Date("2026-05-24T05:00:00Z"),
});
if (!sparse.includes("(미입력)") || !sparse.includes("(없음)")) {
  throw new Error(`sparse placeholders missing: ${sparse}`);
}
console.log(`✓ sparse fields render placeholders`);

// --- Recipient resolution ---
function resolveLeadsRecipient(env) {
  const explicit = env.LEADS_NOTIFY_TO?.trim();
  if (explicit) return explicit;
  const from = env.EMAIL_FROM?.trim();
  if (!from) return null;
  const m = from.match(/<([^>]+)>/);
  return m ? m[1] : from;
}

const cases = [
  { env: { LEADS_NOTIFY_TO: "leads@x.io", EMAIL_FROM: "TaxDocHub <noreply@x.io>" }, expect: "leads@x.io" },
  { env: { EMAIL_FROM: "TaxDocHub <noreply@x.io>" }, expect: "noreply@x.io" },
  { env: { EMAIL_FROM: "noreply@x.io" }, expect: "noreply@x.io" },
  { env: {}, expect: null },
];
for (const c of cases) {
  const got = resolveLeadsRecipient(c.env);
  if (got !== c.expect) {
    throw new Error(`resolve(${JSON.stringify(c.env)}) → ${got}, expected ${c.expect}`);
  }
  console.log(`✓ resolveLeadsRecipient(${JSON.stringify(c.env)}) → ${got}`);
}

console.log("\n🎉 Beta application template + recipient resolution smoke test passed.");
