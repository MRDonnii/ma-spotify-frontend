# Sleep timer

<!-- Claude AI, 2026-12-20. -->

Per room: 15, 30, 45 or 60 minutes, or minutes of your own. The music goes slowly down over the
last minutes (a third of the time, 1-10 minutes), stops, and the volume goes back to where it was.

- **The stop** is Music Assistant's own sleep timer (`players/sleep_timer/set`), on the player
  that owns the playback (a group or a sync leader). It stops on time with no page open, and the
  player's menu shows and can end it as usual.
- **The fade and the volume afterwards** need a page: the user preference `equalizer_sleep`
  (`v: 1`) keeps each timer's end, its fade and the volumes before it. `run.ts` looks every five
  seconds on any page that has opened the house page's bedtime, sleep or "who plays where" part.
  The volume at a moment follows from the clock alone, so two open pages set the same. Someone
  who turns a speaker up during the fade has it left alone. When the timer is over, or taken off
  anywhere, the volumes go back; not when something new plays already after the end. With no
  page open the music stops without the fade, and the volume goes back the next time a page runs.
- **Home Assistant** does all of it with no page: `homeassistant/sleep-timer.yaml`, a script
  blueprint (guide in `homeassistant/README.md`).
- "Who plays where" has a small moon on a room that plays: quick choices, the time left, stop.
- Bedtime uses the same `startSleep`.
