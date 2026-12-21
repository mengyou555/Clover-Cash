import { db } from './db';
import { buildSeed } from './seed';

const PASSWORD_STORAGE_KEY = 'clovercash.settings-reset-password.v1';
const PASSWORD_HASH_ITERATIONS = 210_000;
const PASSWORD_SALT_BYTES = 16;
const PASSWORD_HASH_BITS = 256;
export const RESET_PASSWORD_MIN_LENGTH = 6;

interface StoredCredential {
  version: 1;
  salt: string;
  hash: string;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) throw new Error('Invalid reset password data');
  const bytes = new Uint8Array(value.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function readCredential(): StoredCredential | undefined {
  const raw = localStorage.getItem(PASSWORD_STORAGE_KEY);
  if (raw === null) return undefined;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('Invalid reset password data');
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    !('version' in value) ||
    value.version !== 1 ||
    !('salt' in value) ||
    typeof value.salt !== 'string' ||
    !/^(?:[0-9a-f]{2}){16}$/i.test(value.salt) ||
    !('hash' in value) ||
    typeof value.hash !== 'string' ||
    !/^(?:[0-9a-f]{2}){32}$/i.test(value.hash)
  ) {
    throw new Error('Invalid reset password data');
  }
  return { version: 1, salt: value.salt, hash: value.hash };
}

async function derivePasswordHash(password: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PASSWORD_HASH_ITERATIONS },
    key,
    PASSWORD_HASH_BITS,
  );
  return new Uint8Array(bits);
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}

export function hasSettingsResetPassword(): boolean {
  return localStorage.getItem(PASSWORD_STORAGE_KEY) !== null;
}

export async function setSettingsResetPassword(password: string): Promise<void> {
  if (password.length < RESET_PASSWORD_MIN_LENGTH) throw new Error('Reset password is too short');
  const salt = crypto.getRandomValues(new Uint8Array(PASSWORD_SALT_BYTES));
  const hash = await derivePasswordHash(password, salt);
  localStorage.setItem(PASSWORD_STORAGE_KEY, JSON.stringify({ version: 1, salt: toHex(salt), hash: toHex(hash) }));
}

export async function verifySettingsResetPassword(password: string): Promise<boolean> {
  const credential = readCredential();
  if (!credential) return false;
  const hash = await derivePasswordHash(password, fromHex(credential.salt));
  return equalBytes(hash, fromHex(credential.hash));
}

async function applyFreshSeed(): Promise<void> {
  const seed = buildSeed();
  await db.transaction(
    'rw',
    [db.categories, db.accounts, db.transactions, db.recurring, db.settings, db.monthlyGoals, db.timedGoals, db.slipInbox, db.trash],
    async () => {
      await db.categories.clear();
      await db.accounts.clear();
      await db.transactions.clear();
      await db.recurring.clear();
      await db.settings.clear();
      await db.monthlyGoals.clear();
      await db.timedGoals.clear();
      await db.slipInbox.clear();
      await db.trash.clear();
      await db.categories.bulkAdd(seed.categories);
      await db.accounts.bulkAdd(seed.accounts);
      await db.settings.bulkAdd(seed.settings);
    },
  );
}

export async function resetAllDataWithPassword(password: string): Promise<boolean> {
  if (!(await verifySettingsResetPassword(password))) return false;
  await applyFreshSeed();
  return true;
}
