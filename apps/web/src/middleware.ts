import { NextResponse } from "next/server";

// The operator pages must never be framed, including by sibling subdomains that receive the session cookie.
export const config = { matcher: ["/admin/:path*"] };

export function middleware() {
  const response = NextResponse.next();
  response.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}
