/**
 * 자료 수집 결과물 자동 파기 정책 (계획서 10·12장 보안 원칙).
 *
 * 정책:
 *   1. status = 'completed' 인 세션은 완료 1시간 후 파일 삭제 (세무사가 받았다고 가정)
 *   2. status = 'pending' / 'collecting' 인 세션은 expires_at 경과 시 'expired' 마킹 + 파일 삭제
 *   3. 'expired' / 'completed' 인 세션 + 파일 디렉토리 둘 다 정리
 *   4. credentials-store TTL(30분)은 별도로 자동 정리됨
 *
 * 실행 시점 (3중 안전):
 *   - ZIP 다운로드 직후 (즉시)
 *   - 대시보드 페이지 로드 시 (5분 throttle)
 *   - 서버 시작 + 30분마다 (instrumentation.ts)
 */

import { rmSync, existsSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { getDb } from "@/lib/db/client";
import {
  getSessionById,
  logEvent,
  updateSessionStatus,
} from "@/lib/db/repos/collection-session";

const ONE_HOUR_MS = 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface SweepResult {
  expiredMarked: number;
  filesPurged: number;
  orphanDirsPurged: number;
}

/** Step 1: pending/collecting 세션 중 expires_at 지난 것을 expired로 마킹. */
function markExpiredSessions(now: number): number {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id FROM collection_session
       WHERE status IN ('pending', 'collecting')
         AND expires_at < ?`
    )
    .all(now) as Array<{ id: string }>;

  for (const row of rows) {
    updateSessionStatus(row.id, "expired");
    logEvent("sweep_session_expired", row.id);
  }
  return rows.length;
}

/** Step 2: 파일 삭제 대상 세션 ID 목록 (정책에 따라). */
function findSessionsWithStaleFiles(now: number): string[] {
  const db = getDb();
  // completed 후 1시간 경과 OR expired
  const rows = db
    .prepare(
      `SELECT id FROM collection_session
       WHERE (status = 'completed' AND completed_at IS NOT NULL AND completed_at < ?)
          OR status = 'expired'`
    )
    .all(now - ONE_HOUR_MS) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

/** Step 3: 세션의 모든 파일 + 디렉토리 삭제 + job.file_path null 처리. */
export function purgeSessionFiles(sessionId: string): boolean {
  const dir = resolve(process.cwd(), "data", "files", sessionId);
  if (!existsSync(dir)) return false;
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch (err) {
    console.error(`[sweeper] purge failed for ${sessionId}:`, err);
    return false;
  }

  const db = getDb();
  db.prepare(
    `UPDATE collection_job
       SET file_path = NULL, file_size = NULL
       WHERE session_id = ? AND file_path IS NOT NULL`
  ).run(sessionId);

  logEvent("sweep_files_purged", sessionId, {
    purgedAt: Date.now(),
  });
  return true;
}

/** Step 4: data/files/ 안에 DB에 없는 고아 디렉토리도 정리. */
function purgeOrphanDirs(): number {
  const root = resolve(process.cwd(), "data", "files");
  if (!existsSync(root)) return 0;

  const db = getDb();
  const dirs = readdirSync(root).filter((name) => {
    try {
      return statSync(resolve(root, name)).isDirectory();
    } catch {
      return false;
    }
  });

  let purged = 0;
  for (const dirName of dirs) {
    const session = getSessionById(dirName);
    if (session) continue; // 정상 세션이면 건너뜀
    try {
      rmSync(resolve(root, dirName), { recursive: true, force: true });
      purged++;
    } catch (err) {
      console.error(`[sweeper] orphan dir purge failed: ${dirName}`, err);
    }
  }
  return purged;
}

/** Step 5: 7일 지난 expired 세션 row 자체는 cascade delete로 사라지지만,
 * MVP에선 row 보존 (event_log 트레이서빌리티 목적). 파일만 정리. */

/** 모든 단계 한 번에 실행. 짧은 시간 안에 끝나야 안전. */
export function sweep(): SweepResult {
  const now = Date.now();
  const expiredMarked = markExpiredSessions(now);

  const targets = findSessionsWithStaleFiles(now);
  let filesPurged = 0;
  for (const sid of targets) {
    if (purgeSessionFiles(sid)) filesPurged++;
  }

  const orphanDirsPurged = purgeOrphanDirs();

  return { expiredMarked, filesPurged, orphanDirsPurged };
}

/** Throttled lazy trigger: 마지막 sweep 후 5분 이내면 skip. 페이지 로드 부담 최소화. */
let lastSweepAt = 0;
const SWEEP_THROTTLE_MS = 5 * 60 * 1000;

export function maybeSweep(): SweepResult | null {
  const now = Date.now();
  if (now - lastSweepAt < SWEEP_THROTTLE_MS) return null;
  lastSweepAt = now;
  return sweep();
}
