import { cookies } from "next/headers";
import { randomToken, tokenHash, validToken } from "./password";
import { database } from "./pg";

export type Admin = { id: string; email: string; version: number };
// Staff stays signed in on the device until "Sair" or a change of e-mail/password (which ends the other
// sessions). 400 days is the longest a browser keeps a cookie; renewSession pushes it forward on each visit.
export const SESSION_SECONDS = 400 * 24 * 60 * 60;
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;
const secureCookie = "__Host-pc_staff";
const localCookie = "pc_staff_local";
function authDb() {
  const client = database();
  if (!client) throw new Error("Authentication storage unavailable");
  return client;
}
export function sessionCookie(req: Request, token: string, maxAge = SESSION_SECONDS) {
  const secure = new URL(req.url).protocol === "https:";
  // SameSite=Lax: a link to the panel opened from WhatsApp or e-mail must land signed in. The cookie still
  // never travels with a cross-site POST, and state-changing routes also check the Origin.
  return `${secure ? secureCookie : localCookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
export async function currentSessionToken() {
  const jar = await cookies();
  // The development cookie is never accepted by a production build.
  return jar.get(secureCookie)?.value || (process.env.NODE_ENV === "development" ? jar.get(localCookie)?.value : undefined);
}
export async function getAdmin(): Promise<Admin | null> {
  const token = await currentSessionToken();
  const client = database();
  if (!token || !validToken(token) || !client) return null;
  return client.prepare(`SELECT a.id, a.email, a.version FROM admin_sessions s
    JOIN admin_accounts a ON a.id=s.admin_id AND a.version=s.version
    WHERE s.token_hash=? AND s.expires_at>? AND a.active=1`)
    .bind(tokenHash(token), Date.now()).first<Admin>();
}
export async function newSession(admin: Admin) {
  const token = randomToken();
  await authDb().prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").bind(Date.now()).run();
  await authDb().prepare("INSERT INTO admin_sessions (token_hash,admin_id,version,expires_at) VALUES (?,?,?,?)")
    .bind(tokenHash(token), admin.id, admin.version, Date.now() + SESSION_SECONDS * 1000).run();
  return token;
}
/**
 * Pushes the session of this request another SESSION_SECONDS ahead, at most once a day. Answers with the
 * Set-Cookie value to send back, or null when there is nothing to renew. Called from a route the panel
 * loads on every page (pages themselves cannot set cookies).
 */
export async function renewSession(req: Request) {
  const token = await currentSessionToken(), now = Date.now(), until = now + SESSION_SECONDS * 1000;
  if (!token || !validToken(token)) return null;
  const renewed = await authDb().prepare("UPDATE admin_sessions SET expires_at=? WHERE token_hash=? AND expires_at>? AND expires_at<? RETURNING admin_id")
    .bind(until, tokenHash(token), now, until - RENEW_AFTER_MS).first();
  return renewed ? sessionCookie(req, token) : null;
}
export async function revokeSession() {
  const token = await currentSessionToken();
  if (token && validToken(token)) await authDb().prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(tokenHash(token)).run();
}
