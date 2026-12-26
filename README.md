# Fahrplanning

> **⚠️ Slop warning:** this web app is purely vibe coded. Use at your own risk.

Swipe through the 40C3 Fahrplan and build your own plan: https://vibeorama.github.io/Fahrplanning/

Unofficial, not made by the CCC.

| | Touch | Key |
|---|---|---|
| No | swipe left | ← |
| Maybe | swipe right | → |
| Yes | button | y |
| Highest pri | button | h |
| Undo | button | u |
| Tag Pure fun | button | f |

- **Plan:** picks by time, with warnings for overlaps and for room changes under 15 minutes between Yes and Highest pri talks. Overlapped Maybes are greyed out.
- **Tags:** any number per talk. Add, remove and bring back tags in ⚙. The four priorities are fixed.
- **Filters:** day, track, recording, German-only talks. **Tech & privacy (beta)** guesses from words in the text, so expect misses.
- **Share:** QR code or link to one event, never your choices.
- **Calendar:** downloads an `.ics` copy that doesn't follow later changes.

## Data

- The schedule comes from `api.events.ccc.de` each time the app opens online.
- Choices are stored only in your browser, tied to this URL. New versions keep them. Back up and restore in Plan.
- Works offline after the first visit. Add it to your home screen, because iOS may delete data of sites opened only in the browser.

## Development

No build step. Run `python3 -m http.server` and open http://localhost:8000. Test with `node test/test.js` (needs Playwright).
