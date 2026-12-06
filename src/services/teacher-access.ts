import { apiUrl } from "./api";

type Session = { token: string; expiresAt: number };
let session: Session | undefined;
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
  listeners.forEach((listener) => listener());
}
export function hasTeacherSession() {
  return !!session && session.expiresAt > Date.now();
}
// Memory only: no localStorage, sessionStorage, cookies or frontend access code.
export async function teacherFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (hasTeacherSession())
    headers.set("Authorization", `Bearer ${session!.token}`);
  const response = await fetch(apiUrl(path), {
    ...init,
    headers,
    cache: "no-store",
  });
  if (response.status === 401) setTeacherSession();
  return response; // Never automatically repeat a paid generation request.
}
