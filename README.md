# Fahrplanning

Swipe through the 40C3 Fahrplan.

| | Touch | Key |
|---|---|---|
| No | swipe left | ← |
| Maybe | swipe right | → |
| Yes | button | y |
| Highest pri | button | h |
| Undo | button | u |
| Tag Pure fun | button | f |

**Plan** lists your picks by time and flags overlaps between Highest pri and Yes talks. A Maybe that overlaps one of those is greyed out. With less than 15 minutes between two Highest pri or Yes talks, the first one shows a warning, or **Stay in room** if both are in the same room.
**Hide German** (on by default) skips German-only events while sorting. Bilingual events and your existing picks stay.
Filter by **Main talks**, **Tech & privacy (beta)** (workshops), **Workshops & community**, **Music & shows** or a single track. Tech & privacy is guessed from words in the title and description, so a few may be missing or wrong.
Every event is labelled **Recorded**, **Not recorded** or **Recording unknown** (neither the event nor its room says), and you can filter by it.
The schedule loads live from `api.events.ccc.de`.

**Share** on any event shows a QR code and sends a link to just that event. It never includes your choices.

**Calendar** on a card, or **Add to calendar** on an opened talk in Plan, downloads it as an `.ics` file. It's a copy and doesn't follow later changes.

Each talk has one priority and any number of **tags**. The **cog** next to the tags opens the settings, where you add your own tags and remove ones you don't use. Removed tags can be brought back with their talks. The four priorities are fixed, because the overlap warnings depend on them.

## Offline and your data

- After one load online, the app and schedule work without a connection. On a phone, add it to the home screen: iOS may delete data of sites you only visit in the browser.
- Choices live in this browser at this address. New versions keep them. A different URL or browser starts empty; move choices with **Back up choices** / **Restore backup** in Plan.
- New versions download in the background, then a reload button appears.

Test: `node test/test.js` (needs Playwright).

Run: `python3 -m http.server`, then open http://localhost:8000. No build step; any HTTPS static host works.
