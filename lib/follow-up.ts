export type FollowStatus = "rejected" | "callback";
export type FollowView = "notes" | "meetings";
export type FollowSummary = { placeId: string; status: FollowStatus | null; notes: number; meetings: number };
export type PlaceLabel = { placeId: string; name?: string; maps?: string; province?: string; district?: string };
export type FollowNote = PlaceLabel & { id: string; body: string; createdAt: string; username?: string; ownerId?: string };
export type FollowMeeting = PlaceLabel & { id: string; date: string; time: string; username?: string; ownerId?: string };

export type FollowMutation =
  | { action: "status"; placeId: string; status: FollowStatus | null; province: string; district: string; name: string }
  | { action: "note"; id: string; placeId: string; body: string; province: string; district: string; name: string }
  | { action: "meeting"; id: string; placeId: string; date: string; time: string; province: string; district: string; name: string }
  | { action: "delete-note" | "delete-meeting"; id: string };

export const dateInTurkey = (value = new Date()) => new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Istanbul",
}).format(value);

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01") return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const validTime = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

const dateFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "long", timeZone: "Europe/Istanbul" });
const timestampFormat = new Intl.DateTimeFormat("tr-TR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul",
});

export const meetingDate = (value: string) => dateFormat.format(new Date(`${value}T12:00:00Z`));
export const noteTimestamp = (value: string) => timestampFormat.format(new Date(value));

export function followPlaceLink(place: PlaceLabel) {
  if (place.maps) return place.maps;
  const params = new URLSearchParams({ api: "1", query: place.name || place.placeId, query_place_id: place.placeId });
  return `https://www.google.com/maps/search/?${params}`;
}
