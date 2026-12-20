# Wrapped (`/house/wrapped`, "Jeres år")

The period's music in big cards. Claude AI, 2026-12-20.

- **Built on Music Assistant's statistics:** `top_items` (songs, artists, albums),
  `listening_time` (minutes by artist; added up for the total, its length is the number of
  artists, at most 500), `listening_activity` (busiest weekday and hour, nights, weekends) and
  `plays_over_time` (plays and the busiest day). The periods are the server's: today, the last 7,
  30 or 365 days and all time, rolling. The server has no period with an end, so there is no
  "last month" or chosen month.
- **People:** the signed-in user by default. With the scope `users.impersonate` (needed by the
  server for other users' statistics) the frontend's own user picker shows, as on the statistics
  page.
- **Only for the signed-in user alone,** as only their own play history has them: the first song
  of the period (the oldest play after its start, found by counting, see `history/timeline.ts`),
  the top room and the choice of a room. A room comes from `music/recently_played_items` per
  queue, which remembers the room of a song's latest play only: the top room is the one with the
  most different songs heard there last, and a room's top list ranks those songs by their plays
  everywhere. The page says so.
- The full page with charts is upstream's statistics view; the link at the bottom keeps the
  period and people.

Files: `section.ts`, `WrappedView.vue` (choices and cards), `WrappedList.vue` (a numbered top
list), `useWrapped.ts` (loading), `wrapped.ts` (pure: period start, rhythm, top room, a room's
songs, minutes, facts), `i18n/`. Tests: `wrapped.test.ts`.
