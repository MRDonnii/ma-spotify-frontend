# Bedtime

<!-- Claude AI, 2026-12-20. -->

One big button per child or room ("Good night …") starts the evening's stories.

- **A setup** (user preference `equalizer_bedtime`, `v: 1`): a name, one or more rooms (several
  play together, led by the first), up to three things to play (playlist, album, podcast,
  audiobook, podcast episode, radio, found by a search), the volume, how each one starts and the
  sleep timer.
- **How a choice starts:** a playlist or album something new each night (below), shuffled, from
  the start, or on from the track it was at (the room's queue still holds it, or the track noted
  when it was started last); a podcast with the next episode not heard to the end, a new episode
  each night, or its newest; an audiobook or episode where it
  stopped. Music Assistant keeps that progress per user.
- **Tonight:** the first choice, or on a new night the next one in turn ("change every night") or a
  random one that is not last night's ("random of the choices"), and the same one again on the
  same night (a night runs from noon to noon). "Choose story" plays another.
- **Something new each night** (`nightly.ts`, `nightlyApi.ts`; the default for a playlist or album):
  the list is read for the user it plays as and it starts at a random story the setup has not
  started with in the last 14 nights (in a shorter list: the one started longest ago), then goes
  on in order, with the top of the list added after its end. Numbered parts of one story ("part
  2", "kapitel 3", "2/3") in a row start only at the first. A podcast starts a random episode that
  user has not heard to the end (Music Assistant's `fully_played`) and not started lately. What
  was started is kept in the choice (`started`, the last 60), one per night, so pressing again the
  same night starts the same. When the list cannot be read it plays shuffled; a start Music
  Assistant does not find plays shuffled too. The Home Assistant script remembers nothing, so
  there it plays shuffled.
- **Get started** (`start.ts`, the words in `startWords.ts`, `useBedtimeStart.ts`): with no setup
  yet, or on request, proposes a button for each room that has a person or the name of a user and
  no button yet: the library's playlists, podcasts and audiobooks whose names sound like bedtime,
  the ones that can play for that user first, the best three picked; one tap makes them.
- **Can it play?** (`access.ts`, `useChoiceAccess.ts`): a choice on a streaming account the user
  it plays as may not use (their provider filter, readable by an administrator) is marked in the
  editor, on the card and in "Get started". A playlist needs that very account; a podcast, album
  or audiobook any account of the service. Unknown means no warning.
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
