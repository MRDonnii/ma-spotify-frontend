# Wake up with music in Home Assistant

_(Dansk længere nede)_

A web page cannot start anything while it is closed. Home Assistant can, so this blueprint starts
the music at the chosen time and turns the volume up slowly. It uses Home Assistant's own Music
Assistant integration only; nothing else is needed.

## Setting it up

1. **Add the blueprint:** save `wake-up-music.yaml` as
   `blueprints/automation/music_assistant/wake-up-music.yaml` in Home Assistant's config folder
   (the page has a _Download blueprint_ button), and reload automations (Developer tools → YAML →
   Automations).
2. **Make the wake-up** on the page: Whole house → Wake-up → _New wake-up_. Choose the room, the
   time, the days, the playlist and the volumes, and save.
3. **Paste the automation:** press _Copy automation_, make a new automation in Home Assistant
   (Settings → Automations & scenes → Create automation → Create new automation), open the menu
   (⋮) → _Edit in YAML_, and paste it.
4. **Choose the speaker** in place of `media_player.CHANGE_ME` (the line above it says which
   speaker it is in Music Assistant), and save.
5. **Optional:** make a toggle helper (Settings → Devices & services → Helpers → Toggle), for
   example "Wake-up on", and choose it under _Only when this is on_ to switch the wake-up off for
   holidays.
6. **Try it:** open the automation's menu (⋮) → _Run actions_ while the speaker is quiet. The music
   should start low and get louder. Turn the volume yourself and the fade stops.

Or make an automation from the blueprint in Home Assistant and fill in everything there yourself;
_Music_ is a Music Assistant uri such as `library://playlist/12` or simply a name.

## Good to know

- It does nothing when the speaker already plays, so it never takes over music someone else
  listens to.
- The volumes count within the room's limit in Music Assistant: 100 % is the most the room may
  play, so 25 % with a limit of 40 % is 10 % of the speaker's full volume.
- It turns the volume up every 20 seconds. It stops turning up when the music stops, or when
  someone changes the volume by hand; the volume is then left where it is.
- The time is Home Assistant's own. Changing a wake-up on the page does not change Home Assistant;
  copy the automation again and paste it over the old one. Deleting one on the page does not
  delete the automation either.
- One wake-up runs at a time per automation. Make one automation per wake-up.

---

# Vågn op til musik med Home Assistant

En webside kan ikke starte noget, mens den er lukket. Det kan Home Assistant, så det her blueprint
starter musikken på det valgte tidspunkt og skruer langsomt op. Det bruger kun Home Assistants egen
integration til Music Assistant; der skal ikke andet til.

## Sådan sættes det op

1. **Læg blueprintet ind:** gem `wake-up-music.yaml` som
   `blueprints/automation/music_assistant/wake-up-music.yaml` i Home Assistants config-mappe (siden
   har knappen _Hent blueprint_), og genindlæs automatiseringer (Udviklerværktøjer → YAML →
   Automatiseringer).
2. **Lav vækningen** på siden: Hele huset → Vækning → _Ny vækning_. Vælg rum, klokkeslæt, dage,
   spilleliste og lydstyrker, og gem.
3. **Sæt automatiseringen ind:** tryk på _Kopiér automatisering_, lav en ny automatisering i Home
   Assistant (Indstillinger → Automatiseringer og scener → Opret automatisering → Opret ny
   automatisering), åbn menuen (⋮) → _Rediger i YAML_, og sæt den ind.
4. **Vælg højttaleren** i stedet for `media_player.CHANGE_ME` (linjen over siger, hvilken højttaler
   det er i Music Assistant), og gem.
5. **Hvis du vil:** lav en til/fra-hjælper (Indstillinger → Enheder og tjenester → Hjælpere →
   Til/fra), fx "Vækning til", og vælg den under _Only when this is on_, så kan vækningen slås fra
   i ferier.
6. **Prøv den:** åbn automatiseringens menu (⋮) → _Kør handlinger_, mens højttaleren er stille.
   Musikken skal starte lavt og blive højere. Skruer du selv, holder den op med at skrue.

Du kan også lave en automatisering ud fra blueprintet i Home Assistant og selv udfylde det hele;
_Music_ er en Music Assistant-uri som `library://playlist/12` eller bare et navn.

## Godt at vide

- Den gør ingenting, hvis højttaleren allerede spiller, så den tager aldrig over, når en anden
  hører musik.
- Lydstyrkerne regnes inden for rummets grænse i Music Assistant: 100 % er det højeste, rummet må,
  så 25 % med en grænse på 40 % er 10 % af højttalerens fulde styrke.
- Den skruer op hvert 20. sekund. Den holder op, når musikken stopper, eller når nogen selv skruer
  på lyden; så bliver lydstyrken, hvor den er.
- Klokkeslættet er Home Assistants eget. Ændrer du en vækning på siden, ændres Home Assistant ikke;
  kopiér automatiseringen igen og sæt den ind over den gamle. Sletter du en på siden, slettes
  automatiseringen heller ikke.
- Lav én automatisering pr. vækning.
