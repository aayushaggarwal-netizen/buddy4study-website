import { NextResponse } from 'next/server';

/**
 * Sends visitors without a session to the login page before they reach the
 * student app. (The session itself is checked by the API on every request.)
 */
export function proxy(request) {
  if (request.cookies.get('b4s_session')?.value) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?next=${encodeURIComponent(request.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/dashboard', '/matches', '/applications', '/documents', '/profile', '/settings', '/community'],
};
