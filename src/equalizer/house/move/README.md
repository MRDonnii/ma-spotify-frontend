# Move the music

<!-- Claude AI, 2026-12-20. -->

Move what plays (queue, position, settings) to another room with one tap, or by itself when
someone walks into a room. Uses Music Assistant's queue transfer through
`src/helpers/queue_transfer.ts` (`isQueueTransferTarget`, `transferQueue`): the new room plays on
where the music got to, and the old room is stopped and cleared.

| File                                                       | Purpose                                                                                                              |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `sources.ts`                                               | Which rooms the music can come from (`moveSources`) and go to (`movable`, `moveTargets`).                            |
| `useMove.ts`, `MoveConfirm.vue`                            | The move, asking first when someone else listens in either room (`../owner.ts`).                                     |
| `MoveHere.vue`                                             | On a room's page (`rooms/RoomPage.vue`): "Move the music here from …", or a short list.                              |
| `MoveMusicButton.vue`                                      | In the full-screen player (rendered by `EqPlayerButton.vue`): a sheet of rooms. For everyone with `players.control`. |
| `MoveSection.vue`, `MoveForm.vue`, `MoveHomeAssistant.vue` | The house page's section (`/house/move`): move now, and the automation by motion.                                    |
| `settings.ts`                                              | The form (user preference `equalizer_move`, `v: 1`) and the automation made from it.                                 |
| `homeassistant/move-music-here.yaml`                       | The Home Assistant blueprint; guide in [`homeassistant/README.md`](homeassistant/README.md).                         |

A source is a room that plays, leads what it plays (no follower, not in a group player), is shown,
has something current in its queue and can hand it to the target. One button per queue.
