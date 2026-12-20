# Move the music here, with Home Assistant

<!-- Claude AI, 2026-12-20. -->

_(Dansk længere nede)_

With this blueprint the music follows you: when a motion sensor sees someone in a room, and nobody
has been in the room where the music plays for a while, the music moves to the new room, with its
queue and where it got to. It uses the Music Assistant integration's own action
`music_assistant.transfer_queue`; no extra integration or token is needed.

## When it moves, and when not

- Only while the on/off switch (a toggle helper) is on.
- Only when one of the chosen speakers plays and this room's speaker does not.
- Only from a room whose area has motion, occupancy or presence sensors, all off for at least the
  chosen minutes (default 5). A speaker without an area, or an area without such sensors, is never
  taken from.
- Never in the quiet hours (default 22:00 to 07:00).
- Not again within the chosen minutes after the last move (default 10).

## Setting it up

1. **The blueprint:** save `move-music-here.yaml` as
   `blueprints/automation/music_assistant/move-music-here.yaml` in Home Assistant's config folder
   (the house page has a _Save the blueprint_ button), then Developer tools → YAML → reload
   automations.
2. **Areas:** give every speaker and every motion sensor an area (Settings → Areas), so Home
   Assistant knows which sensors belong to which speaker's room.
3. **The switch:** Settings → Devices & services → Helpers → Create helper → Toggle, for example
   "Music follows me".
4. **One automation per room:** on the house page (Whole house → Move the music) fill in the form
   and press _Copy the automation_. In Home Assistant make a new automation, ⋮ → Edit in YAML, paste,
   switch back to the visual editor and pick the entities where it says `CHANGE_ME`: the room's
   sensors, its speaker, the speakers the music may come from, and the switch. Or make it from the
   blueprint directly: Settings → Automations → Blueprints → _Move the music here_.

## Example

```yaml
alias: Move the music to the kitchen
use_blueprint:
  path: music_assistant/move-music-here.yaml
  input:
    motion_sensors:
      - binary_sensor.CHANGE_ME
    room_player: media_player.CHANGE_ME
    source_players:
      - media_player.CHANGE_ME
      - media_player.CHANGE_ME
    empty_minutes: 5
    quiet_from: "22:00:00"
    quiet_to: "07:00:00"
    gap_minutes: 10
    enabled_switch: input_boolean.CHANGE_ME
```

---

# Flyt musikken hertil, med Home Assistant

Med dette blueprint følger musikken med dig: når en bevægelsessensor ser nogen i et rum, og der
ikke har været nogen i det rum, hvor musikken spiller, i et stykke tid, flytter musikken til det
nye rum med sin kø og dér, hvor den var nået til. Det bruger Music Assistant-integrationens egen
handling `music_assistant.transfer_queue`; der skal ikke bruges nogen ekstra integration eller nøgle.

## Hvornår den flytter, og hvornår ikke

- Kun når tænd/sluk-kontakten (en hjælper af typen kontakt) er tændt.
- Kun når en af de valgte højttalere spiller, og dette rums højttaler ikke gør.
- Kun fra et rum, hvis område har bevægelses-, tilstedeværelses- eller belægningssensorer, der
  alle har været slukket i mindst de valgte minutter (standard 5). En højttaler uden område, eller
  et område uden sådanne sensorer, tages der aldrig fra.
- Aldrig i de stille timer (standard 22:00 til 07:00).
- Ikke igen inden for de valgte minutter efter sidste flytning (standard 10).

## Sådan sættes det op

1. **Blueprintet:** gem `move-music-here.yaml` som
   `blueprints/automation/music_assistant/move-music-here.yaml` i Home Assistants config-mappe
   (siden Hele huset har en knap _Gem blueprintet_), og genindlæs automatiseringer under
   Udviklerværktøjer → YAML.
2. **Områder:** giv hver højttaler og hver bevægelsessensor et område (Indstillinger → Områder),
   så Home Assistant ved, hvilke sensorer der hører til hvilken højttalers rum.
3. **Kontakten:** Indstillinger → Enheder og tjenester → Hjælpere → Opret hjælper → Kontakt, fx
   "Musikken følger mig".
4. **Én automatisering pr. rum:** udfyld formularen på siden Hele huset → Flyt musikken, og tryk
   _Kopiér automatiseringen_. Lav en ny automatisering i Home Assistant, ⋮ → Redigér i YAML, indsæt,
   skift tilbage til den visuelle editor og vælg enhederne dér, hvor der står `CHANGE_ME`: rummets
   sensorer, dets højttaler, højttalerne musikken må komme fra, og kontakten. Eller lav den direkte
   fra blueprintet: Indstillinger → Automatiseringer → Blueprints → _Move the music here_.
