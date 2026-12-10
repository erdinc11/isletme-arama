import geography from "./turkey.json";

export const regions = ["Marmara", "Ege", "Akdeniz", "İç Anadolu", "Karadeniz", "Doğu Anadolu", "Güneydoğu Anadolu"];
export const provinces = [...geography].sort((a, b) => a.name.localeCompare(b.name, "tr"));
export const regionCounts = Object.fromEntries(regions.map((region) => [
  region, provinces.filter((province) => province.region === region).length,
]));

export type Scope = { region: string; province: string; district: string };
export type Search = Scope & { keyword: string };
export const emptyScope: Scope = { region: "", province: "", district: "" };

export type Business = {
  id: string;
  name: string;
  category: string;
  region: string;
  province: string;
  district: string;
  address: string;
  phone?: string;
  website?: string;
  maps?: string;
  rating?: number;
  ratingCount?: number;
  hours?: string[];
  openNow?: boolean;
  status?: string;
  attributions?: Array<{ provider: string; uri?: string }>;
};

export function fold(text: string) {
  return text.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{Diacritic}/gu, "").replaceAll("ı", "i").trim();
}

export function scopeLabel({ district, province, region }: Scope) {
  return district ? `${district}, ${province}` : province || region || "Türkiye geneli";
}

export function searchText({ keyword, district, province, region }: Search) {
  const locality = district === "Merkez" && province ? `${province} Merkez` : district;
  const area = [locality, province || (region && `${region} Bölgesi`), "Türkiye"].filter(Boolean);
  return [keyword, ...area].join(", ");
}

export function mapsSearch(search: Search) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchText(search))}`;
}

export function domain(website: string) {
  return new URL(website).hostname.replace(/^www\./, "");
}

export function mapsEmbed(search: Search) {
  const params = new URLSearchParams({ q: searchText(search), hl: "tr", gl: "TR", output: "embed" });
  return `https://maps.google.com/maps?${params}`;
}

export type Territory = { province: string; district: string };

export function territoryAllows(list: Territory[], province: string, district: string) {
  if (!province) return false;
  return list.some((t) => t.province === province && (t.district === "" || t.district === district));
}
