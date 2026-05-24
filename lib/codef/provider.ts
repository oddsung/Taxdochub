import type { Category } from "@/lib/db/types";

export interface CollectionInput {
  sessionId: string;
  taxYear: number;
  clientName: string;
  category: Category;
  documentType: string;
}

export type CollectionResult =
  | {
      kind: "success";
      filePath: string;
      fileSize: number;
      meta: Record<string, unknown>;
    }
  | {
      kind: "awaiting_2way";
      /** JSON-serializable twoWayInfo + extras (jobIndex, threadIndex, jti, twoWayTimestamp, method, extraInfo) */
      twoWayInfo: Record<string, unknown>;
      meta?: Record<string, unknown>;
    };

export interface CodefProvider {
  readonly name: string;
  collect(input: CollectionInput): Promise<CollectionResult>;
  /** Optional: continue a 2-step flow after the client confirms phone auth. */
  confirmTwoWay?(
    input: CollectionInput,
    twoWayInfo: Record<string, unknown>
  ): Promise<CollectionResult>;
}

let cachedProvider: CodefProvider | null = null;

export async function getCodefProvider(): Promise<CodefProvider> {
  if (cachedProvider) return cachedProvider;

  const useMock = (process.env.USE_CODEF_MOCK ?? "true").toLowerCase() !== "false";
  if (useMock) {
    const { MockCodefProvider } = await import("@/lib/codef/mock");
    cachedProvider = new MockCodefProvider();
  } else {
    const { RealCodefProvider } = await import("@/lib/codef/real");
    cachedProvider = new RealCodefProvider();
  }
  return cachedProvider;
}

export function resetCodefProvider(): void {
  cachedProvider = null;
}
