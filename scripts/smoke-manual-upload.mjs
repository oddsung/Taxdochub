// Smoke test for manual upload flow via HTTP.
// 1) Seed accountant+client+session (auto + manual mix) via DB.
// 2) POST /api/collect/[token]/upload with a real File.
// 3) Verify job status flips to success, file lands on disk.
// 4) Verify ZIP download is auth-gated.

import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, rmSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");
const dbPath = resolve(projectRoot, "data", "taxdochub.db");
mkdirSync(dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(readFileSync(resolve(projectRoot, "lib", "db", "schema.sql"), "utf8"));

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const TEST_EMAIL = "smoke-upload@example.com";
const now = Date.now();

// Seed
const accId = "acc_up_" + Math.random().toString(36).slice(2, 8);
const clientId = "cli_up_" + Math.random().toString(36).slice(2, 8);
const sessionId = "ses_up_" + Math.random().toString(36).slice(2, 8);
const token = "tok_up_" + Math.random().toString(36).slice(2, 14);
const passwordHash = await bcrypt.hash("test1234", 12);

db.prepare(`DELETE FROM tax_accountant WHERE email = ?`).run(TEST_EMAIL);
db.prepare(
  `INSERT INTO tax_accountant (id, email, password_hash, name, firm_name, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
).run(accId, TEST_EMAIL, passwordHash, "업로드 세무사", null, now, now);
db.prepare(
  `INSERT INTO client (id, tax_accountant_id, name, email, phone, business_number, notes, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
).run(clientId, accId, "업로드 클라이언트", null, null, null, null, now, now);

// 세션은 1개 자동 + 1개 수동 항목으로 시작
db.prepare(
  `INSERT INTO collection_session
   (id, client_id, access_token, tax_year, status, requested_categories, consent_given_at, created_at, expires_at)
   VALUES (?, ?, ?, ?, 'collecting', ?, ?, ?, ?)`
).run(
  sessionId,
  clientId,
  token,
  2025,
  JSON.stringify(["hometax.payment_record", "manual.lease_agreement"]),
  now,
  now,
  now + 7 * 86400000
);

const autoJobId = "job_auto_" + Math.random().toString(36).slice(2, 8);
const manualJobId = "job_man_" + Math.random().toString(36).slice(2, 8);

// 자동 job은 이미 성공으로 시드 (이 테스트는 수동 업로드만 검증)
const autoFilesDir = resolve(projectRoot, "data", "files", sessionId);
mkdirSync(autoFilesDir, { recursive: true });
const autoFilePath = resolve(autoFilesDir, "hometax_payment_record.pdf");
const autoBody = "MOCK 지급명세서 (smoke)";
require("node:fs").writeFileSync(autoFilePath, autoBody, "utf8");

db.prepare(
  `INSERT INTO collection_job
   (id, session_id, category, document_type, institution, status, file_path, file_size, started_at, finished_at, created_at)
   VALUES (?, ?, ?, ?, ?, 'success', ?, ?, ?, ?, ?)`
).run(
  autoJobId,
  sessionId,
  "hometax",
  "payment_record",
  "국세청 홈택스",
  autoFilePath,
  Buffer.byteLength(autoBody, "utf8"),
  now,
  now + 50,
  now
);

db.prepare(
  `INSERT INTO collection_job
   (id, session_id, category, document_type, institution, status, created_at)
   VALUES (?, ?, ?, ?, ?, 'pending', ?)`
).run(manualJobId, sessionId, "manual", "lease_agreement", "직접 업로드", now);

console.log(`✓ seeded: accountant=${accId} client=${clientId} session=${sessionId}`);
console.log(`  auto job=${autoJobId} (success), manual job=${manualJobId} (pending)`);

// 1) 만료/존재하지 않는 토큰 거부
const badRes = await fetch(`${BASE_URL}/api/collect/nonexistent/upload`, {
  method: "POST",
  body: new FormData(),
});
if (badRes.status !== 404) {
  throw new Error(`expected 404 for unknown token, got ${badRes.status}`);
}
console.log("✓ unknown token → 404");

// 2) jobId 누락
const noJobFd = new FormData();
noJobFd.append("file", new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: "application/pdf" }), "x.pdf");
const noJobRes = await fetch(`${BASE_URL}/api/collect/${token}/upload`, {
  method: "POST",
  body: noJobFd,
});
if (noJobRes.status !== 400) {
  throw new Error(`expected 400 for missing jobId, got ${noJobRes.status}`);
}
console.log("✓ missing jobId → 400");

// 3) 자동 job에 업로드 시도 → 거부
const wrongFd = new FormData();
wrongFd.append("jobId", autoJobId);
wrongFd.append(
  "file",
  new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: "application/pdf" }),
  "x.pdf"
);
const wrongRes = await fetch(`${BASE_URL}/api/collect/${token}/upload`, {
  method: "POST",
  body: wrongFd,
});
if (wrongRes.status !== 400) {
  throw new Error(`expected 400 uploading to auto job, got ${wrongRes.status}`);
}
console.log("✓ uploading to auto job → 400");

// 4) 정상 업로드 (PDF 헤더)
const pdfBytes = new Uint8Array([
  0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
  0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
  ...Array.from(Buffer.from("dummy lease contract")),
]);
const okFd = new FormData();
okFd.append("jobId", manualJobId);
okFd.append("file", new Blob([pdfBytes], { type: "application/pdf" }), "lease.pdf");
const okRes = await fetch(`${BASE_URL}/api/collect/${token}/upload`, {
  method: "POST",
  body: okFd,
});
if (okRes.status !== 200) {
  const txt = await okRes.text();
  throw new Error(`upload failed: HTTP ${okRes.status} ${txt}`);
}
const okJson = await okRes.json();
if (!okJson.ok || okJson.fileSize !== pdfBytes.length) {
  throw new Error(`unexpected upload body: ${JSON.stringify(okJson)}`);
}
console.log(`✓ manual upload succeeded (${okJson.fileSize}B)`);

// 5) job/세션 상태 확인
const statusRes = await fetch(`${BASE_URL}/api/collect/${token}/status`);
const status = await statusRes.json();
const updatedManual = status.jobs.find((j) => j.id === manualJobId);
if (!updatedManual || updatedManual.status !== "success") {
  throw new Error(`manual job not marked success: ${JSON.stringify(updatedManual)}`);
}
if (status.session.status !== "completed") {
  throw new Error(`session should be completed (both jobs success), got ${status.session.status}`);
}
console.log("✓ manual job status=success, session status=completed");

// 6) 디스크 파일 확인
const expectedManualPath = resolve(projectRoot, "data", "files", sessionId, "manual_lease_agreement.pdf");
if (!existsSync(expectedManualPath)) {
  throw new Error(`expected uploaded file at ${expectedManualPath}`);
}
const sz = statSync(expectedManualPath).size;
if (sz !== pdfBytes.length) {
  throw new Error(`uploaded size mismatch: disk=${sz} expected=${pdfBytes.length}`);
}
console.log(`✓ file on disk: ${expectedManualPath} (${sz}B)`);

// 7) ZIP 다운로드는 여전히 인증 필요
const dlRes = await fetch(`${BASE_URL}/api/sessions/${sessionId}/download`);
if (dlRes.status !== 401) {
  throw new Error(`expected 401 for ZIP without session, got ${dlRes.status}`);
}
console.log("✓ ZIP download still gated by auth");

// 8) event_log 확인
const events = db
  .prepare(`SELECT event_type FROM event_log WHERE session_id = ? ORDER BY created_at ASC`)
  .all(sessionId)
  .map((r) => r.event_type);
if (!events.includes("manual_upload")) {
  throw new Error(`expected 'manual_upload' event, got: ${events.join(", ")}`);
}
if (!events.includes("session_completed")) {
  throw new Error(`expected 'session_completed' event, got: ${events.join(", ")}`);
}
console.log(`✓ event_log captured: ${events.join(" → ")}`);

// Cleanup
db.prepare(`DELETE FROM tax_accountant WHERE id = ?`).run(accId);
rmSync(resolve(projectRoot, "data", "files", sessionId), { recursive: true, force: true });
db.close();

console.log("\n🎉 Manual upload smoke test passed.");
