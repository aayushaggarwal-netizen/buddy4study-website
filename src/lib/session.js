'use client';
/**
 * Browser side of login. The server session (an httpOnly cookie) is the
 * source of truth; the design screens read a few localStorage keys, so this
 * module keeps those keys in step with the signed-in student and saves the
 * student's changes back to the server.
 */
import { toast } from './toast';

let user = null;

/** Design localStorage key → field saved on the student's account. */
const SYNCED = {
  'b4s-name': { field: 'name', read: (v) => v || '' },
  'b4s-onboarded': { field: 'onboarded', read: (v) => !!v },
  'b4s-stage': { field: 'stage', read: (v) => v || '' },
  'b4s-prefs': { field: 'prefs', read: (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } } },
};

export function currentUser() {
  return user;
}

export async function request(url, data, method = 'POST') {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
    credentials: 'same-origin',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Something went wrong. Please try again.');
  return json;
}

/** Copy the student's saved details into the keys the screens read. */
function applyUser(u) {
  user = u;
  const ls = window.localStorage;
  if (!u) {
    ['b4s-auth', 'b4s-name', 'b4s-onboarded', 'b4s-stage'].forEach((k) => ls.removeItem(k));
    return;
  }
  ls.setItem('b4s-auth', '1');
  u.name ? ls.setItem('b4s-name', u.name) : ls.removeItem('b4s-name');
  u.onboarded ? ls.setItem('b4s-onboarded', '1') : ls.removeItem('b4s-onboarded');
  u.stage ? ls.setItem('b4s-stage', u.stage) : ls.removeItem('b4s-stage');
  if (u.prefs) ls.setItem('b4s-prefs', JSON.stringify(u.prefs));
}

export async function loadSession() {
  try {
    const { user: u } = await request('/api/me', undefined, 'GET');
    applyUser(u);
  } catch {
    applyUser(null);
  }
  return user;
}

export function signedIn(u) {
  applyUser(u);
}

export async function signOut() {
  applyUser(null);
  try {
    // keepalive: the design's "Log out" is a link, so the page may be leaving.
    await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', keepalive: true });
  } catch { /* ignore: the session is gone from this browser either way */ }
}

let pending = {};
let timer = null;
function queueSave(field, value) {
  pending[field] = value;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const changes = pending;
    pending = {};
    try {
      const res = await request('/api/me', changes, 'PATCH');
      user = res.user;
    } catch (e) {
      toast(e.message, 'error');
    }
  }, 300);
}

/**
 * Drop-in for window.localStorage, used by the generated screens.
 * Writes to synced keys are saved on the account; removing 'b4s-auth'
 * (the design's "Log out") ends the server session.
 */
export const b4sStorage = {
  getItem: (k) => window.localStorage.getItem(k),
  setItem(k, v) {
    window.localStorage.setItem(k, v);
    if (user && SYNCED[k]) queueSave(SYNCED[k].field, SYNCED[k].read(v));
  },
  removeItem(k) {
    if (k === 'b4s-auth') {
      if (user) signOut();
      return;
    }
    window.localStorage.removeItem(k);
    if (user && SYNCED[k]) queueSave(SYNCED[k].field, SYNCED[k].read(null));
  },
};

/** The student's details as the screens show them. */
export function userView() {
  if (!user) return { name: '', id: '' };
  return { name: user.name || user.mobile || user.email || 'Student', id: user.id };
}
