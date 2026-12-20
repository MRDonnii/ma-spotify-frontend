# Evening mode with Home Assistant

_(Dansk længere nede)_

A web page cannot switch anything while it is closed. Home Assistant can, so with this
blueprint evening mode goes on and off at the chosen times every day.

Home Assistant's own Music Assistant integration has no action for sound settings, so the
blueprint calls Music Assistant's web API through `rest_command`.

## Setting it up

1. **Make the sounds.** In Music Assistant: Equalizer → Evening mode → _Who keeps the times_ →
   Home Assistant. Press _Make the sounds_ for each speaker.
2. **Make a token.** In Music Assistant, under your profile, make a long-lived token with a user
   who may change the speakers. Put it in `secrets.yaml`:

   ```yaml
   music_assistant_token: "Bearer PASTE_YOUR_TOKEN_HERE"
   ```

3. **Add the command** to `configuration.yaml` and restart Home Assistant. Use the address of
   your own Music Assistant server (the page fills it in for you):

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

4. **Add the blueprint:** save `evening-mode.yaml` as
   `blueprints/automation/music_assistant/evening-mode.yaml` in the config folder, and reload
   automations.
5. **Make a toggle helper** per speaker (Settings → Devices & services → Helpers → Toggle).
6. **Make the automation:** press _Copy automation_ on the Equalizer page and paste it into a new
   automation with _Edit in YAML_, then choose the speaker and the helper. Or make one from the
   blueprint and fill in the ids yourself.

## Good to know

- A change interrupts music that is playing for a moment. With _Wait while music plays_ a
  planned change waits until the speaker has stopped. If Home Assistant restarts meanwhile, that
  change is lost.
- The helper always works at once. What you switch by hand stays until the next planned time.
- The evening button in Music Assistant works as well, but does not move the helper. The sound
  still follows the next planned time.
- The times in the automation are Home Assistant's own. Changing them on the Equalizer page does
  not change them here.
- The automation checks what the speaker plays first and does nothing when it is right already.

## The highest volume

One rule: the room's limit always applies. In the evening, evening mode can set a lower one;
then the lower of the two applies. When the evening ends, the room's limit applies again.

- _Otherwise_ (`normal_volume`) is the room's limit. The Equalizer page fills it in from the room's
  limit (Whole house → Volume limits). If you change the room's limit there, copy the automation
  again, or the next morning puts the old one back.
- _In the evening_ (`evening_volume`) is evening mode's limit. It only ever lowers: in the evening
  the speaker gets the lower of the two.
- With both at 100 the automation never touches the limit.

---

# Aftentilstand med Home Assistant

En webside kan ikke skifte noget, mens den er lukket. Det kan Home Assistant, så med det her
blueprint slås aftentilstand til og fra på de valgte tider hver dag.

Home Assistants egen integration til Music Assistant har ingen handling til lydindstillinger, så
blueprintet bruger Music Assistants web-API gennem `rest_command`.

## Sådan sættes det op

1. **Lav lydene.** I Music Assistant: Equalizer → Aftentilstand → _Hvem holder øje med tiden?_ →
   Home Assistant. Tryk på _Lav lydene_ ved hver højttaler.
2. **Lav et token.** I Music Assistant laver du under din profil et token med lang levetid, med en
   bruger, der må ændre højttalerne. Sæt det ind i `secrets.yaml` som vist ovenfor (trin 2).
3. **Sæt kommandoen ind** i `configuration.yaml` som vist ovenfor (trin 3), og genstart Home
   Assistant. Brug adressen på din egen Music Assistant-server. Siden udfylder den for dig, når du
   trykker på _Kopiér kommandoen_.
4. **Læg blueprintet ind:** gem `evening-mode.yaml` som
   `blueprints/automation/music_assistant/evening-mode.yaml` i config-mappen, og genindlæs
   automatiseringer.
5. **Lav en hjælper** af typen Til/fra for hver højttaler (Indstillinger → Enheder og tjenester →
   Hjælpere).
6. **Lav automatiseringen:** tryk på _Kopiér automatisering_ på Equalizer-siden, sæt den ind i en
   ny automatisering under _Rediger i YAML_, og vælg højttaleren og hjælperen. Du kan også lave en
   ud fra blueprintet og selv skrive id'erne ind.

## Godt at vide

- Et skift afbryder musikken et øjeblik. Med _Wait while music plays_ venter et planlagt skift,
  til højttaleren er stoppet. Genstarter Home Assistant imens, bliver det skift ikke til noget.
- Hjælperen virker altid med det samme. Det, du selv slår til eller fra, gælder til næste
  planlagte tid.
- Aftenknappen i Music Assistant virker også, men flytter ikke hjælperen. Lyden følger stadig
  næste planlagte tid.
- Tiderne i automatiseringen er Home Assistants egne. Ændrer du dem på Equalizer-siden, ændres de
  ikke her.
- Automatiseringen ser først efter, hvad højttaleren spiller med, og gør ingenting, hvis det
  allerede er rigtigt.

## Højeste lydstyrke

Én regel: Rummets grænse gælder altid. Om aftenen kan aftentilstand sætte en lavere grænse; så
gælder den laveste af de to. Når aftenen slutter, gælder rummets grænse igen.

- _Otherwise_ (`normal_volume`) er rummets grænse. Equalizer-siden udfylder den med rummets grænse
  (Hele huset → Grænser). Ændrer du rummets grænse dér, så kopiér automatiseringen igen, ellers
  sætter næste morgen den gamle tilbage.
- _In the evening_ (`evening_volume`) er aftentilstandens grænse. Den kan kun sænke: om aftenen får
  højttaleren den laveste af de to.
- Står begge på 100, rører automatiseringen aldrig grænsen.
