export type PasswordStrength = "weak" | "fair" | "good" | "strong";

export interface PasswordStrengthResult {
  level: PasswordStrength;
  /** 0..4 — how many bars to fill in the meter */
  score: number;
  /** Human-readable Korean label for the level */
  label: string;
}

/**
 * Cheap heuristic strength meter for UX feedback only.
 * Server still enforces the hard min-length (8 chars) — this just nudges
 * users toward stronger passwords without pulling in zxcvbn (~400KB).
 */
export function evaluatePassword(pw: string): PasswordStrengthResult {
  if (pw.length === 0) {
    return { level: "weak", score: 0, label: "" };
  }
  if (pw.length < 8) {
    return { level: "weak", score: 1, label: "너무 짧음" };
  }

  const classes =
    (/[a-z]/.test(pw) ? 1 : 0) +
    (/[A-Z]/.test(pw) ? 1 : 0) +
    (/\d/.test(pw) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(pw) ? 1 : 0);

  if (pw.length >= 14 && classes >= 3) {
    return { level: "strong", score: 4, label: "강함" };
  }
  if (pw.length >= 12 && classes >= 2) {
    return { level: "good", score: 3, label: "양호" };
  }
  if (pw.length >= 10 || classes >= 2) {
    return { level: "fair", score: 2, label: "보통" };
  }
  return { level: "weak", score: 1, label: "약함" };
}
