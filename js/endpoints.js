// Register van alle eindpunten waarvoor een key nodig is.
// Niet opgenomen: /account/mail en /characters/:id/dungeons (inactief in de API) en
// /createsubtoken (maakt een nieuwe sleutel aan).
import { apiGet, getAllPages } from './api.js';
import { formatCoins } from './format.js';
import { fetchAll, lookup } from './lookups.js';
import { fetchPrices, valueText } from './prices.js';
import { checklistView, collectionView, dataView, rawView } from './render.js';
import {
  bankView, buildDetails, buildView, craftingView, el, equipmentView, gearList, inventoryView, lazy,
  notice, resolveItems, slotTile, tabPicker,
} from './views.js';

const get = (path, params) => ({ key }) => apiGet(path, { key, params });

/** Gegevens als tabel, met id's vertaald volgens hints. */
const data = (hints = {}) => (result, { key }) => dataView(result, { hints, key });

/** Eenvoudig eindpunt dat tabellen toont. */
const plain = (path, label, perm, hints) => ({ path, label, perm, load: get(path), render: data(hints) });

/** Lijst met ontgrendelde id's. totalPath is de publieke lijst met alles wat bestaat. */
const unlock = (path, label, kind, totalPath = null, perm = 'unlocks') => ({
  path,
  label,
  perm,
  load: get(path),
  render: (ids, { key }) => lazy(async () => {
    const total = totalPath ? await apiGet(totalPath).then((all) => all.length, () => null) : null;
    return collectionView(ids, kind, total, key);
  }),
});

const checklist = (path, label, publicPath, groupsOf) => ({
  path,
  label,
  perm: 'progression',
  load: get(path),
  render: (done) => lazy(async () => checklistView(done, await groupsOf(publicPath))),
});

const flatList = async (path) => [{ ids: await apiGet(path) }];
const raidGroups = async (path) => (await fetchAll(path))
  .flatMap((raid) => raid.wings.map((wing) => ({ title: wing.id, ids: wing.events.map((e) => e.id) })));
const dungeonGroups = async (path) => (await fetchAll(path))
  .map((dungeon) => ({ title: dungeon.id, ids: dungeon.paths.map((p) => p.id) }));

const grid = (entries) => lazy(async () => {
  const lookup = await resolveItems(entries);
  return el('div', { class: 'grid' }, entries.map((entry) => slotTile(entry, lookup)));
});

function materialsView(materials) {
  return lazy(async () => {
    const categories = await fetchAll('/materials');
    const stock = new Map(materials.map((m) => [m.id, m]));
    const known = new Set(categories.flatMap((c) => c.items));
    const groups = [...categories].sort((a, b) => a.order - b.order)
      .map((c) => ({ name: c.name, entries: c.items.map((id) => stock.get(id)).filter((m) => m?.count > 0) }));
    groups.push({ name: 'Other', entries: materials.filter((m) => !known.has(m.id) && m.count > 0) });
    const filled = groups.filter((g) => g.entries.length);
    if (!filled.length) return notice('Material storage is empty.');
    const all = filled.flatMap((g) => g.entries);
    const prices = await fetchPrices(all.map((m) => m.id));
    return [
      el('p', { class: 'summary value' }, valueText(all, prices)),
      ...filled.map((g) => el('section', {},
        el('h3', {}, `${g.name} (${g.entries.length})`),
        el('p', { class: 'muted' }, valueText(g.entries, prices)),
        grid(g.entries),
      )),
    ];
  });
}

function buildStorageView(builds, context) {
  if (!Array.isArray(builds) || !builds.every((b) => b?.specializations)) return data()(builds, context);
  if (!builds.length) return notice('No stored builds.');
  return tabPicker(builds.map((build, i) => ({
    label: build.name || `Build ${i + 1}`,
    render: () => buildDetails(build),
  })));
}

function stashView(sections) {
  if (!sections.length) return notice('The guild stash is empty.');
  return lazy(async () => {
    const upgrades = await lookup('guildUpgrades', sections.map((s) => s.upgrade_id)).catch(() => new Map());
    return sections.map((s, i) => el('section', {},
      el('h3', {}, `${upgrades.get(s.upgrade_id)?.name ?? `Section ${i + 1}`} · ${formatCoins(s.coins ?? 0)}`),
      grid(s.inventory ?? []),
    ));
  });
}

const buildHints = {
  '*.specializations.id': 'specializations', '*.traits': 'traits',
  '*.heal': 'skills', '*.utilities': 'skills', '*.elite': 'skills',
  '*.legends': 'legends', '*.aquatic_legends': 'legends',
  '*.terrestrial': 'pets', '*.aquatic': 'pets',
};

const gearHints = {
  '*.equipment.id': 'items', '*.upgrades': 'items', '*.infusions': 'items',
  '*.dyes': 'dyes',
  '*.skin': 'skins', '*.stats.id': 'itemstats',
  'equipment_pvp.amulet': 'amulets', 'equipment_pvp.rune': 'items', 'equipment_pvp.sigils': 'items',
};

const objectiveHints = { meta_reward_item_id: 'items' };

const transactions = (path, label) => ({
  path,
  label,
  perm: 'tradingpost',
  load: ({ key }) => getAllPages(path, key),
  render: data({ item_id: 'items', price: 'coins' }),
});

const wallet = {
  path: '/account/wallet',
  label: 'Wallet',
  perm: 'wallet',
  load: get('/account/wallet'),
  // Valuta 1 is geld: toon als goud, zilver en koper.
  render: (rows, context) => data({ id: 'currencies' })(
    rows.map((r) => (r.id === 1 ? { ...r, value: formatCoins(r.value) } : r)), context),
};

const accountGroups = [
  {
    id: 'account',
    label: 'Account',
    endpoints: [
      plain('/account', 'Overview', 'account', { access: 'access', world: 'worlds', guilds: 'guilds', guild_leader: 'guilds' }),
      wallet,
      plain('/account/luck', 'Luck', 'unlocks', { id: 'label' }),
      plain('/account/progression', 'Account Progression', 'progression', { id: 'label' }),
      plain('/tokeninfo', 'API Key Info', 'account'),
    ],
  },
  {
    id: 'storage',
    label: 'Storage',
    endpoints: [
      { path: '/account/bank', label: 'Bank', perm: 'inventories', load: get('/account/bank'), render: bankView },
      { path: '/account/materials', label: 'Material Storage', perm: 'inventories', load: get('/account/materials'), render: materialsView },
      { path: '/account/inventory', label: 'Shared Inventory Slots', perm: 'inventories', load: get('/account/inventory'), render: (slots) => (slots.length ? grid(slots) : notice('No shared inventory slots.')) },
      { path: '/account/buildstorage', label: 'Build Storage', perm: 'builds', load: get('/account/buildstorage', { ids: 'all' }), render: buildStorageView },
      plain('/account/legendaryarmory', 'Legendary Armory', 'inventories', { id: 'legendary' }),
    ],
  },
  {
    id: 'unlocks',
    label: 'Unlocks',
    endpoints: [
      unlock('/account/skins', 'Skins', 'skins', '/skins'),
      unlock('/account/dyes', 'Dyes', 'dyes', '/colors'),
      unlock('/account/minis', 'Miniatures', 'minis', '/minis'),
      unlock('/account/outfits', 'Outfits', 'outfits', '/outfits'),
      unlock('/account/gliders', 'Gliders', 'gliders', '/gliders'),
      unlock('/account/mounts/skins', 'Mount Skins', 'mountSkins', '/mounts/skins'),
      unlock('/account/mounts/types', 'Mounts', 'mountTypes', '/mounts/types'),
      unlock('/account/skiffs', 'Skiffs', 'skiffs', '/skiffs'),
      unlock('/account/jadebots', 'Jade Bots', 'jadebots', '/jadebots'),
      unlock('/account/novelties', 'Novelties', 'novelties', '/novelties'),
      unlock('/account/mailcarriers', 'Mail Carriers', 'mailcarriers', '/mailcarriers'),
      plain('/account/finishers', 'Finishers', 'unlocks', { id: 'finishers' }),
      unlock('/account/emotes', 'Emotes', 'emotes', '/emotes'),
      unlock('/account/titles', 'Titles', 'titles', '/titles'),
      unlock('/account/recipes', 'Recipes', 'recipes', '/recipes'),
    ],
  },
  {
    id: 'home',
    label: 'Home',
    endpoints: [
      unlock('/account/home/cats', 'Home Instance Cats', 'cats', '/home/cats', 'progression'),
      {
        path: '/account/home/nodes',
        label: 'Gathering Nodes',
        perm: 'progression',
        load: get('/account/home/nodes'),
        render: (ids) => lazy(async () => checklistView(ids, await flatList('/home/nodes'))),
      },
      plain('/account/homestead/decorations', 'Homestead Decorations', 'unlocks', { id: 'decorations' }),
      unlock('/account/homestead/glyphs', 'Homestead Glyphs', 'glyphs', '/homestead/glyphs'),
    ],
  },
  {
    id: 'progress',
    label: 'Progression',
    endpoints: [
      plain('/account/achievements', 'Achievements', 'progression', { id: 'achievements' }),
      plain('/account/masteries', 'Masteries', 'progression', { id: 'masteries' }),
      plain('/account/mastery/points', 'Mastery Points', 'progression'),
      checklist('/account/worldbosses', 'World Bosses', '/worldbosses', flatList),
      checklist('/account/mapchests', "Hero's Choice Chests", '/mapchests', flatList),
      checklist('/account/dailycrafting', 'Daily Crafting', '/dailycrafting', flatList),
      checklist('/account/raids', 'Raids', '/raids', raidGroups),
      checklist('/account/dungeons', 'Dungeons', '/dungeons', dungeonGroups),
      plain('/account/wizardsvault/daily', "Wizard's Vault: Daily", 'progression', objectiveHints),
      plain('/account/wizardsvault/weekly', "Wizard's Vault: Weekly", 'progression', objectiveHints),
      plain('/account/wizardsvault/special', "Wizard's Vault: Special", 'progression'),
      plain('/account/wizardsvault/listings', "Wizard's Vault: Rewards", 'progression', { item_id: 'items' }),
    ],
  },
  {
    id: 'trade',
    label: 'Trading Post',
    endpoints: [
      plain('/commerce/delivery', 'Delivery Box', 'tradingpost', { coins: 'coins', 'items.id': 'items' }),
      transactions('/commerce/transactions/current/buys', 'Buy Orders'),
      transactions('/commerce/transactions/current/sells', 'Sell Listings'),
      transactions('/commerce/transactions/history/buys', 'Bought'),
      transactions('/commerce/transactions/history/sells', 'Sold'),
    ],
  },
  {
    id: 'pvp',
    label: 'PvP & WvW',
    endpoints: [
      plain('/pvp/stats', 'PvP Stats', 'pvp'),
      {
        path: '/pvp/games',
        label: 'Match History',
        perm: 'pvp',
        load: async ({ key }) => {
          const ids = await apiGet('/pvp/games', { key });
          return ids.length ? apiGet('/pvp/games', { key, params: { ids: ids.join(',') } }) : [];
        },
        render: data({ map_id: 'maps', season: 'seasons' }),
      },
      plain('/pvp/standings', 'League Standings', 'pvp', { season_id: 'seasons' }),
      unlock('/account/pvp/heroes', 'PvP Heroes', 'heroSkins', null),
      plain('/account/wvw', 'WvW', 'account', { guild: 'guilds' }),
    ],
  },
];

// Eindpunten per karakter. ctx.character is het karakter uit de volledige lijst.
const characterPath = (name, sub) => `/characters/${encodeURIComponent(name)}/${sub}`;
const characterEndpoint = (sub, label, perm, render, params) => ({
  path: `/characters/:id/${sub}`,
  label,
  perm,
  load: ({ key, character }) => apiGet(characterPath(character.name, sub), { key, params }),
  render,
});
const characterData = (sub, label, perm, hints, params) =>
  characterEndpoint(sub, label, perm, (result, context) => data(
    typeof hints === 'function' ? hints(context.character) : hints)(result, context), params);

// Deze eindpunten zijn na 2019-12-19 uit de API gehaald en vragen daarom een oudere schemaversie.
const legacyCharacterData = (sub, label, hints) => {
  const endpoint = characterData(sub, label, 'builds', hints, { v: '2019-12-18T00:00:00.000Z' });
  return {
    ...endpoint,
    render: (result, context) => el('div', {},
      notice('Legacy format from before Build Templates. See "Active Build" for your current setup.'),
      endpoint.render(result, context)),
  };
};

const characterEndpoints = [
  characterData('core', 'Overview', 'characters', { title: 'titles', guild: 'guilds' }),
  characterData('backstory', 'Backstory', 'characters', { backstory: 'answers' }),
  characterData('heropoints', 'Hero Points', 'progression'),
  characterData('quests', 'Story Quests', 'progression', { '': 'quests' }),
  characterData('sab', 'Super Adventure Box', 'progression'),
  characterData('training', 'Training', 'builds', (c) => ({ 'training.id': `training:${c.profession}` })),
  legacyCharacterData('skills', 'Skills', buildHints),
  legacyCharacterData('specializations', 'Specializations', {
    '*.pve.id': 'specializations', '*.pvp.id': 'specializations', '*.wvw.id': 'specializations', '*.traits': 'traits',
  }),
  characterEndpoint('crafting', 'Crafting', 'characters', (r) => craftingView(r)),
  characterData('recipes', 'Recipes', 'unlocks', { recipes: 'recipes' }),
  characterEndpoint('inventory', 'Inventory', 'inventories', (r) => inventoryView(r)),
  characterEndpoint('equipment', 'Equipment', 'builds', (r) => equipmentView(r)),
  characterEndpoint('equipmenttabs', 'Equipment Templates', 'builds', (tabs) => tabPicker(tabs.map((tab) => ({
    label: `${tab.name || `Tab ${tab.tab}`}${tab.is_active ? ' ★' : ''}`,
    render: () => gearList(tab.equipment ?? []),
  }))), { tabs: 'all' }),
  characterData('equipmenttabs/active', 'Active Equipment Template', 'builds', gearHints),
  characterEndpoint('buildtabs', 'Build Templates', 'builds', (tabs) => buildView({ build_tabs: tabs }), { tabs: 'all' }),
  characterData('buildtabs/active', 'Active Build', 'builds', buildHints),
];

// Eindpunten per gilde. De meeste zijn alleen toegankelijk voor de gildeleider.
const guildEndpoint = (sub, label, render) => ({
  path: sub ? `/guild/:id/${sub}` : '/guild/:id',
  label,
  perm: 'guilds',
  load: ({ key, guild }) => apiGet(`/guild/${encodeURIComponent(guild)}${sub ? `/${sub}` : ''}`, { key }),
  render,
});

const guildEndpoints = [
  guildEndpoint('', 'Overview', data()),
  guildEndpoint('members', 'Members', data()),
  guildEndpoint('ranks', 'Ranks', data()),
  guildEndpoint('log', 'Guild Log', data({ item_id: 'items', upgrade_id: 'guildUpgrades', coins: 'coins' })),
  guildEndpoint('stash', 'Guild Stash', stashView),
  guildEndpoint('storage', 'Guild Storage', data({ id: 'guildUpgrades' })),
  guildEndpoint('treasury', 'Treasury', data({ item_id: 'items', 'needed_by.upgrade_id': 'guildUpgrades' })),
  guildEndpoint('teams', 'Teams', data()),
  guildEndpoint('upgrades', 'Upgrades', data({ '': 'guildUpgrades' })),
];

export const GROUPS = [
  ...accountGroups,
  { id: 'character', label: 'Character Data', scope: 'character', endpoints: characterEndpoints },
  { id: 'guild', label: 'Guilds', scope: 'guild', endpoints: guildEndpoints },
];

export const NEEDED = [
  'account', 'builds', 'characters', 'guilds', 'inventories', 'progression',
  'pvp', 'tradingpost', 'unlocks', 'wallet', 'wvw',
];

/** Weergave met altijd de ruwe gegevens eronder; mislukt de weergave, dan blijft die over. */
export function renderEndpoint(endpoint, result, context) {
  let content;
  try {
    content = endpoint.render(result, context);
  } catch (error) {
    console.error(error);
    content = notice('This data has an unexpected format. See the raw data.', 'warn');
  }
  return el('div', {}, content, rawView(result));
}
