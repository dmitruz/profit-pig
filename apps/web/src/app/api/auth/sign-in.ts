import { NextResponse } from "next/server";
import { apiBaseUrl, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

/**
 * Forwards login/register to the API and keeps the returned token in an
 * httpOnly cookie, so browser JavaScript never sees it.
 */
export async function signIn(request: Request, action: "login" | "register") {
  let upstream: Response;
  try {
    upstream = await fetch(`${apiBaseUrl()}/api/v1/auth/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: await request.text(),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      { message: "The server is not reachable. Please try again in a minute." },
      { status: 502 },
    );
  }

  const body = (await upstream.json().catch(() => ({}))) as {
    accessToken?: string;
    user?: unknown;
  };
  if (!upstream.ok || !body.accessToken) {
    return NextResponse.json(body, { status: upstream.ok ? 502 : upstream.status });
  }

  const response = NextResponse.json({ user: body.user });
  response.cookies.set(SESSION_COOKIE, body.accessToken, sessionCookieOptions);
  return response;
}
