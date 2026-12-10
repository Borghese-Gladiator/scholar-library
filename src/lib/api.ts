import type { Change } from "../../shared/types";

export class AuthError extends Error {}

async function req(path: string, init: RequestInit = {}) {
  const r = await fetch(path, { credentials: "same-origin", ...init });
  if (r.status === 401) throw new AuthError();
  if (!r.ok) throw new Error(`${init.method ?? "GET"} ${path} failed with ${r.status}`);
  return r;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  push: (changes: Change[]) =>
    req("/api/changes", jsonInit("POST", { changes })).then((r) => r.json() as Promise<{ accepted: string[]; rejected: string[] }>),
  pull: (after: number) =>
    req(`/api/changes?after=${after}`).then((r) => r.json() as Promise<{ changes: Change[]; more: boolean }>),
  shared: () =>
    req("/api/shared").then((r) => r.json() as Promise<{ changes: Change[]; owners: Record<string, string> }>),
  putBlob: (hash: string, data: Blob) => req(`/api/blobs/${hash}`, { method: "PUT", body: data }),
  getBlob: (hash: string) => req(`/api/blobs/${hash}`).then((r) => r.blob()),
  logout: () => fetch("/api/logout", { method: "POST" }),
  logoutAll: () => req("/api/logout-all", { method: "POST" }),
  pushSubscribe: (subscription: PushSubscription, tz: string) => req("/api/push/subscribe", jsonInit("POST", { subscription, tz })),
  pushUnsubscribe: (endpoint: string) => req("/api/push/unsubscribe", jsonInit("POST", { endpoint })),
};

const serverError = async (r: Response, fallback: string) =>
  ((await r.json().catch(() => null))?.error as string | undefined) ?? fallback;

export async function login(email: string, password: string) {
  const r = await fetch("/api/login", jsonInit("POST", { email, password }));
  if (r.status === 401) throw new Error("Wrong email or password.");
  if (r.status === 429) throw new Error(await serverError(r, "Too many sign-in attempts."));
  if (!r.ok) throw new Error("Could not sign in. Try again.");
  return (await r.json()).user as { id: string; email: string; name: string };
}

export async function changePassword(current: string, next: string) {
  const r = await fetch("/api/password", jsonInit("POST", { current, next }));
  if (r.status === 401) throw new Error("Your session ended. Sign in again first.");
  if (!r.ok) throw new Error(await serverError(r, "Could not change the password. Try again."));
}

export async function whoami() {
  const r = await fetch("/api/me", { credentials: "same-origin" });
  if (r.status === 401) return "unauthorized" as const;
  if (!r.ok) throw new Error("me failed");
  return (await r.json()).user as { id: string; email: string; name: string };
}
