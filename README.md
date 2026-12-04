# Mijn Guild Wars 2 karakters

Eenvoudige website die met een API-key je karakters en account toont. Plain HTML/CSS/JavaScript,
zonder installatie of build-stap.

Item Search doorzoekt alle opslag en karakters tegelijk. Bank, Material Storage en Item Search
tonen de waarde volgens de handelspost (zonder gebonden items en zonder handelskosten).

De website is Engelstalig, met de termen uit het spel. Onderdelen: Characters, Account, Storage,
Unlocks, Home, Progression, Trading Post, PvP & WvW, Character Data, Guilds en Diagnostics. Samen dekken ze de eindpunten waarvoor een key nodig is, behalve
`/account/mail` en `/characters/:id/dungeons` (inactief in de API) en `/createsubtoken`
(maakt een nieuwe sleutel aan).

## Starten

In deze map:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open daarna <http://localhost:8000>. Stoppen doe je met `Ctrl+C`.
Dubbelklikken op `index.html` werkt niet, omdat browsers JavaScript-modules dan blokkeren.

## API-key

1. Ga naar <https://account.arena.net/applications> en kies "New Key".
2. Vink alle rechten aan. Met minder rechten werken alleen de bijbehorende onderdelen.
3. Plak de key in de website.

Zet de key nooit in een bestand in deze map. Zonder "Remember me" wordt hij vergeten als je het
tabblad sluit. Met "Remember me" blijft hij in de browser staan tot je op "Remove API Key" klikt.

## Bestanden

| Bestand | Inhoud |
|---|---|
| `index.html` | De pagina |
| `style.css` | Opmaak |
| `js/api.js` | Communicatie met de API |
| `js/app.js` | Key-beheer en navigatie |
| `js/views.js` | Karakterschermen en bank |
| `js/endpoints.js` | Register van alle eindpunten |
| `js/explorer.js` | Schermen per onderdeel en diagnose |
| `js/render.js` | Tabellen, collecties en checklists |
| `js/lookups.js` | Namen en iconen bij id's |
| `js/search.js` | Zoeken in alle opslag |
| `js/prices.js` | Prijzen van de handelspost |
| `js/format.js` | Opmaak van getallen en geld |
| `js/tooltip.js` | Tooltips in de stijl van het spel |

## Goed om te weten

- Gegevens kunnen enkele minuten achterlopen op het spel.
