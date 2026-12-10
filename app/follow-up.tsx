"use client";

import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, LoaderCircle, NotebookPen, PhoneForwarded,
  PhoneOff, Plus, Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { dateInTurkey, followPlaceLink, meetingDate, noteTimestamp, validDate,
  type FollowMeeting, type FollowMutation, type FollowNote, type FollowStatus, type FollowSummary,
  type FollowView, type PlaceLabel,
} from "../lib/follow-up";
import Modal from "./modal";

export type Editor = { kind: "note"; place: PlaceLabel } | { kind: "meeting"; place: PlaceLabel; meeting?: FollowMeeting };

export async function followRequest<T>(path = "", options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/takip${path}`, { cache: "no-store", ...options });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Takip işlemi tamamlanamadı. Tekrar deneyin.");
  return data as T;
}

export function saveFollow(mutation: FollowMutation) {
  return followRequest("", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(mutation),
  });
}

export function BusinessActions({ place, summary, pending, onStatus, onEdit }: {
  place: PlaceLabel; summary?: FollowSummary; pending: boolean;
  onStatus: (placeId: string, status: FollowStatus | null) => void; onEdit: (editor: Editor) => void;
}) {
  const rejected = summary?.status === "rejected";
  const callback = summary?.status === "callback";
  return (
    <div className="business-actions" role="group" aria-label={`${place.name} takip işlemleri`}>
      <button type="button" className="follow-action reject-action" aria-pressed={rejected} disabled={pending}
        onClick={() => onStatus(place.placeId, rejected ? null : "rejected")}><PhoneOff aria-hidden="true" size={14} /> Reddetti</button>
      <button type="button" className="follow-action callback-action" aria-pressed={callback} disabled={pending}
        onClick={() => onStatus(place.placeId, callback ? null : "callback")}><PhoneForwarded aria-hidden="true" size={14} /> Tekrar Aranacak</button>
      <button type="button" className="follow-action record-action" onClick={() => onEdit({ kind: "note", place })}>
        <NotebookPen aria-hidden="true" size={14} /> Not ekle{summary?.notes ? <span className="follow-count">{summary.notes}</span> : null}</button>
      <button type="button" className="follow-action record-action" onClick={() => onEdit({ kind: "meeting", place })}>
        <CalendarDays aria-hidden="true" size={14} /> Toplantı ayarla{summary?.meetings ? <span className="follow-count">{summary.meetings}</span> : null}</button>
    </div>
  );
}

const weekdays = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
const minutes = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, "0"));
const monthLabel = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
const toDay = (date: Date) => date.toISOString().slice(0, 10);

function MeetingCalendar({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const [month, setMonth] = useState(value.slice(0, 7));
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const today = dateInTurkey();

  function move(by: number) {
    const next = new Date(Date.UTC(year, monthNumber - 1 + by, 1));
    if (next.getUTCFullYear() >= 1900 && next.getUTCFullYear() <= 9999) setMonth(toDay(next).slice(0, 7));
  }

  return (
    <div className="meeting-calendar">
      <div className="calendar-heading">
        <button type="button" className="icon-button" aria-label="Önceki ay" onClick={() => move(-1)}><ChevronLeft size={17} /></button>
        <strong aria-live="polite">{monthLabel.format(first)}</strong>
        <button type="button" className="icon-button" aria-label="Sonraki ay" onClick={() => move(1)}><ChevronRight size={17} /></button>
      </div>
      <div className="calendar-days" role="group" aria-label="Toplantı günü seçin">
        {weekdays.map((day) => <span key={day}>{day}</span>)}
        {Array.from({ length: offset }, (_, index) => <i key={`gap-${index}`} aria-hidden="true" />)}
        {Array.from({ length }, (_, index) => {
          const day = index + 1;
          const date = toDay(new Date(Date.UTC(year, monthNumber - 1, day)));
          return <button type="button" key={date} aria-label={meetingDate(date)} aria-current={date === today ? "date" : undefined}
            aria-pressed={value === date} onClick={() => onChange(date)}>{day}</button>;
        })}
      </div>
      <label className="follow-field">Toplantı tarihi
        <input type="date" required value={value} min="1900-01-01" max="9999-12-31" onChange={(event) => {
          const date = event.currentTarget.value;
          onChange(date);
          if (validDate(date)) setMonth(date.slice(0, 7));
        }} />
      </label>
    </div>
  );
}

export function FollowEditor({ editor, onClose, onSaved }: { editor: Editor; onClose: () => void; onSaved: () => void }) {
  const existing = editor.kind === "meeting" ? editor.meeting : undefined;
  const id = useRef<string | undefined>(existing?.id);
  const [date, setDate] = useState(existing?.date ?? dateInTurkey());
  const [hour, setHour] = useState(existing?.time.slice(0, 2) ?? "");
  const [minute, setMinute] = useState(existing?.time.slice(3) ?? "00");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const isNote = editor.kind === "note";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    if (isNote && !body.trim()) { setError("Kaydetmek için bir not yazın."); return; }
    setPending(true);
    try {
      id.current ??= crypto.randomUUID();
      const fields = { id: id.current, placeId: editor.place.placeId, province: editor.place.province ?? "", district: editor.place.district ?? "", name: editor.place.name ?? "" };
      await saveFollow(isNote ? { ...fields, action: "note", body } : { ...fields, action: "meeting", date, time: `${hour}:${minute}` });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Kayıt tamamlanamadı.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal title={isNote ? "Not ekle" : existing ? "Toplantıyı düzenle" : "Toplantı ayarla"}
      onClose={onClose} wide={!isNote} dismissible={!pending}>
      <p className="editor-place">{editor.place.name ?? "İşletme kaydı"}</p>
      <form className="follow-form" onSubmit={submit}>
        {isNote ? (
          <label className="follow-field">Notunuz
            <textarea value={body} onChange={(event) => setBody(event.target.value)} required maxLength={4000}
              rows={5} placeholder="Görüşmeyle ilgili notunuzu yazın" />
          </label>
        ) : (
          <div className="meeting-fields">
            <MeetingCalendar value={date} onChange={setDate} />
            <fieldset className="meeting-time">
              <legend>Toplantı saati</legend>
              <div className="time-selects">
                <label className="follow-field">Saat
                  <select required value={hour} onChange={(event) => setHour(event.target.value)}>
                    <option value="">Seçin</option>
                    {hours.map((value) => <option key={value}>{value}</option>)}
                  </select>
                </label>
                <label className="follow-field">Dakika
                  <select required value={minute} onChange={(event) => setMinute(event.target.value)}>
                    {minutes.map((value) => <option key={value}>{value}</option>)}
                  </select>
                </label>
              </div>
              <small>Türkiye saati</small>
            </fieldset>
          </div>
        )}
        {error && <div className="search-error" role="alert">{error}</div>}
        <div className="follow-form-actions">
          <button className="outline-button" type="button" disabled={pending} onClick={onClose}>Vazgeç</button>
          <button className="primary-button" type="submit" disabled={pending}>{pending && <LoaderCircle size={16} className="spin" />}
            {isNote ? "Notu kaydet" : "Toplantıyı kaydet"}</button>
        </div>
      </form>
    </Modal>
  );
}

function PlaceName({ place }: { place: PlaceLabel }) {
  return <a className="tracked-place" href={followPlaceLink(place)} target="_blank" rel="noreferrer">
    {place.name || "İşletmeyi Haritalar’da aç"} <ArrowUpRight aria-hidden="true" size={15} />
  </a>;
}

export function FollowList({ view, revision, onEdit, onChanged, onSearch, knownPlaces, meId, isAdmin }: {
  view: FollowView; revision: number; onEdit: (editor: Editor) => void;
  onChanged: (message: string) => void; onSearch: () => void; knownPlaces: Map<string, PlaceLabel>;
  meId?: string; isAdmin?: boolean;
}) {
  const mine = (entry: FollowNote | FollowMeeting) => isAdmin || !entry.ownerId || entry.ownerId === meId;
  const [page, setPage] = useState(0);
  const [entries, setEntries] = useState<Array<FollowNote | FollowMeeting>>([]);
  const [more, setMore] = useState(false);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [deleting, setDeleting] = useState<FollowNote | FollowMeeting>();
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const notes = view === "notes";

  useEffect(() => {
    const controller = new AbortController();
    setPending(true);
    setError("");
    followRequest<{ entries: Array<FollowNote | FollowMeeting>; more: boolean }>(`?view=${view}&page=${page}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) { setEntries(data.entries); setMore(data.more); } })
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); })
      .finally(() => { if (!controller.signal.aborted) setPending(false); });
    return () => controller.abort();
  }, [view, page, revision, reload]);

  async function confirmDeletion() {
    if (!deleting || deleteBusy) return;
    setDeleteError("");
    setDeleteBusy(true);
    try {
      await saveFollow({ action: notes ? "delete-note" : "delete-meeting", id: deleting.id });
      if (entries.length === 1 && page > 0) setPage(page - 1);
      setDeleting(undefined);
      onChanged(notes ? "Not silindi." : "Toplantı iptal edildi.");
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "İşlem tamamlanamadı.");
    } finally {
      setDeleteBusy(false);
    }
  }

  function placeFor(entry: PlaceLabel) {
    return knownPlaces.get(entry.placeId) ?? entry;
  }

  return (
    <section className="follow-view" aria-labelledby="follow-view-title" aria-busy={pending}>
      <div className="follow-heading">
        <span className="follow-heading-icon">{notes ? <NotebookPen size={25} /> : <CalendarDays size={25} />}</span>
        <div><h1 id="follow-view-title">{notes ? "Notlarım" : "Toplantılar"}</h1>
          <p>{notes ? "İşletmelerle ilgili kaydettiğiniz notlar" : "Planladığınız toplantılar · Türkiye saati"}</p></div>
        <button className="outline-button" type="button" onClick={onSearch}><Plus size={16} /> İşletme ara</button>
      </div>
      {pending ? <div className="empty-state"><LoaderCircle className="spin" size={24} /><strong>Kayıtlar yükleniyor</strong></div>
        : error ? <div className="empty-state"><strong role="alert">{error}</strong><button type="button" className="outline-button" onClick={() => setReload(reload + 1)}>Tekrar dene</button></div>
          : !entries.length ? <div className="empty-state">
            {notes ? <NotebookPen size={26} /> : <CalendarDays size={26} />}
            <strong>{notes ? "Henüz not yok" : "Henüz toplantı yok"}</strong>
            <p>{notes ? "Arama sonuçlarında bir işletmenin yanındaki Not ekle kutusunu kullanın." : "Arama sonuçlarında bir işletmenin yanındaki Toplantı ayarla kutusunu kullanın."}</p>
          </div> : notes ? (
            <div className="notes-list">
              {(entries as FollowNote[]).map((entry) => (
                <article className="saved-note" key={entry.id}>
                  <div className="note-header">
                    <PlaceName place={placeFor(entry)} />
                    <time dateTime={entry.createdAt}>{noteTimestamp(entry.createdAt)}</time>
                  </div>
                  <p className="note-author">{entry.username ? `${entry.username} yazdı` : "Eski kayıt"}{[entry.district, entry.province].filter(Boolean).length ? ` · ${[entry.district, entry.province].filter(Boolean).join(", ")}` : ""}</p>
                  <p>{entry.body}</p>
                  {mine(entry) && <button type="button" className="subtle-button follow-delete" onClick={() => { setDeleteError(""); setDeleting(entry); }}><Trash2 size={15} /> Notu sil</button>}
                </article>
              ))}
            </div>
          ) : (
            <div className="meeting-table-wrap">
              <table className="meeting-table">
                <thead><tr><th scope="col">İşletme</th><th scope="col">Toplantı günü</th><th scope="col">Saat</th><th scope="col">İşlem</th></tr></thead>
                <tbody>{(entries as FollowMeeting[]).map((entry) => (
                  <tr key={entry.id}>
                    <td><PlaceName place={placeFor(entry)} /><small className="note-author">{entry.username ? `${entry.username} ayarladı` : "Eski kayıt"}</small></td>
                    <td><time dateTime={entry.date}>{meetingDate(entry.date)}</time></td>
                    <td className="meeting-hour"><time dateTime={entry.time}>{entry.time}</time></td>
                    <td>{mine(entry) && <div className="meeting-row-actions">
                      <button type="button" className="outline-button" onClick={() => onEdit({ kind: "meeting", meeting: entry, place: placeFor(entry) })}>Düzenle</button>
                      <button type="button" className="subtle-button follow-delete" onClick={() => { setDeleteError(""); setDeleting(entry); }}>İptal et</button>
                    </div>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
      {!pending && !error && entries.length > 0 && <div className="google-attribution follow-attribution">
        <img src="/google-maps-attribution.png" width="98" height="18" alt="Google Maps" />
      </div>}
      {!pending && !error && (page > 0 || more) && <div className="follow-pagination">
        <button type="button" className="outline-button" disabled={!page} onClick={() => setPage(page - 1)}>Önceki sayfa</button>
        <button type="button" className="outline-button" disabled={!more} onClick={() => setPage(page + 1)}>Sonraki sayfa</button>
      </div>}
      {deleting && (
        <Modal title={notes ? "Not silinsin mi?" : "Toplantı iptal edilsin mi?"} dismissible={!deleteBusy} onClose={() => setDeleting(undefined)}>
          <p>{placeFor(deleting).name ?? "İşletme kaydı"}</p>
          {deleteError && <p className="search-error" role="alert">{deleteError}</p>}
          <div className="follow-form-actions">
            <button className="outline-button" type="button" onClick={() => setDeleting(undefined)} disabled={deleteBusy}>Vazgeç</button>
            <button className="primary-button" type="button" onClick={() => void confirmDeletion()} disabled={deleteBusy}>{notes ? "Notu sil" : "Toplantıyı iptal et"}</button>
          </div>
        </Modal>
      )}
    </section>
  );
}
