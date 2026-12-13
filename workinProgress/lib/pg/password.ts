// Passwords in users.password_hash. Our table has one column and no salt column, so salt and hash
// are stored together in one string: "pbkdf2$<iterations>$<salt>$<hash>".
// The hash itself is the app's existing passwordHash (PBKDF2-SHA-256, 100 000 iterations).
import { passwordHash } from "../service";

const ITERATIONS = 100000; // the number passwordHash uses

export async function makePasswordHash(password: string, salt = crypto.randomUUID()) {
  return `pbkdf2$${ITERATIONS}$${salt}$${await passwordHash(password, salt)}`;
}

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  const [scheme, iterations, salt, hash] = stored.split("$");
  // Anything else (e.g. an old "not-a-real-hash") never matches.
  if (scheme !== "pbkdf2" || Number(iterations) !== ITERATIONS || !salt || !hash) return false;
  return (await passwordHash(password, salt)) === hash;
}
