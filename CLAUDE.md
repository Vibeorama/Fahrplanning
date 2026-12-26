# Fahrplanning

Static app, no build step. Users have real choices saved in their browsers: every change must keep them.

- All persistence goes through `store.js`. Keep its keys and data shape, or migrate old data there and test the migration.
- The four priorities are fixed. `lists.removed` may still contain 'yes' or 'prio' from when they could be removed: ignore those.
- Removing a tag must never delete it or take it off the talks; people can bring it back.
- Before tags, Pure fun and custom lists were choices. `loadState()` upgrades that data; keep it, people may skip many versions.
- Add every new app file to `SHELL` in `sw.js`, otherwise it is missing offline. Load it with a dynamic `import()` and handle failure: an older worker may have updated the app without it.
- Choices are keyed by event `guid`. Never drop choices for events missing from a newer schedule.
- Don't change the hosting URL casually: browser storage is tied to it.
- Run `node test/test.js` before pushing.
- Work on `dev`. `claude/sharp-ptolemy-dd201n` is live for users: push there only when the user says to release.
