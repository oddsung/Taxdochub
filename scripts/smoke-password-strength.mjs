// Verifies the password strength heuristic across the meter's 5 bands.
// Mirrors lib/auth/password-strength.ts — keep in sync if scoring changes.
//
// The meter is UX-only feedback; the hard min-length floor is enforced by
// Zod in the server action. This smoke pins the visual bands so the meter
// doesn't silently grade weak passwords as strong (or vice versa).

function evaluate(pw) {
  if (pw.length === 0) return { level: "weak", score: 0, label: "" };
  if (pw.length < 8) return { level: "weak", score: 1, label: "너무 짧음" };

  const classes =
    (/[a-z]/.test(pw) ? 1 : 0) +
    (/[A-Z]/.test(pw) ? 1 : 0) +
    (/\d/.test(pw) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(pw) ? 1 : 0);

  if (pw.length >= 14 && classes >= 3) return { level: "strong", score: 4, label: "강함" };
  if (pw.length >= 12 && classes >= 2) return { level: "good", score: 3, label: "양호" };
  if (pw.length >= 10 || classes >= 2) return { level: "fair", score: 2, label: "보통" };
  return { level: "weak", score: 1, label: "약함" };
}

const cases = [
  { pw: "", expect: "weak", score: 0 },
  { pw: "abc", expect: "weak", score: 1 },        // too short
  { pw: "aaaaaaaa", expect: "weak", score: 1 },   // 8 chars, 1 class
  { pw: "Aaaaaaaa", expect: "fair", score: 2 },   // 8 chars, 2 classes
  { pw: "aaaaaaaaaa", expect: "fair", score: 2 }, // 10 chars, 1 class
  { pw: "Aaaaaaaaaaaa", expect: "good", score: 3 }, // 12 chars, 2 classes
  { pw: "Aaaaaa1aaaaaa1", expect: "strong", score: 4 }, // 14+ chars, 3 classes
  { pw: "demo1234", expect: "fair", score: 2 },   // the demo seed password
  { pw: "P@ssw0rd!Strong", expect: "strong", score: 4 }, // realistic strong
];

for (const c of cases) {
  const got = evaluate(c.pw);
  if (got.level !== c.expect || got.score !== c.score) {
    throw new Error(
      `'${c.pw}': expected ${c.expect}/${c.score}, got ${got.level}/${got.score}`
    );
  }
  const visible = c.pw === "" ? "(empty)" : c.pw;
  console.log(`✓ '${visible}' → ${got.level} (score=${got.score}, label='${got.label}')`);
}

console.log("\n🎉 Password strength smoke test passed.");
