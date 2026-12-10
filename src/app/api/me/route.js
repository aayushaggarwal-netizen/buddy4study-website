import { NextResponse } from 'next/server';
import { AuthError, currentUser, publicUser, updateUser } from '@/server/auth';
import { api, body } from '@/server/http';

export const dynamic = 'force-dynamic';

// GET → { user } or { user: null }
export const GET = api(async () => {
  const user = await currentUser();
  return NextResponse.json({ user: user ? publicUser(user) : null }, { headers: { 'Cache-Control': 'no-store' } });
});

// PATCH { name?, stage?, onboarded?, prefs? }
export const PATCH = api(async (request) => {
  const user = await currentUser();
  if (!user) throw new AuthError('Please log in again.', 401);
  const input = await body(request);
  const allowed = Object.fromEntries(
    ['name', 'stage', 'onboarded', 'prefs'].filter((k) => k in input).map((k) => [k, input[k]]),
  );
  updateUser(user.id, allowed);
  return NextResponse.json({ user: publicUser(await currentUser()) });
});
