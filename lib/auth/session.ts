import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";

export interface SessionData {
  accountantId?: string;
  email?: string;
  name?: string;
}

const password = process.env.SESSION_SECRET;
if (!password || password.length < 32) {
  throw new Error(
    "SESSION_SECRET must be set and at least 32 characters long. See .env.example."
  );
}

const sessionOptions: SessionOptions = {
  password,
  cookieName: "taxdochub_session",
  cookieOptions: {
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  },
};

export async function getSession() {
  const cookieStore = await cookies();
  return getIronSession<SessionData>(cookieStore, sessionOptions);
}

export async function requireSession() {
  const session = await getSession();
  if (!session.accountantId) {
    throw new Error("Unauthorized");
  }
  return session as SessionData & { accountantId: string };
}
