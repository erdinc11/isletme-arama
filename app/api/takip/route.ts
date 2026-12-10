import { env } from "cloudflare:workers";
import { dateInTurkey, validDate, validTime, type FollowMeeting, type FollowNote,
  type FollowSummary, type PlaceLabel,
} from "../../../lib/follow-up";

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
const ownerOf = (request: Request) => request.headers.get("oai-authenticated-user-id")?.trim() || "yerel-kullanici";
const json = (body: object, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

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
  const owner = ownerOf(request);
  if (!owner) return json({ error: "Takip kayıtlarını görmek için oturum açın." }, 401);
  const params = new URL(request.url).searchParams;
  const view = params.get("view") ?? "summary";
  const page = Number(params.get("page") ?? "0");
  if (!Number.isSafeInteger(page) || page < 0) return json({ error: "Geçersiz sayfa." }, 400);
  try {
    const db = settings.FOLLOW_UPS;
    if (view === "summary") {
      const { results } = await db.prepare(`
        SELECT place_id AS placeId, MAX(status) AS status, SUM(notes) AS notes, SUM(meetings) AS meetings
        FROM (
          SELECT place_id, status, 0 AS notes, 0 AS meetings FROM business_statuses WHERE owner_id = ?1
          UNION ALL
          SELECT place_id, NULL, COUNT(*), 0 FROM business_notes WHERE owner_id = ?1 GROUP BY place_id
          UNION ALL
          SELECT place_id, NULL, 0, COUNT(*) FROM business_meetings WHERE owner_id = ?1 GROUP BY place_id
        ) GROUP BY place_id
      `).bind(owner).all<FollowSummary>();
      return json({ entries: results });
    }

    const offset = page * pageSize;
    let records: Array<FollowNote | FollowMeeting>;
    if (view === "notes") {
      const { results } = await db.prepare(`
        SELECT id, place_id AS placeId, body, created_at AS createdAt FROM business_notes
        WHERE owner_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?
      `).bind(owner, pageSize + 1, offset).all<FollowNote>();
      records = results;
    } else if (view === "meetings") {
      const today = dateInTurkey();
      const { results } = await db.prepare(`
        SELECT id, place_id AS placeId, meeting_date AS date, meeting_time AS time FROM business_meetings
        WHERE owner_id = ? ORDER BY (meeting_date < ?), meeting_date, meeting_time, id LIMIT ? OFFSET ?
      `).bind(owner, today, pageSize + 1, offset).all<FollowMeeting>();
      records = results;
    } else {
      return json({ error: "Geçersiz görünüm." }, 400);
    }
    const entries = records.slice(0, pageSize);
    const labels = new Map((await Promise.all([...new Set(entries.map(({ placeId }) => placeId))].map(placeLabel)))
      .map((label) => [label.placeId, label]));
    return json({ entries: entries.map((entry) => ({ ...entry, ...labels.get(entry.placeId) })), more: records.length > pageSize });
  } catch {
    return json({ error: "Takip kayıtları yüklenemedi. Tekrar deneyin." }, 503);
  }
}

export async function POST(request: Request) {
  const owner = ownerOf(request);
  if (!owner) return json({ error: "Takip kaydetmek için oturum açın." }, 401);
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
      const query = action === "delete-note"
        ? "DELETE FROM business_notes WHERE id = ? AND owner_id = ?"
        : "DELETE FROM business_meetings WHERE id = ? AND owner_id = ?";
      await db.prepare(query).bind(id, owner).run();
      return json({ ok: true });
    }
    if (!validPlace(placeId)) return json({ error: "Geçersiz işletme." }, 400);
    if (action === "status") {
      const status = values.status;
      if (status !== null && status !== "rejected" && status !== "callback") return json({ error: "Geçersiz durum." }, 400);
      if (status === null) {
        await db.prepare("DELETE FROM business_statuses WHERE owner_id = ? AND place_id = ?").bind(owner, placeId).run();
      } else {
        await db.prepare(`
          INSERT INTO business_statuses (owner_id, place_id, status) VALUES (?, ?, ?)
          ON CONFLICT(owner_id, place_id) DO UPDATE SET status = excluded.status
        `).bind(owner, placeId, status).run();
      }
    } else if (action === "note") {
      const body = field(values, "body");
      if (!body || body.length > 4000) return json({ error: "1 ile 4.000 karakter arasında bir not yazın." }, 400);
      await db.prepare(`
        INSERT INTO business_notes (id, owner_id, place_id, body, created_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO NOTHING
      `).bind(id, owner, placeId, body, new Date().toISOString()).run();
    } else if (action === "meeting") {
      const date = field(values, "date");
      const time = field(values, "time");
      if (!validDate(date) || !validTime(time)) return json({ error: "Geçerli bir tarih ve saat seçin." }, 400);
      const result = await db.prepare(`
        INSERT INTO business_meetings (id, owner_id, place_id, meeting_date, meeting_time) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET meeting_date = excluded.meeting_date, meeting_time = excluded.meeting_time
        WHERE owner_id = excluded.owner_id AND place_id = excluded.place_id
      `).bind(id, owner, placeId, date, time).run();
      if (!result.meta.changes) return json({ error: "Toplantı kaydı bulunamadı." }, 404);
    } else {
      return json({ error: "Geçersiz işlem." }, 400);
    }
    return json({ ok: true });
  } catch {
    return json({ error: "Takip kaydı değiştirilemedi. Tekrar deneyin." }, 503);
  }
}
