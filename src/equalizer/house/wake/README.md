# Wake up with music (`/house/wake`)

Start a playlist in a room at a set time on chosen weekdays and turn the volume up slowly.
Claude AI, 2026-12-20.

- **Home Assistant runs it.** A web page only runs while it is open, so the schedule lives in Home
  Assistant: the blueprint `homeassistant/wake-up-music.yaml` (guide in
  `homeassistant/README.md`). The page only remembers the settings and makes the automation to
  paste there; it never starts anything itself.
- **Stored per user** in the user preference `equalizer_wake`:
  `{ v: 1, alarms: [{ id, name, playerId, time: "HH:MM", days: number[], media: { uri, name,
mediaType }, shuffle, startVolume, targetVolume, fadeMinutes }] }`. Days are 0-6 with 0 Sunday
  (as `Date.getDay()`). Writes read the server's copy first (`store.ts`, like
  `evening/store.ts`); a higher `v` from a newer app is never written over.
- `wake.ts` (pure, tested in `wake.test.ts`): reading and packing the preference, the volumes
  (0-100, start below target), and `wakeYaml()`, which fills in the blueprint with
  `media_player.CHANGE_ME`, the MA uri quoted, and an optional `input_boolean.CHANGE_ME` as a
  comment.
- **Volumes and the room's limit.** Music Assistant scales the volume into the room's limit
  (`max_volume`): 25 % with a limit of 40 % plays at 10 % of the speaker's full volume. The editor
  says so when the room has a limit (`roomLimit()` from `evening/control.ts`).
- The blueprint does nothing when the speaker already plays, sets the start volume, sets shuffle
  as chosen, plays with `music_assistant.play_media` (enqueue `replace`), then raises the volume
  every 20 seconds until the target. It stops fading when the music stops or the volume was
  changed by hand (it compares what the speaker reports a few seconds after each step with what it
  reports just before the next, so rounding in the speaker does not count as a hand).

Files: `section.ts`, `WakeView.vue` (list, add, edit, delete), `WakeEditor.vue`,
`WakePlaylistPicker.vue` (library playlists with search), `WakeCard.vue` (summary and the YAML
with a copy button), `WakeGuide.vue` (steps and the blueprint download), `days.ts`, `i18n/`.
