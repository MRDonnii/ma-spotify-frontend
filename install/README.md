# Installation

## Krav

- Music Assistant kører i **Docker** (Unraid, Synology, Portainer, docker compose og lignende). Tilføjelserne kan ikke bruges, når Music Assistant kører som app i Home Assistant OS.
- Der skal være en udgivelse til den version, din server bruger. Scriptet finder den selv.
- **Rummåling** kræver, at Music Assistant åbnes med **https**. Ellers giver telefonen ikke adgang til mikrofonen. Resten virker uden.

## 1. Hent filerne

På maskinen, hvor Docker kører:

```bash
export MA_UI_DIR=/opt/ma-ui          # Unraid: /mnt/user/appdata/ma-ui
curl -fsSLO https://raw.githubusercontent.com/MRDonnii/ma-spotify-frontend/main/install/install.sh
bash install.sh both                 # eller: design / equalizer
```

Siger det, at du ikke må skrive i mappen, så kør den kommando med `sudo`, det foreslår.

Kører scriptet ikke på samme maskine som Music Assistant, eller åbner du Music Assistant på en anden adresse eller port, så sæt også `MA_URL`, fx `http://nas.local:8095`.

## 2. Kobl dem på Music Assistant

Gem en kopi af containerens opsætning først. Tilføj så disse to, og genskab containeren:

| | |
|---|---|
| Mappe (volume), skrivebeskyttet | `/opt/ma-ui/music_assistant_frontend` → `/opt/ma-ui/music_assistant_frontend` |
| Miljøvariabel | `PYTHONPATH=/opt/ma-ui` |

Venstre side er mappen på maskinen (`MA_UI_DIR`). Højre side skal stå præcis som her.

```yaml
# docker compose
    environment:
      - PYTHONPATH=/opt/ma-ui
    volumes:
      - /opt/ma-ui/music_assistant_frontend:/opt/ma-ui/music_assistant_frontend:ro
```

Åbn Music Assistant, og tryk Ctrl+Shift+R. Equalizeren ligger i menuen.

## Skift mellem udgaverne

Kør scriptet igen med et andet valg, fx `bash install.sh equalizer`, og genindlæs siden. Containeren skal ikke genskabes. EQ-indstillinger og versioner ligger i Music Assistant og bliver.

## Hold den opdateret

Læg scriptet i mappen, og kør det fx hver time. Det husker dit valg og henter kun noget, når der er nyt til din server:

```
17 * * * * MA_UI_DIR=/opt/ma-ui bash /opt/ma-ui/install.sh >/dev/null
```

Vælg en udgave i hånden første gang; uden terminal kan scriptet ikke spørge. Kun fejl bliver skrevet ud.

Har du scriptet liggende fra før, designet og Equalizeren blev delt (`VERSION.txt` begynder med `eq-`), så hent det igen som i trin 1 og læg det oven i det gamle. Det gamle finder ikke de nye udgivelser. Du beholder begge dele, til du vælger andet.

Får Music Assistant en ny version, før der er en udgivelse til den, bliver den gamle brugerflade stående, til den er klar. Bliver en opdatering afbrudt, så kør scriptet igen.

## Fjern dem igen

Fjern mappen og `PYTHONPATH` fra containeren, og genskab den. Så er den originale brugerflade tilbage. Mappen må ikke være tom, mens den er koblet på.
