// Passwords in users.password_hash. Our table has one column and no salt column, so salt and hash
// are stored together in one string: "pbkdf2$<iterations>$<salt>$<hash>".
// The hash is PBKDF2-SHA-256 with 100 000 iterations.

const ITERATIONS = 100000;

const encode = (value: string) => new TextEncoder().encode(value);
const hex = (input: ArrayBuffer) =>
  Array.from(new Uint8Array(input), (n) => n.toString(16).padStart(2, "0")).join("");

/** SHA-256 as hex. Used for session tokens: only this hash is saved in the sessions table. */
export async function digest(value: string) {
  return hex(await crypto.subtle.digest("SHA-256", encode(value)));
}

/** PBKDF2-SHA-256 of the password with this salt, as hex. */
export async function passwordHash(secret: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", encode(secret), "PBKDF2", false, ["deriveBits"]);
  return hex(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", iterations: ITERATIONS, salt: encode(salt) },
      key,
      256,
    ),
  );
}

export async function makePasswordHash(password: string, salt = crypto.randomUUID()) {
  return `pbkdf2$${ITERATIONS}$${salt}$${await passwordHash(password, salt)}`;
}

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  const [scheme, iterations, salt, hash] = stored.split("$");
  // Anything else (e.g. an old "not-a-real-hash") never matches.
  if (scheme !== "pbkdf2" || Number(iterations) !== ITERATIONS || !salt || !hash) return false;
  return (await passwordHash(password, salt)) === hash;
}
