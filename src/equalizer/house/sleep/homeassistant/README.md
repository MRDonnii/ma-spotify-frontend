# Sleep timer with Home Assistant

<!-- Claude AI, 2026-12-20. -->

_(Dansk længere nede)_

The sleep timer on the house page uses Music Assistant's own sleep timer, so the music always
stops on time, also with no page open. The slow fade before it and putting the volume back
afterwards are done by an open page of the app. When no page is open, the music stops without
the fade, and the volume goes back the next time a page of the app opens.

`sleep-timer.yaml` does all of it in Home Assistant instead.

1. Settings → Automations & scenes → Blueprints → Import blueprint, or put the file in
   `config/blueprints/script/music_assistant/sleep-timer.yaml` and reload.
2. Create a script from the blueprint per room: pick the speaker, the minutes and how long it
   fades.
3. Start it from a dashboard button, an automation or by voice. Give it `minutes` to choose
   another time once. Starting it again starts it over.

## Dansk

Sove-timeren på husets side bruger Music Assistants egen sove-timer, så musikken altid stopper
til tiden, også når ingen side er åben. Den langsomme nedtoning før og at lydstyrken kommer
tilbage bagefter, klarer en åben side af appen. Er ingen side åben, stopper musikken uden
nedtoning, og lydstyrken kommer tilbage, næste gang en side af appen åbnes.

`sleep-timer.yaml` klarer det hele i Home Assistant i stedet.

1. Indstillinger → Automatiseringer og scener → Blueprints → Importér blueprint, eller læg filen
   i `config/blueprints/script/music_assistant/sleep-timer.yaml` og genindlæs.
2. Lav et script ud fra blueprintet for hvert rum: vælg højttaleren, minutterne og hvor længe der
   skrues ned.
3. Start det fra en knap på et dashboard, en automatisering eller med stemmen. Giv det `minutes`
   for at vælge en anden tid en enkelt gang. Startes det igen, begynder det forfra.
