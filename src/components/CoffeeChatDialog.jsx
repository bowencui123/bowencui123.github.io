import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleCheck, Coffee, LoaderCircle, RefreshCw, X } from "lucide-react";
import { useModalDialog } from "../hooks/useModalDialog";
import { hero } from "../siteConfig";
import { fetchAvailability, requestCoffeeChat } from "../utils/coffeeChat";
import { formatSlot, formatTime, groupSlotsByDay, visitorTimeZone, zoneName } from "../utils/coffeeChatSlots";

const ownerEmail = (hero.socialLinks.find((link) => link.icon === "email")?.url || "").replace(/^mailto:/, "");
const firstName = hero.name.split(" ")[0];

const ERRORS = {
  slot_unavailable: "That time was just taken. The calendar has been refreshed, so please pick another time.",
  rate_limited: "You have already sent a few requests. Please wait for my reply, or email me directly.",
  invalid: "Please check the form: a name, a valid email and a short topic are needed.",
  server: "Something went wrong on my side.",
  network: "The request could not be sent.",
  no_slot: "Please pick a time first.",
};

const EMPTY_FORM = { name: "", email: "", affiliation: "", format: "online", topic: "", website: "" };

export default function CoffeeChatDialog({ onClose, onBooked }) {
  const dialog = useRef(null);
  useModalDialog(dialog);
  const titleId = useId();
  const openedAt = useRef(0);
  const [availability, setAvailability] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [zone, setZone] = useState(visitorTimeZone);
  const [dayKey, setDayKey] = useState(null);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [status, setStatus] = useState({ state: "idle" });

  const load = useCallback((fresh) => {
    setLoadFailed(false);
    fetchAvailability({ fresh })
      .then((data) => setAvailability(data))
      .catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    openedAt.current = Date.now();
    load(false);
  }, [load]);

  const visitorZone = visitorTimeZone();
  const ownerZone = availability?.timeZone || "America/New_York";
  const days = availability ? groupSlotsByDay(availability, zone) : [];
  const activeDay = days.find((day) => day.key === dayKey) || days.find((day) => day.free) || days[0];
  const selectedSlot = days.flatMap((day) => day.slots).find((slot) => slot.start === selected && slot.free) || null;
  const sampleIso = days[0]?.slots[0]?.start || new Date().toISOString();

  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    if (!selectedSlot) {
      setStatus({ state: "error", code: "no_slot" });
      return;
    }
    setStatus({ state: "sending" });
    try {
      const result = await requestCoffeeChat({
        ...form,
        start: selectedSlot.start,
        timeZone: visitorZone,
        elapsedMs: Date.now() - openedAt.current,
      });
      if (result?.ok) {
        setStatus({ state: "sent", slot: selectedSlot, email: form.email.trim() });
        onBooked?.();
        return;
      }
      const code = ERRORS[result?.error] ? result.error : "server";
      if (code === "slot_unavailable") {
        setSelected(null);
        load(true);
      }
      setStatus({ state: "error", code });
    } catch {
      setStatus({ state: "error", code: "network" });
    }
  }

  const sending = status.state === "sending";

  return createPortal(
    <dialog ref={dialog} className="coffee-chat-dialog" aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <header className="coffee-head">
        <span className="coffee-head-icon" aria-hidden="true"><Coffee /></span>
        <div>
          <h2 id={titleId}>Coffee chat with {firstName}</h2>
          <p>30 minutes on research, GPU performance, or grad school. Pick a free time and tell me a little about yourself; I will confirm by email.</p>
        </div>
        <button type="button" className="coffee-close" aria-label="Close" onClick={onClose}><X /></button>
      </header>

      {status.state === "sent" ? (
        <div className="coffee-done" role="status">
          <CircleCheck aria-hidden="true" />
          <h3>Request sent</h3>
          <p>Thanks! I received your request for <strong>{formatSlot(status.slot, zone)}</strong> and will reply to <strong>{status.email}</strong> to confirm.</p>
          <button type="button" className="coffee-primary" onClick={onClose}>Done</button>
        </div>
      ) : (
        <div className="coffee-body">
          <section className="coffee-availability" aria-label="Availability">
            {visitorZone !== ownerZone && (
              <div className="coffee-zone" role="group" aria-label="Show times in">
                <button type="button" aria-pressed={zone === visitorZone} onClick={() => setZone(visitorZone)}>Your time · {zoneName(visitorZone, sampleIso)}</button>
                <button type="button" aria-pressed={zone === ownerZone} onClick={() => setZone(ownerZone)}>My time · {zoneName(ownerZone, sampleIso)}</button>
              </div>
            )}

            {!availability && !loadFailed && (
              <div className="coffee-message"><LoaderCircle className="coffee-spin" aria-hidden="true" />Checking my calendars…</div>
            )}
            {loadFailed && (
              <div className="coffee-message">
                <p>My calendar could not be loaded right now.</p>
                <button type="button" className="coffee-secondary" onClick={() => load(true)}><RefreshCw aria-hidden="true" />Try again</button>
                {ownerEmail && <p>Or email me at <a href={`mailto:${ownerEmail}`}>{ownerEmail}</a>.</p>}
              </div>
            )}

            {availability && (
              <>
                <div className="coffee-days">
                  {days.map((day) => (
                    <button type="button" key={day.key} className="coffee-day" aria-pressed={day.key === activeDay?.key}
                      aria-label={`${day.weekday}, ${day.month} ${day.day}: ${day.free ? `${day.free} open` : "fully booked"}`}
                      onClick={() => setDayKey(day.key)}>
                      <span className="coffee-day-name">{day.weekday}</span>
                      <span className="coffee-day-date">{day.month} {day.day}</span>
                      <span className="coffee-day-bar" aria-hidden="true">
                        {day.slots.map((slot) => <i key={slot.start} className={slot.free ? "is-free" : ""} />)}
                      </span>
                      <span className="coffee-day-count">{day.free ? `${day.free} open` : "Full"}</span>
                    </button>
                  ))}
                </div>

                {activeDay ? (
                  <div className="coffee-slots" role="group" aria-label={`Times on ${activeDay.weekday}, ${activeDay.month} ${activeDay.day}`}>
                    {activeDay.slots.map((slot) => (
                      <button type="button" key={slot.start} className="coffee-slot" disabled={!slot.free}
                        aria-pressed={slot.free ? slot.start === selected : undefined}
                        onClick={() => { setSelected(slot.start); if (status.code === "no_slot") setStatus({ state: "idle" }); }}>
                        {formatTime(slot.start, zone)}
                        {!slot.free && <span className="coffee-visually-hidden"> (busy)</span>}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="coffee-message">No times are open in the next two weeks.</p>
                )}

                <p className="coffee-legend">
                  <span><i className="is-free" />Free</span><span><i />Busy</span>
                  <span className="coffee-legend-note">Times in {zoneName(zone, sampleIso)} · busy times come from my Outlook and Google calendars</span>
                </p>
                {availability.partial && <p className="coffee-note">Part of my calendar could not be checked just now, so I will double-check the time when I reply.</p>}
              </>
            )}
          </section>

          <form className="coffee-form" onSubmit={submit}>
            <div className={`coffee-selected${selectedSlot ? " is-set" : ""}`} aria-live="polite">
              {selectedSlot ? formatSlot(selectedSlot, zone) : "No time selected yet"}
            </div>
            <label>Name<input required maxLength={80} autoComplete="name" value={form.name} onChange={update("name")} /></label>
            <label>Email<input required type="email" maxLength={120} autoComplete="email" value={form.email} onChange={update("email")} /></label>
            <label><span>Affiliation <span className="coffee-optional">(optional)</span></span><input maxLength={120} autoComplete="organization" value={form.affiliation} onChange={update("affiliation")} /></label>
            <fieldset>
              <legend>Format</legend>
              <label className="coffee-radio"><input type="radio" name="coffee-format" value="online" checked={form.format === "online"} onChange={update("format")} />Online</label>
              <label className="coffee-radio"><input type="radio" name="coffee-format" value="in-person" checked={form.format === "in-person"} onChange={update("format")} />In person at GMU</label>
            </fieldset>
            <label>What would you like to talk about?<textarea required minLength={5} maxLength={1000} rows={3} value={form.topic} onChange={update("topic")} /></label>
            <label className="coffee-trap" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={update("website")} /></label>
            {status.state === "error" && (
              <p className="coffee-error" role="alert">
                {ERRORS[status.code]}
                {(status.code === "server" || status.code === "network" || status.code === "rate_limited") && ownerEmail && <> You can also email <a href={`mailto:${ownerEmail}`}>{ownerEmail}</a>.</>}
              </p>
            )}
            <button type="submit" className="coffee-primary" disabled={sending || !availability}>
              {sending ? <><LoaderCircle className="coffee-spin" aria-hidden="true" />Sending…</> : "Send request"}
            </button>
            <p className="coffee-fineprint">Your details are only used to arrange this chat.</p>
          </form>
        </div>
      )}
    </dialog>,
    document.body,
  );
}
