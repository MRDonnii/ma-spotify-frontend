# Music Assistant med Equalizer og rummåling

En brugerflade til Music Assistant med:

- **Equalizer** til hver højttaler: træk i kurven, presets, import fra Equalizer APO, REW og AutoEQ, loudness og auto-preamp.
- **Mål rummet**: højttaleren spiller en tone, telefonen lytter, og Equalizeren finder en korrektion.
- Mørkt udseende med sidebar, genveje og stor afspiller på mobil. Fuld dansk tekst.

Serveren selv bliver ikke ændret. Det er kun siderne, den viser.

## Krav

- Music Assistant kører i **Docker** (Unraid, Synology, Portainer, docker compose og lignende). Den kan ikke bruges med Music Assistant som app i Home Assistant OS.
- Der skal være en udgivelse til netop den version, din server bruger. Scriptet finder den selv.
- **Mål rummet** kræver, at siden åbnes med **https**, ellers giver telefonen ikke adgang til mikrofonen.

## 1. Hent filerne

På den maskine, hvor Docker kører (på Unraid: brug en mappe under `/mnt/user/appdata`):

```bash
export MA_UI_DIR=/opt/ma-ui          # Unraid: /mnt/user/appdata/ma-ui
curl -fsSLO https://raw.githubusercontent.com/MRDonnii/ma-spotify-frontend/spotify-ui/install/install.sh
bash install.sh
```

## 2. Kobl dem på Music Assistant

Tag en kopi af containerens opsætning først. Tilføj så to ting og genskab containeren:

| | |
|---|---|
| Mappe (volume), skrivebeskyttet | `/opt/ma-ui/music_assistant_frontend` → `/opt/ma-ui/music_assistant_frontend` |
| Miljøvariabel | `PYTHONPATH=/opt/ma-ui` |

Docker compose:

```yaml
    environment:
      - PYTHONPATH=/opt/ma-ui
    volumes:
      - /opt/ma-ui/music_assistant_frontend:/opt/ma-ui/music_assistant_frontend:ro
```

Venstre side er mappen på maskinen (`MA_UI_DIR`), højre side skal stå præcis som her.

Åbn Music Assistant igen, og tryk Ctrl+Shift+R. **Equalizer** ligger i menuen til venstre.

## 3. Hold den opdateret

Læg scriptet i mappen, og kør det jævnligt, fx hver time med cron. Det henter kun noget, når der er en ny udgave til din server:

```
17 * * * * MA_UI_DIR=/opt/ma-ui bash /opt/ma-ui/install.sh
```

Opdateres Music Assistant, før der er en udgave til den nye version, bliver den gamle brugerflade stående, til den er klar.

## Fjern den igen

Fjern mappen og `PYTHONPATH` fra containeren, og genskab den. Så er den originale brugerflade tilbage. Dine EQ-indstillinger ligger i Music Assistant og bliver.

Mappen må ikke være tom, mens den er koblet på.

## Licens

Bygger på [music-assistant/frontend](https://github.com/music-assistant/frontend) (Apache 2.0). Ændringerne er beskrevet i [CHANGES.md](../CHANGES.md). Projektet er uofficielt og har ingen tilknytning til Music Assistant eller Spotify.
