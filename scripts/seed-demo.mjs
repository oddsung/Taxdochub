/**
 * Demo seed for beta sales/onboarding and UI work.
 *
 * Creates a single demo accountant with 4 clients in varied states so every
 * surface of the dashboard (stat cards, activity timeline, failure breakdown,
 * coverage matrix, onboarding banner) is meaningfully populated.
 *
 * Usage:
 *   node scripts/seed-demo.mjs           # idempotent re-seed (wipes prior demo data first)
 *   node scripts/seed-demo.mjs --clean   # only delete demo data, do not re-seed
 *
 * Credentials printed at the end. Identified by DEMO_EMAIL so wipe-data.mjs
 * (or re-running this script) cleans only the demo footprint, never real users.
 */

import { createRequire } from "node:module";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");
const dbPath = resolve(projectRoot, "data", "taxdochub.db");
const filesRoot = resolve(projectRoot, "data", "files");

const DEMO_EMAIL = "demo@taxdochub.io";
const DEMO_PASSWORD = "demo1234";

const cleanOnly = process.argv.includes("--clean");

mkdirSync(dirname(dbPath), { recursive: true });
mkdirSync(filesRoot, { recursive: true });

if (!existsSync(dbPath)) {
  console.error("❌ no database at", dbPath, "— start the dev server once to create it.");
  process.exit(1);
}

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ----- 1) Remove any prior demo footprint (idempotent) -----
const prior = db
  .prepare(`SELECT id FROM tax_accountant WHERE email = ?`)
  .get(DEMO_EMAIL);
if (prior) {
  // Collect all session ids tied to this demo accountant so we can wipe their files
  const sessionIds = db
    .prepare(
      `SELECT s.id FROM collection_session s
       JOIN client c ON c.id = s.client_id
       WHERE c.tax_accountant_id = ?`
    )
    .all(prior.id)
    .map((r) => r.id);

  db.prepare(`DELETE FROM tax_accountant WHERE id = ?`).run(prior.id);
  // Orphan events for those sessions (event_log has no FK cascade)
  db.prepare(
    `DELETE FROM event_log WHERE session_id IS NOT NULL
     AND session_id NOT IN (SELECT id FROM collection_session)`
  ).run();
  for (const sid of sessionIds) {
    const dir = join(filesRoot, sid);
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  }
  console.log(
    `✓ removed prior demo data (accountant + ${sessionIds.length} session dirs)`
  );
}

if (cleanOnly) {
  db.close();
  console.log("\n🧹 demo data cleaned (no re-seed).");
  process.exit(0);
}

// ----- 2) Insert demo accountant -----
const now = Date.now();
const hash = await bcrypt.hash(DEMO_PASSWORD, 12);
const accId = "acc_demo_" + Math.random().toString(36).slice(2, 8);

db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(accId, DEMO_EMAIL, hash, "박세무", "세무법인 베타", now - 14 * 86400000, now);

// ----- 3) 4 clients, each illustrating a different lifecycle stage -----
const insClient = db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const cliA = "cli_demo_a";
const cliB = "cli_demo_b";
const cliC = "cli_demo_c";
const cliD = "cli_demo_d";

insClient.run(cliA, accId, "박찬호", null, "010-1111-2222", "111-22-33333",
  null, now - 2 * 86400000, now - 2 * 86400000);
insClient.run(cliB, accId, "이수민", "lee.sumin@example.com", null, "222-33-44444",
  "전자상거래 (스마트스토어)", now - 5 * 86400000, now - 86400000);
insClient.run(cliC, accId, "최영희", null, "010-3333-4444", "333-44-55555",
  "프리랜서 디자이너", now - 12 * 86400000, now - 6 * 86400000);
insClient.run(cliD, accId, "정민철", null, null, "444-55-66666",
  "음식점업", now - 9 * 86400000, now - 3 * 86400000);

// ----- 4) Sessions + jobs + events -----
const insSession = db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories,
    consent_given_at, addr_sido, addr_sigungu, created_at, expires_at, completed_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const insJob = db.prepare(
  `INSERT INTO collection_job
   (id, session_id, category, document_type, institution, status,
    file_path, file_size, error_message, codef_meta, two_way_info,
    started_at, finished_at, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);
const insEv = db.prepare(
  `INSERT INTO event_log (id, session_id, event_type, payload, created_at) VALUES (?, ?, ?, ?, ?)`
);
let evCounter = 0;
const ev = (sid, type, payload, when) =>
  insEv.run(`ev_demo_${++evCounter}`, sid, type, payload ? JSON.stringify(payload) : null, when);

// --- Client B: session in progress (collecting) ---
const sesB = "ses_demo_b";
const tBStart = now - 30 * 60 * 1000; // 30 min ago
insSession.run(
  sesB, cliB, "tok_demo_b_" + Math.random().toString(36).slice(2, 10), 2025,
  "collecting",
  JSON.stringify([
    "gov24.resident_registration",
    "hometax.filing_guide",
    "hometax.year_end_simplified",
  ]),
  tBStart, "서울특별시", "강남구",
  tBStart, now + 7 * 86400000, null
);
insJob.run("job_demo_b_1", sesB, "gov24", "resident_registration", "정부24",
  "success", null, 12_345, null,
  JSON.stringify({ source: "demo" }), null,
  tBStart + 60_000, tBStart + 65_000, tBStart);
insJob.run("job_demo_b_2", sesB, "hometax", "filing_guide", "국세청 홈택스",
  "awaiting_2way", null, null, null, null,
  JSON.stringify({ method: "kakao", twoWayTimestamp: Math.floor(now / 1000) }),
  tBStart + 120_000, null, tBStart);
insJob.run("job_demo_b_3", sesB, "hometax", "year_end_simplified", "국세청 홈택스",
  "pending", null, null, null, null, null, null, null, tBStart);
ev(sesB, "session_created", { taxYear: 2025, count: 3, clientId: cliB }, tBStart);
ev(sesB, "consent_given", null, tBStart + 30_000);
ev(sesB, "job_started", { jobId: "job_demo_b_1", category: "gov24" }, tBStart + 60_000);
ev(sesB, "job_succeeded", { jobId: "job_demo_b_1", elapsedMs: 5_000 }, tBStart + 65_000);
ev(sesB, "job_started", { jobId: "job_demo_b_2", category: "hometax" }, tBStart + 120_000);
ev(sesB, "job_awaiting_2way", { jobId: "job_demo_b_2", method: "kakao" }, tBStart + 122_000);

// --- Client C: completed all-success + ZIP downloaded ---
const sesC = "ses_demo_c";
const tCStart = now - 6 * 86400000;
const tCEnd = tCStart + 4 * 60 * 1000;
insSession.run(
  sesC, cliC, "tok_demo_c_" + Math.random().toString(36).slice(2, 10), 2025,
  "completed",
  JSON.stringify([
    "gov24.resident_registration",
    "hometax.filing_guide",
    "hometax.year_end_simplified",
    "hometax.earnings_proof",
    "witax.imposition_details",
  ]),
  tCStart + 60_000, "서울특별시", "마포구",
  tCStart, tCStart + 7 * 86400000, tCEnd
);
const cJobs = [
  ["gov24", "resident_registration", "정부24", 4_500],
  ["hometax", "filing_guide", "국세청 홈택스", 8_200],
  ["hometax", "year_end_simplified", "국세청 홈택스", 6_700],
  ["hometax", "earnings_proof", "국세청 홈택스", 5_100],
  ["witax", "imposition_details", "위택스", 3_900],
];
cJobs.forEach(([cat, type, inst, ms], i) => {
  const t0 = tCStart + 60_000 + i * 10_000;
  insJob.run(
    `job_demo_c_${i + 1}`, sesC, cat, type, inst,
    "success", null, 1024 + i * 256, null, // file_path null — already purged after download
    JSON.stringify({ source: "demo" }), null,
    t0, t0 + ms, tCStart
  );
});
ev(sesC, "session_created", { taxYear: 2025, count: 5, clientId: cliC }, tCStart);
ev(sesC, "consent_given", null, tCStart + 60_000);
cJobs.forEach((_, i) => {
  const t0 = tCStart + 60_000 + i * 10_000;
  ev(sesC, "job_succeeded", { jobId: `job_demo_c_${i + 1}`, elapsedMs: cJobs[i][3] }, t0 + cJobs[i][3]);
});
ev(sesC, "session_completed", { jobCount: 5 }, tCEnd);
ev(sesC, "zip_downloaded", { jobCount: 5, clientId: cliC }, tCEnd + 90_000);
ev(sesC, "notification_sent", { provider: "console", to: DEMO_EMAIL }, tCEnd + 1_000);

// --- Client D: completed with partial failures, NOT downloaded ---
const sesD = "ses_demo_d";
const tDStart = now - 2 * 60 * 60 * 1000; // 2 hours ago
const tDEnd = tDStart + 5 * 60 * 1000;
insSession.run(
  sesD, cliD, "tok_demo_d_" + Math.random().toString(36).slice(2, 10), 2025,
  "completed",
  JSON.stringify([
    "gov24.resident_registration",
    "hometax.filing_guide",
    "hometax.year_end_simplified",
    "witax.imposition_details",
    "manual.lease_agreement",
  ]),
  tDStart + 60_000, "부산광역시", "해운대구",
  tDStart, tDStart + 7 * 86400000, tDEnd
);

// Create placeholder files on disk so the ZIP download actually works in demo
const dDir = join(filesRoot, sesD);
mkdirSync(dDir, { recursive: true });
function placeholderFile(name, content) {
  const p = join(dDir, name);
  writeFileSync(p, content, "utf8");
  return { path: p, size: Buffer.byteLength(content, "utf8") };
}

const dJobs = [
  { cat: "gov24", type: "resident_registration", inst: "정부24", ok: true, ms: 4_200,
    file: placeholderFile("gov24_resident_registration.pdf",
      "%PDF-1.4\n% DEMO PLACEHOLDER — 주민등록등본 자리\n") },
  { cat: "hometax", type: "filing_guide", inst: "국세청 홈택스", ok: true, ms: 9_300,
    file: placeholderFile("hometax_filing_guide.json",
      JSON.stringify({ _meta: { source: "DEMO", label: "종합소득세 신고 안내문" }, data: { 안내문: "DEMO" } }, null, 2)) },
  { cat: "hometax", type: "year_end_simplified", inst: "국세청 홈택스", ok: false, ms: 1_200,
    error: "CF-12100 (인증 정보 불일치) — 클라이언트가 다른 카카오 계정 사용" },
  { cat: "witax", type: "imposition_details", inst: "위택스", ok: true, ms: 3_400,
    file: placeholderFile("witax_imposition_details.json",
      JSON.stringify({ _meta: { source: "DEMO", label: "지방세 부과내역" }, data: { items: [] } }, null, 2)) },
  { cat: "manual", type: "lease_agreement", inst: "직접 업로드", ok: true, ms: null,
    file: placeholderFile("manual_lease_agreement.pdf",
      "%PDF-1.4\n% DEMO PLACEHOLDER — 임대차계약서 자리\n") },
];
dJobs.forEach((j, i) => {
  const t0 = tDStart + 60_000 + i * 12_000;
  insJob.run(
    `job_demo_d_${i + 1}`, sesD, j.cat, j.type, j.inst,
    j.ok ? "success" : "failed",
    j.file?.path ?? null,
    j.file?.size ?? null,
    j.ok ? null : j.error,
    JSON.stringify({ source: "demo" }),
    null,
    t0, j.ms ? t0 + j.ms : t0 + 1_000, tDStart
  );
});
ev(sesD, "session_created", { taxYear: 2025, count: 5, clientId: cliD }, tDStart);
ev(sesD, "consent_given", null, tDStart + 60_000);
dJobs.forEach((j, i) => {
  const t0 = tDStart + 60_000 + i * 12_000;
  if (j.cat === "manual" && j.ok) {
    ev(sesD, "manual_upload", { jobId: `job_demo_d_${i + 1}`, bytes: j.file.size }, t0 + 2_000);
  } else if (j.ok) {
    ev(sesD, "job_succeeded", { jobId: `job_demo_d_${i + 1}`, elapsedMs: j.ms }, t0 + j.ms);
  } else {
    ev(sesD, "job_failed", { jobId: `job_demo_d_${i + 1}`, error: j.error }, t0 + j.ms);
  }
});
ev(sesD, "session_completed_with_failures", { total: 5, failed: 1 }, tDEnd);
ev(sesD, "notification_sent", { provider: "console", to: DEMO_EMAIL }, tDEnd + 1_500);

// --- Client A: no sessions, just a created event ---
// (intentionally empty — illustrates the "just added a client, no requests yet" state)

db.close();

console.log("\n=== demo seed complete ===");
console.log("로그인:");
console.log(`  email:    ${DEMO_EMAIL}`);
console.log(`  password: ${DEMO_PASSWORD}`);
console.log("\n시드 내용:");
console.log("  세무사 1명 (박세무 / 세무법인 베타)");
console.log("  - 박찬호 — 세션 없음 (초기 상태)");
console.log("  - 이수민 — 진행 중 (1성공·1폰인증대기·1대기)");
console.log("  - 최영희 — 5/5 완료, ZIP 다운로드됨");
console.log("  - 정민철 — 4/5 성공 (1실패), 미다운로드, 파일 디스크에 존재");
console.log("\n다음 단계:");
console.log("  1) pnpm dev");
console.log("  2) http://localhost:3000/login 에서 위 자격증명으로 로그인");
console.log("  3) /dashboard 진입 → 모든 카드가 채워진 상태 확인");
console.log("\n초기화: node scripts/seed-demo.mjs --clean");
