# Guild Wars 2 Account Viewer

A simple website that uses an API key to show your Guild Wars 2 characters and account.
Plain HTML, CSS and JavaScript, with nothing to install and no build step.

> **Note:** this is mainly a personal project, born out of curiosity about the Guild Wars 2 API.
> There are already many good websites that do the same.

## Features

- **Characters:** equipment, inventory, builds and crafting, plus at-a-glance stats such as deaths
  per hour, last played, share of playtime (of the account total, including deleted characters), elite specialization and gear quality.
- **Item Search:** searches all your storage and characters at once.
- **Trading Post values:** Bank, Material Storage and Item Search show what your items are worth,
  excluding bound items and Trading Post fees.
- **Game-style tooltips** for items, skills and traits.
- **All account data:** Account, Storage, Unlocks, Home, Progression, Trading Post, PvP & WvW,
  Character Data and Guilds.
- **Diagnostics:** calls every endpoint and reports field names and types, without values or your key.

Together these cover the endpoints that require a key, except `/account/mail` and
`/characters/:id/dungeons` (inactive in the API) and `/createsubtoken` (which creates a new key).

## Getting started

Serve the project folder with any static web server, for example with Python:

```bash
python -m http.server 8000 --bind 127.0.0.1
```

Then open <http://localhost:8000>. Press `Ctrl+C` to stop the server.
Opening `index.html` directly from disk does not work, because browsers block JavaScript modules there.

## API key

1. Go to <https://account.arena.net/applications> and choose "New Key".
2. Enable all permissions. With fewer permissions, only the matching sections work.
3. Paste the key into the website.

The key is stored in your browser and sent only to the official Guild Wars 2 API.
Without "Remember me" it is forgotten when you close the tab. With "Remember me" it stays in the
browser until you click "Remove API Key". Never put your key in a file in this repository.

## Project structure

| File | Contents |
|---|---|
| `index.html` | The page |
| `style.css` | Styling |
| `js/api.js` | Communication with the API |
| `js/app.js` | Key handling and navigation |
| `js/views.js` | Character screens and bank |
| `js/stats.js` | Character statistics |
| `js/endpoints.js` | Registry of all endpoints |
| `js/explorer.js` | Section screens and diagnostics |
| `js/render.js` | Tables, collections and checklists |
| `js/lookups.js` | Names and icons for IDs |
| `js/search.js` | Search across all storage |
| `js/prices.js` | Trading Post prices |
| `js/format.js` | Number and coin formatting |
| `js/tooltip.js` | Game-style tooltips |

Comments in the source code are in Dutch.

## Good to know

- Data can lag a few minutes behind the game.
- Some sections, such as the guild screens, have only been tested with mock data.

## License

The source code is available under the [MIT License](LICENSE).

This is an unofficial fan project, not affiliated with or endorsed by ArenaNet or NCSOFT.
Guild Wars 2 and its names, icons and other game content belong to their respective owners and are
not covered by the MIT License.
