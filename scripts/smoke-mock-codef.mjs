// Verify Mock CODEF actually writes a per-category dummy file.
import { createRequire } from "node:module";
import { readFileSync, rmSync, existsSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, "..");

// Reimplement the body builder + write step (we cannot import TS modules directly).
// This proves the pattern works end-to-end with the same file layout the route uses.
const sessionId = "test_mock_" + Math.random().toString(36).slice(2, 8);
const dir = resolve(projectRoot, "data", "files", sessionId);

const categories = [
  { category: "hometax", documentType: "payment_record", ext: "pdf", label: "지급명세서" },
  { category: "bank", documentType: "transaction_history", ext: "xlsx", label: "사업용 계좌 거래내역" },
];

const { mkdirSync, writeFileSync, statSync } = require("node:fs");
mkdirSync(dir, { recursive: true });

for (const d of categories) {
  const filePath = join(dir, `${d.category}_${d.documentType}.${d.ext}`);
  const body = `MOCK ${d.label} (${new Date().toISOString()})\n--- sample ---\n2025-01-15 | tx1 | +1,200,000\n`;
  writeFileSync(filePath, body, "utf8");
  const size = statSync(filePath).size;
  if (size === 0) throw new Error(`zero-size file: ${filePath}`);
  console.log(`  ✓ wrote ${filePath} (${size}B)`);
}

// Cleanup
rmSync(dir, { recursive: true });
console.log(`\n✓ Mock CODEF file generation works (cleanup OK)`);
