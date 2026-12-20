# Room scenes

<!-- Claude AI, 2026-12-20. -->

One tap sets which rooms play, how loud, with which room version (EQ) and what. A section of the
house page (`section.ts`, `/house/scenes`).

| File                                                                                                                      | Purpose                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `data.ts`                                                                                                                 | The saved format (user preference `equalizer_scenes`, `v: 1`): read safely, unknown fields kept.                    |
| `store.ts`                                                                                                                | `scenesState` and `updateScenes`: every change is made to what the server has at that moment.                       |
| `run.ts`                                                                                                                  | `planScene` (what has to happen, from the players as they are) and `runScene` (doing it room by room); `roomLimit`. |
| `useSceneRun.ts`                                                                                                          | Starting a scene from the page: asks first when someone else listens (`../owner.ts`), shows progress, toasts.       |
| `presets.ts`                                                                                                              | The DSP presets Home Assistant applies: one per room version used, the same DSP `putOn` would give the speaker.     |
| `homeassistant.ts`                                                                                                        | The scene as a Home Assistant script.                                                                               |
| `ScenesSection.vue`, `SceneCard.vue`, `SceneEditor.vue`, `SceneRoomRow.vue`, `SourcePicker.vue`, `SceneHomeAssistant.vue` | The page.                                                                                                           |

## A run

In this order, each step for every room before the next step; a room that fails is left out of
the later steps, the others go on:

1. Rooms in another group (following another player, leading others, or in a group player) are
   ungrouped. A room that already follows the scene's leader stays.
2. When the scene plays together, the first room leads: the others join it with `set_members`,
   but only rooms in its `can_group_with`; the rest play on their own. Followers of the leader
   that are not in the scene are taken out.
3. The volume per room. Music Assistant holds it at the room's `max_volume`; the run says so.
4. The sound: skipped when the speaker already plays that version, when evening mode is on
   (evening mode keeps its sound), and for users without `config.players.write`. Otherwise
   `putOn` from `rooms/applyRoom.ts`.
5. `play_media` with `replace` on the leader (and each room playing on its own), or on every room.
   No source keeps what plays.
6. With "stop the other rooms": players outside the scene that play are stopped.

## The volume rule

The room's limit is Music Assistant's `max_volume`. While evening mode holds a lower limit
(`eveningState.limits[id]` with `set` equal to the stored value), the room's limit is that
record's `before`. The editor shows it, read only, with the rule in plain words.

## Home Assistant

See [`homeassistant/README.md`](homeassistant/README.md). The script only uses
`rest_command.music_assistant_command` (set up as for evening mode) and Music Assistant's player
ids, so nothing has to be picked in Home Assistant.
