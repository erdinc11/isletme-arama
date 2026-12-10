import { env } from "cloudflare:workers";
import { fold, provinces, regions, searchText, territoryAllows, type Business, type Search } from "../../../lib/directory";
import { getSessionUser } from "../../../lib/server-auth";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "private, no-store" };
const placesUrl = "https://places.googleapis.com/v1/places:searchText";
const fields = [
  "id", "displayName", "primaryTypeDisplayName", "formattedAddress", "addressComponents",
  "postalAddress", "internationalPhoneNumber", "nationalPhoneNumber", "websiteUri",
  "googleMapsUri", "rating", "userRatingCount", "regularOpeningHours", "currentOpeningHours.openNow",
  "businessStatus", "attributions",
].map((name) => `places.${name}`).concat("nextPageToken").join(",");

type Component = { longText?: string; shortText?: string; types?: string[] };
type Place = {
  id?: string;
  displayName?: { text?: string };
  primaryTypeDisplayName?: { text?: string };
  formattedAddress?: string;
  postalAddress?: { regionCode?: string; administrativeArea?: string; locality?: string; sublocality?: string };
  addressComponents?: Component[];
  internationalPhoneNumber?: string;
  nationalPhoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  currentOpeningHours?: { openNow?: boolean };
  businessStatus?: string;
  attributions?: Array<{ provider?: string; providerUri?: string }>;
};
type Input = Search & { pageToken: string };

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: noStore });
}

function configuredKey() {
  return (env as CloudflareEnv).GOOGLE_PLACES_API_KEY?.trim();
}

interface CloudflareEnv {
  GOOGLE_PLACES_API_KEY?: string;
  FOLLOW_UPS: D1Database;
}

export function GET() {
  return json({ live: Boolean(configuredKey()) });
}

function readSearch(raw: unknown): Input | undefined {
  if (!raw || typeof raw !== "object") return;
  const values = raw as Record<string, unknown>;
  const str = (key: string) => typeof values[key] === "string" ? values[key].trim() : "";
  const keyword = str("keyword").replace(/\s+/g, " ");
  const region = str("region");
  const province = str("province");
  const district = str("district");
  const pageToken = str("pageToken");
  if (keyword.length < 2 || keyword.length > 120 || pageToken.length > 8192) return;
  if (region && !regions.includes(region)) return;
  const selected = provinces.find((item) => item.name === province);
  if (province && (!selected || (region && selected.region !== region))) return;
  if (district && !selected?.districts.includes(district)) return;
  return { keyword, region, province, district, pageToken };
}

function safeLink(value?: string) {
  if (!value) return;
  try {
    const parsed = new URL(value);
    if (["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href;
  } catch {
    // Leave unusable links out of the response.
  }
}

function searchRectangle({ province, region }: Search) {
  const areas = provinces.filter((item) => (!province || item.name === province) && (!region || item.region === region));
  return {
    low: {
      longitude: Math.min(...areas.map(({ bounds }) => bounds[0])),
      latitude: Math.min(...areas.map(({ bounds }) => bounds[1])),
    },
    high: {
      longitude: Math.max(...areas.map(({ bounds }) => bounds[2])),
      latitude: Math.max(...areas.map(({ bounds }) => bounds[3])),
    },
  };
}

function addressName(value?: string) {
  return fold(value ?? "").replace(/\s+il(?:i|cesi)?$/, "");
}

function toBusiness(place: Place, search: Search): Business | undefined {
  const { id, displayName, postalAddress, addressComponents = [], formattedAddress = "" } = place;
  if (!id || !displayName?.text) return;
  const components = (...types: string[]) => addressComponents
    .filter((component) => component.types?.some((type) => types.includes(type)))
    .map((component) => component.longText ?? "");
  const country = postalAddress?.regionCode || addressComponents.find((c) => c.types?.includes("country"))?.shortText;
  if (country?.toUpperCase() !== "TR") return;

  const cityCandidates = [
    ...components("administrative_area_level_1"), postalAddress?.administrativeArea,
    ...components("locality"), postalAddress?.locality,
  ].map(addressName).filter(Boolean);
  const addressSegments = formattedAddress.split(/\s*[,/]\s*/).map((name) => addressName(name.replace(/^\s*\d{5}\s*/, "")));
  const province = cityCandidates.map((name) => provinces.find((item) => fold(item.name) === name)).find(Boolean)
    ?? provinces.find((item) => addressSegments.includes(fold(item.name)));
  const districtCandidates = [
    ...components("administrative_area_level_2", "administrative_area_level_3"), postalAddress?.locality,
    ...components("locality", "sublocality", "sublocality_level_1"), postalAddress?.sublocality,
    ...(province ? addressSegments.slice(-3) : []),
  ].map(addressName).filter(Boolean);
  const district = province && districtCandidates.map((name) =>
    province.districts.find((item) => fold(item) === name ||
      (item === "Merkez" && name === `${fold(province.name)} merkez`)),
  ).find(Boolean);
  if ((search.region && province?.region !== search.region) ||
      (search.province && province?.name !== search.province) ||
      (search.district && district !== search.district)) return;

  return {
    id, name: displayName.text, category: place.primaryTypeDisplayName?.text ?? "İşletme",
    province: province?.name ?? "", district: district ?? "", region: province?.region ?? "",
    address: formattedAddress, phone: place.internationalPhoneNumber || place.nationalPhoneNumber,
    website: safeLink(place.websiteUri), maps: safeLink(place.googleMapsUri),
    rating: place.rating, ratingCount: place.userRatingCount,
    hours: place.regularOpeningHours?.weekdayDescriptions, openNow: place.currentOpeningHours?.openNow,
    status: place.businessStatus,
    attributions: place.attributions?.flatMap(({ provider, providerUri }) =>
      provider ? [{ provider, uri: safeLink(providerUri) }] : [],
    ),
  };
}

export async function POST(request: Request) {
  const key = configuredKey();
  if (!key) return json({ error: "Canlı Google Maps bağlantısı henüz kurulmamış." }, 503);
  if (Number(request.headers.get("content-length")) > 16_384) {
    return json({ error: "Arama isteği çok uzun." }, 413);
  }
  const search = readSearch(await request.json().catch(() => null));
  if (!search) return json({ error: "En az iki karakter yazın ve geçerli bir konum seçin." }, 400);
  const user = await getSessionUser((env as CloudflareEnv).FOLLOW_UPS, request).catch(() => undefined);
  if (!user) return json({ error: "Arama yapmak için giriş yapın." }, 401);
  if (user.role !== "admin" && !territoryAllows(user.territories, search.province, search.district)) {
    return json({ error: "Bu il için yetkiniz yok. Sadece atandığınız il ve ilçelerde arama yapabilirsiniz." }, 403);
  }

  try {
    const response = await fetch(placesUrl, {
      method: "POST",
      signal: AbortSignal.timeout(12_000),
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": fields },
      body: JSON.stringify({
        textQuery: searchText(search), languageCode: "tr", regionCode: "TR", pageSize: 20,
        locationRestriction: { rectangle: searchRectangle(search) },
        ...(search.pageToken ? { pageToken: search.pageToken } : {}),
      }),
    });
    if (response.status === 429) return json({ error: "Google Maps sorgu kotasına ulaşıldı. Daha sonra tekrar deneyin." }, 429);
    if (!response.ok) return json({ error: "Google Maps araması tamamlanamadı. Bağlantıyı ve API ayarlarını kontrol edin." }, 502);

    const data = await response.json() as { places?: Place[]; nextPageToken?: string };
    return json({
      businesses: (data.places ?? []).flatMap((place) => {
        const business = toBusiness(place, search);
        return business ? [business] : [];
      }),
      nextPageToken: data.nextPageToken || "",
    });
  } catch {
    return json({ error: "Google Maps’e ulaşılamadı. Biraz sonra tekrar deneyin." }, 502);
  }
}
