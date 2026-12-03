# Coffee chat backend (Google Apps Script)

`Code.gs` is a small web app that runs under your own Google account. The
website's **Coffee Chat** button (sidebar) talks to it:

- **Availability (GET).** Free/busy for the next two weeks, Monday–Friday
  10:00–17:00 Eastern, in 30-minute slots, at least 24 hours ahead. It merges
  **Google Calendar** (read directly) and **Outlook** (your published
  "busy only" ICS link). The answer is cached for 5 minutes. Only slot start/end
  times and free/busy leave the script, never event titles or details.
- **Request (POST).** The script re-checks the slot against fresh calendar data,
  then:
  1. creates `☕ Coffee chat · <name>` in your Google Calendar and invites
     `bcui2@gmu.edu`, so the invitation lands in Outlook and the event shows on
     both calendars;
  2. emails a summary to `bcui2@gmu.edu` with **Reply-To** set to the requester,
     so you can answer them by replying;
  3. clears the cache, so the slot shows as busy on the site right away.

  The requester gets no automatic email, so the form can't be used to send mail
  to strangers. To decline, delete the event and reply to them.

Abuse limits: a hidden honeypot field, a minimum time to fill the form, at most
2 requests per email address per 6 hours, and at most 10 requests per day.

## Set up (about 5 minutes)

1. Go to <https://script.google.com>, sign in with the Google account whose
   calendar should be used, and click **New project**. Name it `Coffee chat`.
2. Delete the sample code in `Code.gs`, paste the whole of
   [`Code.gs`](Code.gs), and save (Ctrl/Cmd+S).
3. **Project Settings** (gear icon) → **Script properties** → **Add script
   property**:
   - Property: `OUTLOOK_ICS_URL`
   - Value: your Outlook ICS link (Outlook on the web → Settings → Calendar →
     Shared calendars → Publish a calendar → *Can view when I'm busy* → ICS).

   Keep this link private: anyone with it can see when you are busy. It lives
   only in the script's properties, never in this repository.
4. Back in **Editor**, choose `checkSetup` in the function menu and click
   **Run**. Google asks for permission (calendar, external requests, sending
   email as you); allow it. If Google says the app isn't verified, click
   **Advanced** → **Go to Coffee chat (unsafe)**: it's your own script. The
   execution log should show counts for both calendars.
5. **Deploy** → **New deployment** → gear → **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**

   Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
6. Put that URL in [`config/site.json`](../../config/site.json):

   ```json
   "coffeeChatEndpoint": "https://script.google.com/macros/s/…/exec"
   ```

   The Coffee Chat button appears once the site is rebuilt. With the field
   empty, the feature stays hidden.

## Changing it later

- **Hours, slot length, notice, days ahead, limits:** edit `CONFIG` at the top
  of `Code.gs`.
- **Other Google calendars:** add their IDs to `googleCalendarIds` (the first one
  receives new events).
- **After any code change:** Deploy → **Manage deployments** → pencil icon →
  Version: **New version** → **Deploy**. This keeps the same URL. A *new
  deployment* would create a new URL.

Event filtering: Google events you declined, all-day events (except
out-of-office), and working-location events don't block time. Outlook entries
marked *Free* or *Working elsewhere*, and cancelled ones, don't block time;
*Tentative*, *Busy*, and *Away* do. If Outlook can't be read, the site still
shows Google availability and notes that part of the calendar couldn't be
checked.

## Tests

`scripts/coffee-chat.test.js` loads `Code.gs` with stand-ins for the Google
services and covers ICS parsing (Windows time zones, daylight saving, recurrence
rules, exceptions, moved instances), slot building, and the request flow. Run it
with `npm test`.
