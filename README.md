# Fahrplanning

Swipe through the 40C3 Fahrplan.

| | Touch | Key |
|---|---|---|
| No | swipe left | ← |
| Maybe | swipe right | → |
| Prioritize this | button | p |
| Just for fun | button | f |
| Absolutely yes (highest) | button | y |
| Undo | button | u |

**Plan** lists your picks by time and flags overlaps between prioritized and yes talks.
**Hide German** (on by default) skips German-only events while sorting. Bilingual events and your existing picks stay.
Every event is labelled **Recorded**, **Not recorded** or **Recording unknown** (neither the event nor its room says), and you can filter by it.
The schedule loads live from `api.events.ccc.de`. 
## Offline and your data

- After one load online, the app and schedule work without a connection. On a phone, add it to the home screen: iOS may delete data of sites you only visit in the browser.
- Choices live in this browser at this address. New versions keep them. A different URL or browser starts empty; move choices with **Back up choices** / **Restore backup** in Plan.
- New versions download in the background, then a reload button appears.

Test: `node test/test.js` (needs Playwright).

Run: `python3 -m http.server`, then open http://localhost:8000. No build step; any HTTPS static host works.
