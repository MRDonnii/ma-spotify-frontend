# Equalizer – changes against upstream

An equalizer page and a room measurement for Music Assistant, as a module of its own. All of it
lives in `src/equalizer/`, with its texts in `i18n/`. It uses the frontend's ordinary components
and colours, so it looks at home in any theme, light or dark, and it needs no change to the server.

## Changed upstream files

Every hook is marked `Equalizer:`.

| File                                                               | Change                                                                                                                                                                                        |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/plugins/router.ts`                                            | The route `/equalizer/:playerId?`, loaded when it is opened, and `/house/:section?` (the house page).                                                                                         |
| `src/plugins/i18n.ts`                                              | Merges the texts of `i18n/` into each language (`messages.ts`).                                                                                                                               |
| `src/components/navigation/utils/getMenuItems.ts`                  | The menu entries (`menu.ts`, `house/menu.ts`), before Settings.                                                                                                                               |
| `src/views/settings/EditPlayerDsp.vue`                             | The parametric EQ of a speaker's DSP opens `EqFilterEditor.vue`. Changes wait for Save (`saving/UnsavedBar.vue`) instead of being sent after two seconds, and scrolling past moves no slider. |
| `src/layouts/default/PlayerOSD/PlayerFullscreenHeaderControls.vue` | The EQ button of the full-screen player (`EqPlayerButton.vue`).                                                                                                                               |
| `src/App.vue`                                                      | Starts evening mode's runner (`evening/runner.ts`) once signed in. Puts a speaker's DSP back when the app opens after a cut-off test (`menu.ts`).                                             |
| `src/App.vue`                                                      | Starts the warning before taking over a room someone else listens in (`house/who/takeover.ts`).                                                                                               |
| `src/App.vue`                                                      | Starts this browser's own sounds on a sample, so a browser speaker does not click or lose treble (`webPlayer/sampleStart.ts`).                                                                |
| `src/views/HomeView.vue`                                           | One import and one line before `HomeWidgetRows`: the family's music row (`house/family/FamilyHomeRow.vue`), hidden while the home screen is edited.                                           |
| `tests/components/navigation/getMenuItems.test.ts`                 | Expects the menu entry.                                                                                                                                                                       |
| `tests/views/EditPlayerDsp.test.ts`                                | Expects a change to be sent when it is saved, never by itself.                                                                                                                                |

New files outside the module: `public/assets/room-sweep-48k-26s.wav` (the test sound),
`public/assets/room-silence-20s.wav` (starts a speaker without a sound of its own in the way) and
`public/assets/house-test-chime.wav` (the speaker check's short test sound).

## What is where

| Files                                                                                                                                                                                              | Purpose                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `EqualizerView.vue`, `EqGeneral.vue`, `rooms/RoomPage.vue`                                                                                                                                         | The page: all speakers, or one room.                                                                                                                                                                         |
| `EqEditor.vue`, `EqGraph.vue`, `EqBandRow.vue`, `EqExtras.vue`, `EqPresetBar.vue`, `PresetMenu.vue`, `EqImportButton.vue`, `EqAutoEq.vue`, `EqSpeakerList.vue`, `EqFilterEditor.vue`, `EqHelp.vue` | The editor, presets, import, AutoEQ, the list of speakers and short explanations.                                                                                                                            |
| `model.ts`, `biquad.ts`, `chain.ts`, `fir.ts`, `tone.ts`, `apoImport.ts`, `presets.ts`                                                                                                             | The EQ itself: bands, the maths the server uses, headroom, impulse responses, bass and treble, Equalizer APO text.                                                                                           |
| `maDsp.ts`, `applyEq.ts`, `speakers.ts`, `hasEq.ts`                                                                                                                                                | To and from Music Assistant's DSP. Saving is read back and compared, other filters and their order are kept, and what was there comes back if it fails.                                                      |
| `AbDialog.vue`, `useAbTest.ts`, `levelMatch.ts`                                                                                                                                                    | Hear the difference: with and without EQ at the same loudness, put back exactly afterwards.                                                                                                                  |
| `rooms/`                                                                                                                                                                                           | What is kept per room: versions, measurements, comparison, backup, a moved speaker.                                                                                                                          |
| `measure/sweep.ts`, `recorder.ts`, `session.ts`, `heldDsp.ts`, `testQueue.ts`, `wake.ts`, `useWake.ts`, `useMicrophone.ts`, `useMeasureFlow.ts`                                                    | Running a measurement.                                                                                                                                                                                       |
| `measure/analysis.ts`, `positions.ts`, `autofit.ts`, `micProfile.ts`, `compare.ts`, `check.ts`                                                                                                     | What a measurement says, and the correction it gives.                                                                                                                                                        |
| `saving/`                                                                                                                                                                                          | Nothing in the EQ is saved or sent to a speaker by itself: the bar with Save and Undo, the question before leaving, and the guard that lets a finger or the wheel scroll past sliders, fields and the curve. |
| `evening/`                                                                                                                                                                                         | Evening mode: the filters on top, the plan, who carries it out, the presets and the blueprint for Home Assistant.                                                                                            |
| `measure/*.vue`                                                                                                                                                                                    | The measuring dialog.                                                                                                                                                                                        |
| `placement/`                                                                                                                                                                                       | Where the speakers should stand, see below.                                                                                                                                                                  |
| `taste/`                                                                                                                                                                                           | The listening test ("My taste"): the search, its sounds, the test on a speaker, and the layer it becomes.                                                                                                    |
| `house/`                                                                                                                                                                                           | The house page: who plays where, scenes, moving the music, waking up, volume limits and the speaker check.                                                                                                   |

## How it works

**Cars.** A space that rings for 0.12 s or less is taken for a car's cabin: the target is then a car's,
with 11 dB of bass where a room's has 4, or the correction takes the bass away. A measurement made
with a microphone for speech (a headset's, or the car's over Bluetooth) is refused: it holds no treble
at all, and its bass cannot be trusted. Claude AI, 2026-12-22.
The preset "Car (Tesla Model 3)" (`car` in `presets.ts`) is read off an owner's published UMIK-1 sweeps
of a 2018 car with premium sound, taken in the passenger seat; other variants of the car may differ.

**Filters.** An EQ that Music Assistant's `parametric_eq` can play goes to the speaker as that, exact
at every sample rate. Band-pass and all-pass bands, GraphicEQ and speaker distance become a
convolution filter with the EQ's impulse response. Crossfeed, balance, width and dynamics use
Music Assistant's own filters.

**Measuring.** The speaker plays a 9 second sweep from Music Assistant's own web server while the
browser records. An untagged WAV is a sound effect to the server, so it is not levelled. The
speaker's DSP is switched off once for the whole measurement and put back exactly afterwards, also
on cancel, on failure and, if the tab was closed, on the next visit (`sp-eq-measure-dsp` in the
browser, `heldDsp.ts`). It is only put back over what the measurement put there, never over a
setting chosen since, and not while another tab measures. A Cast speaker that chimes is woken with a silent file first, and only paused between
places so it does not chime again. Everything that plays can be stopped, and ends by itself when the
microphone stops; leaving the page silences the speaker. The test files go through the speaker's own
queue and are removed from it afterwards (`testQueue.ts`). The browser gives access to a microphone over https only.

**Places.** 1 to 12 places, each with advice on where to hold the microphone. A measurement can be
used before all are done, and more places can be added while its result is open. The places are
averaged by power; one that does not fit the others can be measured again, and where they disagree
the correction is made smaller. `RoomMeasureDialog` takes a list of `spots` and a `spot` slot for a
drawing.

**Moving a speaker** (`moves/`, texts in `moves/i18n/`)**.** The measuring dialog with `moving` measures one round for each place, the
EQ off from the first to the choice. The tries are kept in a user preference of their own
(`equalizer_moves`), apart from the room's versions. The score (`score.ts`) counts dips in full and
peaks half, as a correction takes peaks down but cannot fill dips. A difference counts when it is
larger than what measuring one place twice by hand gives (`verdict.ts`, from a simulated room), or
than what this phone gave when it did so. A try with noise up over the bass does not count.
The place the room's versions fit is kept with the tries (`fits`), and decides which are set apart. The drawing of the room says how far the walls are
(`placement/wallFacts.ts`), until the speaker has been moved.

**The correction.** A new measurement starts from nothing: only what it found is in the new version.
It mostly cuts, lifts at most 3 dB, leaves narrow holes alone, never lifts below what the speaker
can play, and stops at 1 kHz by default unless the microphone is calibrated or its own error known.
With an unknown one the bass is not lifted below 150 Hz, and nothing is cut off at the bottom.
`bench/` judges it on simulated rooms, at spots that were not measured.
Bass and treble on top belong to the version and start at 0.

**Words and numbers.** The measuring path uses everyday words; figures such as noise and bandwidth are
folded away under "More details", and the editor explains its own terms. Numbers follow the language
(`format.ts`). While the microphone listens, nothing is announced to a screen reader, because a
phone's own voice would be measured too (`measure/MeasureStatus.vue`).

**Stored data.** The user preference `equalizer` holds the EQ and the presets, `equalizer_rooms`
what belongs to the rooms: up to 8 versions and measurements per room, measurements as short texts
of 240 points. Recordings are never stored. Measurements from the older format are taken over once.
Writes are made on freshly read data, so two open pages do not overwrite each other, and one that
fails is tried again. Fields an older app does not know are carried along by it; a format it would
damage gets a higher `v` (`FORMAT` in `roomData.ts`), and then it does not write at all. A new field
goes in the `..._FIELDS` list next to its type, or it does not compile.
The first version of this page knows none of that: left open on another device it writes all its presets
back as they were when it was opened. They are therefore kept once more in `equalizer_presets`, and
what it lost is taken from there (`readPresets` in `useEqualizer.ts`).

**Nothing is deleted by itself.** An EQ changed by hand is kept as a version before another takes
its place. Impulse responses are only deleted in Music Assistant's own list, as a speaker that is
switched off, a preset or another user's room may need one. When Music Assistant gives a speaker a
new id and says so (`legacy_ids`), what is saved follows it; otherwise the page of the old id asks
which speaker it is (`moveRoom.ts`).

**Groups.** The page warns when Music Assistant turns DSP off for a speaker in a group. Measured
versions are only offered to the speaker they were measured on.

**The same loudness in all rooms** (`levels/`). One level check per room with the same device, the same
microphone and the same volume; what cannot be compared is refused. 200-6300 Hz counts, weighted as
the ear hears music. The louder speakers are turned down, never up and at most 8 dB, through the
DSP's output gain, apart from the EQ and its headroom. What a speaker was turned down by and its own
gain are in the user preference `equalizer_levels`, together with what it had before until the new
gain has arrived, so a closed page or a lost connection never mixes the two up. A DSP that was off is
switched on with its filters and gains off, and goes back exactly. The volume a speaker had before a
check is kept in the browser (`sp-eq-level-volume`) until it is back.

**Whole house** (`house/`, route `/house/<section>`). One page for all rooms. Each part is a
folder with a `section.ts` that `house/sections.ts` finds by itself, and its texts in its own
`i18n/`, which `house/messages.ts` finds by itself, so a new part changes no shared file.
`house/owner.ts` says who started what a speaker plays: Music Assistant notes the user on every
queue item (`userid`); names come from the share candidates, which every member may read. The
parts and their READMEs: `who/` (who plays where, and a warning before taking over a room someone
else listens in), `scenes/` and `move/` (user preferences `equalizer_scenes`, `equalizer_move`),
`wake/` (`equalizer_wake`), `limits/` and `check/` (the speaker check), `history/` (what has played,
from Music Assistant's play history), `wrapped/` (the period's music in big cards, from its
statistics), `sleep/` (a sleep timer per room that fades and puts the volume back,
`equalizer_sleep`) and `bedtime/` (one button per child: rooms, volume, tonight's story and the
sleep timer, `equalizer_bedtime`; it plays as a chosen Music Assistant user, by default the
room's person, with the command's `user` argument so that user's own music account streams,
which needs `users.impersonate`; and suggestions for new Danish stories, found for that user and
added to a Music Assistant playlist; "something new each night" starts a story or episode not
started lately, "Get started" proposes a button per child's room from the family's own lists, and
a choice the child's accounts cannot play is marked) and `family/` (a row on the front page and a tab per chosen member with the children's own playlists, likes and bedtime lists, read and played as them, `equalizer_family`). What has to run while no page is open lives in Home Assistant, as generic blueprints with a guide in English and Danish in
`house/*/homeassistant/`. One rule for the volume: the room's limit (Music Assistant's
`max_volume`) always applies; in the evening, evening mode can set a lower one, and then the lower
of the two applies; when the evening ends, the room's limit applies again. Music Assistant counts
the volume within the limit (100 % is the limit), it does not cut it off. The rule is in
`evening/rule.ts`; reading and setting a room's limit is in `evening/control.ts`.

## Not included

Left and right measured apart, live spectrum, an EQ per app and loudness that follows the volume.

**Placement.** `/equalizer/<player>/placement` (one more route in `src/plugins/router.ts`) draws the
room from above. A new speaker is one more entry in `placement/speakers.json`, checked by
`catalogue.test.ts`; where a maker gives no number the general advice for the type is used and marked
as such. The room, the furniture and the ticked steps are in the user preference
`equalizer_placement`, by player. `placement/index.ts` has what a measuring page needs: `micPlan`,
`micText`, `PlanView` and `savedPlacement`, and `speakerLowestHz` for the EQ.

**Evening mode.** Two filters at the end of a speaker's DSP (less deep bass, softer peaks), known
again by values nobody sets by hand. Everything else stays as it is, and what a DSP that was off
looked like is noted in the filters, so any device can take it off again exactly. It is no part of a
room's EQ: the pages read and change the normal sound, and putting an EQ on ends evening mode. The
volume limit is Music Assistant's own `max_volume`. A DSP change restarts playback, so nothing is
sent that the speaker already has.

**Its plan.** Any open page of the app carries it out. Pages claim a change in the user's preferences
and act only if their claim still stands a few seconds later (`election.ts`), and they look at the
speaker first, so it is switched once. Nothing runs while no page is open, and the page says so. For
that, Home Assistant can do it instead: a normal and an evening DSP preset per speaker, kept in step
with the version in use, and a blueprint in `evening/homeassistant/` that applies them through Music
Assistant's web API, since Home Assistant's own integration has no action for DSP.

**My taste.** A listening test: two sounds at a time of the user's own music, equally loud, in a
drawn order. Every answer makes some tastes more likely, and the next pair is the one that says
most; up to two pairs are asked again turned round, and answers that disagree give no taste. The
result is saved per user and only used where the user puts it: on a version as a layer of its own
that comes off again, or as the target of a measured correction. During the test the speaker's DSP
is kept as for a measurement (`measure/heldDsp.ts`) and put back exactly, but never over a setting
chosen elsewhere meanwhile. A switched-off band marks the sounds of a test, so another device does
not take one for the speaker's own.
