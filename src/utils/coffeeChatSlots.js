// Pure helpers for the coffee chat availability returned by the Apps Script
// (apps-script/coffee-chat/Code.gs). Slots arrive as UTC ISO strings and are
// shown in whichever time zone the visitor picks.

const formatters = new Map();

function formatter(timeZone, options) {
  const key = `${timeZone}|${JSON.stringify(options)}`;
  if (!formatters.has(key)) formatters.set(key, new Intl.DateTimeFormat("en-US", { timeZone, ...options }));
  return formatters.get(key);
}

function parts(iso, timeZone, options) {
  return Object.fromEntries(formatter(timeZone, options).formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
}

export function visitorTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

// "2026-12-04" for the calendar date of `iso` in `timeZone`.
export function localDateKey(iso, timeZone) {
  const p = parts(iso, timeZone, { year: "numeric", month: "2-digit", day: "2-digit" });
  return `${p.year}-${p.month}-${p.day}`;
}

export function formatTime(iso, timeZone) {
  return formatter(timeZone, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function formatDay(iso, timeZone) {
  return formatter(timeZone, { weekday: "short", month: "short", day: "numeric" }).format(new Date(iso));
}

// "EST", "GMT+8", ... at the given moment.
export function zoneName(timeZone, iso) {
  return parts(iso, timeZone, { timeZoneName: "short" }).timeZoneName || timeZone;
}

export function formatSlot(slot, timeZone) {
  return `${formatDay(slot.start, timeZone)} · ${formatTime(slot.start, timeZone)} – ${formatTime(slot.end, timeZone)} ${zoneName(timeZone, slot.start)}`;
}

// Regroups every slot by its calendar date in `timeZone` (for a visitor far
// from the owner's zone one working day can span two local dates).
export function groupSlotsByDay(availability, timeZone) {
  const slots = (availability?.days || []).flatMap((day) => day.slots || []);
  slots.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const days = [];
  for (const slot of slots) {
    const key = localDateKey(slot.start, timeZone);
    let day = days.at(-1);
    if (!day || day.key !== key) {
      const p = parts(slot.start, timeZone, { weekday: "short", month: "short", day: "numeric" });
      day = { key, weekday: p.weekday, month: p.month, day: p.day, slots: [], free: 0 };
      days.push(day);
    }
    day.slots.push(slot);
    if (slot.free) day.free += 1;
  }
  return days;
}

export function firstFreeSlot(availability) {
  return groupSlotsByDay(availability, "UTC").flatMap((day) => day.slots).find((slot) => slot.free) || null;
}

export function isValidAvailability(data) {
  return Boolean(data && data.ok !== false && Array.isArray(data.days) && data.days.every((day) => Array.isArray(day.slots)));
}
