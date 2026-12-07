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
  tags?: string;
};

export function fold(text: string) {
  return text.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{Diacritic}/gu, "").replaceAll("ı", "i").trim();
}

export function scopeLabel({ district, province, region }: Scope) {
  return district ? `${district}, ${province}` : province || region || "Türkiye geneli";
}

export function searchText({ keyword, district, province, region }: Search) {
  const area = [district, province || (region && `${region} Bölgesi`), "Türkiye"].filter(Boolean);
  return [keyword, ...area].join(", ");
}

export function mapsSearch(search: Search) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchText(search))}`;
}

export function domain(website: string) {
  return new URL(website).hostname.replace(/^www\./, "");
}

const demoRows = [
  ["Kıyı Kahve Atölyesi", "Kafe", "İstanbul", "Kadıköy", "Moda Caddesi, Kadıköy / İstanbul", "kafe kahve kafeler", "kiyikahve.example", "0216 ••• •• ••", 4.8, 186],
  ["Mavi Çizgi Diş Kliniği", "Diş kliniği", "Ankara", "Çankaya", "Tunalı Hilmi Caddesi, Çankaya / Ankara", "diş klinikleri klinik dişçi", "mavicizgidis.example", "0312 ••• •• ••", 4.9, 94],
  ["Bahçe Mutfak", "Restoran", "İzmir", "Karşıyaka", "Bostanlı Mahallesi, Karşıyaka / İzmir", "restoranlar yemek restoran lokanta", "bahcemutfak.example", "0232 ••• •• ••", 4.6, 312],
  ["Liman Avlu Otel", "Otel", "Antalya", "Muratpaşa", "Kılınçarslan Mahallesi, Muratpaşa / Antalya", "oteller otel konaklama turizm", "limanavlu.example", "0242 ••• •• ••", 4.7, 121],
  ["Çınar Oto Bakım", "Oto servisi", "Bursa", "Nilüfer", "Üçevler Mahallesi, Nilüfer / Bursa", "oto servisleri otomotiv tamir oto servisi bakım", "cinaroto.example", "0224 ••• •• ••", 4.5, 69],
  ["Atölye Doku Mobilya", "Mobilya mağazası", "Kayseri", "Melikgazi", "Organize Sanayi Bölgesi, Melikgazi / Kayseri", "mobilya mobilyacılar dekorasyon", "atolyedoku.example", "0352 ••• •• ••", 4.7, 58],
  ["Fındık & Fincan", "Kafe", "Trabzon", "Ortahisar", "Uzun Sokak, Ortahisar / Trabzon", "kafe kahve kafeler", "findikfincan.example", "0462 ••• •• ••", 4.8, 107],
  ["Taş Avlu Lokantası", "Restoran", "Gaziantep", "Şahinbey", "Bey Mahallesi, Şahinbey / Gaziantep", "restoranlar yemek restoran lokanta", "tasavlu.example", "0342 ••• •• ••", 4.7, 215],
  ["Yüksek Yayla Otel", "Otel", "Erzurum", "Palandöken", "Yunusemre Mahallesi, Palandöken / Erzurum", "oteller otel konaklama turizm", "yuksekyayla.example", "0442 ••• •• ••", 4.6, 112],
  ["Yeldeğirmeni Kahve", "Kafe", "İstanbul", "Kadıköy", "Rasimpaşa Mahallesi, Kadıköy / İstanbul", "kafe kahve kafeler", "yeldegirmenikahve.example", "0216 ••• •• ••", 4.7, 86],
  ["Günışığı Ağız ve Diş", "Diş kliniği", "İstanbul", "Beşiktaş", "Abbasağa Mahallesi, Beşiktaş / İstanbul", "diş klinikleri klinik dişçi", "gunisigidis.example", "0212 ••• •• ••", 4.8, 73],
  ["Körfez Motor", "Oto servisi", "Kocaeli", "İzmit", "Sanayi Mahallesi, İzmit / Kocaeli", "oto servisleri otomotiv tamir oto servisi bakım", "korfezmotor.example", "0262 ••• •• ••", 4.6, 109],
] as const;

export const demoBusinesses: Business[] = demoRows.map((row, index) => {
  const [name, category, province, district, address, tags, website, phone, rating, ratingCount] = row;
  return {
    id: `ornek-${index}`, name, category, province, district, address, tags,
    region: provinces.find((item) => item.name === province)?.region ?? "",
    website: `https://${website}`, phone, rating, ratingCount,
  };
});

export function searchDemo(search: Search) {
  const terms = fold(search.keyword).split(/\s+/).filter(Boolean);
  return demoBusinesses.filter((business) =>
    (!search.region || business.region === search.region) &&
    (!search.province || business.province === search.province) &&
    (!search.district || business.district === search.district) &&
    terms.every((term) => fold(`${business.name} ${business.tags}`).includes(term)),
  );
}
