import { NextResponse } from 'next/server';
import { sendOtp } from '@/server/auth';
import { api, body } from '@/server/http';

// POST { channel: 'mobile' | 'email', identifier, via?: 'sms' | 'whatsapp' }
export const POST = api(async (request) => {
  const { channel, identifier, via } = await body(request);
  await sendOtp({ channel: channel === 'email' ? 'email' : 'mobile', via, value: identifier });
  return NextResponse.json({ ok: true });
});
