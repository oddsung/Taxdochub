/**
 * Next.js 13+ server startup hook.
 * Used to register the periodic cleanup sweeper.
 *
 * Runs once per Node.js process (i.e. dev server start, prod server boot).
 */
export async function register() {
  // node runtime only — skip during edge/middleware bundling
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { sweep } = await import("@/lib/cleanup/sweeper");

  // Initial sweep at boot (defensive: catches anything left from a crashed prior run).
  try {
    const r = sweep();
    if (r.expiredMarked || r.filesPurged || r.orphanDirsPurged) {
      console.log(
        `[sweeper] boot sweep: expired=${r.expiredMarked} purged=${r.filesPurged} orphan=${r.orphanDirsPurged}`
      );
    }
  } catch (err) {
    console.error("[sweeper] boot sweep failed:", err);
  }

  // Periodic sweep every 30 minutes.
  const interval = setInterval(() => {
    try {
      sweep();
    } catch (err) {
      console.error("[sweeper] periodic sweep failed:", err);
    }
  }, 30 * 60 * 1000);

  // Defensive: unref so the interval doesn't keep Node alive on shutdown.
  interval.unref?.();
}
