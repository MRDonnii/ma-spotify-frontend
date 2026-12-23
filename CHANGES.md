# Spotify-style UI – changes against upstream

Branch `design` is based on upstream tag `2.17.408`. It is a UI/UX reskin only: no API calls were
added or removed, and the server is not touched.

To keep rebases cheap, new code lives in `src/spotify/` and the upstream files
only get small hooks. When rebasing, conflicts can only come from the files in
the second table.

## New files (`src/spotify/`)

| File | Purpose |
|---|---|
| `theme.css` | Global skin: black frame, rounded `#121212` panels, green accent, Figtree font, sidebar cards, chips, tinted detail hero, mobile tab fade. Overrides shadcn and Vuetify theme variables. |
| Light theme | The `:root:not(.dark)` block in `theme.css` gives the light values of the `--sp-*` variables (grey frame, white panels, a darker green for text). Components read the variables, never fixed colours. "Auto" follows the device, like upstream. |
| `panel.ts` | State of the docked right panel (queue / speakers). The speakers tab reuses `store.showPlayersMenu`, so every existing trigger keeps working. |
| `SpotifyRightPanel.vue` | Right panel with Kø/Højttalere tabs. It floats over the page below 1300 px. |
| `SpotifyQueuePanel.vue` | Virtualised queue list. It reuses `useFullscreenQueue`, `QueueListItem` and `QueueModeBanner`, including drag reorder and item menus. |
| `SpotifySpeakerChip.vue` | "Living room +2" chip in the player bar. It opens the speakers panel or the upstream popout. |
| `SpotifyHomeHeader.vue` | Greeting, 2×4 shortcut tiles (see `shortcuts.ts`) and the "Your playlists" shelf. The header gradient takes the artwork colour. |
| `shortcuts.ts` (+test) | Picks the shortcut tiles like Spotify: the lists, albums, artists, stations and podcasts the user starts most, newer starts counting more, and always the last three started. No single tracks; every source alike. From one `statistics/play_history` call (90 days); someone with little history gets the rest from `recents.ts`, then the library's playlists. Claude AI, 2026-12-21. |
| `recents.ts` (+test) | What the user started last, to fill up the shortcut tiles: playlists, albums, artists, stations, podcasts, books, and a track only when it was started on its own, newest first, no duplicates. One `music/recently_played_items` call with `user_initiated_only` (the server marks the started container, not the tracks that follow it); a server without that filter gets contexts first, filled up with tracks. Claude AI, 2026-12-21. |
| `SpotifyShortcutTile.vue` (+test) | One shortcut tile with a hover play button. The one the chosen speaker plays from shows moving bars, and its button pauses and goes on. |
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
| `src/plugins/api/index.ts` | `playMediaResolver` hook in `playMedia` (a new release is swapped for its Spotify version just before playing). |
| `src/views/BrowseView.vue` | Back arrow in the toolbar inside a folder (`spotify/browseBack.ts`). |
| `src/views/HomeView.vue` | Toolbar replaced by `SpotifyHomeHeader`. The edit button moves into it. |
| `src/components/details/DetailHero.vue` | Tinted with the cover colour where upstream used the blurred cover. |
| `src/translations/en.json`, `da.json` | New `spotify.*` keys, with Danish translations. |
| `src/plugins/i18n.ts` | Merges `spotify/da-extra.json` (≈2000 Danish strings upstream lacks) and `spotify/da-overrides.json` (Playlister/Numre wording) into the Danish locale. |
| `src/views/PartyDashboardView.vue`, `src/views/DashboardNowPlayingView.vue` | Use the app's own `isDark`. They had a colour mode of their own that followed the device: on a light PC, opening party mode turned half of a dark app white. Party artwork has a dark base under its white text. |
| `tests/…` (BottomNavigation, DetailHero) | Updated to the intended new behaviour, marked "Spotify layout:". |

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


**New releases from Spotify.** `src/spotify/playFromSpotify.ts` (+test): the
row's albums are YouTube Music albums; when one is played (play button,
menu, album page) `api.playMedia` asks `playMediaResolver`, which does ONE
album search on the user's own Spotify instance at that moment and plays the
match (same title loosely, an artist in common), else the YouTube Music

## 2026-12-21 (Claude AI): volume per speaker in a group

| File | Change |
|---|---|
| `src/spotify/groupVolume.ts` (+test) | The group a player's volume belongs to (itself when it leads or is a group player, else the leader it is synced to or its active group) and that group's speakers with a volume of their own, by name. |
| `src/spotify/SpotifyGroupVolumePanel.vue` | "Lydstyrke pr. højttaler": the whole group on top (green, `group_volume`, the server moves every speaker), then a row per speaker with name, mute button, slider and level (`volume_set` / `volume_mute`). Reuses `PlayerVolume`, so it updates live and keeps its touch handling. |
| `src/spotify/SpotifyGroupVolumeButton.vue` | Shown only while the player is in a group: a popout over the bar on wide screens, a bottom sheet on phones. Icon in the bar, labelled pill in the fullscreen player. |
| `src/spotify/SpotifyMemberVolume.vue` | A ticked speaker's own volume under its row in the group pickers; it appears the moment the box is ticked. |
| `src/spotify/useExpandedGroupVolumes.ts` (+test) | The speakers list opens each group's per-speaker volumes by itself (on open, when a group forms, when its picker closes); the chevron still folds them. |
| `src/spotify/SpotifyFullscreenVolume.vue` | The pill under the slider; the hidden tap-the-slider popout is off, so a tap sets the volume. |
| `src/layouts/default/PlayerOSD/Player.vue` | The button beside the speaker chip; the bar slider's hidden popout is off. It stays when the slider is hidden below 1100 px. |
| `src/layouts/default/PlayerOSD/PlayerBarMobileVolumeSheet.vue` | Only swaps the `PlayerVolumePanel` import for `SpotifyGroupVolumePanel` (the mini player's sheet). |
| `src/layouts/default/PlayerSelect.vue` | One call to `useExpandedGroupVolumes` (script only). |
| `src/components/PlayerGroupMemberRow.vue`, `PlayerGroupMembers.vue` | `showVolume` prop (fragment root, the label is unchanged); the group pickers pass it, the "add group" dialog does not. |
| `tests/components/VolumeControl.test.ts` | Two counts updated: an open picker now also lists each ticked speaker's volume. |
| `src/translations/en.json`, `src/spotify/da-overrides.json` | `spotify.group_volume`, `group_volume_all`, `group_volume_count`. |
