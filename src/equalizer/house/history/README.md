# History (`/house/history`)

What has played: when, in which room, with a search on title and artist. Claude AI, 2026-12-20.

- **Only your own plays.** `statistics/play_history` always gives the signed-in user's plays,
  newest first, repeats included, every media type (also podcast episodes). It has `offset`,
  `limit` and `played_after_timestamp`, nothing else, and its rows carry no time, room or artists.
- **The time** of each play is found from "played after" alone (`timeline.ts`): the filter keeps
  a prefix of the newest-first list, so asking how many plays of a page lie after a moment splits
  the page in two; halving the window gives each time to the minute. Both halves are asked at
  the same time, at most 6 requests at once (`source.ts`). A page of 50 takes a few hundred small
  requests. Plays newer than the end of a period are counted first and skipped by `offset`.
- **The room** comes from `music/recently_played_items` per queue (`queue_id`, `fully_played_only:
false`). Music Assistant keeps one row per song and user with the room of its latest play, so
  only a song's newest play in the list gets a room; songs played again after the period are
  left out. Older plays show "Room not known"; a queue that is no longer a player shows "Removed
  speaker". Songs whose ids differ between the two lists are matched by type and name, unless
  that name was last heard in two rooms.
- **Rows:** one per song per day; a song played more than once that day says "played 2 times".
  The artists come from the song itself (`music/item_by_uri`, cached), so the search finds them
  as they arrive. With a room or a search the list loads on by itself until enough shows, up to
  1000 plays, and then asks.
- **Play** uses the speaker in use, else the room the song played in, else the frontend's own
  choice of speaker; the "more" menu is the frontend's own (add to the queue, go to the artist or
  album). Every play gives a toast.

Files: `section.ts`, `HistoryView.vue` (filters, days, loading more), `HistoryRow.vue`,
`useHistory.ts`, `timeline.ts` (pure: times, periods, rooms, days, search), `source.ts`
(requests), `names.ts` (room names, times; also used by `wrapped/`), `i18n/`. Tests:
`history.test.ts`.
