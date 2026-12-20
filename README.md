# Tilføjelser til Music Assistant: design og Equalizer

To uafhængige tilføjelser til brugerfladen i [Music Assistant](https://music-assistant.io). Vælg den ene, den anden eller begge.

| | Hvad du får |
|---|---|
| **Design** | Et mørkt udseende i stil med Spotify til computer og mobil: sidebar med playlister, forside med genveje, fast afspiller, kø og højttalere i siden, stor afspiller på telefonen. |
| **Equalizer** | En fuld equalizer til hver højttaler og **rummåling**: højttaleren spiller en tone, telefonen lytter, og Equalizeren finder en korrektion til rummet. Virker også med Music Assistants eget udseende. Alt er med, også testtonen. Se hele listen nedenfor. |

Begge er på dansk og engelsk. Serveren selv bliver ikke ændret, og den originale brugerflade kan altid sættes tilbage.

*Two independent, unofficial add-ons for the Music Assistant interface: a dark Spotify-style design, and a full per-speaker equalizer with room measurement. Install either or both.*

### Det kan Equalizeren

- **Mål rummet** med telefonen fra 1 til 12 steder. Hver måling bliver til en ny version for netop den højttaler, og du kan altid skifte tilbage.
- **Tegn rummet** med møbler og højttalere, få råd om placeringen, og se hvor telefonen skal holdes under målingen.
- **Bund og diskant** kan justeres oven i rettelsen, og alle bånd kan ændres i hånden.
- **Rumklang**: målingen fortæller, om rummet er dæmpet, normalt eller runger.
- **Prøv en anden plads** til højttaleren, og sammenlign før og efter.
- **Min smag**: en lyttetest med din egen musik finder den klang, du bedst kan lide.
- **Lige højt i alle rum**: de højeste højttalere skrues ned, så de passer sammen.
- **Aftentilstand**: mindre dyb bas og blødere toppe, med en knap eller på faste tider.

## Installation

Se **[install/README.md](install/README.md)**. Kort fortalt, på maskinen hvor Music Assistant kører i Docker:

```bash
curl -fsSLO https://raw.githubusercontent.com/MRDonnii/ma-spotify-frontend/main/install/install.sh
bash install.sh both        # eller: design / equalizer
```

## Sådan er projektet delt op

| Gren | Indhold |
|---|---|
| `main` | Denne side, installationen og værktøjerne i `tools/` (afprøves med `tools/test.sh`) |
| `design` | Music Assistants brugerflade + designet |
| `equalizer` | Music Assistants brugerflade + Equalizeren |

De to grene kender ikke hinanden. Udgaven med begge laves ved at flette dem. Når Music Assistant får en ny brugerflade, flyttes begge over på den, og der kommer en ny [udgivelse](../../releases) med tre filer.

## Licens

Apache 2.0, som [music-assistant/frontend](https://github.com/music-assistant/frontend), der er grundlaget. Projektet er uofficielt og har ingen tilknytning til Music Assistant, Open Home Foundation eller Spotify. Fejl i tilføjelserne meldes her og ikke til Music Assistant.
