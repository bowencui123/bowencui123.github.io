/**
 * Coffee chat availability and requests for bowencui123.github.io.
 *
 * Runs as a Google Apps Script web app under the site owner's Google account
 * (deploy: "Execute as: Me", "Who has access: Anyone"). See README.md.
 *
 *   GET  -> JSON: the next CONFIG.daysAhead days of bookable slots, each marked
 *           free or not, merged from Google Calendar and the published Outlook
 *           calendar (busy-only ICS link in the OUTLOOK_ICS_URL script property).
 *   POST -> a coffee chat request. The slot is re-checked against fresh calendar
 *           data, the event is created in Google Calendar with CONFIG.ownerEmail
 *           invited (Outlook adds the invitation to that calendar), and a summary
 *           email with Reply-To set to the requester goes to CONFIG.ownerEmail.
 *
 * Only slot start/end times leave this script; event titles and details never do.
 * The pure functions below (ICS parsing, recurrence, time zones, slots) have no
 * Apps Script dependencies and are unit-tested in scripts/coffee-chat.test.js.
 */

var CONFIG = {
  timeZone: 'America/New_York',     // the owner's time zone: working hours are in this zone
  slotMinutes: 30,
  daysAhead: 14,
  minNoticeHours: 24,
  workDays: [1, 2, 3, 4, 5],        // 0 = Sunday ... 6 = Saturday
  dayStart: '10:00',
  dayEnd: '17:00',
  ownerEmail: 'bcui2@gmu.edu',      // gets the invitation (Outlook) and the summary email
  googleCalendarIds: ['primary'],   // checked for conflicts; new events go to the first one
  cacheSeconds: 300,                // availability is cached for 5 minutes
  maxRequestsPerEmail: 2,           // per 6 hours
  maxRequestsPerDay: 10,
  minFillMs: 3000                   // forms submitted faster than this are treated as bots
};

var DAY_MS = 24 * 60 * 60 * 1000;
var WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/* =========================================================================
   Web app entry points
   ========================================================================= */

function doGet() {
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache.get('availability');
    if (cached) return json_(JSON.parse(cached));
    var data = getAvailability_(Date.now());
    cache.put('availability', JSON.stringify(data), CONFIG.cacheSeconds);
    return json_(data);
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var request = validateRequest_(body);
    if (request.error) return json_({ ok: false, error: request.error });

    lock.waitLock(20000);
    var limited = checkRateLimit_(request.email);
    if (limited) return json_({ ok: false, error: 'rate_limited' });

    var availability = getAvailability_(Date.now());
    var slot = findFreeSlot(availability, request.start);
    if (!slot) return json_({ ok: false, error: 'slot_unavailable' });

    createCoffeeChat_(request, slot);
    recordRequest_(request.email);
    CacheService.getScriptCache().remove('availability');
    return json_({ ok: true, start: slot.start, end: slot.end });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server' });
  } finally {
    try { lock.releaseLock(); } catch (ignored) { /* not held */ }
  }
}

// Run once from the editor (choose checkSetup, then Run) to grant the permissions
// and check that both calendars can be read. Logs counts only.
function checkSetup() {
  var now = Date.now();
  var google = googleBusy_(now, now + (CONFIG.daysAhead + 1) * DAY_MS);
  console.log('Google Calendar: ' + google.length + ' busy events in the next ' + CONFIG.daysAhead + ' days.');
  var url = PropertiesService.getScriptProperties().getProperty('OUTLOOK_ICS_URL');
  if (!url) {
    console.warn('OUTLOOK_ICS_URL is not set (Project Settings > Script properties). Only Google Calendar is used.');
  } else {
    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
    console.log('Outlook feed: HTTP ' + response.getResponseCode() + '.');
    if (response.getResponseCode() === 200) {
      var outlook = icsBusyIntervals(response.getContentText(), now, now + (CONFIG.daysAhead + 1) * DAY_MS, appsScriptZone_(CONFIG.timeZone));
      console.log('Outlook: ' + outlook.length + ' busy times in the next ' + CONFIG.daysAhead + ' days.');
    }
  }
  var availability = getAvailability_(now);
  var free = 0, total = 0;
  availability.days.forEach(function (day) { day.slots.forEach(function (slot) { total++; if (slot.free) free++; }); });
  console.log('Bookable: ' + free + ' of ' + total + ' slots over ' + availability.days.length + ' days' + (availability.partial ? ' (Outlook could not be read).' : '.'));
  console.log('Emails this script can still send today: ' + MailApp.getRemainingDailyQuota() + '.');
  CacheService.getScriptCache().remove('availability');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* =========================================================================
   Availability (Apps Script side)
   ========================================================================= */

function getAvailability_(nowMs) {
  var zone = appsScriptZone_(CONFIG.timeZone);
  var rangeStart = nowMs - DAY_MS;
  var rangeEnd = nowMs + (CONFIG.daysAhead + 2) * DAY_MS;
  var partial = false;
  var busy = googleBusy_(rangeStart, rangeEnd);
  var icsUrl = PropertiesService.getScriptProperties().getProperty('OUTLOOK_ICS_URL');
  if (icsUrl) {
    try {
      var response = UrlFetchApp.fetch(icsUrl, { muteHttpExceptions: true, followRedirects: true });
      if (response.getResponseCode() === 200) {
        busy = busy.concat(icsBusyIntervals(response.getContentText(), rangeStart, rangeEnd, zone));
      } else {
        partial = true;
      }
    } catch (err) {
      console.error(err);
      partial = true;
    }
  }
  var result = buildAvailability(nowMs, busy, CONFIG, zone);
  result.partial = partial;
  return result;
}

function googleBusy_(startMs, endMs) {
  var busy = [];
  CONFIG.googleCalendarIds.forEach(function (id) {
    var calendar = id === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(id);
    if (!calendar) return;
    calendar.getEvents(new Date(startMs), new Date(endMs)).forEach(function (event) {
      var type = typeof event.getEventType === 'function' ? String(event.getEventType()) : 'DEFAULT';
      if (type === 'WORKING_LOCATION' || type === 'BIRTHDAY') return;
      if (event.isAllDayEvent() && type !== 'OUT_OF_OFFICE') return;          // all-day notes do not block
      if (typeof event.getTransparency === 'function' && String(event.getTransparency()) === 'TRANSPARENT') return;
      if (typeof event.getMyStatus === 'function' && String(event.getMyStatus()) === 'NO') return; // declined
      busy.push({ start: event.getStartTime().getTime(), end: event.getEndTime().getTime() });
    });
  });
  return busy;
}

// Time-zone helper backed by Apps Script's own time-zone database.
function appsScriptZone_(timeZone) {
  return {
    offsetMinutes: function (utcMs) {
      var z = Utilities.formatDate(new Date(utcMs), timeZone, 'Z'); // e.g. "-0500"
      var sign = z.charAt(0) === '-' ? -1 : 1;
      return sign * (Number(z.substr(1, 2)) * 60 + Number(z.substr(3, 2)));
    }
  };
}

/* =========================================================================
   Requests (Apps Script side)
   ========================================================================= */

function checkRateLimit_(email) {
  var cache = CacheService.getScriptCache();
  var perEmail = Number(cache.get('rl:' + email) || 0);
  var props = PropertiesService.getScriptProperties();
  var today = Utilities.formatDate(new Date(), CONFIG.timeZone, 'yyyy-MM-dd');
  var perDay = Number(props.getProperty('requests:' + today) || 0);
  return perEmail >= CONFIG.maxRequestsPerEmail || perDay >= CONFIG.maxRequestsPerDay;
}

function recordRequest_(email) {
  var cache = CacheService.getScriptCache();
  cache.put('rl:' + email, String(Number(cache.get('rl:' + email) || 0) + 1), 6 * 60 * 60);
  var props = PropertiesService.getScriptProperties();
  var today = Utilities.formatDate(new Date(), CONFIG.timeZone, 'yyyy-MM-dd');
  props.setProperty('requests:' + today, String(Number(props.getProperty('requests:' + today) || 0) + 1));
  // forget counters from earlier days
  props.getKeys().forEach(function (key) {
    if (key.indexOf('requests:') === 0 && key !== 'requests:' + today) props.deleteProperty(key);
  });
}

function createCoffeeChat_(request, slot) {
  var id = CONFIG.googleCalendarIds[0];
  var calendar = id === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(id);
  var when = Utilities.formatDate(new Date(slot.start), CONFIG.timeZone, "EEE, MMM d, yyyy 'at' h:mm a") + ' (' + CONFIG.timeZone + ')';
  var format = request.format === 'in-person' ? 'In person at George Mason University (place to be confirmed)' : 'Online (video link to be sent)';
  var details = [
    'Coffee chat requested through bowencui123.github.io',
    '',
    'Name: ' + request.name,
    'Email: ' + request.email,
    'Affiliation: ' + (request.affiliation || '-'),
    'Format: ' + format,
    'When: ' + when,
    'Their time zone: ' + (request.timeZone || 'not given'),
    '',
    'Topic:',
    request.topic,
    '',
    'This time is now blocked on the website. To decline, delete this event and reply to ' + request.email + '.'
  ].join('\n');

  calendar.createEvent('☕ Coffee chat · ' + request.name, new Date(slot.start), new Date(slot.end), {
    description: details,
    location: format,
    guests: CONFIG.ownerEmail,
    sendInvites: true
  });
  MailApp.sendEmail({
    to: CONFIG.ownerEmail,
    replyTo: request.email,
    subject: '☕ Coffee chat request: ' + request.name + ' — ' + when,
    body: details + '\n\nReply to this email to answer ' + request.name + ' directly.'
  });
}

/* =========================================================================
   Pure logic (no Apps Script APIs below this line)
   ========================================================================= */

// Validates and normalises a request body. Returns the request or {error}.
function validateRequest_(body) {
  var str = function (v) { return typeof v === 'string' ? v.trim() : ''; };
  if (str(body.website)) return { error: 'invalid' };                            // honeypot
  if (!(Number(body.elapsedMs) >= CONFIG.minFillMs)) return { error: 'invalid' };
  var request = {
    name: str(body.name), email: str(body.email).toLowerCase(), affiliation: str(body.affiliation),
    format: str(body.format) === 'in-person' ? 'in-person' : 'online', topic: str(body.topic), start: str(body.start),
    timeZone: /^[A-Za-z0-9_+\-\/]{1,64}$/.test(str(body.timeZone)) ? str(body.timeZone) : ''
  };
  if (!request.name || request.name.length > 80) return { error: 'invalid' };
  if (!/^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z]{2,}$/i.test(request.email) || request.email.length > 120) return { error: 'invalid' };
  if (request.affiliation.length > 120) return { error: 'invalid' };
  if (request.topic.length < 5 || request.topic.length > 1000) return { error: 'invalid' };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(request.start)) return { error: 'invalid' };
  return request;
}

function findFreeSlot(availability, startIso) {
  for (var i = 0; i < availability.days.length; i++) {
    var slots = availability.days[i].slots;
    for (var j = 0; j < slots.length; j++) {
      if (slots[j].start === startIso && slots[j].free) return slots[j];
    }
  }
  return null;
}

// Builds the slot grid. zone.offsetMinutes(utcMs) gives the owner's UTC offset.
function buildAvailability(nowMs, busy, config, zone) {
  var hm = function (s) { var p = s.split(':'); return Number(p[0]) * 60 + Number(p[1]); };
  var startMin = hm(config.dayStart), endMin = hm(config.dayEnd);
  var cutoff = nowMs + config.minNoticeHours * 3600 * 1000;
  var sorted = busy.filter(function (b) { return b.end > b.start; }).sort(function (a, b) { return a.start - b.start; });
  var todayLocal = new Date(nowMs + zone.offsetMinutes(nowMs) * 60000);
  var days = [];
  for (var d = 0; d <= config.daysAhead; d++) {
    var local = Date.UTC(todayLocal.getUTCFullYear(), todayLocal.getUTCMonth(), todayLocal.getUTCDate() + d);
    var weekday = new Date(local).getUTCDay();
    if (config.workDays.indexOf(weekday) === -1) continue;
    var slots = [];
    for (var m = startMin; m + config.slotMinutes <= endMin; m += config.slotMinutes) {
      var start = localToUtc(local + m * 60000, zone);
      var end = start + config.slotMinutes * 60000;
      var free = start >= cutoff && !overlaps(sorted, start, end);
      slots.push({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), free: free });
    }
    // days that are entirely inside the notice period are left out
    if (!slots.length || Date.parse(slots[slots.length - 1].start) < cutoff) continue;
    days.push({ date: new Date(local).toISOString().slice(0, 10), weekday: WEEKDAYS[weekday], slots: slots });
  }
  return { ok: true, timeZone: config.timeZone, slotMinutes: config.slotMinutes, generatedAt: new Date(nowMs).toISOString(), days: days };
}

function overlaps(sortedBusy, start, end) {
  for (var i = 0; i < sortedBusy.length; i++) {
    if (sortedBusy[i].start >= end) return false;
    if (sortedBusy[i].end > start) return true;
  }
  return false;
}

// "Local" times are wall-clock times stored as if they were UTC ms.
function localToUtc(localMs, zone) {
  var guess = localMs - zone.offsetMinutes(localMs) * 60000;
  var offset = zone.offsetMinutes(guess);
  return localMs - offset * 60000;
}

/* ----------------------------- ICS parsing ------------------------------ */

function parseIcs(text) {
  var lines = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  var root = { name: 'ROOT', props: [], children: [] };
  var stack = [root];
  lines.forEach(function (line) {
    if (!line) return;
    var prop = parseProperty(line);
    if (!prop) return;
    var top = stack[stack.length - 1];
    if (prop.name === 'BEGIN') {
      var node = { name: prop.value.toUpperCase(), props: [], children: [] };
      top.children.push(node);
      stack.push(node);
    } else if (prop.name === 'END') {
      if (stack.length > 1) stack.pop();
    } else {
      top.props.push(prop);
    }
  });
  return root;
}

function parseProperty(line) {
  var inQuotes = false, colon = -1;
  for (var i = 0; i < line.length; i++) {
    var c = line.charAt(i);
    if (c === '"') inQuotes = !inQuotes;
    else if (c === ':' && !inQuotes) { colon = i; break; }
  }
  if (colon === -1) return null;
  var head = line.slice(0, colon).split(';');
  var params = {};
  head.slice(1).forEach(function (p) {
    var eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  });
  return { name: head[0].toUpperCase(), params: params, value: line.slice(colon + 1) };
}

function getProp(node, name) {
  for (var i = 0; i < node.props.length; i++) if (node.props[i].name === name) return node.props[i];
  return null;
}

function getProps(node, name) {
  return node.props.filter(function (p) { return p.name === name; });
}

function walk(node, name, out) {
  out = out || [];
  node.children.forEach(function (child) {
    if (child.name === name) out.push(child);
    walk(child, name, out);
  });
  return out;
}

/* --------------------------- time zones (ICS) --------------------------- */

function parseOffset(value) {
  var m = /^([+-])(\d{2})(\d{2})/.exec(value || '');
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
}

// VTIMEZONE -> zone object with offsetMinutes(utcMs) and offsetForLocal(localMs).
function zoneFromVTimezone(vtz) {
  var observances = vtz.children.filter(function (c) { return c.name === 'STANDARD' || c.name === 'DAYLIGHT'; }).map(function (obs) {
    var start = parseIcsDate((getProp(obs, 'DTSTART') || {}).value || '16010101T000000');
    var rrule = getProp(obs, 'RRULE');
    return {
      offsetFrom: parseOffset((getProp(obs, 'TZOFFSETFROM') || {}).value),
      offsetTo: parseOffset((getProp(obs, 'TZOFFSETTO') || {}).value),
      start: start.ms,
      rule: rrule ? parseRrule(rrule.value) : null
    };
  });
  // Latest transition (in local wall time of the old offset) at or before localMs.
  function activeForLocal(localMs) {
    var year = new Date(localMs).getUTCFullYear();
    var best = null, bestMs = -Infinity;
    observances.forEach(function (o) {
      [year - 1, year].forEach(function (y) {
        var t = transitionInYear(o, y);
        if (t !== null && t <= localMs && t > bestMs) { best = o; bestMs = t; }
      });
    });
    return best || observances[0];
  }
  return {
    offsetForLocal: function (localMs) { return observances.length ? activeForLocal(localMs).offsetTo : 0; },
    offsetMinutes: function (utcMs) {
      if (!observances.length) return 0;
      var guess = activeForLocal(utcMs + observances[0].offsetTo * 60000).offsetTo;
      return activeForLocal(utcMs + guess * 60000).offsetTo;
    }
  };
}

function transitionInYear(o, year) {
  var start = new Date(o.start);
  if (!o.rule) return year === start.getUTCFullYear() ? o.start : null;
  if (year < start.getUTCFullYear()) return null;
  var month = o.rule.BYMONTH ? Number(o.rule.BYMONTH.split(',')[0]) : start.getUTCMonth() + 1;
  var day;
  if (o.rule.BYDAY) {
    var spec = parseByDay(o.rule.BYDAY.split(',')[0]);
    day = nthWeekdayOfMonth(year, month, spec.n || 1, spec.weekday);
  } else {
    day = start.getUTCDate();
  }
  if (day === null) return null;
  return Date.UTC(year, month - 1, day, start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds());
}

/* ------------------------------ dates ------------------------------ */

// Parses an ICS date/date-time. Returns {ms (wall clock as UTC ms), utc, allDay}.
function parseIcsDate(value) {
  var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value).trim());
  if (!m) return null;
  return {
    ms: Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0)),
    utc: m[7] === 'Z',
    allDay: m[4] === undefined
  };
}

// Converts a parsed ICS date to real UTC ms using its TZID (zones map) or the owner zone.
function icsDateToUtc(parsed, tzid, zones, ownerZone) {
  if (parsed.utc) return parsed.ms;
  var zone = (tzid && zones[tzid]) || null;
  if (zone) return parsed.ms - zone.offsetForLocal(parsed.ms) * 60000;
  return localToUtc(parsed.ms, ownerZone);  // floating, unknown TZID or all-day: owner's zone
}

/* ----------------------------- recurrence ----------------------------- */

function parseRrule(value) {
  var rule = {};
  String(value).split(';').forEach(function (part) {
    var eq = part.indexOf('=');
    if (eq > 0) rule[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).toUpperCase();
  });
  return rule;
}

function parseByDay(token) {
  var m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(token.trim());
  return m ? { n: m[1] ? Number(m[1]) : 0, weekday: WEEKDAYS.indexOf(m[2]) } : { n: 0, weekday: -1 };
}

// Day of month of the n-th weekday (n < 0 counts from the end); null if it does not exist.
function nthWeekdayOfMonth(year, month, n, weekday) {
  var daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (n > 0) {
    var first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    var day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
    return day <= daysInMonth ? day : null;
  }
  var last = new Date(Date.UTC(year, month - 1, daysInMonth)).getUTCDay();
  var d = daysInMonth - ((last - weekday + 7) % 7) + (n + 1) * 7;
  return d >= 1 ? d : null;
}

// Expands a recurrence into local start times (wall clock ms), from startLocal up to windowEndLocal.
function expandRrule(startLocal, rule, windowEndLocal, untilCheck) {
  var out = [];
  var interval = Math.max(1, Number(rule.INTERVAL || 1));
  var count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  var freq = rule.FREQ;
  var start = new Date(startLocal);
  var timeOfDay = startLocal - Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  var byDay = rule.BYDAY ? rule.BYDAY.split(',').map(parseByDay) : [];
  var byMonthDay = rule.BYMONTHDAY ? rule.BYMONTHDAY.split(',').map(Number) : [];
  var byMonth = rule.BYMONTH ? rule.BYMONTH.split(',').map(Number) : [];
  var bySetPos = rule.BYSETPOS ? rule.BYSETPOS.split(',').map(Number) : [];
  var produced = 0, guard = 0;

  function emit(candidate) {
    if (candidate < startLocal) return true;
    if (produced >= count || !untilCheck(candidate) || candidate > windowEndLocal) return false;
    produced++;
    out.push(candidate);
    return true;
  }

  if (freq === 'DAILY') {
    for (var t = startLocal; guard++ < 20000; t += interval * DAY_MS) {
      if (byDay.length && !byDay.some(function (b) { return b.weekday === new Date(t).getUTCDay(); })) continue;
      if (!emit(t)) break;
    }
  } else if (freq === 'WEEKLY') {
    var wkst = WEEKDAYS.indexOf(rule.WKST || 'MO');
    var days = byDay.length ? byDay.map(function (b) { return b.weekday; }) : [start.getUTCDay()];
    days.sort(function (a, b) { return ((a - wkst + 7) % 7) - ((b - wkst + 7) % 7); });
    var dayStart = startLocal - timeOfDay;
    var weekStart = dayStart - ((start.getUTCDay() - wkst + 7) % 7) * DAY_MS;
    outer: for (var w = weekStart; guard++ < 5000; w += interval * 7 * DAY_MS) {
      for (var i = 0; i < days.length; i++) {
        var c = w + ((days[i] - wkst + 7) % 7) * DAY_MS + timeOfDay;
        if (!emit(c)) break outer;
      }
    }
  } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
    var y = start.getUTCFullYear(), mo = start.getUTCMonth() + 1;
    outerM: for (; guard++ < 2000;) {
      var months = freq === 'YEARLY' ? (byMonth.length ? byMonth : [start.getUTCMonth() + 1]) : [mo];
      for (var k = 0; k < months.length; k++) {
        var month = months[k], dates = [];
        if (byDay.length) {
          byDay.forEach(function (b) {
            if (b.n) { var dd = nthWeekdayOfMonth(y, month, b.n, b.weekday); if (dd) dates.push(dd); }
            else {
              var dim = new Date(Date.UTC(y, month, 0)).getUTCDate();
              for (var dday = 1; dday <= dim; dday++) if (new Date(Date.UTC(y, month - 1, dday)).getUTCDay() === b.weekday) dates.push(dday);
            }
          });
        } else if (byMonthDay.length) {
          byMonthDay.forEach(function (md) {
            var dim2 = new Date(Date.UTC(y, month, 0)).getUTCDate();
            var dd2 = md > 0 ? md : dim2 + md + 1;
            if (dd2 >= 1 && dd2 <= dim2) dates.push(dd2);
          });
        } else {
          var dim3 = new Date(Date.UTC(y, month, 0)).getUTCDate();
          if (start.getUTCDate() <= dim3) dates.push(start.getUTCDate());
        }
        dates.sort(function (a, b) { return a - b; });
        if (bySetPos.length) {
          var picked = [];
          bySetPos.forEach(function (pos) {
            var idx = pos > 0 ? pos - 1 : dates.length + pos;
            if (idx >= 0 && idx < dates.length && picked.indexOf(dates[idx]) === -1) picked.push(dates[idx]);
          });
          dates = picked.sort(function (a, b) { return a - b; });
        }
        for (var q = 0; q < dates.length; q++) {
          if (!emit(Date.UTC(y, month - 1, dates[q]) + timeOfDay)) break outerM;
        }
      }
      if (freq === 'YEARLY') { y += interval; }
      else { mo += interval; while (mo > 12) { mo -= 12; y++; } }
    }
  } else {
    out.push(startLocal);
  }
  return out;
}

/* ---------------------------- busy intervals ---------------------------- */

function isBusyEvent(ev) {
  var status = ((getProp(ev, 'STATUS') || {}).value || '').toUpperCase();
  if (status === 'CANCELLED') return false;
  var busyStatus = ((getProp(ev, 'X-MICROSOFT-CDO-BUSYSTATUS') || {}).value || '').toUpperCase();
  if (busyStatus === 'FREE' || busyStatus === 'WORKINGELSEWHERE') return false;
  if (busyStatus === 'BUSY' || busyStatus === 'TENTATIVE' || busyStatus === 'OOF') return true;
  return ((getProp(ev, 'TRANSP') || {}).value || 'OPAQUE').toUpperCase() !== 'TRANSPARENT';
}

// Busy {start, end} intervals (UTC ms) overlapping [windowStartMs, windowEndMs].
function icsBusyIntervals(text, windowStartMs, windowEndMs, ownerZone) {
  var root = parseIcs(text);
  var zones = {};
  walk(root, 'VTIMEZONE').forEach(function (vtz) {
    var id = getProp(vtz, 'TZID');
    if (id) zones[id.value] = zoneFromVTimezone(vtz);
  });
  var events = walk(root, 'VEVENT');
  var toUtc = function (prop) {
    var parsed = parseIcsDate(prop.value);
    return parsed ? icsDateToUtc(parsed, prop.params.TZID, zones, ownerZone) : null;
  };

  // RECURRENCE-ID overrides replace the generated instance they point at.
  var overridden = {};
  events.forEach(function (ev) {
    var rid = getProp(ev, 'RECURRENCE-ID'), uid = getProp(ev, 'UID');
    if (rid && uid) (overridden[uid.value] = overridden[uid.value] || {})[toUtc(rid)] = true;
  });

  var busy = [];
  var push = function (s, e) { if (e > windowStartMs && s < windowEndMs) busy.push({ start: s, end: e }); };
  events.forEach(function (ev) {
    var dtstart = getProp(ev, 'DTSTART');
    if (!dtstart) return;
    var startParsed = parseIcsDate(dtstart.value);
    if (!startParsed) return;
    var dtend = getProp(ev, 'DTEND');
    var endParsed = dtend ? parseIcsDate(dtend.value) : null;
    var tzid = dtstart.params.TZID;
    var durationLocal = endParsed ? endParsed.ms - startParsed.ms : (startParsed.allDay ? DAY_MS : 0);
    var busyEvent = isBusyEvent(ev);
    var rrule = getProp(ev, 'RRULE');

    if (getProp(ev, 'RECURRENCE-ID') || !rrule) {
      if (!busyEvent) return;
      var s0 = icsDateToUtc(startParsed, tzid, zones, ownerZone);
      var e0 = endParsed ? icsDateToUtc(endParsed, dtend.params.TZID || tzid, zones, ownerZone) : s0 + durationLocal;
      push(s0, e0);
      return;
    }
    if (!busyEvent) return;

    var rule = parseRrule(rrule.value);
    var exdates = {};
    getProps(ev, 'EXDATE').forEach(function (ex) {
      ex.value.split(',').forEach(function (v) {
        var p = parseIcsDate(v);
        if (p) exdates[icsDateToUtc(p, ex.params.TZID || tzid, zones, ownerZone)] = true;
      });
    });
    var until = rule.UNTIL ? parseIcsDate(rule.UNTIL) : null;
    var untilCheck = function (local) {
      if (!until) return true;
      if (until.allDay) return local < until.ms + DAY_MS;   // UNTIL=<date> includes that day
      return until.utc ? icsDateToUtc({ ms: local, utc: false }, tzid, zones, ownerZone) <= until.ms : local <= until.ms;
    };
    // window end in this event's local time, with a day of slack for offsets
    var windowEndLocal = windowEndMs + 2 * DAY_MS;
    var skip = overridden[(getProp(ev, 'UID') || {}).value] || {};
    expandRrule(startParsed.ms, rule, windowEndLocal, untilCheck).forEach(function (local) {
      var s = icsDateToUtc({ ms: local, utc: false }, tzid, zones, ownerZone);
      if (exdates[s] || skip[s]) return;
      var e = icsDateToUtc({ ms: local + durationLocal, utc: false }, tzid, zones, ownerZone);
      push(s, e);
    });
  });
  return busy.sort(function (a, b) { return a.start - b.start; });
}
