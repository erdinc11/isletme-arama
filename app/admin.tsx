"use client";

import { CalendarDays, ChevronDown, LoaderCircle, NotebookPen, Plus, RefreshCw, UserCheck, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { provinces, type Territory } from "../lib/directory";
import { dateInTurkey, meetingDate, noteTimestamp } from "../lib/follow-up";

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

const fmt = (iso?: string | null) => iso ? new Date(iso).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" }) : "—";
const bolgeText = (t: Territory) => t.district ? `${t.province} / ${t.district}` : `${t.province} (tümü)`;

async function adminPost(body: object) {
  const response = await fetch("/api/admin", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || "İşlem yapılamadı.");
  return data;
}

function TerritoryPicker({ value, onChange }: { value: Territory[]; onChange: (t: Territory[]) => void }) {
  const [province, setProvince] = useState("");
  const [district, setDistrict] = useState("");
  const found = provinces.find((p) => p.name === province);
  return (
    <div className="admin-territory">
      <div className="admin-row">
        <label className="field-control select-control"><select aria-label="İl seç" value={province}
          onChange={(e) => { setProvince(e.target.value); setDistrict(""); }}>
          <option value="">İl seçin</option>
          {provinces.map((p) => <option key={p.name}>{p.name}</option>)}
        </select><ChevronDown size={15} className="select-chevron" /></label>
        <label className="field-control select-control"><select aria-label="İlçe seç" value={district} disabled={!found}
          onChange={(e) => setDistrict(e.target.value)}>
          <option value="">İlin tamamı</option>
          {[...(found?.districts ?? [])].sort((a, b) => a.localeCompare(b, "tr")).map((d) => <option key={d}>{d}</option>)}
        </select><ChevronDown size={15} className="select-chevron" /></label>
        <button type="button" className="outline-button" disabled={!province}
          onClick={() => {
            const t = { province, district };
            if (!value.some((x) => x.province === t.province && x.district === t.district)) onChange([...value, t]);
            setDistrict("");
          }}><Plus size={15} /> Bölge Ekle</button>
      </div>
      {value.length > 0 && <div className="admin-chips">
        {value.map((t) => (
          <span key={bolgeText(t)} className="admin-chip">{bolgeText(t)}
            <button type="button" aria-label={`${bolgeText(t)} kaldır`} onClick={() => onChange(value.filter((x) => x !== t))}><X size={13} /></button>
          </span>
        ))}
      </div>}
    </div>
  );
}

export default function AdminPanel() {
  const [data, setData] = useState<AdminData>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [rankProvince, setRankProvince] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [noteUser, setNoteUser] = useState("");
  const [noteProvince, setNoteProvince] = useState("");
  const [noteWord, setNoteWord] = useState("");
  const [meetUser, setMeetUser] = useState("");
  const [meetProvince, setMeetProvince] = useState("");
  const [form, setForm] = useState({ displayName: "", username: "", password: "", role: "staff", territories: [] as Territory[] });
  const [editingTerr, setEditingTerr] = useState<string>();
  const [editTerr, setEditTerr] = useState<Territory[]>([]);
  const [resetFor, setResetFor] = useState<string>();
  const [resetPw, setResetPw] = useState("");
  const [tab, setTab] = useState<"ozet" | "personel" | "notlar" | "toplantilar" | "durumlar">(() => {
    if (typeof window === "undefined") return "ozet";
    const t = new URLSearchParams(window.location.search).get("tab");
    return t === "personel" || t === "notlar" || t === "toplantilar" || t === "durumlar" ? t : "ozet";
  });
  const [statusUser, setStatusUser] = useState("");
  const [statusProvince, setStatusProvince] = useState("");
  const [statusKind, setStatusKind] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/admin", { cache: "no-store" });
      const payload = await response.json().catch(() => ({})) as AdminData & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Yönetim verileri yüklenemedi.");
      setData(payload);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Yönetim verileri yüklenemedi.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function act(body: object, message: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      await adminPost(body);
      setNotice(message);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "İşlem yapılamadı.");
    } finally { setBusy(false); }
  }

  const ranking = useMemo(() => {
    if (!data) return [];
    return data.users
      .filter((u) => u.role === "staff" && (!rankProvince || u.territories.some((t) => t.province === rankProvince)))
      .sort((a, b) => b.activity - a.activity);
  }, [data, rankProvince]);

  const maxActivity = Math.max(1, ...ranking.map((u) => u.activity));

  const filteredNotes = useMemo(() => (data?.notes ?? []).filter((n) =>
    (!noteUser || n.ownerId === noteUser) &&
    (!noteProvince || n.province === noteProvince) &&
    (!noteWord.trim() || `${n.name} ${n.body} ${n.username}`.toLocaleLowerCase("tr").includes(noteWord.trim().toLocaleLowerCase("tr"))),
  ), [data, noteUser, noteProvince, noteWord]);

  const filteredMeetings = useMemo(() => (data?.meetings ?? []).filter((m) =>
    (!meetUser || m.ownerId === meetUser) && (!meetProvince || m.province === meetProvince),
  ), [data, meetUser, meetProvince]);

  const filteredStatuses = useMemo(() => (data?.statuses ?? []).filter((s) =>
    (!statusUser || s.ownerId === statusUser) &&
    (!statusProvince || s.province === statusProvince) &&
    (!statusKind || s.status === statusKind),
  ), [data, statusUser, statusProvince, statusKind]);

  function selectTab(next: typeof tab) {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url);
    } catch { /* Sekme yine de değişir. */ }
  }

  const selected = data?.users.find((u) => u.id === selectedId);
  const today = dateInTurkey();

  if (!data && !error) return <div className="empty-state"><LoaderCircle className="spin" size={27} /><strong>Yönetim verileri yükleniyor</strong></div>;
  if (error && !data) return <div className="empty-state"><strong role="alert">{error}</strong><button type="button" className="outline-button" onClick={() => void load()}>Tekrar dene</button></div>;
  if (!data) return null;

  return (
    <section className="admin-panel">
      <div className="admin-head">
        <div><h2>Yönetim Paneli</h2><p>Tüm personelin notlarını, toplantılarını ve aktivitelerini buradan izleyin.</p></div>
        <button type="button" className="outline-button" onClick={() => void load()}><RefreshCw size={15} /> Yenile</button>
      </div>
      {error && <p className="search-error" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}

      <nav className="admin-tabs" aria-label="Yönetim sekmeleri">
        {([["ozet", "Genel Bakış"], ["personel", "Personeller"], ["notlar", "Notlar"], ["toplantilar", "Toplantılar"], ["durumlar", "Satış Durumları"]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "is-active" : ""} onClick={() => selectTab(key)}>{label}</button>
        ))}
      </nav>

      {tab === "ozet" && (<>
      <div className="admin-cards">
        <div className="admin-card"><span className="admin-card-icon"><Users size={21} /></span><div><strong>{data.totals.users}</strong><span className="admin-card-label">Toplam kullanıcı</span><small>{data.users.filter((u) => u.role === "admin").length} yönetici dahil</small></div></div>
        <div className="admin-card"><span className="admin-card-icon"><UserCheck size={21} /></span><div><strong>{data.totals.activeUsers}</strong><span className="admin-card-label">Aktif kullanıcı</span><small>{data.totals.users - data.totals.activeUsers} pasif</small></div></div>
        <div className="admin-card"><span className="admin-card-icon"><NotebookPen size={21} /></span><div><strong>{data.totals.notesThisWeek}</strong><span className="admin-card-label">Bu hafta not</span><small>son 7 gün</small></div></div>
        <div className="admin-card"><span className="admin-card-icon"><CalendarDays size={21} /></span><div><strong>{data.totals.upcomingMeetings}</strong><span className="admin-card-label">Yaklaşan toplantı</span><small>bugün ve sonrası</small></div></div>
      </div>

      <div className="admin-section">
        <div className="admin-section-head">
          <h3>Aktiflik Sıralaması</h3>
          <label className="field-control select-control admin-filter"><select aria-label="Sıralama ili" value={rankProvince} onChange={(e) => setRankProvince(e.target.value)}>
            <option value="">Türkiye geneli</option>
            {provinces.map((p) => <option key={p.name}>{p.name}</option>)}
          </select><ChevronDown size={15} className="select-chevron" /></label>
        </div>
        <div className="results-card admin-table-wrap"><table className="business-table admin-table">
          <thead><tr><th>#</th><th>Personel</th><th>Bölge</th><th>Not</th><th>Toplantı</th><th>Reddedildi</th><th>Tekrar Ara</th><th>Aktivite</th><th>Son giriş</th><th>Son not</th></tr></thead>
          <tbody>{ranking.map((u, i) => (
            <tr key={u.id} className={selectedId === u.id ? "is-selected" : undefined}>
              <td>{i + 1}</td>
              <td><button type="button" className="subtle-button admin-detail-btn" onClick={() => { setSelectedId(u.id); selectTab("personel"); }}>{u.displayName}</button><small>@{u.username}</small></td>
              <td className="admin-region-cell">{u.territories.map(bolgeText).join(", ") || "—"}</td>
              <td>{u.notes}</td><td>{u.meetings}</td><td>{u.rejected}</td><td>{u.callback}</td>
              <td><span className="admin-activity"><span className="admin-bar" role="img" aria-label={`Aktivite puanı ${u.activity}`}><i style={{ width: `${Math.round((u.activity / maxActivity) * 100)}%` }} /></span><strong>{u.activity}</strong></span></td>
              <td className="admin-date-cell">{fmt(u.lastLoginAt)}</td><td className="admin-date-cell">{fmt(u.lastNoteAt)}</td>
            </tr>
          ))}</tbody>
        </table></div>
        {ranking.length === 0 && <p className="admin-empty">Bu filtreye uygun personel yok.</p>}
      </div>
      </>)}

      {tab === "personel" && selected && (
        <div className="admin-section admin-detail">
          <div className="admin-section-head"><h3>{selected.displayName} <small>(@{selected.username}) — Detay</small></h3>
            <button type="button" className="subtle-button" onClick={() => setSelectedId("")}><X size={15} /> Kapat</button></div>
          <p className="admin-meta">
            Rol: {selected.role === "admin" ? "Yönetici" : "Personel"} · Durum: {selected.active ? "Aktif" : "Pasif"} ·
            Bölgeler: {selected.territories.map(bolgeText).join(", ") || "atanmadı"} · Son giriş: {fmt(selected.lastLoginAt)} ·
            Üyelik: {fmt(selected.createdAt)} · Toplam not: {selected.notes} · Toplantı: {selected.meetings} ·
            Reddedildi: {selected.rejected} · Tekrar Aranacak: {selected.callback}
          </p>
          <h4>Notları</h4>
          {data.notes.filter((n) => n.ownerId === selected.id).length === 0
            ? <p className="admin-empty">Notu yok.</p>
            : data.notes.filter((n) => n.ownerId === selected.id).map((n) => (
              <article key={n.id} className="admin-record">
                <strong>{n.name || "İşletme kaydı"}</strong><span>{[n.district, n.province].filter(Boolean).join(", ")} · {noteTimestamp(n.createdAt)}</span>
                <p>{n.body}</p>
              </article>
            ))}
          <h4>Toplantıları</h4>
          {data.meetings.filter((m) => m.ownerId === selected.id).length === 0
            ? <p className="admin-empty">Toplantısı yok.</p>
            : data.meetings.filter((m) => m.ownerId === selected.id).map((m) => (
              <p key={m.id} className="admin-record-line"><strong>{m.name || "İşletme kaydı"}</strong> — {meetingDate(m.date)} {m.time} · {[m.district, m.province].filter(Boolean).join(", ")}
                <span className={`admin-badge ${m.date >= today ? "is-upcoming" : ""}`}>{m.date >= today ? "Yaklaşan" : "Geçmiş"}</span></p>
            ))}
          <h4>Durum verdikleri işletmeler</h4>
          {data.statuses.filter((s) => s.ownerId === selected.id).length === 0
            ? <p className="admin-empty">Durum kaydı yok.</p>
            : data.statuses.filter((s) => s.ownerId === selected.id).map((s) => (
              <p key={s.placeId} className="admin-record-line"><strong>{s.name || "İşletme kaydı"}</strong> — {s.status === "rejected" ? "Reddedildi" : "Tekrar Aranacak"} · {[s.district, s.province].filter(Boolean).join(", ")}</p>
            ))}
        </div>
      )}

      {tab === "personel" && (<>
      <div className="admin-section">
        <h3>Personel Listesi</h3>
        <div className="results-card admin-table-wrap"><table className="business-table admin-table">
          <thead><tr><th>Personel</th><th>Kullanıcı adı</th><th>Rol</th><th>Bölgeler</th><th>Durum</th><th>Son giriş</th><th>Not</th><th>Toplantı</th><th>İşlemler</th></tr></thead>
          <tbody>{data.users.map((u) => (
            <tr key={u.id}>
              <td><strong>{u.displayName}</strong></td><td>@{u.username}</td>
              <td>{u.role === "admin" ? "Yönetici" : "Personel"}</td>
              <td className="admin-region-cell">{u.territories.map(bolgeText).join(", ") || "—"}</td>
              <td><span className={`admin-badge ${u.active ? "is-upcoming" : ""}`}>{u.active ? "Aktif" : "Pasif"}</span></td>
              <td className="admin-date-cell">{fmt(u.lastLoginAt)}</td><td>{u.notes}</td><td>{u.meetings}</td>
              <td><div className="admin-actions">
                <button type="button" className="outline-button" onClick={() => setSelectedId(u.id)}>Detay</button>
                <button type="button" className="outline-button" disabled={busy} onClick={() => void act({ action: "set-active", userId: u.id, active: !u.active }, !u.active ? "Hesap aktif edildi." : "Hesap pasif edildi.")}>{u.active ? "Pasif Yap" : "Aktif Yap"}</button>
                <button type="button" className="outline-button" onClick={() => { setResetFor(resetFor === u.id ? undefined : u.id); setResetPw(""); }}>Şifre Sıfırla</button>
                <button type="button" className="outline-button" onClick={() => { setEditingTerr(editingTerr === u.id ? undefined : u.id); setEditTerr(u.territories); }}>Bölge Düzenle</button>
              </div>
              {resetFor === u.id && (
                <span className="admin-inline">
                  <input type="password" value={resetPw} onChange={(e) => setResetPw(e.target.value)} placeholder="Yeni şifre (en az 6)" aria-label="Yeni şifre" />
                  <button type="button" className="primary-button" disabled={busy || resetPw.length < 6}
                    onClick={() => void act({ action: "reset-password", userId: u.id, password: resetPw }, "Şifre sıfırlandı.").then(() => setResetFor(undefined))}>Kaydet</button>
                </span>
              )}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
        {editingTerr && (
          <div className="admin-edit-terr">
            <strong>Bölge düzenle: {data.users.find((u) => u.id === editingTerr)?.username}</strong>
            <TerritoryPicker value={editTerr} onChange={setEditTerr} />
            <div className="admin-row">
              <button type="button" className="primary-button" disabled={busy} onClick={() => void act({ action: "set-territories", userId: editingTerr, territories: editTerr }, "Bölgeler güncellendi.").then(() => setEditingTerr(undefined))}>Kaydet</button>
              <button type="button" className="outline-button" onClick={() => setEditingTerr(undefined)}>Vazgeç</button>
            </div>
          </div>
        )}
      </div>

      <form className="admin-section admin-create" onSubmit={(e) => {
        e.preventDefault();
        void act({ action: "create-user", ...form }, "Kullanıcı oluşturuldu.").then(() => setForm({ displayName: "", username: "", password: "", role: "staff", territories: [] }));
      }}>
        <h3>Yeni Personel / Kullanıcı Ekle</h3>
        <div className="admin-form-grid">
          <label>Ad Soyad<input required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder="Örn. Burak Tosun" /></label>
          <label>Kullanıcı adı<input required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLocaleLowerCase("tr") })} placeholder="Örn. buraktosun" /><small className="admin-help">3-32 karakter; küçük harf önerilir, boşluk kullanmayın.</small></label>
          <label>Şifre<input required type="password" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="En az 6 karakter" /><small className="admin-help">Bu şifreyi personele iletin; sonra panelden sıfırlayabilirsiniz.</small></label>
          <label>Rol<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="staff">Personel</option><option value="admin">Yönetici</option>
          </select></label>
        </div>
        <span className="admin-label">Bölge ataması (il / ilçe) — yönetici için gerekmez; personel için boş bırakılırsa arama yapamaz</span>
        <TerritoryPicker value={form.territories} onChange={(territories) => setForm({ ...form, territories })} />
        <button type="submit" className="primary-button" disabled={busy}>{busy ? <LoaderCircle size={17} className="spin" /> : <Plus size={17} />} Kullanıcıyı Ekle</button>
      </form>
      </>)}

      {tab === "notlar" && (<>
      <div className="admin-section">
        <div className="admin-section-head"><h3>Tüm Notlar (içerikleriyle)</h3></div>
        <div className="admin-row admin-filters">
          <label className="field-control select-control"><select aria-label="Nota göre personel" value={noteUser} onChange={(e) => setNoteUser(e.target.value)}>
            <option value="">Tüm personel</option>
            {data.users.map((u) => <option key={u.id} value={u.id}>{u.displayName} (@{u.username})</option>)}
          </select><ChevronDown size={15} className="select-chevron" /></label>
          <label className="field-control select-control"><select aria-label="Nota göre il" value={noteProvince} onChange={(e) => setNoteProvince(e.target.value)}>
            <option value="">Tüm iller</option>
            {provinces.map((p) => <option key={p.name}>{p.name}</option>)}
          </select><ChevronDown size={15} className="select-chevron" /></label>
          <input className="admin-word" value={noteWord} onChange={(e) => setNoteWord(e.target.value)} placeholder="Notta / işletmede ara..." aria-label="Notlarda ara" />
        </div>
        {filteredNotes.length === 0 ? <p className="admin-empty">Not bulunamadı.</p> : filteredNotes.map((n) => (
          <article key={n.id} className="admin-record">
            <strong>{n.name || "İşletme kaydı"}</strong>
            <span>@{n.username || "eski kayıt"} · {[n.district, n.province].filter(Boolean).join(", ")} · {noteTimestamp(n.createdAt)}</span>
            <p>{n.body}</p>
          </article>
        ))}
      </div>

      </>)}

      {tab === "toplantilar" && (<>
      <div className="admin-section">
        <div className="admin-section-head"><h3>Tüm Toplantılar</h3></div>
        <div className="admin-row admin-filters">
          <label className="field-control select-control"><select aria-label="Toplantıya göre personel" value={meetUser} onChange={(e) => setMeetUser(e.target.value)}>
            <option value="">Tüm personel</option>
            {data.users.map((u) => <option key={u.id} value={u.id}>{u.displayName} (@{u.username})</option>)}
          </select><ChevronDown size={15} className="select-chevron" /></label>
          <label className="field-control select-control"><select aria-label="Toplantıya göre il" value={meetProvince} onChange={(e) => setMeetProvince(e.target.value)}>
            <option value="">Tüm iller</option>
            {provinces.map((p) => <option key={p.name}>{p.name}</option>)}
          </select><ChevronDown size={15} className="select-chevron" /></label>
        </div>
        {filteredMeetings.length === 0 ? <p className="admin-empty">Toplantı bulunamadı.</p> : filteredMeetings.map((m) => (
          <p key={m.id} className="admin-record-line">
            <strong>{m.name || "İşletme kaydı"}</strong> — {meetingDate(m.date)} {m.time} · {[m.district, m.province].filter(Boolean).join(", ")} ·
            <span> @{m.username || "eski kayıt"}</span>
            <span className={`admin-badge ${m.date >= today ? "is-upcoming" : ""}`}>{m.date >= today ? "Yaklaşan" : "Geçmiş"}</span>
          </p>
        ))}
      </div>
      </>)}

      {tab === "durumlar" && (
      <div className="admin-section">
        <div className="admin-section-head"><h3>Satış Durumları</h3></div>
        <div className="admin-row admin-filters">
          <label className="field-control select-control"><select aria-label="Duruma göre personel" value={statusUser} onChange={(e) => setStatusUser(e.target.value)}>
            <option value="">Tüm personel</option>
            {data.users.map((u) => <option key={u.id} value={u.id}>{u.displayName} (@{u.username})</option>)}
          </select><ChevronDown size={15} className="select-chevron" /></label>
          <label className="field-control select-control"><select aria-label="Duruma göre il" value={statusProvince} onChange={(e) => setStatusProvince(e.target.value)}>
            <option value="">Tüm iller</option>
            {provinces.map((p) => <option key={p.name}>{p.name}</option>)}
          </select><ChevronDown size={15} className="select-chevron" /></label>
          <label className="field-control select-control"><select aria-label="Durum türü" value={statusKind} onChange={(e) => setStatusKind(e.target.value)}>
            <option value="">Tüm durumlar</option>
            <option value="rejected">Reddedildi</option>
            <option value="callback">Tekrar Aranacak</option>
          </select><ChevronDown size={15} className="select-chevron" /></label>
        </div>
        {filteredStatuses.length === 0 ? <p className="admin-empty">Durum kaydı bulunamadı.</p> : filteredStatuses.map((s) => (
          <p key={s.placeId + s.ownerId + s.status} className="admin-record-line">
            <strong>{s.name || "İşletme kaydı"}</strong> — {[s.district, s.province].filter(Boolean).join(", ")} ·
            <span>@{s.username || "eski kayıt"}</span>
            <span className={`admin-badge ${s.status === "callback" ? "is-upcoming" : ""}`}>{s.status === "rejected" ? "Reddedildi" : "Tekrar Aranacak"}</span>
          </p>
        ))}
      </div>
      )}
    </section>
  );
}
