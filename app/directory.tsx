"use client";

import {
  ArrowUpRight, Building2, CarFront, ChevronDown, ChevronRight, CircleHelp, Coffee, Database, Globe2, Hotel,
  LayoutGrid, ListFilter, LoaderCircle, Map as MapIcon, MapPin, Menu, Phone, Search, Sofa, Star, Store, Utensils,
  CalendarDays, NotebookPen,
  Wrench, X, Cross, Clock3, ExternalLink, Compass, LayoutDashboard, LogOut,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  domain, emptyScope, mapsEmbed, mapsSearch, provinces, regionCounts, regions,
  scopeLabel, territoryAllows, type Business, type Scope, type Search as SearchInput, type Territory,
} from "../lib/directory";
import type { SessionUser } from "../lib/server-auth";
import LoginForm from "./login";
import AdminPanel from "./admin";
import TurkeyMap from "./turkey-map";
import Modal from "./modal";
import { BusinessActions, FollowEditor, FollowList, followRequest, saveFollow, type Editor } from "./follow-up";
import type { FollowStatus, FollowSummary, FollowView, PlaceLabel } from "../lib/follow-up";

const shortcuts = [
  { text: "Kafeler", icon: Coffee }, { text: "Restoranlar", icon: Utensils },
  { text: "Diş klinikleri", icon: Cross }, { text: "Oteller", icon: Hotel },
  { text: "Araç kiralama", icon: CarFront }, { text: "Oto servisleri", icon: Wrench }, { text: "Mobilyacılar", icon: Sofa },
];
const number = new Intl.NumberFormat("tr-TR");
const ratingNumber = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
type GroupField = "none" | keyof Scope;
type Mode = "checking" | "map" | "live";
type DirectoryView = "search" | "regions" | "admin" | FollowView;

function businessIcon(category: string) {
  const key = category.toLocaleLowerCase("tr");
  if (key.includes("kafe") || key.includes("kahve")) return { Icon: Coffee, tone: "orange" };
  if (key.includes("diş") || key.includes("sağlık")) return { Icon: Cross, tone: "blue" };
  if (key.includes("restoran") || key.includes("lokanta")) return { Icon: Utensils, tone: "green" };
  if (key.includes("otel")) return { Icon: Hotel, tone: "purple" };
  if (key.includes("oto")) return { Icon: Wrench, tone: "blue" };
  if (key.includes("mobilya")) return { Icon: Sofa, tone: "orange" };
  return { Icon: Store, tone: "green" };
}

function Attribution({ list = [] }: { list?: Business["attributions"] }) {
  const unique = [...new Map(list.map((item) => [item.provider, item])).values()];
  return (
    <div className="google-attribution">
      <img src="/google-maps-attribution.png" width="98" height="18" alt="Google Maps" />
      {unique.map((item) => item.uri
        ? <a key={item.provider} href={item.uri} target="_blank" rel="noreferrer">{item.provider}</a>
        : <span key={item.provider}>{item.provider}</span>)}
    </div>
  );
}

function BusinessDetails({ business, onClose }: { business: Business; onClose: () => void }) {
  return (
    <Modal title={business.name} onClose={onClose}>
      <p className="detail-category">{business.category}</p>
      <dl className="detail-list">
        <div><dt><MapPin size={17} /> Adres</dt><dd>{business.address || "Paylaşılmamış"}</dd></div>
        <div><dt><Compass size={17} /> Konum</dt><dd>{[business.district, business.province, business.region].filter(Boolean).join(" · ") || "Belirtilmemiş"}</dd></div>
        <div><dt><Phone size={17} /> Telefon</dt><dd>{business.phone
          ? <a href={`tel:${business.phone.replace(/[^+\d]/g, "")}`}>{business.phone}</a>
          : "Paylaşılmamış"}</dd></div>
        <div><dt><Globe2 size={17} /> Web sitesi</dt><dd>{business.website
          ? <a href={business.website} target="_blank" rel="noreferrer">{domain(business.website)}</a>
          : "Paylaşılmamış"}</dd></div>
        <div><dt><Star size={17} /> Puan</dt><dd>{business.rating === undefined ? "Henüz puan yok" : `${ratingNumber.format(business.rating)} / 5${business.ratingCount ? ` · ${number.format(business.ratingCount)} değerlendirme` : ""}`}</dd></div>
        {(business.hours?.length || (business.status && business.status !== "OPERATIONAL") || business.openNow !== undefined) ? (
          <div><dt><Clock3 size={17} /> Çalışma saatleri</dt><dd>
            {business.status === "CLOSED_PERMANENTLY" ? "Kalıcı olarak kapalı" : business.status === "CLOSED_TEMPORARILY" ? "Geçici olarak kapalı" :
              business.openNow !== undefined ? business.openNow ? "Şu anda açık" : "Şu anda kapalı" : null}
            {business.hours?.length ? <ul className="hours">{business.hours.map((day) => <li key={day}>{day}</li>)}</ul> : null}
          </dd></div>
        ) : null}
      </dl>
      {business.maps && <a className="primary-button detail-map" href={business.maps} target="_blank" rel="noreferrer"><MapPin size={17} /> Google Haritalar’da aç</a>}
      <Attribution list={business.attributions} />
    </Modal>
  );
}

function FilterSelect({ id, label, icon, value, onChange, disabled, options, placeholder }: {
  id: string; label: string; icon: ReactNode; value: string; onChange: (value: string) => void;
  disabled?: boolean; options: string[]; placeholder: string;
}) {
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className="field-control select-control">
        {icon}
        <select id={id} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">{placeholder}</option>
          {options.map((item) => <option key={item}>{item}</option>)}
        </select>
        <ChevronDown className="select-chevron" size={15} aria-hidden="true" />
      </div>
    </div>
  );
}

export default function Directory() {
  const [mode, setMode] = useState<Mode>("checking");
  const [scope, setScope] = useState<Scope>(emptyScope);
  const [keyword, setKeyword] = useState("");
  const [request, setRequest] = useState<SearchInput>();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [nextPage, setNextPage] = useState("");
  const [buttonBusy, setButtonBusy] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState("");
  const [group, setGroup] = useState<GroupField>("none");
  const [detail, setDetail] = useState<Business>();
  const [info, setInfo] = useState<"source" | "privacy" | null>(null);
  const [menu, setMenu] = useState(false);
  const [nav, setNav] = useState<DirectoryView>("search");
  const [editor, setEditor] = useState<Editor>();
  const [followRevision, setFollowRevision] = useState(0);
  const [summary, setSummary] = useState(new Map<string, FollowSummary>());
  const [sessionUser, setSessionUser] = useState<SessionUser | null | undefined>(undefined);
  const [savingStatuses, setSavingStatuses] = useState(new Set<string>());
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const summaryRequest = useRef(0);
  const knownPlaces = useRef(new Map<string, PlaceLabel>());
  const input = useRef<HTMLInputElement>(null);
  const regionSelect = useRef<HTMLSelectElement>(null);
  const results = useRef<HTMLElement>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const busy = mode === "checking" || buttonBusy;
  const followView = nav === "notes" || nav === "meetings" ? nav : null;
  const currentProvince = provinces.find(({ name }) => name === scope.province);
  const isAdmin = sessionUser?.role === "admin";
  const myTerritories: Territory[] = sessionUser?.territories ?? [];
  const availableProvinces = provinces.filter((item) =>
    (!scope.region || item.region === scope.region) &&
    (isAdmin || myTerritories.some((t) => t.province === item.name)));
  const availableDistricts = (() => {
    const all = [...(currentProvince?.districts ?? [])].sort((a, b) => a.localeCompare(b, "tr"));
    if (isAdmin || !currentProvince) return all;
    const mine = myTerritories.filter((t) => t.province === currentProvince.name);
    if (mine.some((t) => t.district === "")) return all;
    const allowed = new Set(mine.map((t) => t.district));
    return all.filter((d) => allowed.has(d));
  })();

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort("timeout"), 5000);
    fetch("/api/isletmeler", { cache: "no-store", signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); return response.json() as Promise<{ live: boolean }>; })
      .then(({ live }) => setMode(live ? "live" : "map"))
      .catch(() => { if (controller.signal.reason !== "cleanup") setMode("map"); })
      .finally(() => clearTimeout(timeout));
    return () => { controller.abort("cleanup"); activeRequest.current?.abort(); };
  }, []);

  const refreshSummary = useCallback(async () => {
    const read = ++summaryRequest.current;
    try {
      const { entries } = await followRequest<{ entries: FollowSummary[] }>();
      if (read === summaryRequest.current) setSummary(new Map(entries.map((entry) => [entry.placeId, entry])));
    } catch {
      // A failed summary read does not prevent searching for businesses.
    }
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const response = await fetch("/api/auth", { cache: "no-store" });
      if (!response.ok) { setSessionUser(null); return; }
      const data = await response.json() as { user: SessionUser };
      setSessionUser(data.user);
      if (data.user.role === "admin") setNav("admin");
      if (data.user.role === "staff" && data.user.territories.length === 1) {
        const t = data.user.territories[0];
        setScope({ region: "", province: t.province, district: t.district });
      }
    } catch {
      setSessionUser(null);
    }
  }, []);

  useEffect(() => { void loadSession(); }, [loadSession]);

  useEffect(() => { if (sessionUser) void refreshSummary(); }, [refreshSummary, sessionUser]);

  async function logout() {
    try {
      await fetch("/api/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch { /* Çıkış ekranda yine de uygulanır. */ }
    setSessionUser(null);
    setSummary(new Map());
    setScope(emptyScope);
    setNav("search");
  }

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(undefined), 3300);
    return () => clearTimeout(timer);
  }, [notice]);

  function followChanged(text: string) {
    setNotice({ text });
    setFollowRevision((revision) => revision + 1);
    void refreshSummary();
  }

  async function changeStatus(placeId: string, status: FollowStatus | null) {
    if (savingStatuses.has(placeId)) return;
    setSavingStatuses((previous) => new Set(previous).add(placeId));
    try {
      const label = knownPlaces.current.get(placeId);
      await saveFollow({ action: "status", placeId, status, province: label?.province ?? "", district: label?.district ?? "", name: label?.name ?? "" });
      setSummary((previous) => {
        const next = new Map(previous);
        const entry = next.get(placeId) ?? { placeId, notes: 0, meetings: 0, status: null };
        next.set(placeId, { ...entry, status });
        return next;
      });
      followChanged(status === "rejected" ? "Reddetti olarak işaretlendi."
        : status === "callback" ? "Tekrar Aranacak olarak işaretlendi." : "Takip durumu kaldırıldı.");
    } catch (reason) {
      setNotice({ text: reason instanceof Error ? reason.message : "Durum kaydedilemedi.", error: true });
    } finally {
      setSavingStatuses((previous) => {
        const next = new Set(previous);
        next.delete(placeId);
        return next;
      });
    }
  }

  function openFollowView(view: FollowView) {
    setNav(view);
    setMenu(false);
    window.scrollTo(0, 0);
  }

  function changeScope(next: Scope) {
    setScope(next);
    setMenu(false);
  }

  function changeRegion(region: string) {
    changeScope({ region, province: "", district: "" });
  }

  function pickProvince(province: string) {
    if (sessionUser && !isAdmin && !myTerritories.some((t) => t.province === province)) {
      setNotice({ text: "Bu bölge size atanmamış.", error: true });
      return;
    }
    const selected = provinces.find(({ name }) => name === province);
    changeScope({ region: selected?.region || scope.region, province, district: "" });
    input.current?.focus({ preventScroll: true });
  }

  async function runSearch(search: SearchInput, pageToken = "") {
    if (busy && !pageToken) return;
    if (search.keyword.trim().length < 2) {
      input.current?.setCustomValidity("En az iki karakter içeren bir sektör veya anahtar kelime yazın.");
      input.current?.reportValidity();
      return;
    }
    if (sessionUser && !isAdmin && !territoryAllows(myTerritories, search.province, search.district)) {
      setRequest(search);
      setNav("search");
      setError("Bu il için yetkiniz yok. Sadece atandığınız il ve ilçelerde arama yapabilirsiniz.");
      return;
    }
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setError("");
    if (!pageToken) {
      setRequest(search);
      setBusinesses([]);
      setNextPage("");
      requestAnimationFrame(() => results.current?.scrollIntoView({ block: "start" }));
    }
    setNav("search");
    if (mode !== "live") return;
    if (pageToken) setMoreBusy(true);
    else { setMoreBusy(false); setButtonBusy(true); }
    try {
      const response = await fetch("/api/isletmeler", {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...search, pageToken }), signal: controller.signal,
      });
      const payload = await response.json() as { error?: string; businesses?: Business[]; nextPageToken?: string };
      if (!response.ok || !Array.isArray(payload.businesses)) throw new Error(payload.error || "İşletme araması tamamlanamadı.");
      const incoming = payload.businesses;
      if (controller.signal.aborted) return;
      for (const { id, name, maps, province, district } of incoming) knownPlaces.current.set(id, { placeId: id, name, maps, province, district });
      setBusinesses((previous) => {
        const all = [...(pageToken ? previous : []), ...incoming];
        return [...new Map(all.map((business) => [business.id, business])).values()];
      });
      setNextPage(payload.nextPageToken || "");
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "İşletme araması tamamlanamadı.");
    } finally {
      if (!controller.signal.aborted) {
        setButtonBusy(false);
        setMoreBusy(false);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runSearch({ ...scope, keyword: keyword.trim() });
  }

  function reset() {
    activeRequest.current?.abort();
    setRequest(undefined);
    setBusinesses([]);
    setNextPage("");
    setButtonBusy(false);
    setMoreBusy(false);
    setError("");
    setScope(emptyScope);
    setKeyword("");
    setGroup("none");
    setNav("search");
    input.current?.focus();
  }

  function focusSearch(target: "search" | "regions") {
    setNav(target);
    setMenu(false);
    requestAnimationFrame(() => {
      if (target === "search") input.current?.focus();
      else regionSelect.current?.focus();
    });
  }

  const rows = businesses;
  const mapSearch = request && !buttonBusy && (mode === "map" || (error && !rows.length)) ? request : undefined;
  const grouped = new Map<string, Business[]>();
  for (const business of rows) {
    const label = group === "none" ? "" : group === "district" && business.district
      ? [business.district, business.province].filter(Boolean).join(", ")
      : business[group] || "Konumu belirtilmemiş";
    const list = grouped.get(label);
    if (list) list.push(business);
    else grouped.set(label, [business]);
  }
  const groups = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b, "tr"));

  if (sessionUser === undefined) {
    return <div className="login-wrap"><div className="empty-state"><LoaderCircle className="spin" size={27} /><strong>Yükleniyor</strong></div></div>;
  }
  if (!sessionUser) return <LoginForm onSuccess={() => void loadSession()} />;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Aramaya geç</a>
      {menu && <button className="menu-overlay" aria-label="Menüyü kapat" onClick={() => setMenu(false)} />}
      <aside className={`sidebar${menu ? " sidebar-open" : ""}`} aria-label="Site menüsü">
        <a className="brand" href="/" aria-label="İşletme Arama ana sayfa">
          <span className="brand-mark"><MapPin size={23} strokeWidth={2.25} /></span>
          <span><strong>İşletme Arama</strong><small>Türkiye İşletme Rehberi</small></span>
        </a>
        <div className="sidebar-body">
          <span className="nav-caption">KEŞFET</span>
          <nav className="main-nav">
            <button type="button" className={nav === "search" ? "active" : ""} onClick={() => focusSearch("search")}><Search size={18} /> İşletme ara</button>
            <button type="button" className={nav === "regions" ? "active" : ""} onClick={() => focusSearch("regions")}><MapIcon size={18} /> Bölgelere göre</button>
            <button type="button" className={nav === "notes" ? "active" : ""} aria-current={nav === "notes" ? "page" : undefined} onClick={() => openFollowView("notes")}><NotebookPen size={18} /> Notlarım</button>
            <button type="button" className={nav === "meetings" ? "active" : ""} aria-current={nav === "meetings" ? "page" : undefined} onClick={() => openFollowView("meetings")}><CalendarDays size={18} /> Toplantılar</button>
            {isAdmin && <button type="button" className={nav === "admin" ? "active" : ""} aria-current={nav === "admin" ? "page" : undefined} onClick={() => { setNav("admin"); setMenu(false); window.scrollTo(0, 0); }}><LayoutDashboard size={18} /> Yönetim Paneli</button>}
          </nav>
          <div className="side-divider" />
          <span className="nav-caption">COĞRAFİ BÖLGELER</span>
          <div className="region-nav">
            {regions.map((region) => (
              <button className={scope.region === region ? "is-current" : ""} type="button" key={region}
                aria-pressed={scope.region === region}
                onClick={() => { changeRegion(scope.region === region ? "" : region); focusSearch("regions"); }}>
                <MapPin size={15} /><span>{region}</span><small>{regionCounts[region]}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="side-bottom">
          <div className="side-user">
            <strong>{sessionUser.displayName}</strong>
            <small>@{sessionUser.username} · {isAdmin ? "Yönetici" : "Personel"}</small>
            {myTerritories.length > 0 && <small>{myTerritories.map((t) => t.district ? `${t.province}/${t.district}` : t.province).join(", ")}</small>}
          </div>
          <button type="button" onClick={() => void logout()}><LogOut size={17} /> Çıkış Yap</button>
          <button type="button" onClick={() => { setInfo("source"); setMenu(false); }}><Database size={17} /> Veri kaynağı <ChevronRight className="tail-icon" size={14} /></button>
          <button type="button" onClick={() => { setInfo("privacy"); setMenu(false); }}><CircleHelp size={17} /> Kullanım ve gizlilik <ChevronRight className="tail-icon" size={14} /></button>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <button type="button" className="icon-button menu-button" aria-label={menu ? "Menüyü kapat" : "Menüyü aç"} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={21} /> : <Menu size={21} />}</button>
            <LayoutGrid size={17} className="breadcrumb-icon" />
            <span>Rehber</span><ChevronRight size={13} /><strong>{nav === "notes" ? "Notlarım" : nav === "meetings" ? "Toplantılar" : nav === "admin" ? "Yönetim Paneli" : "İşletme ara"}</strong>
          </div>
          {mode !== "checking" && <button type="button" className={`mode-tag ${mode}`} onClick={() => setInfo("source")}><i />{mode === "live" ? "Google Places araması" : "Google Haritalar"}</button>}
        </header>

        <main id="main" className="content">
          {followView && <FollowList key={followView} view={followView} revision={followRevision} knownPlaces={knownPlaces.current}
            onEdit={setEditor} onChanged={followChanged} onSearch={() => focusSearch("search")} meId={sessionUser.id} isAdmin={isAdmin} />}
          {nav === "admin" && isAdmin && <AdminPanel meId={sessionUser.id} />}
          <div hidden={Boolean(followView) || nav === "admin"}>
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero-text">
              <div className="hero-kicker"><Compass size={15} /> TÜRKİYE İŞLETME REHBERİ</div>
              <h1 id="hero-title">Türkiye’deki işletmeleri <em>keşfedin.</em></h1>
              <p>Aradığınız sektörü yazın, konumu seçin.<br className="desktop-break" /> Adres, telefon ve web sitesi bilgilerine ulaşın.</p>
              <div className="coverage"><span><MapIcon size={15} /> <strong>7</strong> bölge</span><span><MapPin size={15} /> <strong>81</strong> il</span><span><Building2 size={15} /> <strong>973</strong> ilçe</span></div>
            </div>
            <TurkeyMap province={scope.province} region={scope.region} onSelect={pickProvince} />
          </section>

          <section className="search-panel" aria-label="İşletme arama filtreleri">
            {!isAdmin && myTerritories.length === 0 && <p className="search-error" role="alert">Size henüz bölge atanmadı. Yöneticinizle görüşün; bölge atanmadan arama yapamazsınız.</p>}
            <form className="search-form" onSubmit={submit}>
              <div className="form-field keyword-field">
                <label htmlFor="keyword">Sektör veya anahtar kelime</label>
                <div className="field-control">
                  <Search size={19} className="field-icon" aria-hidden="true" />
                  <input ref={input} id="keyword" type="search" autoComplete="off" minLength={2} maxLength={120} required
                    value={keyword} onChange={(event) => { event.currentTarget.setCustomValidity(""); setKeyword(event.target.value); }}
                    onInvalid={(event) => event.currentTarget.setCustomValidity("En az iki karakter içeren bir sektör veya anahtar kelime yazın.")}
                    placeholder="Örn. kafe, diş kliniği, oto servis" />
                </div>
              </div>
              {isAdmin && (
              <div className="form-field">
                <label htmlFor="region">Bölge</label>
                <div className="field-control select-control">
                  <MapIcon size={17} className="field-icon" aria-hidden="true" />
                  <select ref={regionSelect} id="region" value={scope.region} onChange={(event) => changeRegion(event.target.value)}>
                    <option value="">Tüm bölgeler</option>
                    {regions.map((region) => <option key={region}>{region}</option>)}
                  </select>
                  <ChevronDown className="select-chevron" size={15} aria-hidden="true" />
                </div>
              </div>
              )}
              <FilterSelect id="province" label="İl" icon={<MapPin size={17} className="field-icon" aria-hidden="true" />}
                value={scope.province} disabled={!isAdmin && myTerritories.length === 0}
                placeholder={isAdmin ? "Tüm iller" : myTerritories.length ? "İl seçin" : "Bölge atanmadı"}
                options={availableProvinces.map(({ name }) => name)}
                onChange={(province) => changeScope({ ...scope, province, district: "" })} />
              <FilterSelect id="district" label="İlçe" icon={<Building2 size={17} className="field-icon" aria-hidden="true" />}
                value={scope.district} placeholder={scope.province ? "Tüm ilçeler" : "Önce il seçin"}
                options={availableDistricts}
                disabled={!currentProvince} onChange={(district) => changeScope({ ...scope, district })} />
              <button type="submit" className="primary-button submit" disabled={busy}>{buttonBusy ? <LoaderCircle size={18} className="spin" /> : <Search size={18} />} İşletme ara</button>
            </form>
            <div className="shortcuts">
              <span>Hızlı arama</span>
              {shortcuts.map(({ text, icon: Icon }) => (
                <button key={text} type="button" className={keyword === text ? "chosen" : ""} disabled={busy} onClick={() => {
                  input.current?.setCustomValidity("");
                  setKeyword(text);
                  void runSearch({ ...scope, keyword: text });
                }}><Icon size={15} />{text}</button>
              ))}
            </div>
          </section>

          <section className="results" ref={results} aria-labelledby="results-title" aria-busy={buttonBusy || moreBusy}>
            <div className="results-heading">
              <div>
                <h2 id="results-title">{mapSearch ? "Google Haritalar sonuçları" : "İşletme sonuçları"}</h2>
                <p className="results-description" aria-live="polite">
                  {buttonBusy ? "Google Maps’te aranıyor…" : request
                    ? <><span>{request.keyword}</span><i />{scopeLabel(request)}{!mapSearch && !error && <><i />{!rows.length && nextPage ? "Sonraki sayfa var" : `${number.format(rows.length)} sonuç`}</>}</>
                    : "Arama sonuçları burada gösterilir."}
                </p>
              </div>
              <div className="results-actions">
                {request && <button type="button" className="subtle-button" onClick={reset}>Temizle</button>}
                {rows.length > 0 && <div className="group-control"><ListFilter size={17} aria-hidden="true" /><select aria-label="Sonuçları grupla" value={group} onChange={(event) => setGroup(event.target.value as GroupField)}>
                  <option value="none">Gruplama yok</option><option value="region">Bölgeye göre</option><option value="province">İle göre</option><option value="district">İlçeye göre</option>
                </select><ChevronDown className="group-chevron" size={14} aria-hidden="true" /></div>}
              </div>
            </div>
            {error && <p className="search-error" role="alert">{error}</p>}
            {mapSearch ? (
              <div className="maps-preview">
                <div className="maps-preview-help">
                  <MapPin size={17} /> İşletmenin bilgilerini görmek için haritadaki işaretine tıklayın.
                </div>
                <iframe key={mapsEmbed(mapSearch)} title={`Google Haritalar – ${mapSearch.keyword}, ${scopeLabel(mapSearch)}`}
                  src={mapsEmbed(mapSearch)} referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
              </div>
            ) : rows.length > 0 ? (
              <div className="results-card">
                <table className="business-table">
                  <thead><tr><th scope="col">İşletme</th><th scope="col">Konum</th><th scope="col">Telefon</th><th scope="col">Web sitesi</th><th scope="col">Puan</th><th scope="col">Takip işlemleri</th><th scope="col"><span className="sr-only">İşletme detayı</span></th></tr></thead>
                  {groups.map(([label, records]) => (
                    <tbody key={label}>
                      {label && <tr className="group-row"><th colSpan={7} scope="rowgroup"><MapPin size={14} /> {label} <span>{records.length} kayıt</span></th></tr>}
                      {records.map((business) => {
                        const { Icon, tone } = businessIcon(business.category);
                        return (
                          <tr key={business.id}>
                            <td className="name-cell"><button className="business-name" type="button" onClick={() => setDetail(business)}>
                              <span className={`business-icon ${tone}`}><Icon size={19} /></span>
                              <span><strong>{business.name}</strong><small>{business.category}</small></span>
                            </button></td>
                            <td className="location-cell"><span>{[business.district, business.province].filter(Boolean).join(", ") || "Belirtilmemiş"}</span><small title={business.address}>{business.address || "Adres paylaşılmamış"}</small></td>
                            <td className="phone-cell">{business.phone ? <a href={`tel:${business.phone.replace(/[^+\d]/g, "")}`}>{business.phone}</a> : <span className="missing">Belirtilmemiş</span>}</td>
                            <td className="website-cell">{business.website
                              ? <a href={business.website} target="_blank" rel="noreferrer"><Globe2 size={14} /> {domain(business.website)}</a>
                              : <span className="missing">Belirtilmemiş</span>}</td>
                            <td className="rating-cell">{business.rating !== undefined ? <span><Star size={15} /> {ratingNumber.format(business.rating)}</span> : <span className="missing">—</span>}</td>
                            <td className="action-cell"><BusinessActions place={{ placeId: business.id, name: business.name, maps: business.maps, province: business.province, district: business.district }}
                              summary={summary.get(business.id)} pending={savingStatuses.has(business.id)} onStatus={changeStatus} onEdit={setEditor} /></td>
                            <td className="open-cell"><button type="button" className="icon-button" aria-label={`${business.name} detayları`} onClick={() => setDetail(business)}><ArrowUpRight size={17} /></button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  ))}
                </table>
                <Attribution list={rows.flatMap((item) => item.attributions || [])} />
              </div>
            ) : (
              <div className="empty-state">
                {buttonBusy ? <LoaderCircle className="spin" size={27} /> : <Store size={27} />}
                <strong>{buttonBusy ? "İşletmeler aranıyor" : request && nextPage ? "Bu sayfada eşleşme yok" : request ? "Sonuç bulunamadı" : "Sektörünüzü arayın"}</strong>
                <p>{buttonBusy ? "Arama birkaç saniye sürebilir." : request && nextPage ? "Bu sayfada konumunuza uyan kayıt görünmüyor. Sonraki sayfayı açabilirsiniz." : request ? "Anahtar kelimeyi değiştirin veya daha geniş bir konum seçin." : "Sektör ya da işletme adı girin ve aramayı başlatın."}</p>
              </div>
            )}
            {request && !buttonBusy && (
              <div className="result-footer">
                <a className="subtle-button maps-link" href={mapsSearch(request)} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Google Haritalar’da ara</a>
                {nextPage && <button type="button" className="outline-button" disabled={moreBusy} onClick={() => void runSearch(request, nextPage)}>
                  {moreBusy && <LoaderCircle size={16} className="spin" />} Daha fazla sonuç
                </button>}
              </div>
            )}
          </section>
          </div>
          <footer className="footer"><span>İşletme Arama</span><button type="button" onClick={() => setInfo("source")}>Veri kaynakları</button><button type="button" onClick={() => setInfo("privacy")}>Gizlilik</button></footer>
        </main>
      </div>

      {notice && <div className={`follow-toast${notice.error ? " is-error" : ""}`} role={notice.error ? "alert" : "status"}>
        {notice.text}<button type="button" aria-label="Bildirimi kapat" onClick={() => setNotice(undefined)}><X size={17} /></button></div>}
      {editor && <FollowEditor editor={editor} onClose={() => setEditor(undefined)} onSaved={() => {
        followChanged(editor.kind === "note" ? "Not kaydedildi." : "Toplantı kaydedildi.");
        setEditor(undefined);
      }} />}
      {detail && <BusinessDetails business={detail} onClose={() => setDetail(undefined)} />}
      {info === "source" && (
        <Modal title="Veri kaynakları" onClose={() => setInfo(null)}>
          {mode === "live"
            ? <p>Tablo sonuçları Google Places API üzerinden anlık gelir. Google bir sorgu için en fazla 60 sonuç sunar. İletişim bilgileri, işletmenin Google kaydında varsa gösterilir.</p>
            : <p>Aramalar doğrudan Google Haritalar’da çalışır. İşletme bilgilerini tablo halinde göstermek için Google Places API bağlantısı gerekir.</p>}
          <p>İl ve ilçe listesi <a href="https://turkiyeapi.dev/" target="_blank" rel="noreferrer">Türkiye API</a> kaynaklıdır. Haritadaki il sınırları <a href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer">geoBoundaries</a> ve <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> verilerinden uyarlanmıştır. <a href="https://creativecommons.org/licenses/by-sa/2.0/" target="_blank" rel="noreferrer">CC BY-SA 2.0</a></p>
        </Modal>
      )}
      {info === "privacy" && (
        <Modal title="Kullanım ve gizlilik" onClose={() => setInfo(null)}>
          <p>Canlı aramada yazdığınız anahtar kelime ve seçtiğiniz konum, sonuçları almak için Google’a gönderilir. Aramalar ve Google’dan dönen işletme bilgileri kalıcı olarak saklanmaz. Takip durumlarınız, notlarınız ve toplantılarınız hesabınıza bağlı tutulur. Kayıtlar işletmenin Google yer kimliğiyle eşleştirilir.</p>
          <p><a href="https://policies.google.com/privacy?hl=tr" target="_blank" rel="noreferrer">Google Gizlilik Politikası</a> · <a href="https://policies.google.com/terms?hl=tr" target="_blank" rel="noreferrer">Google Hizmet Şartları</a> · <a href="https://www.google.com/intl/tr/help/terms_maps/" target="_blank" rel="noreferrer">Google Haritalar Ek Şartları</a></p>
        </Modal>
      )}
    </div>
  );
}
