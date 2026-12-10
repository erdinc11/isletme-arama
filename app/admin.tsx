"use client";

import {
  AlertTriangle, ArrowRight, CalendarDays, Check, ChevronDown, ChevronRight, Eye, EyeOff, KeyRound, LayoutDashboard,
  LoaderCircle, MapPin, NotebookPen, PhoneForwarded, PhoneOff, Plus, Power, RefreshCw, Search, Shield, Sparkles,
  Trash2, TrendingUp, UserPlus, Users, X,
} from "lucide-react";
import {
  useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode,
} from "react";
import { provinces, type Territory } from "../lib/directory";
import { dateInTurkey, noteTimestamp } from "../lib/follow-up";
import { saveFollow } from "./follow-up";

/* ───────────────────────── Tipler ───────────────────────── */

type AdminUser = {
  id: string; username: string; displayName: string; role: string; active: boolean;
  lastLoginAt: string | null; createdAt: string; notes: number; meetings: number;
  rejected: number; callback: number; lastNoteAt: string | null; activity: number;
  territories: Territory[];
};
type AdminNote = { id: string; placeId: string; name: string; body: string; province: string; district: string; username: string; ownerId: string; createdAt: string };
type AdminMeeting = { id: string; placeId: string; name: string; date: string; time: string; province: string; district: string; username: string; ownerId: string };
type AdminStatus = { placeId: string; name: string; status: string; province: string; district: string; username: string; ownerId: string };
type AdminData = {
  users: AdminUser[]; notes: AdminNote[]; meetings: AdminMeeting[]; statuses: AdminStatus[];
  totals: { users: number; activeUsers: number; notesThisWeek: number; upcomingMeetings: number };
};

type MainTab = "ozet" | "ekip" | "kayitlar" | "bolgeler";
type TeamTab = "liste" | "performans";
type RecordTab = "notlar" | "toplantilar" | "durumlar";
type PersonTab = "ozet" | "kayitlar" | "bolgeler" | "hesap";
type Icon = ComponentType<{ size?: number; className?: string }>;
type Act = (body: object, message: string) => Promise<boolean>;
type Ctx = {
  data: AdminData; today: string; busy: boolean; meId: string; act: Act;
  userOf: (id: string) => AdminUser | undefined;
  openPerson: (id: string, tab?: PersonTab) => void;
  go: (tab: MainTab, sub?: string) => void;
  removeRecord: (kind: "note" | "meeting", id: string) => Promise<void>;
};

/* ───────────────────────── Yardımcılar ───────────────────────── */

const trSort = (a: string, b: string) => a.localeCompare(b, "tr");
const fold = (text: string) => text.toLocaleLowerCase("tr").trim();
const placeText = (province: string, district: string) => [district, province].filter(Boolean).join(", ") || "Konum yok";
const territoryText = (t: Territory) => t.district ? `${t.province} · ${t.district}` : `${t.province} · tümü`;
const roleText = (role: string) => role === "admin" ? "Yönetici" : "Personel";
const dateTime = (iso?: string | null) => iso
  ? new Date(iso).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Istanbul" }) : "—";
const relative = new Intl.RelativeTimeFormat("tr", { numeric: "auto" });
function ago(iso?: string | null) {
  if (!iso) return "Hiç";
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  return "az önce";
}
const monthShort = new Intl.DateTimeFormat("tr-TR", { month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "UTC" });
const dayParts = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  return { day: date.slice(8, 10), month: monthShort.format(d), weekday: weekday.format(d) };
};
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toLocaleUpperCase("tr") || "?";
const tones = ["green", "blue", "amber", "violet", "teal", "rose"];
const toneOf = (key: string) => tones[[...key].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % tones.length];
const uniq = (list: string[]) => [...new Set(list.filter(Boolean))].sort(trSort);

async function adminPost(body: object) {
  const response = await fetch("/api/admin", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || "İşlem yapılamadı.");
  return data;
}

function readUrl() {
  if (typeof window === "undefined") return { tab: "ozet" as MainTab, sub: "" };
  const params = new URLSearchParams(window.location.search);
  const tab = params.get("tab");
  return {
    tab: (tab === "ekip" || tab === "kayitlar" || tab === "bolgeler" ? tab : "ozet") as MainTab,
    sub: params.get("sub") ?? "",
  };
}

/* ───────────────────────── Temel parçalar ───────────────────────── */

function Tabs<T extends string>({ items, value, onChange, label, variant = "main" }: {
  items: { key: T; label: string; icon?: Icon; count?: number }[];
  value: T; onChange: (value: T) => void; label: string; variant?: "main" | "segment" | "line";
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(event: KeyboardEvent, index: number) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + items.length) % items.length;
    onChange(items[next].key);
    refs.current[next]?.focus();
  }
  return (
    <div role="tablist" aria-label={label} className={`ap-tabs ap-tabs--${variant}`}>
      {items.map((item, index) => {
        const on = item.key === value;
        const ItemIcon = item.icon;
        return (
          <button key={item.key} ref={(el) => { refs.current[index] = el; }} type="button" role="tab"
            aria-selected={on} tabIndex={on ? 0 : -1} className={on ? "is-on" : ""}
            onClick={() => onChange(item.key)} onKeyDown={(event) => onKey(event, index)}>
            {ItemIcon && <ItemIcon size={17} />}
            <span>{item.label}</span>
            {item.count !== undefined && <em>{item.count}</em>}
          </button>
        );
      })}
    </div>
  );
}

function Avatar({ name, seed, size = "md" }: { name: string; seed: string; size?: "sm" | "md" | "lg" }) {
  return <span className={`ap-avatar ap-avatar--${size} tone-${toneOf(seed)}`} aria-hidden="true">{initials(name)}</span>;
}

function Card({ title, hint, action, children, className = "" }: {
  title?: string; hint?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`ap-card ${className}`}>
      {(title || action) && (
        <header className="ap-card-head">
          <div>{title && <h3>{title}</h3>}{hint && <p>{hint}</p>}</div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

function Empty({ icon: EmptyIcon = Sparkles, title, text }: { icon?: Icon; title: string; text?: string }) {
  return (
    <div className="ap-empty">
      <span><EmptyIcon size={22} /></span>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
    </div>
  );
}

function SelectField({ label, value, onChange, children, hideLabel = false }: {
  label: string; value: string; onChange: (value: string) => void; children: ReactNode; hideLabel?: boolean;
}) {
  return (
    <label className="ap-field">
      <span className={hideLabel ? "sr-only" : "ap-field-label"}>{label}</span>
      <span className="ap-select">
        <select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select>
        <ChevronDown size={16} aria-hidden="true" />
      </span>
    </label>
  );
}

function SearchField({ label, value, onChange, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; placeholder: string;
}) {
  return (
    <label className="ap-field ap-field--grow">
      <span className="ap-field-label">{label}</span>
      <span className="ap-input ap-input--icon">
        <Search size={16} aria-hidden="true" />
        <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
      </span>
    </label>
  );
}

function StatusPill({ active }: { active: boolean }) {
  return <span className={`ap-pill ${active ? "is-good" : "is-off"}`}><i />{active ? "Aktif" : "Pasif"}</span>;
}

function SaleBadge({ status }: { status: string }) {
  return status === "rejected"
    ? <span className="ap-pill is-bad"><PhoneOff size={13} /> Reddetti</span>
    : <span className="ap-pill is-warn"><PhoneForwarded size={13} /> Tekrar aranacak</span>;
}

function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="ap-link" onClick={onClick}>{children}<ArrowRight size={15} /></button>;
}

function ConfirmDelete({ label, onConfirm }: { label: string; onConfirm: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [working, setWorking] = useState(false);
  if (!asking) {
    return <button type="button" className="ap-icon-btn" aria-label={label} title={label} onClick={() => setAsking(true)}><Trash2 size={16} /></button>;
  }
  return (
    <span className="ap-confirm" role="group" aria-label="Silme onayı">
      <span>Silinsin mi?</span>
      <button type="button" className="ap-btn ap-btn--danger ap-btn--sm" disabled={working} onClick={async () => {
        setWorking(true);
        try { await onConfirm(); } finally { setWorking(false); setAsking(false); }
      }}>{working ? <LoaderCircle size={14} className="spin" /> : null} Sil</button>
      <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm" onClick={() => setAsking(false)}>Vazgeç</button>
    </span>
  );
}

function MoreButton({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  if (shown >= total) return null;
  return (
    <div className="ap-more">
      <span>{total} kayıttan {shown} tanesi gösteriliyor</span>
      <button type="button" className="ap-btn ap-btn--secondary" onClick={onMore}>Daha fazla göster</button>
    </div>
  );
}

function Dialog({ kind, label, onClose, children }: {
  kind: "sheet" | "center"; label: string; onClose: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    document.documentElement.classList.add("ap-lock");
    return () => { element?.close(); document.documentElement.classList.remove("ap-lock"); };
  }, []);
  return (
    <dialog ref={ref} className={`ap-dialog ap-dialog--${kind}`} aria-label={label}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="ap-dialog-body">{children}</div>
    </dialog>
  );
}

/* ───────────────────────── Bölge seçici ───────────────────────── */

function TerritoryPicker({ value, onChange }: { value: Territory[]; onChange: (list: Territory[]) => void }) {
  const [province, setProvince] = useState("");
  const [district, setDistrict] = useState("");
  const [hint, setHint] = useState("");
  const found = provinces.find((p) => p.name === province);

  function add() {
    if (!province) return;
    setHint("");
    if (!district) {
      onChange([...value.filter((t) => t.province !== province), { province, district: "" }]);
    } else if (value.some((t) => t.province === province && t.district === "")) {
      setHint(`${province} zaten tümüyle atanmış; ilçe eklemeye gerek yok.`);
      return;
    } else if (!value.some((t) => t.province === province && t.district === district)) {
      onChange([...value, { province, district }]);
    }
    setDistrict("");
  }

  const groups = uniq(value.map((t) => t.province)).map((name) => ({
    name, items: value.filter((t) => t.province === name),
  }));

  return (
    <div className="ap-territory">
      <div className="ap-territory-row">
        <SelectField label="İl" value={province} onChange={(next) => { setProvince(next); setDistrict(""); setHint(""); }}>
          <option value="">İl seçin</option>
          {provinces.map((p) => <option key={p.name}>{p.name}</option>)}
        </SelectField>
        <SelectField label="İlçe" value={district} onChange={setDistrict}>
          <option value="">İlin tamamı</option>
          {[...(found?.districts ?? [])].sort(trSort).map((d) => <option key={d}>{d}</option>)}
        </SelectField>
        <button type="button" className="ap-btn ap-btn--secondary" disabled={!province} onClick={add}><Plus size={16} /> Ekle</button>
      </div>
      {hint && <p className="ap-help is-warn">{hint}</p>}
      {groups.length === 0 ? (
        <p className="ap-territory-empty"><MapPin size={16} /> Henüz bölge eklenmedi.</p>
      ) : (
        <ul className="ap-territory-list">
          {groups.map((group) => (
            <li key={group.name}>
              <strong>{group.name}</strong>
              <div className="ap-chips">
                {group.items.map((t) => (
                  <span key={territoryText(t)} className="ap-chip">
                    {t.district || "İlin tamamı"}
                    <button type="button" aria-label={`${territoryText(t)} kaldır`}
                      onClick={() => onChange(value.filter((x) => !(x.province === t.province && x.district === t.district)))}><X size={13} /></button>
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ───────────────────────── Genel Bakış ───────────────────────── */

function Overview({ ctx }: { ctx: Ctx }) {
  const { data, today, go, openPerson, userOf } = ctx;
  const staff = data.users.filter((u) => u.role === "staff");
  const callbacks = data.statuses.filter((s) => s.status === "callback").length;
  const unassigned = staff.filter((u) => u.active && u.territories.length === 0);
  const leaders = [...staff].sort((a, b) => b.activity - a.activity).slice(0, 5);
  const top = Math.max(1, ...leaders.map((u) => u.activity));
  const upcoming = data.meetings.filter((m) => m.date >= today)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 5);
  const latest = data.notes.slice(0, 4);

  const kpis: { label: string; value: number; sub: string; icon: Icon; onClick: () => void }[] = [
    { label: "Aktif kullanıcı", value: data.totals.activeUsers, sub: `${data.totals.users} hesap içinde`, icon: Users, onClick: () => go("ekip", "liste") },
    { label: "Bu hafta not", value: data.totals.notesThisWeek, sub: "Son 7 gün", icon: NotebookPen, onClick: () => go("kayitlar", "notlar") },
    { label: "Yaklaşan toplantı", value: data.totals.upcomingMeetings, sub: "Bugün ve sonrası", icon: CalendarDays, onClick: () => go("kayitlar", "toplantilar") },
    { label: "Tekrar aranacak", value: callbacks, sub: "Bekleyen geri dönüş", icon: PhoneForwarded, onClick: () => go("kayitlar", "durumlar") },
  ];

  return (
    <div className="ap-stack">
      {unassigned.length > 0 && (
        <div className="ap-callout" role="status">
          <span className="ap-callout-icon"><AlertTriangle size={20} /></span>
          <div>
            <strong>{unassigned.length} personelin bölgesi yok</strong>
            <p>{unassigned.map((u) => u.displayName).join(", ")} bölge atanmadan arama ve kayıt yapamaz.</p>
          </div>
          <button type="button" className="ap-btn ap-btn--secondary" onClick={() => go("bolgeler")}>Bölge ata</button>
        </div>
      )}

      <div className="ap-kpis">
        {kpis.map(({ label, value, sub, icon: KpiIcon, onClick }) => (
          <button key={label} type="button" className="ap-kpi" onClick={onClick}>
            <span className="ap-kpi-icon"><KpiIcon size={20} /></span>
            <span className="ap-kpi-label">{label}</span>
            <strong>{value}</strong>
            <small>{sub}</small>
          </button>
        ))}
      </div>

      <div className="ap-split">
        <Card title="En aktif personel" hint="Not, toplantı ve durum kayıtlarının toplamı"
          action={<LinkButton onClick={() => go("ekip", "performans")}>Sıralama</LinkButton>}>
          {leaders.length === 0 ? <Empty icon={TrendingUp} title="Henüz personel yok" /> : (
            <ol className="ap-leaders">
              {leaders.map((u, index) => (
                <li key={u.id}>
                  <button type="button" onClick={() => openPerson(u.id)}>
                    <span className="ap-rank">{index + 1}</span>
                    <Avatar name={u.displayName} seed={u.username} size="sm" />
                    <span className="ap-leader-name"><strong>{u.displayName}</strong><small>{u.territories.map((t) => t.province).filter((p, i, a) => a.indexOf(p) === i).join(", ") || "Bölge yok"}</small></span>
                    <span className="ap-meter" aria-hidden="true"><i style={{ width: `${Math.round((u.activity / top) * 100)}%` }} /></span>
                    <span className="ap-leader-score">{u.activity}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card title="Yaklaşan toplantılar" hint="En yakın tarihli beş toplantı"
          action={<LinkButton onClick={() => go("kayitlar", "toplantilar")}>Tümü</LinkButton>}>
          {upcoming.length === 0 ? <Empty icon={CalendarDays} title="Planlanmış toplantı yok" /> : (
            <ul className="ap-agenda">
              {upcoming.map((m) => {
                const parts = dayParts(m.date);
                return (
                  <li key={m.id}>
                    <span className={`ap-date ${m.date === today ? "is-today" : ""}`}><strong>{parts.day}</strong><small>{parts.month}</small></span>
                    <span className="ap-agenda-main"><strong>{m.name || "İşletme kaydı"}</strong><small>{placeText(m.province, m.district)}</small></span>
                    <span className="ap-agenda-meta"><strong>{m.date === today ? "Bugün" : parts.weekday} · {m.time}</strong><small>{userOf(m.ownerId)?.displayName ?? (m.username ? `@${m.username}` : "Eski kayıt")}</small></span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Son notlar" hint="Sahadan gelen en yeni kayıtlar"
        action={<LinkButton onClick={() => go("kayitlar", "notlar")}>Tüm notlar</LinkButton>}>
        {latest.length === 0 ? <Empty icon={NotebookPen} title="Henüz not yazılmadı" /> : (
          <div className="ap-note-grid">
            {latest.map((n) => <NoteCard key={n.id} note={n} ctx={ctx} compact />)}
          </div>
        )}
      </Card>
    </div>
  );
}

/* ───────────────────────── Kayıt kartları ───────────────────────── */

function Author({ ownerId, username, ctx }: { ownerId: string; username: string; ctx: Ctx }) {
  const user = ctx.userOf(ownerId);
  if (!user) return <span className="ap-author"><Avatar name={username || "?"} seed={username || "x"} size="sm" /><span><strong>{username ? `@${username}` : "Eski kayıt"}</strong></span></span>;
  return (
    <button type="button" className="ap-author" onClick={() => ctx.openPerson(user.id)}>
      <Avatar name={user.displayName} seed={user.username} size="sm" />
      <span><strong>{user.displayName}</strong><small>@{user.username}</small></span>
    </button>
  );
}

function NoteCard({ note, ctx, compact = false, hideAuthor = false }: { note: AdminNote; ctx: Ctx; compact?: boolean; hideAuthor?: boolean }) {
  return (
    <article className={`ap-note${compact ? " is-compact" : ""}`}>
      <header>
        <div><strong>{note.name || "İşletme kaydı"}</strong><small><MapPin size={13} /> {placeText(note.province, note.district)}</small></div>
        <time dateTime={note.createdAt}>{compact ? ago(note.createdAt) : noteTimestamp(note.createdAt)}</time>
      </header>
      <p>{note.body}</p>
      {(!hideAuthor || !compact) && (
        <footer>
          {hideAuthor ? <span /> : <Author ownerId={note.ownerId} username={note.username} ctx={ctx} />}
          {!compact && <ConfirmDelete label="Notu sil" onConfirm={() => ctx.removeRecord("note", note.id)} />}
        </footer>
      )}
    </article>
  );
}

function MeetingRow({ meeting, ctx, hideAuthor = false }: { meeting: AdminMeeting; ctx: Ctx; hideAuthor?: boolean }) {
  const parts = dayParts(meeting.date);
  const past = meeting.date < ctx.today;
  return (
    <li className="ap-row ap-row--meeting">
      <span className={`ap-date ${meeting.date === ctx.today ? "is-today" : past ? "is-past" : ""}`}><strong>{parts.day}</strong><small>{parts.month}</small></span>
      <span className="ap-row-main"><strong>{meeting.name || "İşletme kaydı"}</strong><small>{placeText(meeting.province, meeting.district)}</small></span>
      <span className="ap-row-when"><strong>{meeting.time}</strong><small>{meeting.date === ctx.today ? "Bugün" : parts.weekday}</small></span>
      {!hideAuthor && <Author ownerId={meeting.ownerId} username={meeting.username} ctx={ctx} />}
      <ConfirmDelete label="Toplantıyı sil" onConfirm={() => ctx.removeRecord("meeting", meeting.id)} />
    </li>
  );
}

function StatusRow({ status, ctx, hideAuthor = false }: { status: AdminStatus; ctx: Ctx; hideAuthor?: boolean }) {
  return (
    <li className="ap-row ap-row--status">
      <span className="ap-row-main"><strong>{status.name || "İşletme kaydı"}</strong><small>{placeText(status.province, status.district)}</small></span>
      {!hideAuthor && <Author ownerId={status.ownerId} username={status.username} ctx={ctx} />}
      <SaleBadge status={status.status} />
    </li>
  );
}

/* ───────────────────────── Ekip ───────────────────────── */

function Team({ ctx, sub, setSub, onCreate }: { ctx: Ctx; sub: TeamTab; setSub: (s: TeamTab) => void; onCreate: () => void }) {
  const { data } = ctx;
  return (
    <div className="ap-stack">
      <div className="ap-toolbar">
        <Tabs label="Ekip görünümü" variant="segment" value={sub} onChange={setSub} items={[
          { key: "liste", label: "Personeller", icon: Users, count: data.users.length },
          { key: "performans", label: "Performans", icon: TrendingUp },
        ]} />
        <button type="button" className="ap-btn ap-btn--primary" onClick={onCreate}><UserPlus size={17} /> Yeni personel</button>
      </div>
      {sub === "liste" ? <PeopleList ctx={ctx} /> : <Performance ctx={ctx} />}
    </div>
  );
}

function PeopleList({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const list = ctx.data.users.filter((u) =>
    (!state || (state === "active" ? u.active : state === "passive" ? !u.active : u.role === state)) &&
    (!query.trim() || fold(`${u.displayName} ${u.username} ${u.territories.map(territoryText).join(" ")}`).includes(fold(query))));

  return (
    <Card>
      <div className="ap-filters">
        <SearchField label="Personel ara" value={query} onChange={setQuery} placeholder="Ad, kullanıcı adı veya il" />
        <SelectField label="Göster" value={state} onChange={setState}>
          <option value="">Tüm hesaplar</option>
          <option value="active">Yalnız aktif</option>
          <option value="passive">Yalnız pasif</option>
          <option value="staff">Personeller</option>
          <option value="admin">Yöneticiler</option>
        </SelectField>
      </div>
      {list.length === 0 ? <Empty icon={Users} title="Eşleşen hesap yok" text="Aramayı veya filtreyi değiştirin." /> : (
        <div className="ap-table" role="table" aria-label="Personel listesi">
          <div className="ap-thead ap-people-cols" role="row">
            <span role="columnheader">Kişi</span><span role="columnheader">Bölgeler</span>
            <span role="columnheader">Durum</span><span role="columnheader">Son giriş</span><span role="columnheader"><span className="sr-only">Aç</span></span>
          </div>
          {list.map((u) => (
            <button key={u.id} type="button" role="row" className="ap-trow ap-people-cols" onClick={() => ctx.openPerson(u.id)}>
              <span role="cell" className="ap-person">
                <Avatar name={u.displayName} seed={u.username} />
                <span><strong>{u.displayName}</strong><small>@{u.username} · {roleText(u.role)}</small></span>
              </span>
              <span role="cell" className="ap-chips">
                {u.role === "admin" ? <span className="ap-chip is-muted">Tüm Türkiye</span>
                  : u.territories.length === 0 ? <span className="ap-chip is-warn">Atanmadı</span>
                  : <>{u.territories.slice(0, 2).map((t) => <span key={territoryText(t)} className="ap-chip">{territoryText(t)}</span>)}
                    {u.territories.length > 2 && <span className="ap-chip is-muted">+{u.territories.length - 2}</span>}</>}
              </span>
              <span role="cell"><StatusPill active={u.active} /></span>
              <span role="cell" className="ap-muted" title={dateTime(u.lastLoginAt)}>{ago(u.lastLoginAt)}</span>
              <span role="cell" className="ap-chevron"><ChevronRight size={18} /></span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

function Performance({ ctx }: { ctx: Ctx }) {
  const [province, setProvince] = useState("");
  const staff = ctx.data.users.filter((u) => u.role === "staff");
  const options = uniq(staff.flatMap((u) => u.territories.map((t) => t.province)));
  const ranking = staff.filter((u) => !province || u.territories.some((t) => t.province === province))
    .sort((a, b) => b.activity - a.activity);
  const top = Math.max(1, ...ranking.map((u) => u.activity));

  return (
    <Card title="Aktiflik sıralaması" hint="Aktivite = not + toplantı + reddetti + tekrar aranacak"
      action={<SelectField label="Kapsam" hideLabel value={province} onChange={setProvince}>
        <option value="">Türkiye geneli</option>
        {options.map((p) => <option key={p}>{p}</option>)}
      </SelectField>}>
      {ranking.length === 0 ? <Empty icon={TrendingUp} title="Bu kapsamda personel yok" /> : (
        <div className="ap-table" role="table" aria-label="Aktiflik sıralaması">
          <div className="ap-thead ap-rank-cols" role="row">
            <span role="columnheader">#</span><span role="columnheader">Personel</span>
            <span role="columnheader" className="ap-num">Not</span><span role="columnheader" className="ap-num">Toplantı</span>
            <span role="columnheader" className="ap-num">Reddetti</span><span role="columnheader" className="ap-num">Tekrar ara</span>
            <span role="columnheader">Aktivite</span><span role="columnheader">Son not</span>
          </div>
          {ranking.map((u, index) => (
            <button key={u.id} type="button" role="row" className="ap-trow ap-rank-cols" onClick={() => ctx.openPerson(u.id)}>
              <span role="cell" className={`ap-rank ${index < 3 ? "is-top" : ""}`}>{index + 1}</span>
              <span role="cell" className="ap-person">
                <Avatar name={u.displayName} seed={u.username} size="sm" />
                <span><strong>{u.displayName}</strong><small>@{u.username}{u.active ? "" : " · pasif"}</small></span>
              </span>
              <span role="cell" className="ap-num" data-label="Not">{u.notes}</span>
              <span role="cell" className="ap-num" data-label="Toplantı">{u.meetings}</span>
              <span role="cell" className="ap-num" data-label="Reddetti">{u.rejected}</span>
              <span role="cell" className="ap-num" data-label="Tekrar ara">{u.callback}</span>
              <span role="cell" className="ap-activity"><span className="ap-meter"><i style={{ width: `${Math.round((u.activity / top) * 100)}%` }} /></span><strong>{u.activity}</strong></span>
              <span role="cell" className="ap-muted" title={dateTime(u.lastNoteAt)}>{ago(u.lastNoteAt)}</span>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ───────────────────────── Saha kayıtları ───────────────────────── */

const PAGE = 12;

function Records({ ctx, sub, setSub }: { ctx: Ctx; sub: RecordTab; setSub: (s: RecordTab) => void }) {
  const { data, today } = ctx;
  const [user, setUser] = useState("");
  const [province, setProvince] = useState("");
  const [word, setWord] = useState("");
  const [when, setWhen] = useState<"upcoming" | "past">("upcoming");
  const [kind, setKind] = useState<"all" | "callback" | "rejected">("all");
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => setLimit(PAGE), [sub, user, province, word, when, kind]);

  const match = (r: { ownerId: string; province: string; name: string }, extra = "") =>
    (!user || r.ownerId === user) && (!province || r.province === province) &&
    (!word.trim() || fold(`${r.name} ${extra}`).includes(fold(word)));

  const notes = data.notes.filter((n) => match(n, n.body));
  const meetings = data.meetings.filter((m) => match(m));
  const upcoming = meetings.filter((m) => m.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const past = meetings.filter((m) => m.date < today);
  const statuses = data.statuses.filter((s) => match(s));
  const callbacks = statuses.filter((s) => s.status === "callback");
  const rejected = statuses.filter((s) => s.status === "rejected");
  const provinceOptions = uniq([...data.notes, ...data.meetings, ...data.statuses].map((r) => r.province));
  const filtered = Boolean(user || province || word);

  const meetingList = when === "upcoming" ? upcoming : past;
  const statusList = kind === "all" ? statuses : kind === "callback" ? callbacks : rejected;

  return (
    <div className="ap-stack">
      <Tabs label="Kayıt türü" variant="segment" value={sub} onChange={setSub} items={[
        { key: "notlar", label: "Notlar", icon: NotebookPen, count: notes.length },
        { key: "toplantilar", label: "Toplantılar", icon: CalendarDays, count: meetings.length },
        { key: "durumlar", label: "Satış durumları", icon: PhoneForwarded, count: statuses.length },
      ]} />

      <div className="ap-filterbar">
        <SelectField label="Personel" value={user} onChange={setUser}>
          <option value="">Tüm personel</option>
          {[...data.users].sort((a, b) => trSort(a.displayName, b.displayName)).map((u) => <option key={u.id} value={u.id}>{u.displayName}</option>)}
        </SelectField>
        <SelectField label="İl" value={province} onChange={setProvince}>
          <option value="">Tüm iller</option>
          {provinceOptions.map((p) => <option key={p}>{p}</option>)}
        </SelectField>
        <SearchField label="Ara" value={word} onChange={setWord}
          placeholder={sub === "notlar" ? "İşletme adı veya not içeriği" : "İşletme adı"} />
        {filtered && <button type="button" className="ap-btn ap-btn--ghost ap-filter-clear" onClick={() => { setUser(""); setProvince(""); setWord(""); }}><X size={15} /> Temizle</button>}
      </div>

      {sub === "notlar" && (
        notes.length === 0 ? <Empty icon={NotebookPen} title="Not bulunamadı" text={filtered ? "Filtreleri genişletmeyi deneyin." : "Personel not yazdıkça burada görünür."} /> : (
          <>
            <div className="ap-note-grid">{notes.slice(0, limit).map((n) => <NoteCard key={n.id} note={n} ctx={ctx} />)}</div>
            <MoreButton shown={Math.min(limit, notes.length)} total={notes.length} onMore={() => setLimit(limit + PAGE)} />
          </>
        )
      )}

      {sub === "toplantilar" && (
        <Card action={<Tabs label="Zaman" variant="line" value={when} onChange={setWhen} items={[
          { key: "upcoming", label: "Yaklaşan", count: upcoming.length },
          { key: "past", label: "Geçmiş", count: past.length },
        ]} />} title={when === "upcoming" ? "Yaklaşan toplantılar" : "Geçmiş toplantılar"}>
          {meetingList.length === 0 ? <Empty icon={CalendarDays} title={when === "upcoming" ? "Yaklaşan toplantı yok" : "Geçmiş toplantı yok"} /> : (
            <>
              <ul className="ap-rows">{meetingList.slice(0, limit).map((m) => <MeetingRow key={m.id} meeting={m} ctx={ctx} />)}</ul>
              <MoreButton shown={Math.min(limit, meetingList.length)} total={meetingList.length} onMore={() => setLimit(limit + PAGE)} />
            </>
          )}
        </Card>
      )}

      {sub === "durumlar" && (
        <Card title="İşletme durumları" action={<Tabs label="Durum türü" variant="line" value={kind} onChange={setKind} items={[
          { key: "all", label: "Tümü", count: statuses.length },
          { key: "callback", label: "Tekrar aranacak", count: callbacks.length },
          { key: "rejected", label: "Reddetti", count: rejected.length },
        ]} />}>
          {statusList.length === 0 ? <Empty icon={PhoneForwarded} title="Durum kaydı yok" /> : (
            <>
              <ul className="ap-rows">{statusList.slice(0, limit).map((s) => <StatusRow key={`${s.ownerId}-${s.placeId}`} status={s} ctx={ctx} />)}</ul>
              <MoreButton shown={Math.min(limit, statusList.length)} total={statusList.length} onMore={() => setLimit(limit + PAGE)} />
            </>
          )}
        </Card>
      )}
    </div>
  );
}

/* ───────────────────────── Bölgeler ───────────────────────── */

function Regions({ ctx }: { ctx: Ctx }) {
  const { data } = ctx;
  const [query, setQuery] = useState("");
  const staff = data.users.filter((u) => u.role === "staff");
  const unassigned = staff.filter((u) => u.territories.length === 0);

  const cards = (() => {
    const map = new Map<string, { province: string; region: string; people: { user: AdminUser; districts: string[]; whole: boolean }[] }>();
    for (const user of staff) {
      for (const t of user.territories) {
        const entry = map.get(t.province) ?? { province: t.province, region: provinces.find((p) => p.name === t.province)?.region ?? "", people: [] };
        let person = entry.people.find((p) => p.user.id === user.id);
        if (!person) { person = { user, districts: [], whole: false }; entry.people.push(person); }
        if (t.district) person.districts.push(t.district); else person.whole = true;
        map.set(t.province, entry);
      }
    }
    return [...map.values()].sort((a, b) => trSort(a.province, b.province));
  })();

  const counts = (province: string) => ({
    notes: data.notes.filter((n) => n.province === province).length,
    meetings: data.meetings.filter((m) => m.province === province && m.date >= ctx.today).length,
  });
  const shown = cards.filter((c) => !query.trim() || fold(`${c.province} ${c.region} ${c.people.map((p) => p.user.displayName).join(" ")}`).includes(fold(query)));

  return (
    <div className="ap-stack">
      <div className="ap-kpis ap-kpis--3">
        <div className="ap-kpi is-static"><span className="ap-kpi-icon"><MapPin size={20} /></span><span className="ap-kpi-label">Kapsanan il</span><strong>{cards.length}</strong><small>81 ilin {cards.length} tanesinde personel var</small></div>
        <div className="ap-kpi is-static"><span className="ap-kpi-icon"><Users size={20} /></span><span className="ap-kpi-label">Bölgesi olan personel</span><strong>{staff.length - unassigned.length}</strong><small>{staff.length} personel içinde</small></div>
        <div className={`ap-kpi is-static ${unassigned.length ? "is-alert" : ""}`}><span className="ap-kpi-icon"><AlertTriangle size={20} /></span><span className="ap-kpi-label">Bölgesiz personel</span><strong>{unassigned.length}</strong><small>{unassigned.length ? "Arama yapamıyorlar" : "Herkesin bölgesi var"}</small></div>
      </div>

      {unassigned.length > 0 && (
        <Card title="Bölge bekleyen personel" hint="Bu kişiler bölge atanana kadar arama ve kayıt yapamaz.">
          <ul className="ap-rows">
            {unassigned.map((u) => (
              <li key={u.id} className="ap-row ap-row--simple">
                <span className="ap-person"><Avatar name={u.displayName} seed={u.username} /><span><strong>{u.displayName}</strong><small>@{u.username}{u.active ? "" : " · pasif"}</small></span></span>
                <button type="button" className="ap-btn ap-btn--secondary" onClick={() => ctx.openPerson(u.id, "bolgeler")}><MapPin size={16} /> Bölge ata</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <section className="ap-block">
        <div className="ap-block-head">
          <div><h3>İl bazında dağılım</h3><p>Her ilde kimin çalıştığı. Bölge devri için kişiyi açıp bölgelerini düzenleyin.</p></div>
          <label className="ap-input ap-input--icon ap-input--compact">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label="İl veya personel ara" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="İl veya personel ara" />
          </label>
        </div>
        {shown.length === 0 ? <Empty icon={MapPin} title={cards.length ? "Eşleşen il yok" : "Henüz bölge ataması yapılmadı"} /> : (
          <div className="ap-region-grid">
            {shown.map((c) => {
              const stat = counts(c.province);
              return (
                <article key={c.province} className="ap-region">
                  <header>
                    <div><h4>{c.province}</h4><small>{c.region}</small></div>
                    <span className="ap-region-stats"><span><NotebookPen size={14} /> {stat.notes}</span><span><CalendarDays size={14} /> {stat.meetings}</span></span>
                  </header>
                  <ul>
                    {c.people.map((p) => (
                      <li key={p.user.id}>
                        <button type="button" onClick={() => ctx.openPerson(p.user.id, "bolgeler")}>
                          <Avatar name={p.user.displayName} seed={p.user.username} size="sm" />
                          <span><strong>{p.user.displayName}</strong><small>{p.whole ? "İlin tamamı" : p.districts.sort(trSort).join(", ")}</small></span>
                          {!p.user.active && <span className="ap-pill is-off"><i />Pasif</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/* ───────────────────────── Personel çekmecesi ───────────────────────── */

function PersonSheet({ user, ctx, initialTab, onClose }: { user: AdminUser; ctx: Ctx; initialTab: PersonTab; onClose: () => void }) {
  const [tab, setTab] = useState<PersonTab>(initialTab);
  const [recTab, setRecTab] = useState<"notes" | "meetings" | "statuses">("notes");
  const [terr, setTerr] = useState<Territory[]>(user.territories);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const notes = ctx.data.notes.filter((n) => n.ownerId === user.id);
  const meetings = ctx.data.meetings.filter((m) => m.ownerId === user.id);
  const statuses = ctx.data.statuses.filter((s) => s.ownerId === user.id);
  const keyOf = (list: Territory[]) => list.map(territoryText).sort(trSort).join("|");
  const dirty = keyOf(terr) !== keyOf(user.territories);
  const isMe = user.id === ctx.meId;

  return (
    <Dialog kind="sheet" label={`${user.displayName} ayrıntıları`} onClose={onClose}>
      <header className="ap-sheet-head">
        <div className="ap-sheet-id">
          <Avatar name={user.displayName} seed={user.username} size="lg" />
          <div>
            <h2>{user.displayName}</h2>
            <p>@{user.username}</p>
            <div className="ap-sheet-tags"><span className="ap-pill is-neutral">{user.role === "admin" ? <Shield size={13} /> : <Users size={13} />} {roleText(user.role)}</span><StatusPill active={user.active} /></div>
          </div>
        </div>
        <button type="button" className="ap-icon-btn" aria-label="Kapat" onClick={onClose} autoFocus><X size={19} /></button>
      </header>

      <Tabs label="Personel bölümleri" variant="line" value={tab} onChange={setTab} items={[
        { key: "ozet", label: "Özet" },
        { key: "kayitlar", label: "Kayıtlar", count: notes.length + meetings.length + statuses.length },
        { key: "bolgeler", label: "Bölgeler", count: user.territories.length },
        { key: "hesap", label: "Hesap" },
      ]} />

      <div className="ap-sheet-content">
        {tab === "ozet" && (
          <div className="ap-stack ap-stack--sm">
            <div className="ap-mini-stats">
              <div><strong>{user.notes}</strong><span>Not</span></div>
              <div><strong>{user.meetings}</strong><span>Toplantı</span></div>
              <div><strong>{user.callback}</strong><span>Tekrar ara</span></div>
              <div><strong>{user.rejected}</strong><span>Reddetti</span></div>
            </div>
            <dl className="ap-facts">
              <div><dt>Son giriş</dt><dd>{dateTime(user.lastLoginAt)}<small>{ago(user.lastLoginAt)}</small></dd></div>
              <div><dt>Son not</dt><dd>{dateTime(user.lastNoteAt)}<small>{ago(user.lastNoteAt)}</small></dd></div>
              <div><dt>Hesap açılışı</dt><dd>{dateTime(user.createdAt)}</dd></div>
              <div><dt>Bölgeler</dt><dd>{user.role === "admin" ? "Kısıtsız (yönetici)" : user.territories.length ? user.territories.map(territoryText).join(", ") : "Atanmadı"}</dd></div>
            </dl>
          </div>
        )}

        {tab === "kayitlar" && (
          <div className="ap-stack ap-stack--sm">
            <Tabs label="Kayıt türü" variant="segment" value={recTab} onChange={setRecTab} items={[
              { key: "notes", label: "Notlar", count: notes.length },
              { key: "meetings", label: "Toplantılar", count: meetings.length },
              { key: "statuses", label: "Durumlar", count: statuses.length },
            ]} />
            {recTab === "notes" && (notes.length === 0 ? <Empty icon={NotebookPen} title="Notu yok" /> :
              <div className="ap-stack ap-stack--xs">{notes.map((n) => <NoteCard key={n.id} note={n} ctx={ctx} hideAuthor />)}</div>)}
            {recTab === "meetings" && (meetings.length === 0 ? <Empty icon={CalendarDays} title="Toplantısı yok" /> :
              <ul className="ap-rows">{meetings.map((m) => <MeetingRow key={m.id} meeting={m} ctx={ctx} hideAuthor />)}</ul>)}
            {recTab === "statuses" && (statuses.length === 0 ? <Empty icon={PhoneForwarded} title="Durum kaydı yok" /> :
              <ul className="ap-rows">{statuses.map((s) => <StatusRow key={s.placeId} status={s} ctx={ctx} hideAuthor />)}</ul>)}
          </div>
        )}

        {tab === "bolgeler" && (
          <div className="ap-stack ap-stack--sm">
            <div className="ap-info">
              <p>{user.role === "admin"
                ? "Yöneticiler tüm illerde arama yapabilir; bölge ataması gerekmez."
                : "Personel yalnızca burada atanan il ve ilçelerde arama yapabilir. Bölgeyi başka birine verdiğinizde eski notlar ve durumlar yeni kişiye görünür."}</p>
            </div>
            <TerritoryPicker value={terr} onChange={setTerr} />
            <div className="ap-actions">
              <button type="button" className="ap-btn ap-btn--ghost" disabled={!dirty} onClick={() => setTerr(user.territories)}>Değişiklikleri geri al</button>
              <button type="button" className="ap-btn ap-btn--primary" disabled={!dirty || ctx.busy}
                onClick={() => void ctx.act({ action: "set-territories", userId: user.id, territories: terr }, "Bölgeler güncellendi.")}>
                {ctx.busy ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />} Bölgeleri kaydet
              </button>
            </div>
          </div>
        )}

        {tab === "hesap" && (
          <div className="ap-stack">
            <section className="ap-panel">
              <div className="ap-panel-head"><span className="ap-panel-icon"><KeyRound size={18} /></span><div><h4>Şifre sıfırla</h4><p>Yeni şifreyi kişiye iletin. Açık oturumları kapatılır.</p></div></div>
              <form className="ap-inline-form" onSubmit={(event) => {
                event.preventDefault();
                void ctx.act({ action: "reset-password", userId: user.id, password }, "Şifre sıfırlandı.").then((ok) => ok && setPassword(""));
              }}>
                <span className="ap-input">
                  <input type={showPw ? "text" : "password"} value={password} minLength={6} required autoComplete="new-password"
                    onChange={(e) => setPassword(e.target.value)} placeholder="Yeni şifre (en az 6 karakter)" aria-label="Yeni şifre" />
                  <button type="button" className="ap-eye" aria-label={showPw ? "Şifreyi gizle" : "Şifreyi göster"} onClick={() => setShowPw(!showPw)}>{showPw ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </span>
                <button type="submit" className="ap-btn ap-btn--primary" disabled={ctx.busy || password.length < 6}>Şifreyi kaydet</button>
              </form>
            </section>

            <section className={`ap-panel ${user.active ? "is-danger" : ""}`}>
              <div className="ap-panel-head"><span className="ap-panel-icon"><Power size={18} /></span><div>
                <h4>{user.active ? "Hesabı pasife al" : "Hesabı yeniden aç"}</h4>
                <p>{user.active ? "Kişi hemen çıkış yapar ve tekrar giriş yapamaz. Kayıtları silinmez." : "Kişi mevcut şifresiyle yeniden giriş yapabilir."}</p>
              </div></div>
              {isMe && user.active ? <p className="ap-help">Kendi hesabınızı pasife alamazsınız.</p>
                : user.active && !confirmOff ? <div><button type="button" className="ap-btn ap-btn--danger-outline" onClick={() => setConfirmOff(true)}>Pasife al</button></div>
                : user.active ? (
                  <div className="ap-actions ap-actions--start">
                    <button type="button" className="ap-btn ap-btn--danger" disabled={ctx.busy}
                      onClick={() => void ctx.act({ action: "set-active", userId: user.id, active: false }, "Hesap pasife alındı.").then(() => setConfirmOff(false))}>Evet, pasife al</button>
                    <button type="button" className="ap-btn ap-btn--ghost" onClick={() => setConfirmOff(false)}>Vazgeç</button>
                  </div>
                ) : (
                  <div><button type="button" className="ap-btn ap-btn--primary" disabled={ctx.busy}
                    onClick={() => void ctx.act({ action: "set-active", userId: user.id, active: true }, "Hesap aktif edildi.")}>Hesabı aktif et</button></div>
                )}
            </section>
          </div>
        )}
      </div>
    </Dialog>
  );
}

/* ───────────────────────── Yeni personel ───────────────────────── */

function CreateUser({ ctx, onClose, onCreated }: { ctx: Ctx; onClose: () => void; onCreated: (id?: string) => void }) {
  const [form, setForm] = useState({ displayName: "", username: "", password: "", role: "staff", territories: [] as Territory[] });
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function generate() {
    const chars = "abcdefghjkmnpqrstuvwxyz23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    setForm({ ...form, password: [...bytes].map((b) => chars[b % chars.length]).join("") });
    setShowPw(true);
  }

  async function submit() {
    setSaving(true); setError("");
    try {
      const result = await adminPost({ action: "create-user", ...form, territories: form.role === "admin" ? [] : form.territories }) as { id?: string };
      onCreated(result.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Kullanıcı oluşturulamadı.");
    } finally { setSaving(false); }
  }

  return (
    <Dialog kind="center" label="Yeni personel ekle" onClose={onClose}>
      <form className="ap-create" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <header className="ap-create-head">
          <div><h2>Yeni personel</h2><p>Hesap bilgilerini girin ve çalışacağı bölgeyi seçin.</p></div>
          <button type="button" className="ap-icon-btn" aria-label="Kapat" onClick={onClose}><X size={19} /></button>
        </header>

        <fieldset className="ap-fieldset">
          <legend><span>1</span> Kimlik</legend>
          <div className="ap-grid-2">
            <label className="ap-field"><span className="ap-field-label">Ad soyad</span>
              <span className="ap-input"><input required autoFocus value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder="Örn. Burak Tosun" /></span></label>
            <label className="ap-field"><span className="ap-field-label">Kullanıcı adı</span>
              <span className="ap-input"><input required pattern="[a-z0-9._\-]{3,32}" value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLocaleLowerCase("tr").replace(/\s/g, "") })} placeholder="Örn. buraktosun" /></span>
              <span className="ap-help">3–32 karakter: harf, rakam, nokta, alt çizgi, tire.</span></label>
          </div>
          <label className="ap-field"><span className="ap-field-label">Şifre</span>
            <span className="ap-pw-row">
              <span className="ap-input">
                <input required minLength={6} type={showPw ? "text" : "password"} autoComplete="new-password" value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="En az 6 karakter" />
                <button type="button" className="ap-eye" aria-label={showPw ? "Şifreyi gizle" : "Şifreyi göster"} onClick={() => setShowPw(!showPw)}>{showPw ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              </span>
              <button type="button" className="ap-btn ap-btn--secondary" onClick={generate}><Sparkles size={16} /> Oluştur</button>
            </span>
            <span className="ap-help">Şifreyi kişiye siz iletin. Daha sonra yalnızca sıfırlanabilir.</span></label>
        </fieldset>

        <fieldset className="ap-fieldset">
          <legend><span>2</span> Rol</legend>
          <div className="ap-roles" role="radiogroup" aria-label="Rol">
            {([["staff", "Personel", "Yalnız atandığı bölgede arar ve kayıt tutar.", Users], ["admin", "Yönetici", "Tüm illeri görür, bu paneli yönetir.", Shield]] as const).map(([key, title, text, RoleIcon]) => (
              <label key={key} className={`ap-role ${form.role === key ? "is-on" : ""}`}>
                <input type="radio" name="role" value={key} checked={form.role === key} onChange={() => setForm({ ...form, role: key })} />
                <span className="ap-role-icon"><RoleIcon size={18} /></span>
                <span><strong>{title}</strong><small>{text}</small></span>
              </label>
            ))}
          </div>
        </fieldset>

        {form.role === "staff" && (
          <fieldset className="ap-fieldset">
            <legend><span>3</span> Bölge</legend>
            <TerritoryPicker value={form.territories} onChange={(territories) => setForm({ ...form, territories })} />
            {form.territories.length === 0 && <p className="ap-help is-warn">Bölgesi olmayan personel arama yapamaz. Bunu sonra da ekleyebilirsiniz.</p>}
          </fieldset>
        )}

        {error && <p className="ap-error" role="alert">{error}</p>}

        <footer className="ap-create-foot">
          <button type="button" className="ap-btn ap-btn--ghost" onClick={onClose}>Vazgeç</button>
          <button type="submit" className="ap-btn ap-btn--primary" disabled={saving || ctx.busy}>
            {saving ? <LoaderCircle size={16} className="spin" /> : <UserPlus size={16} />} Hesabı oluştur
          </button>
        </footer>
      </form>
    </Dialog>
  );
}

/* ───────────────────────── Ana panel ───────────────────────── */

export default function AdminPanel({ meId = "" }: { meId?: string }) {
  const initial = useMemo(readUrl, []);
  const [data, setData] = useState<AdminData>();
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean }>();
  const [loadedAt, setLoadedAt] = useState<Date>();
  const [tab, setTab] = useState<MainTab>(initial.tab);
  const [teamTab, setTeamTab] = useState<TeamTab>(initial.tab === "ekip" && initial.sub === "performans" ? "performans" : "liste");
  const [recordTab, setRecordTab] = useState<RecordTab>(
    initial.tab === "kayitlar" && (initial.sub === "toplantilar" || initial.sub === "durumlar") ? initial.sub : "notlar");
  const [person, setPerson] = useState<{ id: string; tab: PersonTab }>();
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin", { cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as AdminData & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Yönetim verileri yüklenemedi.");
      setData(payload); setLoadError(""); setLoadedAt(new Date());
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Yönetim verileri yüklenemedi.";
      setLoadError(message);
      setToast({ text: message, error: true });
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!toast || toast.error) return;
    const timer = setTimeout(() => setToast(undefined), 3300);
    return () => clearTimeout(timer);
  }, [toast]);

  const syncUrl = useCallback((main: MainTab, sub?: string) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", main);
      if (sub) url.searchParams.set("sub", sub); else url.searchParams.delete("sub");
      window.history.replaceState(null, "", url);
    } catch { /* Sekme yine de değişir. */ }
  }, []);

  const go = useCallback((main: MainTab, sub?: string) => {
    setTab(main);
    if (main === "ekip" && (sub === "liste" || sub === "performans")) setTeamTab(sub);
    if (main === "kayitlar" && (sub === "notlar" || sub === "toplantilar" || sub === "durumlar")) setRecordTab(sub);
    const effective = sub ?? (main === "ekip" ? teamTab : main === "kayitlar" ? recordTab : undefined);
    syncUrl(main, effective);
    setPerson(undefined);
    window.scrollTo({ top: 0 });
  }, [recordTab, syncUrl, teamTab]);

  const act: Act = useCallback(async (body, message) => {
    setBusy(true);
    try {
      await adminPost(body);
      setToast({ text: message });
      await load();
      return true;
    } catch (reason) {
      setToast({ text: reason instanceof Error ? reason.message : "İşlem yapılamadı.", error: true });
      return false;
    } finally { setBusy(false); }
  }, [load]);

  const removeRecord = useCallback(async (kind: "note" | "meeting", id: string) => {
    try {
      await saveFollow({ action: kind === "note" ? "delete-note" : "delete-meeting", id });
      setToast({ text: kind === "note" ? "Not silindi." : "Toplantı silindi." });
      await load();
    } catch (reason) {
      setToast({ text: reason instanceof Error ? reason.message : "Kayıt silinemedi.", error: true });
    }
  }, [load]);

  const users = data?.users;
  const userMap = useMemo(() => new Map((users ?? []).map((u) => [u.id, u])), [users]);

  if (!data) {
    return (
      <section className="ap">
        <div className="ap-loading">
          {loadError
            ? <><AlertTriangle size={26} /><strong>{loadError}</strong><button type="button" className="ap-btn ap-btn--secondary" onClick={() => void load()}><RefreshCw size={16} /> Tekrar dene</button></>
            : <><LoaderCircle size={26} className="spin" /><strong>Yönetim paneli hazırlanıyor</strong></>}
        </div>
      </section>
    );
  }

  const ctx: Ctx = {
    data, today: dateInTurkey(), busy, meId, act, go, removeRecord,
    userOf: (id) => userMap.get(id),
    openPerson: (id, personTab = "ozet") => setPerson({ id, tab: personTab }),
  };
  const selected = person && userMap.get(person.id);
  const unassigned = data.users.filter((u) => u.role === "staff" && u.active && u.territories.length === 0).length;

  return (
    <section className="ap" aria-labelledby="ap-title">
      <header className="ap-head">
        <div>
          <span className="ap-eyebrow"><LayoutDashboard size={15} /> Yönetim</span>
          <h1 id="ap-title">Yönetim Paneli</h1>
          <p>Ekibinizi, bölgeleri ve sahadan gelen kayıtları tek yerden yönetin.</p>
        </div>
        <div className="ap-head-side">
          {loadedAt && <span className="ap-updated">Güncellendi {loadedAt.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</span>}
          <button type="button" className="ap-btn ap-btn--secondary" disabled={loading} onClick={() => void load()}>
            <RefreshCw size={16} className={loading ? "spin" : ""} /> Yenile
          </button>
        </div>
      </header>

      <Tabs label="Yönetim bölümleri" value={tab} onChange={(next) => go(next)} items={[
        { key: "ozet", label: "Genel bakış", icon: LayoutDashboard },
        { key: "ekip", label: "Ekip", icon: Users, count: data.users.length },
        { key: "kayitlar", label: "Saha kayıtları", icon: NotebookPen },
        { key: "bolgeler", label: "Bölgeler", icon: MapPin, count: unassigned || undefined },
      ]} />

      <div className="ap-body" role="tabpanel" aria-label={tab}>
        {tab === "ozet" && <Overview ctx={ctx} />}
        {tab === "ekip" && <Team ctx={ctx} sub={teamTab} setSub={(s) => { setTeamTab(s); syncUrl("ekip", s); }} onCreate={() => setCreating(true)} />}
        {tab === "kayitlar" && <Records ctx={ctx} sub={recordTab} setSub={(s) => { setRecordTab(s); syncUrl("kayitlar", s); }} />}
        {tab === "bolgeler" && <Regions ctx={ctx} />}
      </div>

      {selected && person && <PersonSheet key={`${selected.id}-${person.tab}`} user={selected} ctx={ctx} initialTab={person.tab} onClose={() => setPerson(undefined)} />}
      {creating && <CreateUser ctx={ctx} onClose={() => setCreating(false)} onCreated={(id) => {
        setCreating(false);
        setToast({ text: "Hesap oluşturuldu." });
        void load().then(() => { if (id) setPerson({ id, tab: "ozet" }); });
      }} />}

      {toast && (
        <div className={`ap-toast${toast.error ? " is-error" : ""}`} role={toast.error ? "alert" : "status"}>
          {toast.error ? <AlertTriangle size={17} /> : <Check size={17} />}
          <span>{toast.text}</span>
          <button type="button" aria-label="Bildirimi kapat" onClick={() => setToast(undefined)}><X size={16} /></button>
        </div>
      )}
    </section>
  );
}
