# Spotify-style UI – changes against upstream

Branch `spotify-ui` is based on upstream tag `2.17.358` (the frontend pinned by
server `2.11.0.dev2026110504`). It is a UI/UX reskin only: no API calls were
added or removed, and the server is not touched.

To keep rebases cheap, new code lives in `src/spotify/` and the upstream files
only get small hooks. When rebasing, conflicts can only come from the files in
the second table.

## New files (`src/spotify/`)

| File | Purpose |
|---|---|
| `theme.css` | Global skin: black frame, rounded `#121212` panels, green accent, Figtree font, sidebar cards, chips, tinted detail hero, mobile tab fade. Overrides shadcn and Vuetify theme variables. |
| `panel.ts` | State of the docked right panel (queue / speakers). The speakers tab reuses `store.showPlayersMenu`, so every existing trigger keeps working. |
| `SpotifyRightPanel.vue` | Right panel with Kø/Højttalere tabs. It floats over the page below 1300 px. |
| `SpotifyQueuePanel.vue` | Virtualised queue list. It reuses `useFullscreenQueue`, `QueueListItem` and `QueueModeBanner`, including drag reorder and item menus. |
| `SpotifySpeakerChip.vue` | "Living room +2" chip in the player bar. It opens the speakers panel or the upstream popout. |
| `SpotifyHomeHeader.vue` | Greeting, 2×4 shortcut tiles (recently played) and the "Your playlists" shelf. The header gradient takes the artwork colour. |
| `SpotifyShortcutTile.vue` | One shortcut tile with a hover play button. |
| `SpotifyPlaylistList.vue` | Virtualised library playlists list for the sidebar and the library page, with lazy images. |
| `SpotifyLibraryView.vue` | Mobile "Your Library" page (route `/library`). |
| `useLibraryPlaylists.ts` | Shared, event-refreshed library playlists. |
| `artworkColor.ts` (+test) | Dominant artwork colour, sampled on a 24 px canvas and cached. |
| `greeting.ts` (+test) | Time-of-day greeting key. |
| `recommendationTitles.ts` (+test) | Danish names for the server's built-in Home rows ("Favorite Radio stations", "Most Played Tracks", "Your all-time favorites", ...), found by translation_key or by their English text. Rows a server or provider already localized are left alone. Added by Claude AI. |
| `localizeRecommendations.ts` | Applies `recommendationTitles` with the active locale; called once where Home loads its rows. Added by Claude AI. |
| `newReleases.ts` (+test) | "Nye udgivelser til dig": ranks the artists (recent artists, favourites, artists of the most played tracks, most played library artists, interleaved, max 30), picks the streaming catalog the artist is mapped to, keeps releases from the last year newest first (release date, else the year), once per title/artist, max 3 per artist. Claude AI. |
| `useNewReleases.ts` | Fetches the above with existing read-only commands (4 calls at a time), publishes the row as artists come in, caches 50 releases in localStorage for 12 h per server/user. Claude AI. |
| `SpotifyNewReleasesRow.vue`, `SpotifyReleaseCard.vue`, `releaseLabel.ts`, `SpotifyNewReleasesView.vue` | The row (20 cards, "Single • Kunstner", green "Ny" tag under 14 days) and its "Vis alle" page (`/new-releases`). Claude AI. |
| `SpotifyPlaylistsRow.vue` | "Dine playlister" as an ordinary Home row (it was part of the header), so it can be moved and hidden. Claude AI. |
| `homeRows.ts` (+test) | Ids of the two Spotify rows, Spotify's default Home order, and the config the "Brug Spotify-rækkefølge" button writes. Claude AI. |
| `SpotifyOrderButton.vue` | Edit-mode button that writes Spotify's order (and switches its rows on) through the discover.rows preference. Claude AI. |
| `SpotifyProfileButton.vue` | Round account button at the top right of Home and Library: the user menu (Profile, Settings, Statistics, Edit menu, Tour, Log out; on mobile also the full upstream menu sheet). |

## Changed upstream files

| File | Change |
|---|---|
| `src/main.ts` | Imports `spotify/theme.css` and `spotify/vuetifyTheme.ts` (the green accent). |
| `src/components/navigation/NavUser.vue` | Menu entries moved to the new `NavUserMenuItems.vue` (+ `useNavUserIdentity.ts`) so the avatar button shares them; the menu gains a Settings entry. |
| `vite.config.ts` | Adds the Figtree web font. |
| `src/layouts/default/View.vue` | `main-layout--spotify` class and `<SpotifyRightPanel>`. |
| `src/layouts/default/PlayerSelect.vue` | Only swaps the `PopoverContent` import for `spotify/SpotifyPlayerPanelContent.vue`, which docks the same body in the right panel on wide screens; the docked panel stays open after a pick. The template is untouched, so upstream edits to it rebase cleanly. |
| `src/layouts/default/PlayerOSD/PlayerFullscreen.vue` | Only swaps the `PlayerVolume` import for `spotify/SpotifyFullscreenVolume.vue`: minus/plus buttons beside the volume slider on phones. |
| `src/layouts/default/PlayerOSD/Player.vue` | Desktop bar rearranged: heart next to the track, then queue button, speaker chip and volume on the right. The group button is reachable from the speakers panel. The timeline carries an `sp-bar-timeline` class so `theme.css` can lay it out like Spotify's (times beside a 4px bar). |
| `src/components/HomeWidgetRows.vue` | Recommendation rows pass through `localizeRecommendations` (one line), so untranslated server row names show in Danish. Row kind `spotify` (new releases / your playlists) with the usual drag and hide controls, `withSpotifyRows` around the default row ids, and `SpotifyOrderButton` in edit mode. |
| `src/layouts/default/PlayerOSD/useFullscreenQueue.ts` | Optional `isVisible` parameter so the docked panel can use the queue logic. The default behaviour is unchanged. |
| `src/helpers/player_queue.ts` | The queue button toggles the docked panel when it is available. |
| `src/components/navigation/AppSidebar.vue` | Spotify layout with a Home/Search card, a library card with playlists, and a plugins/system icon row. Edit mode and the mobile sheet stay upstream. "Discover" is labelled "Home". |
| `src/components/navigation/BottomNavigation.vue` | Tabs are Home, Search, Library and Speakers. |
| `src/plugins/router.ts` | `/library`, `/new-releases` and `/equalizer` routes. |
| `src/plugins/api/index.ts` | `playMediaResolver` hook in `playMedia` (a new release is swapped for its Spotify version just before playing). |
| `src/components/navigation/utils/getMenuItems.ts` | The Equalizer menu entry (`spotify/eq/menu.ts`), before Settings. |
| `src/views/settings/EditPlayerDsp.vue` | One import: the parametric EQ stage of a speaker's DSP opens `spotify/eq/EqFilterEditor.vue` instead of MA's editor. |
| `src/components/dsp/DSPParametricEQ.vue` | MA's own APO import knows LSC/HSC, reads cuts written without a gain (`spotify/eq/apoLine.ts`) and uses the Q it derives from BW. |
| `src/views/BrowseView.vue` | Back arrow in the toolbar inside a folder (`spotify/browseBack.ts`). |
| `src/views/HomeView.vue` | Toolbar replaced by `SpotifyHomeHeader`. The edit button moves into it. |
| `src/components/details/DetailHero.vue` | Tinted with the cover colour where upstream used the blurred cover. |
| `src/translations/en.json`, `da.json` | New `spotify.*` keys, with Danish translations. |
| `src/plugins/i18n.ts` | Merges `spotify/da-extra.json` (≈2000 Danish strings upstream lacks) and `spotify/da-overrides.json` (Playlister/Numre wording) into the Danish locale. |
| `src/composables/useThemePreference.ts` | "Auto" means the dark Spotify look instead of following the OS. Explicit light/dark still apply. |
| `tests/…` (BottomNavigation, DetailHero, useThemePreference) | Updated to the intended new behaviour, marked "Spotify layout:". |
| `deploy/`, `UPSTREAM_BASE` | `deploy-local.sh` puts this working copy straight on the server (push afterwards). `ma-ui-sync` script + systemd units that rebase/build/deploy when the server's frontend version changes (on failure the last working Spotify build is kept; `ON_FAIL=stock` for the old behaviour). |

## Design polish (Claude AI, 2026-11-21)

Only `theme.css`, the two files above and the translation files changed; no
API calls were added or removed.

- Player bar: black like the frame; centre column at most 722px with the
  transport above elapsed time, a 4px bar and the length on one line; the
  played part turns green on hover (only when seeking is possible). The
  volume wrapper no longer eats the free space, so queue, speaker chip and
  volume sit against the right edge at the same height as the track on the left.
- Sidebar: 38px rows, 20px icons, 15px bold labels, a green marker on the
  active row; disabled entries are quiet and inert. Plugins/Settings are
  rows with icon and label under a hairline instead of a loose icon row; the
  account card lost the empty band (the footer's bottom-bar reserve is
  zeroed, the sidebar already ends above the player bar). Collapsed rail kept.
- Shelves (Home and everywhere `EditorialShelf` is used, also on mobile):
  24px/800 titles, grey bold "Vis alle" on the baseline, the row filter only
  appears on hover/focus or while a filter is active, 36px between shelves,
  15px/13px card text, green 48px play disc over the artwork corner on hover.
  The old `.sp-home` rules matched nothing and are replaced.
- Statistics hero: dark #181818 card with a faint green glow, 48px total.
- Detail hero: round toolbar and action buttons.
- Mobile: tab bar edge to edge and flush with the bottom over a black fade,
  so nothing scrolls past under it; the mini player sits 8px in.
- `da-extra.json`: 472 Danish strings upstream added since the last sync
  (settings, Marketplace, AI, Home Assistant, ...).

## Spotify Home (Claude AI, 2026-11-21)

- New row "Nye udgivelser til dig" first under the shortcut tiles; see
  `newReleases.ts` / `useNewReleases.ts`. No server change: it only reads
  (`music/recommendations/items`, `music/artists/library_items`,
  `get_artist`, `artist_albums`). Uncached catalogs can take 20-50 s on a
  first build, so the row fills in as artists answer, and the result is
  cached for 12 h.
- Default order like Spotify: new releases, recently played ("Hop ind
  igen"), Mixed for you ("Lavet til dig"), your playlists, recent artists
  ("Dine yndlingskunstnere"), recently added albums, favourite radio, most
  played tracks, forgotten favourites, the rest, then players, statistics
  and genres. A saved order that lacks the new releases row gets it at the
  top (it is first in the default order, and mergeOrder puts a row without
  a default predecessor at index 0).
- Edit mode: "Brug Spotify-rækkefølge" rewrites the saved order to the
  above and switches those rows on.
- Danish names for the YouTube Music rows and Spotify wording for a few
  library rows in `da-overrides.json`.
- The header's colour fade no longer takes clicks from the first row.

## 2026-11-21 (Claude AI): Start radio, and new releases without Spotify

| File | Change |
|---|---|
| `src/spotify/startRadio.ts` (+test) | "Start radio" like Spotify's: fetches the server's `radio_playlist` for the item and plays it at once on the active speaker (replacing the queue), with a toast. |
| `src/layouts/default/ItemContextMenu.vue` | Two hooks: "Start radio" in the play menu and right above "Go to radio" in the item menu. |
| `src/spotify/useNewReleases.ts`, `newReleases.ts` (+test) | The new releases row asks only YouTube Music (mapped artist, else a YouTube Music name search), never Spotify or a library item the server would resolve through Spotify. Asking Spotify for 30 discographies per device locked the Spotify client IDs for 24 h and made every playback start wait for Spotify's rate limit. 2 calls at a time, stops when the catalog is slow, cache 24 h. |
| `src/translations/en.json`, `src/spotify/da-overrides.json` | `spotify.start_radio` / `radio_started` / `radio_failed`; Danish "Gå til sangradio/kunstnerradio/…" instead of "Vis endeløst mix …". |

## 2026-11-21 (Claude AI): phone layout edge to edge

| File | Change |
|---|---|
| `index.html` | `apple-mobile-web-app-status-bar-style: black-translucent` (+ capable): as a home-screen app on the iPhone the page draws under the status bar and the Dynamic Island instead of iOS painting a black band. |
| `src/spotify/theme.css` | Phone layout: no top padding on the frame; the page's first block (or a detail hero, inside its own backdrop) is padded by the island inset, and the home header colour reaches the top edge, with a light scrim for the status text. The tab bar sits at the very bottom with its surface over the home indicator and the tabs just above it (60 px + 55 % of the inset). |

## 2026-11-22 (Claude AI): Equalizer, and new releases played from Spotify

**New releases from Spotify.** `src/spotify/playFromSpotify.ts` (+test): the
row's albums are YouTube Music albums; when one is played (play button,
menu, album page) `api.playMedia` asks `playMediaResolver`, which does ONE
album search on the user's own Spotify instance at that moment and plays the
match (same title loosely, an artist in common), else the YouTube Music
album. Nothing is looked up in advance.

**Equalizer** (`src/spotify/eq/`). The EQ logic is ported to TypeScript from
the user's own desktop EQ project (filter math, APO/Peace/REW/AutoEQ import,
presets, "Lyder det forkert?", headroom/balance/Auto preamp, speaker delay,
preset files, AutoEQ lookup). It runs entirely on Music Assistant's own DSP:

| File | Purpose |
|---|---|
| `model.ts` | Bands (PK, LSC/HSC, HP/LP with 12–48 dB/oct and Linkwitz-Riley, NO, BP, AP, per ear), preamp and per-ear preamp, GraphicEQ, loudness, speaker distance/polarity, effects. |
| `biquad.ts` | RBJ biquads exactly as MA's server builds them, steep cuts as Butterworth sections, GraphicEQ curve. |
| `apoImport.ts`, `apoLine.ts` | Import/export of APO text; everything not imported is listed with a reason. |
| `chain.ts` | What plays (loudness, sections), headroom, Auto and balance preamp. |
| `fir.ts` | The EQ as an impulse response: the biquad cascade's own response (minimum phase, as APO plays it), GraphicEQ by frequency sampling to minimum phase (real cepstrum), delay as leading zeros, polarity as sign, a 32-bit float WAV. |
| `maDsp.ts` | To/from MA's `parametric_eq` (steep cuts collapse back into one band), the filters a speaker gets, merging into its chain (its other filters kept, DSP switched on), and the status. |
| `applyEq.ts`, `speakers.ts` | Upload of the IR (once per EQ, named `Equalizer: <name> #<hash>`; our unused ones are removed), saving each speaker (errors per speaker), status, and the group rule. |
| `useEqualizer.ts` | The EQ, presets and chosen speakers in the user preference `equalizer`. |
| `EqualizerView.vue`, `EqEditor.vue`, `EqGraph.vue`, `EqBandRow.vue`, `EqPresetBar.vue`, `EqImportButton.vue`, `EqExtras.vue`, `EqAutoEq.vue`, `EqSpeakerList.vue`, `EqFilterEditor.vue`, `menu.ts`, `download.ts` | The page, the editor (curve you drag, scroll for Q, double-click to add, undo/redo, sliders and fields per band), presets, import, placement/loudness/effects, AutoEQ, the speaker list, and the editor inside a speaker's DSP settings. |

Engine choice: an EQ that MA's `parametric_eq` can play (all band types but
band-pass/all-pass, any slope, per ear, loudness) goes to the speakers as
`parametric_eq` - exact at every sample rate and editable in the speaker's
own DSP settings. Band-pass/all-pass, GraphicEQ, speaker distance or
polarity switch to a convolution filter with the EQ's impulse response
(48 kHz, 4k–128k taps until it has rung out). MA plays it with
`afir=irnorm=1` after resampling the IR to the stream rate; irnorm
normalises the IR, so the filter's gain is set to put the designed level
back (exact at 48 kHz, close at other rates). Crossfeed, balance, stereo
width and dynamics (limiter/compressor/night) use MA's own filters, and are
only touched when "Læg også effekter på højttalerne" is on.

Why a user preference and not MA's DSP presets: DSP presets can only hold
MA filter values, not bands with slopes, GraphicEQ, speaker placement or the
preset names of this EQ. The preference is server-side, survives frontend
updates and follows the user on every device.

Groups: the page warns per speaker when MA turns DSP off - a speaker that
leads a group without multi-device DSP (Sonos S1 among them), or plays in
another speaker's group (helpers/audio.py `is_grouping_preventing_dsp`).
Group players themselves are not listed; their members are.

Not available for speakers (said on the page): live spectrum, EQ per app,
loudness that follows the volume, A/B and blind test, room correction from
REW measurements, virtual speakers, hearing test.

- 2026-11-21 (Claude AI): safety in the Equalizer – with no EQ saved yet the editor starts from the richest EQ a speaker already has (not a flat one), and "Apply to selected" asks before it replaces a speaker's own different EQ (`EqSpeakerList.vue`, `EqualizerView.vue`, texts `spotify.eq.replace_*`).

## 2026-11-22 (Claude AI): room measurement and automatic correction

"Mål rummet" (top of the Equalizer page and "Mål" per speaker) measures a
speaker in its room with the phone or a USB measurement microphone in the
browser and turns the result into an EQ. Code in `src/spotify/eq/measure/`:

| File | Purpose |
|---|---|
| `sweep.ts` | Exponential (Farina) log sweep 20 Hz–20 kHz, 9 s, −12 dBFS, faded, 1 s silence before and after; the same function writes `public/room-sweep-48k.wav` (48 kHz mono 16-bit, no tags) and gives the reference for the analysis at the microphone's rate. |
| `session.ts` | Plays the WAV as a plain URL from Music Assistant's own address (`internal_url`/`base_url` + `/room-sweep-48k.wav`, `QueueOption.PLAY` on that speaker). The builtin provider turns an untagged URL into a sound effect, which MA plays without volume normalization (`helpers/audio.py`), so the sweep is not levelled. Records 22 s, so 1–10 s of speaker/server delay does not matter. Switches the speaker's DSP off for the measurement when it has filters that cannot be modelled, and puts the exact original back in a `finally` (also kept in localStorage and restored on the next visit if the tab was closed). |
| `recorder.ts` | `getUserMedia` without echo cancellation, noise suppression or gain control, choice of microphone, level meter, recording via an AudioWorklet (script processor as fallback). Needs a secure context: over plain http the dialog explains it instead. |
| `analysis.ts` | Deconvolution by regularised spectral division (finds the start itself, so any delay works), 0.8 s window, 1/12 octave smoothing in the bass widening to 1/3 octave from 2 kHz, signal/noise and clipping checks, power average of 1–5 positions, UMIK-style calibration files. |
| `dspResponse.ts` | The response of the speaker's current DSP (parametric EQ, tone control, high/low pass), taken out of the result; anything else asks for DSP off. |
| `autofit.ts` | Target curves (room curve, flat, own bass/treble) and the automatic fit: up to 10 peak bands, in the room range (≤500 Hz) mostly cuts, boosts ≤ +3 dB and never in the speaker's own roll-off; above that broad ±3 dB only, nothing above 12 kHz. |
| `RoomMeasureDialog.vue`, `MeasureResult.vue`, `MeasureGraph.vue`, `MeterBar.vue` | The guided flow (speaker, microphone, calibration, positions, warnings, one position after the other with quality feedback) and the result: measured, target and expected curves, target and "new EQ / on top of the current EQ", into the editor. |

The smoothed measurement (240 points) is stored per speaker in the
`equalizer` user preference (`measurements`) and can be shown again.
Tests: `measure.test.ts` (sweep and the public file, deconvolution of a
synthetic room with delay and noise within 1 dB from 35 Hz to 16 kHz,
quality checks, averaging, calibration, DSP model, auto fit). The whole flow
was run in headless Chrome against the mock server with a fake microphone
playing the sweep through a synthetic room. Note: Music Assistant lists the
files of the frontend folder when it starts, so the sweep is served after
the server has been restarted with this frontend.

- 2026-11-22 (Claude AI): EQ band selects (type, slope) without vertical padding and with line height = height, so the text is not clipped on iPhone (`EqBandRow.vue`).
| `install/` | `install.sh` + guide: installs a release on any Docker server (picks the one for that server's frontend version). |
