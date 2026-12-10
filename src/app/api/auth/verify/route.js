import { NextResponse } from 'next/server';
import { publicUser, startSession, verifyOtp } from '@/server/auth';
import { api, body } from '@/server/http';

// POST { channel, identifier, code } → signs the student in (creates the account on first login)
export const POST = api(async (request) => {
  const { channel, identifier, code } = await body(request);
  const user = verifyOtp({ channel: channel === 'email' ? 'email' : 'mobile', value: identifier, code });
  await startSession(user.id);
  return NextResponse.json({ user: publicUser(user) });
});
