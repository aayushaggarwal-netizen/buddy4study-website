import { NextResponse } from 'next/server';
import { endSession } from '@/server/auth';
import { api } from '@/server/http';

export const POST = api(async () => {
  await endSession();
  return NextResponse.json({ ok: true });
});
