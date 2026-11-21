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
| `SpotifySpeakerChip.vue` | "Spisestue +2" chip in the player bar. It opens the speakers panel or the upstream popout. |
| `SpotifyHomeHeader.vue` | Greeting, 2×4 shortcut tiles (recently played) and the "Your playlists" shelf. The header gradient takes the artwork colour. |
| `SpotifyShortcutTile.vue` | One shortcut tile with a hover play button. |
| `SpotifyPlaylistList.vue` | Virtualised library playlists list for the sidebar and the library page, with lazy images. |
| `SpotifyLibraryView.vue` | Mobile "Your Library" page (route `/library`). |
| `useLibraryPlaylists.ts` | Shared, event-refreshed library playlists. |
| `artworkColor.ts` (+test) | Dominant artwork colour, sampled on a 24 px canvas and cached. |
| `greeting.ts` (+test) | Time-of-day greeting key. |
| `recommendationTitles.ts` (+test) | Danish names for the server's built-in Home rows ("Favorite Radio stations", "Most Played Tracks", "Your all-time favorites", ...), found by translation_key or by their English text. Rows a server or provider already localized are left alone. Added by Claude AI. |
| `localizeRecommendations.ts` | Applies `recommendationTitles` with the active locale; called once where Home loads its rows. Added by Claude AI. |
| `SpotifyProfileButton.vue` | Round account button at the top right of Home and Library: the user menu (Profile, Settings, Statistics, Edit menu, Tour, Log out; on mobile also the full upstream menu sheet). |

## Changed upstream files

| File | Change |
|---|---|
| `src/main.ts` | Imports `spotify/theme.css`. |
| `src/components/navigation/NavUser.vue` | Menu entries moved to the new `NavUserMenuItems.vue` (+ `useNavUserIdentity.ts`) so the avatar button shares them; the menu gains a Settings entry. |
| `vite.config.ts` | Adds the Figtree web font. |
| `src/layouts/default/View.vue` | `main-layout--spotify` class and `<SpotifyRightPanel>`. |
| `src/layouts/default/PlayerSelect.vue` | Panel body is a reusable template. On wide screens it teleports into the right panel instead of the popover, and stays open after a speaker is picked. |
| `src/layouts/default/PlayerOSD/Player.vue` | Desktop bar rearranged: heart next to the track, then queue button, speaker chip and volume on the right. The group button is reachable from the speakers panel. The timeline carries an `sp-bar-timeline` class so `theme.css` can lay it out like Spotify's (times beside a 4px bar). |
| `src/components/HomeWidgetRows.vue` | Recommendation rows pass through `localizeRecommendations` (one line), so untranslated server row names show in Danish. |
| `src/layouts/default/PlayerOSD/useFullscreenQueue.ts` | Optional `isVisible` parameter so the docked panel can use the queue logic. The default behaviour is unchanged. |
| `src/helpers/player_queue.ts` | The queue button toggles the docked panel when it is available. |
| `src/components/navigation/AppSidebar.vue` | Spotify layout with a Home/Search card, a library card with playlists, and a plugins/system icon row. Edit mode and the mobile sheet stay upstream. "Discover" is labelled "Home". |
| `src/components/navigation/BottomNavigation.vue` | Tabs are Home, Search, Library and Speakers. |
| `src/plugins/router.ts` | `/library` route. |
| `src/views/HomeView.vue` | Toolbar replaced by `SpotifyHomeHeader`. The edit button moves into it. |
| `src/components/details/DetailHero.vue` | Tinted with the cover colour where upstream used the blurred cover. |
| `src/translations/en.json`, `da.json` | New `spotify.*` keys, with Danish translations. |
| `src/plugins/i18n.ts` | Merges `spotify/da-extra.json` (≈2000 Danish strings upstream lacks) and `spotify/da-overrides.json` (Playlister/Numre wording) into the Danish locale. |
| `src/plugins/vuetify.ts` | Primary colour is the Spotify green. |
| `src/composables/useThemePreference.ts` | "Auto" means the dark Spotify look instead of following the OS. Explicit light/dark still apply. |
| `tests/…` (BottomNavigation, DetailHero, useThemePreference) | Updated to the intended new behaviour, marked "Spotify layout:". |
| `deploy/`, `UPSTREAM_BASE` | `ma-ui-sync` script + systemd units that rebase/build/deploy when the server's frontend version changes (fallback: stock frontend). |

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
