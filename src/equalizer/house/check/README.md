# Speaker check (`/house/check`)

One row per speaker that is not hidden, disabled and unavailable ones included. Each row has a
status dot, one line of what is wrong, the button that puts it right, a test sound, and the
details folded away.

- `problems.ts`: what is wrong, the most important first (pure, tested):
  disabled, unavailable (with when Music Assistant last saw it: `last_seen` or
  `unavailable_since`, unix seconds, on the wire but not in the frontend's types), switched off
  (when it can be switched on), muted, plays along with another speaker, the EQ off because of the
  group (only when its DSP is on, see `speakers.ts groupNote`), volume at 0.
- `actions.ts`: the buttons. Switch on (`players/cmd/power`), sound on (`players/cmd/volume_mute`),
  take out of the group (`players/cmd/ungroup`, only for a speaker that follows another one). The
  test sound is `public/assets/house-test-chime.wav` (2 s, two soft tones), played with
  `players/cmd/play_announcement` from Music Assistant's own web address, like the measuring
  sweep. An announcement pauses what plays and carries on afterwards; the queue is not touched.
  Each button says how it went in a toast.
- `useCheck.ts`: the rows, and per speaker its DSP (on, evening mode, the room version from
  `rooms/activeVersion.ts`) and `max_volume`, read one speaker at a time and kept until "Read
  again". The volume limit is only shown here; it is changed on `/house/limits`.
- Before a test sound or taking a speaker out of a group while someone else listens there
  (`../owner.ts`), the row asks first.
- `homeassistant.ts`, `CheckHomeAssistant.vue` and `homeassistant/`: an optional blueprint that
  sends a message when a speaker has been gone for some minutes, also while no page is open. See
  `homeassistant/README.md`.
