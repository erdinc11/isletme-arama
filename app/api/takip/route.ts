import { env } from "cloudflare:workers";
import { territoryAllows } from "../../../lib/directory";
import { dateInTurkey, validDate, validTime, type FollowMeeting, type FollowNote,
  type FollowSummary, type PlaceLabel } from "../../../lib/follow-up";
import { getSessionUser, type SessionUser } from "../../../lib/server-auth";

export const dynamic = "force-dynamic";

interface FollowEnv {
  FOLLOW_UPS: D1Database;
  GOOGLE_PLACES_API_KEY?: string;
}
const settings = env as unknown as FollowEnv;
const pageSize = 10;
const field = (body: Record<string, unknown>, key: string) => typeof body[key] === "string" ? body[key].trim() : "";
const validId = (id: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
const validPlace = (id: string) => /^[A-Za-z0-9_-]{1,512}$/.test(id);
const json = (body: object, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

function territoryFilter(user: SessionUser, alias: string) {
  if (user.role === "admin") return { sql: "1 = 1", params: [] as string[] };
  if (!user.territories.length) return { sql: "1 = 0", params: [] as string[] };
  const parts = user.territories.map(() => `(${alias}province = ? AND (${alias}district = '' OR ${alias}district = ?))`);
  return { sql: parts.join(" OR "), params: user.territories.flatMap((t) => [t.province, t.district]) };
}

async function placeLabel(placeId: string): Promise<PlaceLabel> {
  const key = settings.GOOGLE_PLACES_API_KEY;
  if (!key) return { placeId };
  try {
    const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=tr`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "displayName,googleMapsUri" },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return { placeId };
    const data = await response.json() as { displayName?: { text?: string }; googleMapsUri?: string };
    const maps = data.googleMapsUri && /^https:\/\/(?:www\.google\.com\/maps|maps\.google\.com\/)/.test(data.googleMapsUri)
      ? data.googleMapsUri : undefined;
    return { placeId, name: data.displayName?.text, maps };
  } catch {
    return { placeId };
  }
}

export async function GET(request: Request) {
  const user = await getSessionUser(settings.FOLLOW_UPS, request).catch(() => undefined);
  if (!user) return json({ error: "Takip kayıtlarını görmek için giriş yapın." }, 401);
  const params = new URL(request.url).searchParams;
  const view = params.get("view") ?? "summary";
  const page = Number(params.get("page") ?? "0");
  if (!Number.isSafeInteger(page) || page < 0) return json({ error: "Geçersiz sayfa." }, 400);
  try {
    const db = settings.FOLLOW_UPS;
    if (view === "summary") {
      const fs = territoryFilter(user, "s.");
      const fn = territoryFilter(user, "n.");
      const fm = territoryFilter(user, "m.");
      const { results } = await db.prepare(`
        SELECT place_id AS placeId, MAX(status) AS status, SUM(notes) AS notes, SUM(meetings) AS meetings
        FROM (
          SELECT s.place_id, s.status, 0 AS notes, 0 AS meetings FROM business_statuses s WHERE ${fs.sql}
          UNION ALL
          SELECT n.place_id, NULL, COUNT(*), 0 FROM business_notes n WHERE ${fn.sql} GROUP BY n.place_id
          UNION ALL
          SELECT m.place_id, NULL, 0, COUNT(*) FROM business_meetings m WHERE ${fm.sql} GROUP BY m.place_id
        ) GROUP BY place_id
      `).bind(...fs.params, ...fn.params, ...fm.params).all<FollowSummary>();
      return json({ entries: results });
    }

    const offset = page * pageSize;
    let records: Array<FollowNote | FollowMeeting>;
    if (view === "notes") {
      const f = territoryFilter(user, "n.");
      const { results } = await db.prepare(`
        SELECT n.id, n.place_id AS placeId, n.place_name AS name, n.body, n.created_at AS createdAt,
          n.province, n.district, n.username, n.owner_id AS ownerId
        FROM business_notes n WHERE ${f.sql} ORDER BY n.created_at DESC, n.id DESC LIMIT ? OFFSET ?
      `).bind(...f.params, pageSize + 1, offset).all<FollowNote>();
      records = results;
    } else if (view === "meetings") {
      const f = territoryFilter(user, "m.");
      const today = dateInTurkey();
      const { results } = await db.prepare(`
        SELECT m.id, m.place_id AS placeId, m.place_name AS name,
          m.meeting_date AS date, m.meeting_time AS time, m.province, m.district, m.username, m.owner_id AS ownerId
        FROM business_meetings m WHERE ${f.sql} ORDER BY (m.meeting_date < ?), m.meeting_date, m.meeting_time, m.id LIMIT ? OFFSET ?
      `).bind(...f.params, today, pageSize + 1, offset).all<FollowMeeting>();
      records = results;
    } else {
      return json({ error: "Geçersiz görünüm." }, 400);
    }
    const entries = records.slice(0, pageSize);
    const missing = [...new Set(entries.filter((e) => !e.name).map((e) => e.placeId))];
    const labels = new Map((await Promise.all(missing.map(placeLabel))).map((label) => [label.placeId, label]));
    return json({
      entries: entries.map((entry) => ({ ...entry, name: entry.name || labels.get(entry.placeId)?.name, maps: labels.get(entry.placeId)?.maps })),
      more: records.length > pageSize,
    });
  } catch {
    return json({ error: "Takip kayıtları yüklenemedi. Tekrar deneyin." }, 503);
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser(settings.FOLLOW_UPS, request).catch(() => undefined);
  if (!user) return json({ error: "Takip kaydetmek için giriş yapın." }, 401);
  const origin = request.headers.get("origin");
  if ((origin && origin !== new URL(request.url).origin) ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Geçersiz istek." }, 403);
  }
  const input: unknown = await request.json().catch(() => null);
  if (!input || typeof input !== "object") return json({ error: "Geçersiz kayıt." }, 400);
  const values = input as Record<string, unknown>;
  const action = field(values, "action");
  const id = field(values, "id");
  const placeId = field(values, "placeId");
  if (action !== "status" && !validId(id)) return json({ error: "Geçersiz kayıt numarası." }, 400);
  try {
    const db = settings.FOLLOW_UPS;
    if (action === "delete-note" || action === "delete-meeting") {
      const table = action === "delete-note" ? "business_notes" : "business_meetings";
      const sql = user.role === "admin"
        ? `DELETE FROM ${table} WHERE id = ?`
        : `DELETE FROM ${table} WHERE id = ? AND owner_id = ?`;
      await db.prepare(sql).bind(...(user.role === "admin" ? [id] : [id, user.id])).run();
      return json({ ok: true });
    }
    if (!validPlace(placeId)) return json({ error: "Geçersiz işletme." }, 400);
    const province = field(values, "province");
    const district = field(values, "district");
    const placeName = field(values, "name").slice(0, 200);
    if (user.role !== "admin" && !territoryAllows(user.territories, province, district)) {
      return json({ error: "Bu il/ilçe için yetkiniz yok." }, 403);
    }
    if (action === "status") {
      const status = values.status;
      if (status !== null && status !== "rejected" && status !== "callback") return json({ error: "Geçersiz durum." }, 400);
      if (status === null) {
        await db.prepare("DELETE FROM business_statuses WHERE owner_id = ? AND place_id = ?").bind(user.id, placeId).run();
      } else {
        await db.prepare(`
          INSERT INTO business_statuses (owner_id, place_id, status, province, district, username, place_name)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(owner_id, place_id) DO UPDATE SET status = excluded.status,
            province = excluded.province, district = excluded.district,
            username = excluded.username, place_name = excluded.place_name
        `).bind(user.id, placeId, status, province, district, user.username, placeName).run();
      }
    } else if (action === "note") {
      const body = field(values, "body");
      if (!body || body.length > 4000) return json({ error: "1 ile 4.000 karakter arasında bir not yazın." }, 400);
      await db.prepare(`
        INSERT INTO business_notes (id, owner_id, place_id, body, created_at, province, district, username, place_name)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `).bind(id, user.id, placeId, body, new Date().toISOString(), province, district, user.username, placeName).run();
    } else if (action === "meeting") {
      const date = field(values, "date");
      const time = field(values, "time");
      if (!validDate(date) || !validTime(time)) return json({ error: "Geçerli bir tarih ve saat seçin." }, 400);
      const result = await db.prepare(`
        INSERT INTO business_meetings (id, owner_id, place_id, meeting_date, meeting_time, province, district, username, place_name)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET meeting_date = excluded.meeting_date, meeting_time = excluded.meeting_time,
          province = excluded.province, district = excluded.district,
          username = excluded.username, place_name = excluded.place_name
        WHERE owner_id = excluded.owner_id AND place_id = excluded.place_id
      `).bind(id, user.id, placeId, date, time, province, district, user.username, placeName).run();
      if (!result.meta.changes) return json({ error: "Toplantı kaydı bulunamadı." }, 404);
    } else {
      return json({ error: "Geçersiz işlem." }, 400);
    }
    return json({ ok: true });
  } catch {
    return json({ error: "Takip kaydı değiştirilemedi. Tekrar deneyin." }, 503);
  }
}
