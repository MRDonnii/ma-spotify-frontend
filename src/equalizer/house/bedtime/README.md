# Bedtime

<!-- Claude AI, 2026-12-20. -->

One big button per child or room ("Good night …") starts the evening's stories.

- **A setup** (user preference `equalizer_bedtime`, `v: 1`): a name, one or more rooms (several
  play together, led by the first), up to three things to play (playlist, album, podcast,
  audiobook, podcast episode, radio, found by a search), the volume, how each one starts and the
  sleep timer.
- **How a choice starts:** a playlist or album shuffled, from the start, or on from the track it
  was at (the room's queue still holds it, or the track noted when it was started last); a podcast
  with the next episode not heard to the end, or its newest; an audiobook or episode where it
  stopped. Music Assistant keeps that progress per user.
- **Tonight:** the first choice, or with "change every night" the next one in turn on a new night
  and the same one again on the same night (a night runs from noon to noon). "Choose story" plays
  another.
- **Running it** uses the scenes' steps (`scenes/run.ts`): out of other groups, together, volume.
  It never sets the sound, so a room's EQ and evening mode stay; the volume counts within the
  room's limit. Someone else listening in one of the rooms is asked about first. Then the music
  plays and the sleep timer (`../sleep`) starts with the volume just set as the one to go back to.
- **Per user:** Music Assistant keeps preferences per user. A user who may manage users can copy
  the setups to another user (`copy.ts`); Music Assistant replaces that user's preferences as a
  whole, so they are read fresh and only `equalizer_bedtime` changes. Others are told to make their
  own or ask an administrator.
- **Home Assistant:** each setup gives a script to paste (`homeassistant.ts`), through the same
  `rest_command` as the scenes. Its field `story` picks a choice; empty, it takes tonight's by the
  date. It uses Music Assistant's sleep timer, without the fade.
- **Play as** (`playas.ts`, `usePlayAs.ts`): a setup plays as a Music Assistant user, chosen from
  the users every member may see, or by default as the person of the first of its rooms that has
  one (`people` in the preference, set from the editor). The commands then carry `user`, so that
  user's own music account streams and their history and progress are kept; Music Assistant picks
  the account from who may use which source, so no account is chosen here. Playing as someone
  else needs the scope `users.impersonate` (an administrator); without it the setup says so and
  plays as the signed-in user. The user must also be allowed the room (their player filter),
  which the editor warns about when it can read the users. The Home Assistant script sends the
  same `user`, which works when the token's user is an administrator.
- **Suggestions for new stories** (`suggest.ts`, `suggestApi.ts`, `useSuggestions.ts`, the words
  in `suggestWords.ts`): searches tracks with Danish search words for the setup's age (nothing
  scary under 9), for the user it plays as and on their own streaming accounts where known, and
  leaves out what the setup's playlists hold (by the service's item id and by name), clips under
  three minutes, songs and titles plainly not Danish. 5-10 are shown with cover and length; listen
  plays one in the active room, "add to list" puts it in one of Music Assistant's own playlists
  (by the service's name when the account it was found on is someone else's, since Music
  Assistant leaves out a uri of a source the user may not see). What was shown or declined is kept
  in the setup and never suggested again; it searches by itself at most once a week.
