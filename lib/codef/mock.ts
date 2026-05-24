import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { getDocumentByKey } from "@/lib/documents/catalog";
import type { Category } from "@/lib/db/types";
import type {
  CodefProvider,
  CollectionInput,
  CollectionResult,
} from "@/lib/codef/provider";

export interface MockCollectionInput {
  sessionId: string;
  taxYear: number;
  clientName: string;
  category: Category;
  documentType: string;
}

export interface MockCollectionResult {
  filePath: string;
  fileSize: number;
  meta: Record<string, unknown>;
}

export class MockCodefProvider implements CodefProvider {
  readonly name = "mock";
  async collect(input: CollectionInput): Promise<CollectionResult> {
    const r = await mockCollect(input);
    return {
      kind: "success",
      filePath: r.filePath,
      fileSize: r.fileSize,
      meta: r.meta,
    };
  }
}

/**
 * Returns absolute path to a directory where collected files for the session live.
 * Auto-creates if missing.
 */
export function sessionFilesDir(sessionId: string): string {
  const dir = resolve(process.cwd(), "data", "files", sessionId);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

const MIN_DELAY_MS = 800;
const MAX_DELAY_MS = 2200;
// 약 10% 확률로 실패 시뮬레이션 (재시도/누락 UX 검증용)
const FAIL_RATE = 0.0;

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

function randomDelay() {
  return MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
}

export async function mockCollect(
  input: MockCollectionInput
): Promise<MockCollectionResult> {
  await sleep(randomDelay());

  if (Math.random() < FAIL_RATE) {
    throw new Error("Mock 수집 실패 시뮬레이션 (FAIL_RATE)");
  }

  const def = getDocumentByKey(input.category, input.documentType);
  if (!def) throw new Error(`unknown document type: ${input.category}/${input.documentType}`);

  const dir = sessionFilesDir(input.sessionId);
  const fileName = `${def.category}_${def.documentType}.${def.fileExtension}`;
  const filePath = join(dir, fileName);

  const body = buildDummyBody({
    label: def.label,
    institution: def.institution,
    description: def.description,
    taxYear: input.taxYear,
    clientName: input.clientName,
  });

  writeFileSync(filePath, body, "utf8");

  const stat = Buffer.byteLength(body, "utf8");
  return {
    filePath,
    fileSize: stat,
    meta: {
      mock: true,
      generatedAt: new Date().toISOString(),
      institution: def.institution,
    },
  };
}

function buildDummyBody(args: {
  label: string;
  institution: string;
  description: string;
  taxYear: number;
  clientName: string;
}): string {
  const lines: string[] = [];
  lines.push("==========================================");
  lines.push("  ⚠️ MOCK DATA — 실제 자료가 아닙니다 ⚠️");
  lines.push("  TaxDocHub MVP / CODEF Mock 모드");
  lines.push("==========================================");
  lines.push("");
  lines.push(`서류명     : ${args.label}`);
  lines.push(`발급기관   : ${args.institution}`);
  lines.push(`설명       : ${args.description}`);
  lines.push(`귀속연도   : ${args.taxYear}년`);
  lines.push(`대상자     : ${args.clientName}`);
  lines.push(`발급시각   : ${new Date().toLocaleString("ko-KR")}`);
  lines.push("");
  lines.push("--- 더미 데이터 (검증용) ---");
  lines.push(generateDummyRows(args.label));
  lines.push("");
  lines.push("==========================================");
  lines.push("  본 파일은 실제 CODEF 연동 시 PDF/엑셀로 교체됩니다.");
  lines.push("==========================================");
  return lines.join("\n");
}

function generateDummyRows(label: string): string {
  const samples = [
    "2025-01-15 | 매출세금계산서 발행 | +1,200,000",
    "2025-02-22 | 사무용품 구매        | -85,400",
    "2025-03-08 | 임대료 지출         | -1,500,000",
    "2025-04-30 | 매출세금계산서 발행 | +3,400,000",
    "2025-06-12 | 통신비             | -68,000",
    "2025-08-04 | 매출세금계산서 발행 | +980,000",
    "2025-10-19 | 사업장 보험료       | -120,000",
    "2025-12-31 | 결산 마감          | —",
  ];
  return [`[${label}] 거래 요약 샘플`, ...samples].join("\n");
}
