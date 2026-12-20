# Speaker check with Home Assistant

_(Dansk længere nede)_

The speaker check page only looks while it is open. With this blueprint Home Assistant keeps an
eye on the speakers all the time and tells you when one has been unavailable for some minutes,
and (if you want) takes the message away again when it is back.

It only uses Home Assistant's own Music Assistant integration: each speaker is a `media_player`
entity. No token and no `rest_command` are needed.

## Setting it up

1. **Add the blueprint:** save `speaker-check.yaml` as
   `blueprints/automation/music_assistant/speaker-check.yaml` in Home Assistant's config folder,
   and reload automations (Developer tools → YAML → Automations).
2. **Make the automation:** either in Settings → Automations → Create automation → from the
   blueprint _Music Assistant - speaker dropped out_, or press _Copy automation_ on the speaker
   check page and paste it into a new automation in YAML mode. Replace each
   `media_player.CHANGE_ME` with the speaker's entity (the comment after it says which one).
3. **Choose the message.** By default it is a notification in Home Assistant. To get it on your
   phone, change _What to do when a speaker is gone_ to, for example:

   ```yaml
   - action: notify.mobile_app_CHANGE_ME
     data:
       title: Speaker dropped out
       message: "{{ speaker }} has not been available for {{ minutes }} minutes."
   ```

| Setting              | Meaning                                                         |
| -------------------- | --------------------------------------------------------------- |
| Speakers             | The speakers to keep an eye on.                                 |
| Minutes away         | How long one must be unavailable before you hear about it (10). |
| Tell when it is back | Runs _What to do when it is back_ after a drop that long.       |
| What to do …         | Any actions. `{{ speaker }}` is the speaker's name.             |

Example of a filled-in automation:

```yaml
alias: Speaker dropped out
use_blueprint:
  path: music_assistant/speaker-check.yaml
  input:
    speakers:
      - media_player.CHANGE_ME # Kitchen
      - media_player.CHANGE_ME # Living room
    minutes: 10
    tell_when_back: true
```

---

# Tjek højttalerne med Home Assistant

Siden _Tjek højttalerne_ kigger kun, mens den er åben. Med dette blueprint holder Home Assistant
øje med højttalerne hele tiden og siger til, når en har været væk i nogle minutter, og fjerner
(hvis du vil) beskeden igen, når den er tilbage.

Det bruger kun Home Assistants egen Music Assistant-integration: hver højttaler er en
`media_player`. Der skal ikke bruges token eller `rest_command`.

## Sådan sættes det op

1. **Læg blueprintet ind:** gem `speaker-check.yaml` som
   `blueprints/automation/music_assistant/speaker-check.yaml` i Home Assistants config-mappe, og
   genindlæs automatiseringer (Udviklerværktøjer → YAML → Automatiseringer).
2. **Lav automatiseringen:** enten under Indstillinger → Automatiseringer → Opret
   automatisering → fra blueprintet _Music Assistant - speaker dropped out_, eller tryk
   _Kopiér automatisering_ på siden _Tjek højttalerne_ og sæt den ind i en ny automatisering i
   YAML-tilstand. Skift hver `media_player.CHANGE_ME` ud med højttalerens enhed (kommentaren bagved
   siger hvilken).
3. **Vælg beskeden.** Som standard er det en notifikation i Home Assistant. Vil du have den på
   telefonen, så ret _What to do when a speaker is gone_ til fx:

   ```yaml
   - action: notify.mobile_app_CHANGE_ME
     data:
       title: Højttaler faldet ud
       message: "{{ speaker }} har ikke været tilgængelig i {{ minutes }} minutter."
   ```

| Indstilling          | Betydning                                                             |
| -------------------- | --------------------------------------------------------------------- |
| Speakers             | De højttalere, der skal holdes øje med.                               |
| Minutes away         | Hvor længe en skal være væk, før du hører om det (10).                |
| Tell when it is back | Kører _What to do when it is back_ efter et udfald, der var så langt. |
| What to do …         | Hvilke som helst handlinger. `{{ speaker }}` er højttalerens navn.    |

Se eksemplet på en udfyldt automatisering ovenfor.
