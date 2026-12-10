import 'server-only';
import { NextResponse } from 'next/server';
import { AuthError } from './auth';

/**
 * Wraps an API handler: accepts only same-site JSON requests for changes
 * (protects against cross-site request forgery) and turns errors into JSON.
 */
export function api(handler) {
  return async (request, ctx) => {
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        const origin = request.headers.get('origin');
        if (origin && new URL(origin).host !== request.headers.get('host')) {
          return NextResponse.json({ error: 'Cross-site request refused.' }, { status: 403 });
        }
        if (!(request.headers.get('content-type') || '').includes('application/json')) {
          return NextResponse.json({ error: 'Expected JSON.' }, { status: 415 });
        }
      }
      return await handler(request, ctx);
    } catch (err) {
      if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
      console.error(err);
      return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
  };
}

export async function body(request) {
  try { return (await request.json()) ?? {}; } catch { return {}; }
}
