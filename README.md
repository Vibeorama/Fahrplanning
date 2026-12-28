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

- **Plan:** picks by time, with warnings for overlaps and for room changes under 15 minutes between Yes and Highest pri talks. **Stay in room** means the next one is in the same room, less than 22 minutes later. Overlapped Maybes are greyed out. Talks that are over are hidden until you tap **Show past talks**, which also marks the current time with a green line.
- **Tags:** any number per talk. Add, remove and bring back tags in ⚙, and filter the plan by them. The four priorities are fixed.
- **Seat warmer:** tap a talk's room to see that room's day and add the talk before it, so you already have a seat.
- **Filters:** day, track, recording, German-only talks. By default you see main talks only, with German-only ones hidden. **Tech & privacy (beta)** guesses from words in the text, so expect misses.
- **Share:** QR code or link that opens one event in any browser, never your choices. The link comes with the title, time and room.
- **Calendar:** downloads an `.ics` copy that doesn't follow later changes.

## Data

- The schedule comes from `api.events.ccc.de` each time the app opens online.
- Choices are stored only in your browser, tied to this URL. New versions keep them. Back up and restore in Plan.
- Works offline after the first visit. Add it to your home screen, because iOS may delete data of sites opened only in the browser.

## Privacy

- No account, cookies or tracking. Choices and tags are never uploaded.
- The servers see your IP address, as with any website: GitHub Pages, which hosts the app and [logs visitor IPs for security](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection), and `api.events.ccc.de`, which serves the schedule. The app's makers don't get to see them.

## Development

No build step. Run `python3 -m http.server` and open http://localhost:8000. Test with `node test/test.js` (needs Playwright).

## License

[MIT](LICENSE). Fork away.
