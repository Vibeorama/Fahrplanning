# Fahrplanning

Swipe through the 40C3 Fahrplan.

| | Touch | Key |
|---|---|---|
| No | swipe left | ← |
| Maybe | swipe right | → |
| PRIORITIZE THIS | button | p |
| Absolutely yes | button | y |
| Undo | button | u |

**Plan** lists your picks by time and flags overlaps between prioritized and yes talks.
The schedule loads live from `api.events.ccc.de`. Choices stay in your browser, and the app works offline after the first load.

Run: `python3 -m http.server`, then open http://localhost:8000. No build step; any HTTPS static host works.
