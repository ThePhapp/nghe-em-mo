import { apiUrl } from "./api";

type Session = { token: string; expiresAt: number };
const storageKey = "career-teacher-session";
function restoreSession(): Session | undefined {
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    if (
      stored?.backend === apiUrl("") &&
      typeof stored.token === "string" &&
      /^[a-f0-9]{64}$/.test(stored.token) &&
      Number.isFinite(stored.expiresAt) &&
      stored.expiresAt > Date.now()
    )
      return { token: stored.token, expiresAt: stored.expiresAt };
    sessionStorage.removeItem(storageKey);
  } catch {
    /* Storage may be unavailable; keep the session in memory instead. */
  }
}
let session: Session | undefined = restoreSession();
const listeners = new Set<() => void>();
export function subscribeTeacherAccess(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function teacherSession() {
  return session;
}
export function setTeacherSession(value?: Session) {
  session = value;
  try {
    if (value)
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ ...value, backend: apiUrl("") }),
      );
    else sessionStorage.removeItem(storageKey);
  } catch {
    /* Private browsing/storage restrictions must not prevent login. */
  }
  listeners.forEach((listener) => listener());
}
export function hasTeacherSession() {
  return !!session && session.expiresAt > Date.now();
}
// Only an expiring token is kept in sessionStorage, never the code or student photos.
export async function teacherFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const token = hasTeacherSession() ? session!.token : undefined;
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(apiUrl(path), {
    ...init,
    headers,
    cache: "no-store",
  });
  if (response.status === 401 && session?.token === token) setTeacherSession();
  return response; // Never automatically repeat a paid generation request.
}
