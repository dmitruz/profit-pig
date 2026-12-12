/** Server-only helpers for the session cookie that carries the API access token. */

export const SESSION_COOKIE = "pp_session";

/** The API issues 1-hour tokens; the cookie lives exactly as long. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60;

export function apiBaseUrl(): string {
  return (process.env.API_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
};
