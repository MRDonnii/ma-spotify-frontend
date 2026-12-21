# Family music (`/house/family`)

<!-- Claude AI, 2026-12-21. -->

A row on the front page, named after the chosen members ("Ana and Bo's music and stories"), and a
tab per member on the house page, with everything that is theirs. Meant for parents who want to
play the children's music, which lives on the children's own music accounts, private to them.

- **What is shown** (`items.ts`): per member, read as that member (`api.ts`): their own playlists
  (a Music Assistant playlist they own, one they like, or one on a music account they own), the
  home's Music Assistant playlists they can see whose names sound like bedtime, their liked songs
  as one item, the albums, podcasts and audiobooks they like, and the choices of the signed-in
  user's bedtime setups that play as them. An item several members have is shown once, with all
  their letters. Order: bedtime, liked songs, playlists, the rest.
- **Read as the member:** the listing commands get the argument `user` (Music Assistant's
  impersonation), so playlists only on the member's own account and their own likes are listed.
  This needs the scope `users.impersonate` (an administrator). Without it the row is not shown and
  the house page says why. What is read is kept for the session; "Refresh" reads it again.
- **Playing** (`play.ts`): the play button plays the item as its member (the tab's member, else
  the first) in the room chosen now, with `player_queues/play_media` and `user`, as bedtime does,
  so the member's own account streams and their history is kept. Liked songs play as the list of
  their liked tracks.
- **Opening:** a tap opens the item's own page when Music Assistant gives it to the signed-in user;
  otherwise (a playlist private to the member, liked songs) a read-only list read as the member
  (`FamilyTrackList.vue`, `?member=<id>&open=<uri or liked>`), where Play, Shuffle and each line
  play as the member.
- **Choosing who** (`FamilySetup.vue`, user preference `equalizer_family`, `v: 1`): the members,
  a colour and one or two letters each, and the row's name. Until chosen, the default is the
  enabled users without admin rights who own a streaming account (read from the users and music
  accounts, which an administrator can read); else nobody. An administrator can copy the choice to
  another user (`copy.ts`).
- **Front page:** `FamilyHomeRow.vue`, added by one hook in `src/views/HomeView.vue` (marked
  `Equalizer:`), hidden while the home screen is edited.
