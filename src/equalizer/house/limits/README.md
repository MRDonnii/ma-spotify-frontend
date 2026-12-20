# Volume limits (`/house/limits`)

The highest volume per room. Claude AI, 2026-12-20.

- The limit is Music Assistant's own player setting `max_volume` (0-100, default 100). Music
  Assistant scales the volume into it: 100 % on a speaker's volume plays at its limit, whoever
  sets the volume (the app, Home Assistant, the speaker's own buttons). A device volume above the
  limit is brought back down.
- **One rule with evening mode:** the room's limit always applies. In the evening, evening mode can
  set a lower one; then the lower of the two applies. When the evening ends, the room's limit
  applies again.
- The code for that lives in `evening/control.ts`: `readLimits(id)` gives `{ room, evening }`,
  `roomLimit(id)` the room's own limit, also while evening mode has lowered it, and
  `setRoomLimit(id, value)` sets it. While an evening limit is active
  (`equalizer_evening.limits[id]` exists and its `set` is what Music Assistant has), the room's
  limit is its `before`; changing it there keeps the evening's lower limit and the new room limit
  comes back when the evening ends. Set in the evening above evening mode's own limit, the
  evening's applies at once. Pure numbers are in `evening/rule.ts`.
- Music Assistant refuses a limit below the speaker's `min_volume`; the page says so in plain words.
- Only speakers with volume control, no group players. Saving needs `config.players.write`; other
  users see the limits read-only.
- Evening mode's limit cannot be set above the room's (`EveningSoundEditor.vue`), and the
  evening blueprint gets the room's limit as `normal_volume`.

Files: `section.ts`, `LimitsView.vue` (the list and the rule), `LimitRow.vue` (one room, saved when
the slider is let go), `i18n/`. Tests: `evening/evening.test.ts` ("the room's limit") and
`evening/rule.test.ts`.
