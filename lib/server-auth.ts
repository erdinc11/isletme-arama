import type { Territory } from "./directory";

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  role: string;
  active: boolean;
  territories: Territory[];
};

const ITERATIONS = 100_000;

function hex(bytes: Uint8Array) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function unhex(text: string) {
  const out = new Uint8Array(text.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function derive(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS },
    key,
    256,
  );
  return hex(new Uint8Array(bits));
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${hex(salt)}$${await derive(password, salt)}`;
}

export async function verifyPassword(password: string, stored: string) {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const candidate = await derive(password, unhex(parts[2]));
  let diff = candidate.length ^ parts[3].length;
  for (let i = 0; i < Math.min(candidate.length, parts[3].length); i++) diff |= candidate.charCodeAt(i) ^ parts[3].charCodeAt(i);
  return diff === 0;
}

export function parseCookies(request: Request) {
  const map = new Map<string, string>();
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) map.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
  }
  return map;
}

export async function createSession(db: D1Database, userId: string) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const expires = new Date(Date.now() + 7 * 24 * 3600_000).toISOString();
  await db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").bind(token, userId, expires).run();
  return token;
}

export const sessionCookie = (token: string) =>
  `session=${token}; HttpOnly; Path=/; Max-Age=604800; SameSite=Lax; Secure`;
export const clearCookie = "session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax; Secure";

type UserRow = { id: string; username: string; display_name: string; role: string; active: number };

export async function getSessionUser(db: D1Database, request: Request): Promise<SessionUser | undefined> {
  const token = parseCookies(request).get("session");
  if (!token) return;
  const row = await db.prepare(`
    SELECT u.id, u.username, u.display_name, u.role, u.active
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ? AND u.active = 1
  `).bind(token, new Date().toISOString()).first<UserRow>().catch(() => undefined);
  if (!row) return;
  const { results } = await db.prepare("SELECT province, district FROM territories WHERE user_id = ? ORDER BY province, district")
    .bind(row.id).all<Territory>();
  return {
    id: row.id, username: row.username, displayName: row.display_name,
    role: row.role, active: Boolean(row.active), territories: results,
  };
}
