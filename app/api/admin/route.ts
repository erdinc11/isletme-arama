import { env } from "cloudflare:workers";
import { provinces, type Territory } from "../../../lib/directory";
import { dateInTurkey } from "../../../lib/follow-up";
import { getSessionUser, hashPassword } from "../../../lib/server-auth";

export const dynamic = "force-dynamic";

interface AdminEnv { FOLLOW_UPS: D1Database }
const settings = env as unknown as AdminEnv;
const json = (body: object, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});
const field = (body: Record<string, unknown>, key: string) => typeof body[key] === "string" ? body[key].trim() : "";

type UserRow = {
  id: string; username: string; displayName: string; role: string; active: number;
  lastLoginAt: string | null; createdAt: string;
  notes: number; meetings: number; rejected: number; callback: number; lastNoteAt: string | null;
};

function validTerritories(value: unknown): Territory[] | undefined {
  if (!Array.isArray(value) || value.length > 100) return;
  const out: Territory[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return;
    const province = field(item as Record<string, unknown>, "province");
    const district = field(item as Record<string, unknown>, "district");
    const found = provinces.find((p) => p.name === province);
    if (!found || (district && !found.districts.includes(district))) return;
    if (!out.some((t) => t.province === province && t.district === district)) out.push({ province, district });
  }
  return out;
}

async function adminUser(request: Request) {
  const user = await getSessionUser(settings.FOLLOW_UPS, request).catch(() => undefined);
  return user?.role === "admin" ? user : undefined;
}

export async function GET(request: Request) {
  if (!(await adminUser(request))) return json({ error: "Yetkiniz yok." }, 403);
  const db = settings.FOLLOW_UPS;
  try {
    const usersRes = await db.prepare(`
      SELECT u.id, u.username, u.display_name AS displayName, u.role, u.active,
        u.last_login_at AS lastLoginAt, u.created_at AS createdAt,
        (SELECT COUNT(*) FROM business_notes n WHERE n.owner_id = u.id) AS notes,
        (SELECT COUNT(*) FROM business_meetings m WHERE m.owner_id = u.id) AS meetings,
        (SELECT COUNT(*) FROM business_statuses s WHERE s.owner_id = u.id AND s.status = 'rejected') AS rejected,
        (SELECT COUNT(*) FROM business_statuses s WHERE s.owner_id = u.id AND s.status = 'callback') AS callback,
        (SELECT MAX(created_at) FROM business_notes n WHERE n.owner_id = u.id) AS lastNoteAt
      FROM users u ORDER BY u.created_at DESC
    `).all<UserRow>();
    const terrRes = await db.prepare("SELECT user_id AS userId, province, district FROM territories ORDER BY province, district").all<Territory & { userId: string }>();
    const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
    const [notesRes, meetingsRes, statusesRes, weekRes, upcomingRes] = await Promise.all([
      db.prepare("SELECT id, place_id AS placeId, place_name AS name, body, province, district, username, owner_id AS ownerId, created_at AS createdAt FROM business_notes ORDER BY created_at DESC LIMIT 300").all(),
      db.prepare("SELECT id, place_id AS placeId, place_name AS name, meeting_date AS date, meeting_time AS time, province, district, username, owner_id AS ownerId FROM business_meetings ORDER BY meeting_date DESC, meeting_time DESC LIMIT 300").all(),
      db.prepare("SELECT place_id AS placeId, place_name AS name, status, province, district, username, owner_id AS ownerId FROM business_statuses ORDER BY province, district LIMIT 300").all(),
      db.prepare("SELECT COUNT(*) AS c FROM business_notes WHERE created_at >= ?").bind(weekAgo).first<{ c: number }>(),
      db.prepare("SELECT COUNT(*) AS c FROM business_meetings WHERE meeting_date >= ?").bind(dateInTurkey()).first<{ c: number }>(),
    ]);
    const territoriesOf = (userId: string) => terrRes.results.filter((t) => t.userId === userId).map(({ province, district }) => ({ province, district }));
    return json({
      users: usersRes.results.map((u) => ({ ...u, active: Boolean(u.active), territories: territoriesOf(u.id), activity: u.notes + u.meetings + u.rejected + u.callback })),
      notes: notesRes.results,
      meetings: meetingsRes.results,
      statuses: statusesRes.results,
      totals: {
        users: usersRes.results.length,
        activeUsers: usersRes.results.filter((u) => u.active).length,
        notesThisWeek: weekRes?.c ?? 0,
        upcomingMeetings: upcomingRes?.c ?? 0,
      },
    });
  } catch {
    return json({ error: "Yönetim verileri yüklenemedi." }, 503);
  }
}

export async function POST(request: Request) {
  const me = await adminUser(request);
  if (!me) return json({ error: "Yetkiniz yok." }, 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "Geçersiz istek." }, 400);
  const db = settings.FOLLOW_UPS;
  const action = field(body, "action");
  try {
    if (action === "create-user") {
      const username = field(body, "username").toLowerCase();
      const displayName = field(body, "displayName");
      const password = typeof body.password === "string" ? body.password : "";
      const role = field(body, "role") === "admin" ? "admin" : "staff";
      const territories = validTerritories(body.territories) ?? [];
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) return json({ error: "Kullanıcı adı 3-32 karakter olmalı (harf, rakam, . _ -)." }, 400);
      if (!displayName || displayName.length > 80) return json({ error: "Ad soyad girin." }, 400);
      if (password.length < 6) return json({ error: "Şifre en az 6 karakter olmalı." }, 400);
      const id = crypto.randomUUID();
      await db.prepare("INSERT INTO users (id, username, password_hash, display_name, role, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)")
        .bind(id, username, await hashPassword(password), displayName, role, new Date().toISOString()).run();
      for (const t of territories) {
        await db.prepare("INSERT OR IGNORE INTO territories (user_id, province, district) VALUES (?, ?, ?)").bind(id, t.province, t.district).run();
      }
      return json({ ok: true, id });
    }
    const userId = field(body, "userId");
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: "Geçersiz kullanıcı." }, 400);
    const exists = await db.prepare("SELECT id FROM users WHERE id = ?").bind(userId).first();
    if (!exists) return json({ error: "Kullanıcı bulunamadı." }, 404);
    if (action === "set-active") {
      const active = body.active === true;
      if (!active && userId === me.id) return json({ error: "Kendi hesabınızı kapatamazsınız." }, 400);
      await db.prepare("UPDATE users SET active = ? WHERE id = ?").bind(active ? 1 : 0, userId).run();
      if (!active) await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
      return json({ ok: true });
    }
    if (action === "reset-password") {
      const password = typeof body.password === "string" ? body.password : "";
      if (password.length < 6) return json({ error: "Şifre en az 6 karakter olmalı." }, 400);
      await db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(password), userId).run();
      await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
      return json({ ok: true });
    }
    if (action === "set-territories") {
      const territories = validTerritories(body.territories);
      if (!territories) return json({ error: "Geçersiz bölge seçimi." }, 400);
      await db.prepare("DELETE FROM territories WHERE user_id = ?").bind(userId).run();
      for (const t of territories) {
        await db.prepare("INSERT OR IGNORE INTO territories (user_id, province, district) VALUES (?, ?, ?)").bind(userId, t.province, t.district).run();
      }
      return json({ ok: true });
    }
    return json({ error: "Geçersiz işlem." }, 400);
  } catch (e) {
    const message = e instanceof Error && /unique/i.test(e.message) ? "Bu kullanıcı adı zaten var." : "İşlem yapılamadı. Tekrar deneyin.";
    return json({ error: message }, /zaten var/.test(message) ? 409 : 503);
  }
}
