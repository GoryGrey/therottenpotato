import { mkdir } from 'node:fs/promises';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../src/lib/auth';
import { ensureSchema, one, exec, nowIso } from '../src/lib/db';
import { createLocalD1 } from './d1-shim';

/**
 * Creates or promotes the owner account. There is no default password and no
 * seeded administrator: the owner supplies one here.
 *
 *   OWNER_PASSWORD='…' bun run scripts/create-owner.ts owner@example.com
 *
 * The password is read from the environment so it never lands in shell history
 * by argument. If OWNER_PASSWORD is absent you are prompted (input is echoed).
 */

let email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  email = (prompt('Owner email address:') ?? '').trim().toLowerCase();
}

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
  console.error('A valid email address is required: bun run scripts/create-owner.ts owner@example.com');
  process.exit(1);
}

let password = process.env.OWNER_PASSWORD ?? '';
if (!password) {
  password = prompt(`Owner password (at least ${MIN_PASSWORD_LENGTH} characters):`) ?? '';
}
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`The password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  process.exit(1);
}
if (password.length > 200) {
  console.error('The password must be 200 characters or fewer.');
  process.exit(1);
}

const displayName = (process.env.OWNER_NAME ?? 'Owner').slice(0, 40);
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);

const existing = await one<{ id: string; role: string }>(db, 'SELECT id, role FROM users WHERE email = ?', [email]);
const passwordHash = await hashPassword(password);
const now = nowIso();

if (existing) {
  await exec(db, "UPDATE users SET password_hash = ?, role = 'owner', status = 'active', updated_at = ? WHERE id = ?", [
    passwordHash,
    now,
    existing.id,
  ]);
  console.log(`Updated ${email}: password reset and role set to owner (was ${existing.role}).`);
} else {
  await exec(
    db,
    `INSERT INTO users (id, email, password_hash, display_name, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'owner', 'active', ?, ?)`,
    [crypto.randomUUID(), email, passwordHash, displayName, now, now],
  );
  console.log(`Created owner account for ${email} in ${databasePath}.`);
}

console.log('Sign in at /login. Change the password by re-running this script; do not reuse it elsewhere.');
