import { env } from "cloudflare:workers";
import {
  clearCookie, createSession, getSessionUser, parseCookies,
  sessionCookie, verifyPassword,
} from "../../../lib/server-auth";

export const dynamic = "force-dynamic";

interface AuthEnv { FOLLOW_UPS: D1Database }
const settings = env as unknown as AuthEnv;
const json = (body: object, status = 200, headers?: HeadersInit) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store", ...headers },
});

type UserRow = { id: string; password_hash: string; active: number };

export async function GET(request: Request) {
  const user = await getSessionUser(settings.FOLLOW_UPS, request).catch(() => undefined);
  if (!user) return json({ error: "Oturum yok." }, 401);
  return json({ user });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "Geçersiz istek." }, 400);
  const action = typeof body.action === "string" ? body.action : "";
  try {
    if (action === "logout") {
      const token = parseCookies(request).get("session");
      if (token) await settings.FOLLOW_UPS.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
      return json({ ok: true }, 200, { "Set-Cookie": clearCookie });
    }
    if (action !== "login") return json({ error: "Geçersiz işlem." }, 400);
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!username || !password) return json({ error: "Kullanıcı adı ve şifre girin." }, 400);
    const row = await settings.FOLLOW_UPS.prepare("SELECT id, password_hash, active FROM users WHERE username = ?")
      .bind(username).first<UserRow>();
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return json({ error: "Kullanıcı adı veya şifre hatalı." }, 401);
    }
    if (!row.active) return json({ error: "Hesabınız yönetici tarafından kapatılmıştır. Yöneticinize başvurun." }, 403);
    await settings.FOLLOW_UPS.prepare("UPDATE users SET last_login_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), row.id).run();
    const token = await createSession(settings.FOLLOW_UPS, row.id);
    const user = await getSessionUser(settings.FOLLOW_UPS, new Request(request.url, { headers: { cookie: `session=${token}` } }));
    return json({ user }, 200, { "Set-Cookie": sessionCookie(token) });
  } catch {
    return json({ error: "Giriş yapılamadı. Tekrar deneyin." }, 503);
  }
}
