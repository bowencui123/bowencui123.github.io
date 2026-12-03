// Tests for the coffee chat Apps Script (apps-script/coffee-chat/Code.gs).
// The script is loaded into a VM context; Apps Script services are stubbed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const CODE = readFileSync(new URL("../apps-script/coffee-chat/Code.gs", import.meta.url), "utf8");
const NOW = Date.parse("2026-03-02T12:00:00Z"); // Monday 07:00 EST; DST starts Sunday 2026-03-08

function intlZone(timeZone) {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  return {
    offsetMinutes(ms) {
      const p = Object.fromEntries(format.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
      return Math.round((Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000);
    },
  };
}
const NY = intlZone("America/New_York");

function load(services = {}) {
  const context = vm.createContext({ console, ...services });
  vm.runInContext(CODE, context);
  return context;
}

// Exchange-style feed: Windows time zone ids, folded lines, recurrence with
// exceptions and overrides, free/transparent/cancelled entries, all-day OOF.
const FEED = [
  "BEGIN:VCALENDAR",
  "METHOD:PUBLISH",
  "PRODID:Microsoft Exchange Server 2010",
  "VERSION:2.0",
  "BEGIN:VTIMEZONE",
  "TZID:Eastern Standard Time",
  "BEGIN:STANDARD",
  "DTSTART:16010101T020000",
  "TZOFFSETFROM:-0400",
  "TZOFFSETTO:-0500",
  "RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=1SU;BYMONTH=11",
  "END:STANDARD",
  "BEGIN:DAYLIGHT",
  "DTSTART:16010101T020000",
  "TZOFFSETFROM:-0500",
  "TZOFFSETTO:-0400",
  "RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=2SU;BYMONTH=3",
  "END:DAYLIGHT",
  "END:VTIMEZONE",
  // A: weekly Mon/Wed 10:00-11:00 until Mar 11, one Wednesday removed, one Monday moved
  "BEGIN:VEVENT",
  "RRULE:FREQ=WEEKLY;UNTIL=20260311T150000Z;INTERVAL=1;BYDAY=MO,WE;WKST=SU",
  "EXDATE;TZID=Eastern Standard Time:20260304T100000",
  "UID:040000008200E00074C5B7101A82E0080000000",
  " 0A1B2C3D4E5F",
  "SUMMARY:Tentative",
  "DTSTART;TZID=Eastern Standard Time:20260202T100000",
  "DTEND;TZID=Eastern Standard Time:20260202T110000",
  "TRANSP:OPAQUE",
  "X-MICROSOFT-CDO-BUSYSTATUS:TENTATIVE",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:040000008200E00074C5B7101A82E0080000000",
  " 0A1B2C3D4E5F",
  "RECURRENCE-ID;TZID=Eastern Standard Time:20260309T100000",
  "SUMMARY:Busy",
  "DTSTART;TZID=Eastern Standard Time:20260309T130000",
  "DTEND;TZID=Eastern Standard Time:20260309T140000",
  "X-MICROSOFT-CDO-BUSYSTATUS:BUSY",
  "END:VEVENT",
  // B: every other Thursday 15:00-15:30, three times
  "BEGIN:VEVENT",
  "RRULE:FREQ=WEEKLY;COUNT=3;INTERVAL=2;BYDAY=TH;WKST=MO",
  "UID:b",
  "DTSTART;TZID=\"Eastern Standard Time\":20260226T150000",
  "DTEND;TZID=\"Eastern Standard Time\":20260226T153000",
  "X-MICROSOFT-CDO-BUSYSTATUS:BUSY",
  "END:VEVENT",
  // C-E: not busy
  "BEGIN:VEVENT",
  "UID:c",
  "DTSTART;TZID=Eastern Standard Time:20260303T110000",
  "DTEND;TZID=Eastern Standard Time:20260303T120000",
  "TRANSP:TRANSPARENT",
  "X-MICROSOFT-CDO-BUSYSTATUS:FREE",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:d",
  "DTSTART;TZID=Eastern Standard Time:20260304T110000",
  "DTEND;TZID=Eastern Standard Time:20260304T120000",
  "TRANSP:TRANSPARENT",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:e",
  "STATUS:CANCELLED",
  "DTSTART;TZID=Eastern Standard Time:20260305T110000",
  "DTEND;TZID=Eastern Standard Time:20260305T120000",
  "END:VEVENT",
  // F: all-day out of office
  "BEGIN:VEVENT",
  "UID:f",
  "DTSTART;VALUE=DATE:20260313",
  "DTEND;VALUE=DATE:20260314",
  "X-MICROSOFT-CDO-BUSYSTATUS:OOF",
  "END:VEVENT",
  // G: UTC times
  "BEGIN:VEVENT",
  "UID:g",
  "DTSTART:20260305T200000Z",
  "DTEND:20260305T203000Z",
  "END:VEVENT",
  // H: monthly, second Tuesday
  "BEGIN:VEVENT",
  "RRULE:FREQ=MONTHLY;BYDAY=2TU",
  "UID:h",
  "DTSTART;TZID=Eastern Standard Time:20260113T120000",
  "DTEND;TZID=Eastern Standard Time:20260113T130000",
  "END:VEVENT",
  // I: a time zone the feed does not define falls back to the owner's zone
  "BEGIN:VEVENT",
  "UID:i",
  "DTSTART;TZID=Customized Time Zone:20260316T160000",
  "DTEND;TZID=Customized Time Zone:20260316T163000",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

const iso = (ms) => new Date(ms).toISOString().replace(".000", "");

test("Outlook feed: recurrence, exceptions, time zones and busy status", () => {
  const gs = load();
  const busy = Array.from(gs.icsBusyIntervals(FEED, NOW - 86400000, NOW + 16 * 86400000, NY), (b) => `${iso(b.start)} ${iso(b.end)}`);
  assert.deepEqual(busy, [
    "2026-03-02T15:00:00Z 2026-03-02T16:00:00Z", // A Monday, EST
    "2026-03-05T20:00:00Z 2026-03-05T20:30:00Z", // G
    "2026-03-09T17:00:00Z 2026-03-09T18:00:00Z", // A Monday moved to 13:00 EDT
    "2026-03-10T16:00:00Z 2026-03-10T17:00:00Z", // H second Tuesday, EDT
    "2026-03-11T14:00:00Z 2026-03-11T15:00:00Z", // A last Wednesday (UNTIL), EDT
    "2026-03-12T19:00:00Z 2026-03-12T19:30:00Z", // B second occurrence
    "2026-03-13T04:00:00Z 2026-03-14T04:00:00Z", // F all day
    "2026-03-16T20:00:00Z 2026-03-16T20:30:00Z", // I owner zone
  ]);
});

test("VTIMEZONE rules agree with the IANA zone through a year of transitions", () => {
  const gs = load();
  const vtz = gs.walk(gs.parseIcs(FEED), "VTIMEZONE")[0];
  const zone = gs.zoneFromVTimezone(vtz);
  for (let ms = Date.parse("2026-01-01T00:30:00Z"); ms < Date.parse("2027-01-01T00:00:00Z"); ms += 3600000) {
    assert.equal(zone.offsetMinutes(ms), NY.offsetMinutes(ms), new Date(ms).toISOString());
  }
});

test("Recurrence expansion: monthly BYSETPOS and yearly rules", () => {
  const gs = load();
  const days = (rule, start, end) => Array.from(gs.expandRrule(Date.parse(start), gs.parseRrule(rule), Date.parse(end), () => true), (ms) => iso(ms).slice(0, 10));
  // last weekday of the month
  assert.deepEqual(days("FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1", "2026-01-30T09:00:00Z", "2026-05-01T00:00:00Z"), ["2026-01-30", "2026-02-27", "2026-03-31", "2026-04-30"]);
  // 31st only in months that have it
  assert.deepEqual(days("FREQ=MONTHLY;BYMONTHDAY=31", "2026-01-31T09:00:00Z", "2026-06-01T00:00:00Z"), ["2026-01-31", "2026-03-31", "2026-05-31"]);
  assert.deepEqual(days("FREQ=YEARLY;BYMONTH=11;BYDAY=4TH", "2025-11-27T09:00:00Z", "2028-01-01T00:00:00Z"), ["2025-11-27", "2026-11-26", "2027-11-25"]);
  assert.deepEqual(days("FREQ=DAILY;INTERVAL=3;COUNT=4", "2026-03-06T09:00:00Z", "2027-01-01T00:00:00Z"), ["2026-03-06", "2026-03-09", "2026-03-12", "2026-03-15"]);
});

test("Slots: working hours in the owner's zone, notice period, conflicts", () => {
  const gs = load();
  const busy = gs.icsBusyIntervals(FEED, NOW - 86400000, NOW + 16 * 86400000, NY);
  const availability = gs.buildAvailability(NOW, busy, gs.CONFIG, NY);
  const grid = Object.fromEntries(availability.days.map((d) => [d.date, d.slots.map((s) => (s.free ? "." : "#")).join("")]));
  assert.deepEqual(grid, {
    // today is inside the 24-hour notice period and is left out
    "2026-03-03": "..............",
    "2026-03-04": "..............",
    "2026-03-05": "..........#...", // 15:00 EST
    "2026-03-06": "..............",
    "2026-03-09": "......##......", // 13:00-14:00 EDT
    "2026-03-10": "....##........",
    "2026-03-11": "##............",
    "2026-03-12": "..........#...",
    "2026-03-13": "##############",
    "2026-03-16": "............#.", // 16:00
  });
  const tuesday = availability.days[0];
  assert.equal(tuesday.weekday, "TU");
  assert.equal(tuesday.slots[0].start, "2026-03-03T15:00:00.000Z"); // 10:00 EST
  assert.equal(availability.days[4].slots[0].start, "2026-03-09T14:00:00.000Z"); // 10:00 EDT
  assert.equal(tuesday.slots.at(-1).end, "2026-03-03T22:00:00.000Z"); // 17:00 EST

  // a slot that starts before the notice cutoff is not free
  const later = gs.buildAvailability(Date.parse("2026-03-03T16:10:00Z"), [], gs.CONFIG, NY);
  assert.equal(later.days[0].date, "2026-03-04");
  assert.equal(later.days[0].slots.map((s) => (s.free ? "." : "#")).join(""), "###...........");
});

test("Request validation", () => {
  const gs = load();
  const good = { name: "Ada", email: "Ada@Example.org", affiliation: "GMU", format: "online", topic: "GPU kernels", start: "2026-03-03T15:00:00.000Z", website: "", elapsedMs: 9000 };
  const request = gs.validateRequest_(good);
  assert.equal(request.email, "ada@example.org");
  assert.equal(request.format, "online");
  for (const bad of [
    { website: "spam" },
    { elapsedMs: 500 },
    { name: "" },
    { email: "not-an-email" },
    { email: "a@b.c" },
    { topic: "hi" },
    { topic: "x".repeat(1001) },
    { start: "tomorrow" },
  ]) {
    assert.equal(gs.validateRequest_({ ...good, ...bad }).error, "invalid", JSON.stringify(bad));
  }
});

// ---------------------------------------------------------------------------
// End to end through doGet/doPost with stubbed Apps Script services.

function appsScript({ feedStatus = 200 } = {}) {
  const store = {};
  const cache = {
    get: (k) => (k in store ? store[k] : null),
    put: (k, v) => { store[k] = v; },
    remove: (k) => { delete store[k]; },
  };
  const props = { OUTLOOK_ICS_URL: "https://outlook.example/calendar.ics" };
  const events = [];
  const mail = [];
  const fetches = [];
  const calendar = {
    getEvents: (start, end) => events
      .filter((e) => e.end > start.getTime() && e.start < end.getTime())
      .map((e) => ({
        getEventType: () => "DEFAULT",
        isAllDayEvent: () => false,
        getMyStatus: () => "OWNER",
        getStartTime: () => new Date(e.start),
        getEndTime: () => new Date(e.end),
      })),
    createEvent: (title, start, end, options) => { events.push({ title, start: start.getTime(), end: end.getTime(), options }); },
  };
  const services = {
    CacheService: { getScriptCache: () => cache },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = v; },
        deleteProperty: (k) => { delete props[k]; },
        getKeys: () => Object.keys(props),
      }),
    },
    UrlFetchApp: {
      fetch: (url) => {
        fetches.push(url);
        return { getResponseCode: () => feedStatus, getContentText: () => FEED };
      },
    },
    CalendarApp: { getDefaultCalendar: () => calendar, getCalendarById: () => calendar },
    MailApp: { sendEmail: (message) => mail.push(message), getRemainingDailyQuota: () => 100 },
    Utilities: {
      formatDate: (date, timeZone, pattern) => {
        if (pattern === "Z") {
          const offset = intlZone(timeZone).offsetMinutes(date.getTime());
          const abs = Math.abs(offset);
          return `${offset < 0 ? "-" : "+"}${String(Math.floor(abs / 60)).padStart(2, "0")}${String(abs % 60).padStart(2, "0")}`;
        }
        if (pattern === "yyyy-MM-dd") return new Date(date.getTime() + intlZone(timeZone).offsetMinutes(date.getTime()) * 60000).toISOString().slice(0, 10);
        return date.toISOString();
      },
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({ setMimeType: () => JSON.parse(text) }),
    },
  };
  const gs = load(services);
  vm.runInContext(`Date.now = function () { return ${NOW}; };`, gs);
  const post = (body) => gs.doPost({ postData: { contents: JSON.stringify(body) } });
  return { gs, post, events, mail, fetches, store };
}

const REQUEST = { name: "Ada Lovelace", email: "ada@example.org", affiliation: "GMU", format: "in-person", topic: "Talking about GPU kernels", start: "2026-03-04T15:00:00.000Z", website: "", elapsedMs: 8000 };

test("doGet merges calendars, caches, and only exposes times", () => {
  const { gs, fetches } = appsScript();
  const first = gs.doGet();
  assert.equal(first.ok, true);
  assert.equal(first.partial, false);
  assert.equal(first.timeZone, "America/New_York");
  assert.equal(first.days.length, 10);
  assert.deepEqual(Object.keys(first.days[0].slots[0]).sort(), ["end", "free", "start"]);
  assert.doesNotMatch(JSON.stringify(first), /Tentative|Busy|SUMMARY|UID/);
  gs.doGet();
  assert.equal(fetches.length, 1, "second request is served from the cache");
});

test("doGet still answers when the Outlook feed fails", () => {
  const { gs } = appsScript({ feedStatus: 500 });
  const result = gs.doGet();
  assert.equal(result.ok, true);
  assert.equal(result.partial, true);
});

test("doPost books a free slot once, invites the owner, emails a summary", () => {
  const { gs, post, events, mail, store } = appsScript();
  gs.doGet();
  assert.ok(store.availability);

  const booked = post(REQUEST);
  assert.deepEqual(booked, { ok: true, start: "2026-03-04T15:00:00.000Z", end: "2026-03-04T15:30:00.000Z" });
  assert.equal(events.length, 1);
  assert.match(events[0].title, /Coffee chat · Ada Lovelace/);
  assert.equal(events[0].options.guests, "bcui2@gmu.edu");
  assert.equal(events[0].options.sendInvites, true);
  assert.match(events[0].options.description, /Talking about GPU kernels/);
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, "bcui2@gmu.edu");
  assert.equal(mail[0].replyTo, "ada@example.org");
  assert.equal(store.availability, undefined, "cached availability is cleared");

  const after = gs.doGet();
  const slot = after.days.flatMap((d) => d.slots).find((s) => s.start === REQUEST.start);
  assert.equal(slot.free, false, "the booked slot now shows as busy");

  assert.deepEqual(post({ ...REQUEST, email: "someone@example.org" }), { ok: false, error: "slot_unavailable" });
  assert.deepEqual(post({ ...REQUEST, start: "2026-03-05T20:00:00.000Z" }), { ok: false, error: "slot_unavailable" }, "busy in Outlook");
  assert.deepEqual(post({ ...REQUEST, start: "2026-03-04T15:10:00.000Z" }), { ok: false, error: "slot_unavailable" }, "not on the grid");
  assert.equal(events.length, 1);
});

test("doPost rejects bots and rate-limits requesters", () => {
  const { post, events, mail } = appsScript();
  assert.deepEqual(post({ ...REQUEST, website: "http://spam" }), { ok: false, error: "invalid" });
  assert.deepEqual(post({ ...REQUEST, elapsedMs: 100 }), { ok: false, error: "invalid" });
  assert.equal(post({ ...REQUEST, start: "2026-03-05T15:00:00.000Z" }).ok, true);
  assert.equal(post({ ...REQUEST, start: "2026-03-05T15:30:00.000Z" }).ok, true);
  assert.deepEqual(post({ ...REQUEST, start: "2026-03-05T16:00:00.000Z" }), { ok: false, error: "rate_limited" });
  assert.equal(events.length, 2);
  assert.equal(mail.length, 2);
});

test("checkSetup reports counts only", () => {
  const { gs } = appsScript();
  const lines = [];
  gs.console = { log: (line) => lines.push(line), warn: (line) => lines.push(line), error: (line) => lines.push(line) };
  gs.checkSetup();
  const log = lines.join("\n");
  assert.match(log, /Google Calendar: 0 busy events/);
  assert.match(log, /Outlook feed: HTTP 200/);
  assert.match(log, /Outlook: \d+ busy times/);
  assert.match(log, /Bookable: \d+ of 140 slots over 10 days\./);
  assert.doesNotMatch(log, /Tentative|Busy:|SUMMARY/);
});

// ---------------------------------------------------------------------------
// Browser side (src/utils/coffeeChatSlots.js) and the site setting.

test("Slots are regrouped by the visitor's own calendar date", async () => {
  const { groupSlotsByDay, firstFreeSlot, formatSlot, isValidAvailability } = await import("../src/utils/coffeeChatSlots.js");
  const { gs } = appsScript();
  const availability = JSON.parse(JSON.stringify(gs.doGet()));
  assert.equal(isValidAvailability(availability), true);
  assert.equal(isValidAvailability({ ok: false, error: "server" }), false);

  const eastern = groupSlotsByDay(availability, "America/New_York");
  assert.equal(eastern.length, 10);
  assert.equal(eastern[0].key, "2026-03-03");
  assert.equal(eastern[0].slots.length, 14);

  // Tuesday 10:00-17:00 EST is Tuesday 23:00 to Wednesday 06:00 in Shanghai
  const shanghai = groupSlotsByDay(availability, "Asia/Shanghai");
  assert.equal(shanghai[0].key, "2026-03-03");
  assert.equal(shanghai[0].slots.length, 2);
  assert.equal(shanghai[1].key, "2026-03-04");
  assert.equal(shanghai.reduce((n, day) => n + day.slots.length, 0), 140);
  assert.equal(shanghai.reduce((n, day) => n + day.free, 0), eastern.reduce((n, day) => n + day.free, 0));

  const first = firstFreeSlot(availability);
  assert.equal(first.start, "2026-03-03T15:00:00.000Z");
  assert.equal(formatSlot(first, "America/New_York"), "Tue, Mar 3 · 10:00 AM – 10:30 AM EST");
  assert.equal(formatSlot(first, "Asia/Shanghai"), "Tue, Mar 3 · 11:00 PM – 11:30 PM GMT+8");
});

test("Site setting accepts only an Apps Script web app URL", async () => {
  const { loadConfigs, validateConfigs } = await import("./config-validation.js");
  const check = (url) => {
    const config = loadConfigs();
    config["site.json"].coffeeChatEndpoint = url;
    return validateConfigs(config);
  };
  assert.deepEqual(check(""), []);
  assert.deepEqual(check("https://script.google.com/macros/s/AKfycbx-Ab_12/exec"), []);
  assert.deepEqual(check("https://script.google.com/a/macros/gmu.edu/s/AKfycbx-Ab_12/exec"), []);
  assert.notDeepEqual(check("https://example.com/macros/s/AKfycbx/exec"), []);
  assert.notDeepEqual(check("https://script.google.com/macros/s/AKfycbx/dev"), []);
});
