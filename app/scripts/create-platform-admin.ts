/**
 * Creates (or resets) the platform administrator account.
 *
 *   npx tsx scripts/create-platform-admin.ts <username> <full name> [password-file]
 *
 * The password is generated randomly and written to the given file (never printed),
 * default: D:\devtools\secrets\platform-admin.txt. The platform admin has no clinical access.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  const [username, fullName, passwordFile = "D:\\devtools\\secrets\\platform-admin.txt"] = process.argv.slice(2);
  if (!username || !fullName) {
    console.error("usage: tsx scripts/create-platform-admin.ts <username> <full name> [password-file]");
    process.exit(1);
  }
  const { getDb, closeDb } = await import("../src/shared/db/client");
  const { users } = await import("../src/shared/db/schema");
  const { hashPassword } = await import("../src/modules/auth/password");

  const password = randomBytes(15).toString("base64url");
  const passwordHash = await hashPassword(password);
  await getDb()
    .insert(users)
    .values({ username: username.toLowerCase(), fullName, passwordHash, isPlatformAdmin: true })
    .onConflictDoUpdate({ target: users.username, set: { passwordHash, isPlatformAdmin: true, status: "active", mustResetPassword: false } });
  await closeDb();

  mkdirSync(path.dirname(passwordFile), { recursive: true });
  writeFileSync(passwordFile, `username: ${username.toLowerCase()}\npassword: ${password}\n`, { encoding: "utf8" });
  console.log(`Platform admin "${username}" is ready. Credentials written to ${passwordFile}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
