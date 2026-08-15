# Grubbel

Få ur dig tanken. Spara den. Fortsätt med dagen.

En minimalistisk PWA för att snabbt registrera orostankar. Anonym, lokal, avskalad.
Ingen inloggning, ingen molnsynk, ingen analys.

## Kör lokalt

Statiska filer, inget bygge och inga beroenden. Servera katalogen över HTTP
(service worker och taligenkänning kräver `localhost` eller HTTPS):

```sh
python -m http.server 8765 --bind 127.0.0.1
# öppna http://127.0.0.1:8765/
```

Att öppna `index.html` direkt via `file://` fungerar inte — service workern
registreras inte och taligenkänningen blockeras.

## Filer

| Fil | Innehåll |
| --- | --- |
| `index.html` | Alla vyer: start, inspelning, granskning, skriv, historik |
| `app.js` | All logik: lagring, vyer, tal, historik, export, färgläge |
| `styles.css` | Svart och vitt, två teman via `data-theme` på `<html>` |
| `sw.js` | Cachar appskalet så allt utom taligenkänning fungerar offline |
| `manifest.webmanifest` | PWA-manifest |
| `icons/` | Genererade ikoner (192, 512, maskable 512) |
| `tools/make-icons.js` | Genererar om ikonerna: `node tools/make-icons.js icons` |

## Lagring

`localStorage`, nyckel `grubbel.entries.v1`. En notering:

```json
{
  "id": "uuid",
  "createdAt": "2026-08-15T07:31:00+02:00",
  "text": "Jag är orolig för att mötet ska gå dåligt.",
  "inputMethod": "voice"
}
```

Övriga nycklar: `grubbel.theme` (`auto` | `light` | `dark`) och `grubbel.geo`
(sparad latitud/longitud för soluppgångsberäkningen).

Appen hette tidigare ODB. Vid första starten efter namnbytet flyttas eventuella
gamla `odb.*`-nycklar över till `grubbel.*` och tas bort.

Inget lämnar enheten. Taligenkänningen är undantaget: Chrome skickar ljudet till
Googles taltjänst, vilket är en egenskap hos webbläsarens `SpeechRecognition`.
Textinmatningen fungerar alltid som reservlösning.

## Taligenkänning

Använder webbläsarens `SpeechRecognition` (`sv-SE`). Stöds i Chrome, Edge och
Safari; saknas i Firefox. Utan stöd, utan mikrofontillstånd eller utan nät visas
ett kort meddelande med vägen vidare till **Skriv**.

## Färgläge

Standardläget är **Automatisk**. Utan sparad position följer det systemets
`prefers-color-scheme`. Väljer användaren **Använd plats för soluppgång** (i
historikvyn) beräknas soluppgång och solnedgång lokalt med en NOAA-approximation
och används i stället. Positionen lämnar aldrig enheten. Manuellt val av
**Ljust** eller **Mörkt** gäller tills det ändras.

## Utanför MVP

Konton, molnsynk, sökning, taggar, statistik, analys, påminnelser, redigering av
sparade noteringar och datumintervall för export ingår inte.
