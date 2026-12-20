# Room scenes with Home Assistant

<!-- Claude AI, 2026-12-20. -->

_(Dansk længere nede)_

A scene can be started from Home Assistant: from a button on a dashboard, from an automation or
by voice. The page makes a script for each scene. It sends the same commands to Music Assistant
as the page does, through Music Assistant's web API, and names the speakers by their Music
Assistant id, so nothing has to be picked in Home Assistant.

## Setting it up

1. **The connection (once).** Skip this when evening mode already runs from Home Assistant.
   Otherwise: in Music Assistant, under your profile, make a long-lived token with a user who may
   control the speakers (and change their sound, if the scene sets one). Put it in `secrets.yaml`:

   ```yaml
   music_assistant_token: "Bearer PASTE_YOUR_TOKEN_HERE"
   ```

   Add the command to `configuration.yaml` and restart Home Assistant. Use your own server's
   address; the page fills it in (_Copy the command_):

   ```yaml
   rest_command:
     music_assistant_command:
       url: "http://MUSIC_ASSISTANT:8095/api"
       method: post
       content_type: "application/json"
       headers:
         authorization: !secret music_assistant_token
       payload: "{{ {'message_id': 'home-assistant', 'command': command, 'args': args} | to_json }}"
   ```

2. **The sounds.** When the scene sets a room version, press _Make the sounds_ in the scene's
   _Use in Home Assistant_. Each version becomes a DSP preset in Music Assistant
   ("Scene – Version 2 (Kitchen)"). Make them again after changing a version. Without them the
   script leaves the sound as it is.
3. **The script.** Settings → Automations & scenes → Scripts → Create script → ⋮ → Edit in YAML.
   Paste the script from the page and save. Copy it again after changing the scene.

## Starting it

- **Dashboard:** add a button card with the script as its entity; tapping it runs the scene.
- **Voice:** Settings → Voice assistants → Expose, and expose the script. Give it a name that is
  easy to say (for example "Morning"). Then say "Run Morning" (in Danish: "Kør Morgen").
- **Automation:** call `script.turn_on` with the script, for example at a time or when you come home.

## Good to know

- Volumes above a room's limit (Music Assistant's _maximum volume_) are held at the limit.
- The script runs every step even if one room fails, so the other rooms still play.
- If evening mode runs from Home Assistant, it puts back the sound it knows when it switches. A
  scene's sound can therefore be replaced by evening mode's normal sound at the next switch.
- When the scene plays together, the rooms that cannot play in sync with the first room play the
  same music on their own.
- "Stop the other rooms" asks Music Assistant what plays and stops it, except the scene's rooms.

---

# Rumscener med Home Assistant

En scene kan startes fra Home Assistant: fra en knap på et dashboard, fra en automatisering eller
med stemmen. Siden laver et script til hver scene. Det sender de samme kommandoer til Music
Assistant som siden, gennem Music Assistants web-API, og nævner højttalerne ved deres id i Music
Assistant, så intet skal vælges i Home Assistant.

## Sådan sættes det op

1. **Forbindelsen (én gang).** Spring over, hvis aftentilstand allerede kører fra Home Assistant.
   Ellers: lav en langtidsgyldig nøgle (token) i Music Assistant under din profil, med en bruger
   der må styre højttalerne (og ændre deres lyd, hvis scenen sætter en). Læg den i `secrets.yaml`
   og kommandoen i `configuration.yaml` som vist ovenfor, og genstart Home Assistant. Siden
   udfylder serverens adresse (_Kopiér kommandoen_).
2. **Lydene.** Når scenen sætter en version af et rum, så tryk _Lav lydene_ under scenens _Brug i
   Home Assistant_. Hver version bliver en DSP-forudindstilling i Music Assistant ("Scene – Version
   2 (Køkken)"). Lav dem igen, når en version er ændret. Uden dem lader scriptet lyden være.
3. **Scriptet.** Indstillinger → Automatiseringer og scener → Scripts → Opret script → ⋮ → Redigér
   i YAML. Indsæt scriptet fra siden og gem. Kopiér det igen, når scenen er ændret.

## Sådan startes den

- **Dashboard:** tilføj et knapkort med scriptet; et tryk starter scenen.
- **Stemme:** Indstillinger → Stemmeassistenter → Del, og del scriptet. Giv det et navn, der er
  let at sige (fx "Morgen"). Sig så "Kør Morgen".
- **Automatisering:** kald `script.turn_on` med scriptet, fx på et klokkeslæt eller når du kommer hjem.

## Godt at vide

- Lydstyrker over et rums grænse (Music Assistants _maksimal lydstyrke_) holdes på grænsen.
- Scriptet kører alle trin, selv om ét rum fejler, så de andre rum spiller alligevel.
- Kører aftentilstand fra Home Assistant, sætter den den lyd på, den kender, når den skifter. En
  scenes lyd kan derfor blive afløst af aftentilstandens normale lyd ved næste skift.
- Når scenen spiller sammen, spiller de rum, der ikke kan spille i takt med det første rum, den
  samme musik for sig selv.
- "Stop de andre rum" spørger Music Assistant, hvad der spiller, og stopper det, undtagen scenens rum.
