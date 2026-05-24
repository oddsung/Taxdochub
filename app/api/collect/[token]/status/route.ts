import { NextResponse } from "next/server";
import {
  getSessionByToken,
  listJobsForSession,
} from "@/lib/db/repos/collection-session";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const session = getSessionByToken(token);
  if (!session) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const jobs = listJobsForSession(session.id);
  return NextResponse.json({
    session: {
      status: session.status,
      completed_at: session.completed_at,
    },
    jobs,
  });
}
