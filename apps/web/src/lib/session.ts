/** Server-only helpers for the session cookie that carries the API access token. */

export const SESSION_COOKIE = "pp_session";

/** The API issues 1-hour tokens; the cookie lives exactly as long. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60;

/**
 * API_URL wins; on Render, API_HOST holds the API service's public hostname
 * (its RENDER_EXTERNAL_HOSTNAME, wired in render.yaml).
 */
export function apiBaseUrl(): string {
  const host = process.env.API_HOST;
  const url = process.env.API_URL ?? (host ? `https://${host}` : "http://localhost:3000");
  return url.replace(/\/+$/, "");
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
};
