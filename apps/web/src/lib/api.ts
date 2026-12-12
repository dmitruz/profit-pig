/** Browser-side client for the API, through the /api/backend proxy. */

import type { User } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Turns a NestJS/Zod error body into one readable sentence. */
export function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const b = body as { message?: unknown; issues?: { path?: unknown[]; message?: string }[] };
    if (Array.isArray(b.issues) && b.issues.length > 0) {
      return b.issues
        .map((i) => (i.path?.length ? `${i.path.join(".")}: ${i.message}` : i.message))
        .join("; ");
    }
    if (Array.isArray(b.message)) return b.message.join("; ");
    if (typeof b.message === "string" && b.message) return b.message;
  }
  if (status === 401) return "Your session has ended. Please sign in again.";
  if (status >= 500) return "Something went wrong on the server. Please try again.";
  return `Request failed (${status})`;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
  });
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && url.startsWith("/api/backend")) {
      // Outside React, so no router here; a full load also drops cached farm data.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    }
    throw new ApiError(errorMessage(body, res.status), res.status);
  }
  return body as T;
}

export const api = {
  get: <T>(path: string) => request<T>(`/api/backend/${path}`),
  post: <T>(path: string, data: unknown) =>
    request<T>(`/api/backend/${path}`, { method: "POST", body: JSON.stringify(data) }),
  put: <T>(path: string, data: unknown) =>
    request<T>(`/api/backend/${path}`, { method: "PUT", body: JSON.stringify(data) }),
  delete: (path: string) => request<void>(`/api/backend/${path}`, { method: "DELETE" }),
};

export const auth = {
  login: (data: { email: string; password: string }) =>
    request<{ user: User }>("/api/auth/login", { method: "POST", body: JSON.stringify(data) }),
  register: (data: { email: string; password: string; name: string }) =>
    request<{ user: User }>("/api/auth/register", { method: "POST", body: JSON.stringify(data) }),
  logout: () => request<{ ok: true }>("/api/auth/logout", { method: "POST" }),
};
