# Who plays where (`/house/now`)

One card per room, live from Music Assistant's players and queues: whether it plays, what (title,
artist, cover) and who started it, its volume, the speakers that play along with it, a button to
control the room and a link to its room page.

- `rooms.ts`: the rooms. A speaker that follows another one, or plays in a group player, is listed
  under it. A group player is a room only while it plays or holds speakers. Hidden and disabled
  players are left out. What plays comes first, the unavailable last.
- `nowPlaying.ts`: title, artist and image (the player's `current_media`, or the queue's current
  item), and the user noted on the current queue item (`userid`).
- `useNames.ts`: user ids to names, through `../owner.ts`, once per session. The signed-in user is
  "you", a missing id "unknown".
- `takeover.ts`: `watchTakeOver()`, started from `App.vue`, warns with a toast when the user picks a
  speaker someone else is playing on right now: what they start replaces that music. Once per
  speaker and person in a session, and not for the speaker the app opens with.

Music Assistant notes the user on every queue item: the user, or the token's user, that started
it. Who uses which token is not known to the app, so a play started from Home Assistant shows the
token's user.
