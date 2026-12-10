import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { getDb } from './db';
import { deliverOtp } from './otp-delivery';

export const SESSION_COOKIE = 'b4s_session';
const SESSION_DAYS = 30;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_MAX_SENDS_PER_HOUR = 5;

export class AuthError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const pepper = () => process.env.AUTH_SECRET || 'dev-only-secret-change-me';
const hashCode = (identifier, code) => sha256(`${pepper()}:${identifier}:${code}`);

/** Validate and normalise a mobile number or email address. */
export function normalizeIdentifier(channel, raw) {
  const value = String(raw ?? '').trim();
  if (channel === 'email') {
    const email = value.toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AuthError('Enter a valid email address.');
    }
    return { column: 'email', identifier: email };
  }
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) throw new AuthError('Enter a valid 10-digit mobile number.');
  return { column: 'mobile', identifier: `+91${digits}` };
}

export async function sendOtp({ channel, via, value }) {
  const { identifier } = normalizeIdentifier(channel, value);
  const now = Date.now();
  const row = getDb().prepare('SELECT * FROM otps WHERE identifier = ?').get(identifier);
  let sendsInHour = 1;
  let hourStarted = now;
  if (row) {
    const wait = row.last_sent_at + OTP_RESEND_MS - now;
    if (wait > 0) throw new AuthError(`Please wait ${Math.ceil(wait / 1000)} seconds before asking for a new code.`, 429);
    if (now - row.hour_started < 3600_000) {
      if (row.sends_in_hour >= OTP_MAX_SENDS_PER_HOUR) {
        throw new AuthError('Too many codes requested. Try again in an hour.', 429);
      }
      sendsInHour = row.sends_in_hour + 1;
      hourStarted = row.hour_started;
    }
  }
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  getDb().prepare(
    `INSERT INTO otps (identifier, code_hash, expires_at, attempts, last_sent_at, sends_in_hour, hour_started)
     VALUES (?, ?, ?, 0, ?, ?, ?)
     ON CONFLICT(identifier) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at,
       attempts = 0, last_sent_at = excluded.last_sent_at, sends_in_hour = excluded.sends_in_hour,
       hour_started = excluded.hour_started`,
  ).run(identifier, hashCode(identifier, code), now + OTP_TTL_MS, now, sendsInHour, hourStarted);
  await deliverOtp({ channel, via, identifier, code });
}

/** Check the code; on success find or create the student and return them. */
export function verifyOtp({ channel, value, code }) {
  const { column, identifier } = normalizeIdentifier(channel, value);
  const entered = String(code ?? '').replace(/\D/g, '');
  if (entered.length !== 6) throw new AuthError('Enter the 6-digit code.');
  const row = getDb().prepare('SELECT * FROM otps WHERE identifier = ?').get(identifier);
  if (!row || row.expires_at < Date.now()) throw new AuthError('This code has expired. Ask for a new one.');
  if (row.attempts >= OTP_MAX_ATTEMPTS) throw new AuthError('Too many wrong attempts. Ask for a new code.', 429);
  const ok = crypto.timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hashCode(identifier, entered)));
  if (!ok) {
    getDb().prepare('UPDATE otps SET attempts = attempts + 1 WHERE identifier = ?').run(identifier);
    const left = OTP_MAX_ATTEMPTS - row.attempts - 1;
    throw new AuthError(left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong attempts. Ask for a new code.');
  }
  getDb().prepare('DELETE FROM otps WHERE identifier = ?').run(identifier);
  let user = getDb().prepare(`SELECT * FROM users WHERE ${column} = ?`).get(identifier);
  if (!user) {
    const { lastInsertRowid } = getDb().prepare(`INSERT INTO users (${column}) VALUES (?)`).run(identifier);
    user = getDb().prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid);
  }
  return user;
}

export async function startSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  const expires = now + SESSION_DAYS * 86400_000;
  getDb().prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(sha256(token), userId, expires, now);
  getDb().prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: new Date(expires),
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  jar.delete(SESSION_COOKIE);
}

/** The signed-in student, or null. */
export async function currentUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = getDb().prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).get(sha256(token), Date.now());
  return row ?? null;
}

/** What the browser may see about a student. */
export function publicUser(u) {
  let prefs = null;
  try { prefs = u.prefs ? JSON.parse(u.prefs) : null; } catch { prefs = null; }
  return {
    id: `B4S-${String(u.id).padStart(6, '0')}`,
    name: u.name || '',
    mobile: u.mobile || '',
    email: u.email || '',
    stage: u.stage || '',
    onboarded: !!u.onboarded,
    prefs,
  };
}

export function updateUser(id, changes) {
  const set = [];
  const args = [];
  if ('name' in changes) {
    const name = String(changes.name ?? '').trim().replace(/\s+/g, ' ');
    if (name.length > 100) throw new AuthError('Name is too long.');
    set.push('name = ?'); args.push(name || null);
  }
  if ('stage' in changes) {
    const stage = String(changes.stage ?? '').trim();
    if (stage.length > 50) throw new AuthError('Stage is too long.');
    set.push('stage = ?'); args.push(stage || null);
  }
  if ('onboarded' in changes) { set.push('onboarded = ?'); args.push(changes.onboarded ? 1 : 0); }
  if ('prefs' in changes) {
    const json = changes.prefs == null ? null : JSON.stringify(changes.prefs);
    if (json && json.length > 10_000) throw new AuthError('Preferences are too large.');
    set.push('prefs = ?'); args.push(json);
  }
  if (!set.length) return;
  set.push("updated_at = datetime('now')");
  getDb().prepare(`UPDATE users SET ${set.join(', ')} WHERE id = ?`).run(...args, id);
}
