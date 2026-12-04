// Zoeken in alle opslag tegelijk: waar ligt welk item, en wat is het waard?
import { apiGet, fetchByIds } from './api.js';
import { LOCALE, formatCoins } from './format.js';
import { fetchPrices, isSellable, totalValue, valueText } from './prices.js';
import { entity, pagedList } from './render.js';
import { el, lazy, notice } from './views.js';

/** Alle plekken waar items kunnen liggen. Elke bron levert {id, count, binding, location}. */
function sources(session, loadCharacters) {
  const account = (label, permission, path, entriesOf = (r) => r) => ({
    label,
    permission,
    load: async () => entriesOf(await apiGet(path, { key: session.key }))
      .filter(Boolean).map((entry) => ({ ...entry, location: label })),
  });
  return [
    account('Bank', 'inventories', '/account/bank'),
    account('Material Storage', 'inventories', '/account/materials'),
    account('Shared Inventory', 'inventories', '/account/inventory'),
    account('Legendary Armory', 'inventories', '/account/legendaryarmory',
      // Legendarische items uit de armory zijn nooit verkoopbaar.
      (rows) => rows.map((r) => ({ ...r, binding: 'Account' }))),
    account('Delivery Box', 'tradingpost', '/commerce/delivery', (r) => r.items),
    { label: 'Characters', permission: 'characters', load: async () => (await loadCharacters()).flatMap(characterEntries) },
  ];
}

function characterEntries(character) {
  const at = (location, entry) => ({ ...entry, location: `${character.name} (${location})` });
  const bags = (character.bags ?? []).filter(Boolean);
  const equipment = (character.equipment ?? [])
    // Items uit de legendary armory tellen daar al mee.
    .filter((e) => !e.location || e.location === 'Equipped' || e.location === 'Armory')
    .map(({ location, count, ...e }) => at(location === 'Armory' ? 'Equipment Templates' : 'Equipped', { ...e, count: 1 }));
  return [
    ...bags.flatMap((bag) => bag.inventory.filter(Boolean).map((e) => at('Inventory', e))),
    // Een tas die in gebruik is, is niet te verkopen.
    ...bags.map((bag) => at('Bags', { id: bag.id, count: 1, binding: 'Character' })),
    ...equipment,
  ];
}

/** Voegt gelijke items samen tot één regel met aantallen per plek. */
export function combine(entries) {
  const rows = new Map();
  for (const entry of entries) {
    const count = entry.count ?? 1;
    if (count <= 0) continue;
    if (!rows.has(entry.id)) rows.set(entry.id, { id: entry.id, count: 0, locations: new Map(), entries: [] });
    const row = rows.get(entry.id);
    row.count += count;
    row.locations.set(entry.location, (row.locations.get(entry.location) ?? 0) + count);
    row.entries.push(entry);
  }
  return [...rows.values()];
}

function resultsTable(rows, prices) {
  const money = (row, side) => {
    if (!row.entries.some(isSellable)) return el('span', { class: 'muted' }, 'Bound');
    if (!prices?.get(row.id)) return el('span', { class: 'muted' }, '—');
    return formatCoins(totalValue(row.entries, prices)[side]);
  };
  return el('div', { class: 'scroll' }, el('table', {},
    el('thead', {}, el('tr', {}, ['Item', 'Count', 'Locations', 'Buy Order Value', 'Sell Listing Value'].map((t) => el('th', {}, t)))),
    el('tbody', {}, rows.map((row) => el('tr', {},
      el('td', {}, entity(row.item, row.name)),
      el('td', {}, row.count.toLocaleString(LOCALE)),
      el('td', {}, el('ul', { class: 'nested' }, [...row.locations].map(([place, n]) =>
        el('li', {}, `${place}: ${n.toLocaleString(LOCALE)}`)))),
      el('td', { class: 'money' }, money(row, 'buy')),
      el('td', { class: 'money' }, money(row, 'sell')),
    ))),
  ));
}

export function searchView(session, loadCharacters) {
  return lazy(async () => {
    const skipped = [];
    const found = await Promise.all(sources(session, loadCharacters).map(async (source) => {
      if (!session.permissions.has(source.permission)) {
        skipped.push(`${source.label} (missing "${source.permission}" permission)`);
        return [];
      }
      try {
        return await source.load();
      } catch (error) {
        console.warn(`${source.label}: ${error.message}`);
        skipped.push(`${source.label} (${error.message})`);
        return [];
      }
    }));

    const rows = combine(found.flat());
    const ids = rows.map((r) => r.id);
    const [items, prices] = await Promise.all([fetchByIds('/items', ids), fetchPrices(ids)]);
    for (const row of rows) {
      row.item = items.get(row.id);
      row.name = row.item?.name ?? `Unknown item ${row.id}`;
    }

    const byName = (a, b) => a.name.localeCompare(b.name);
    const worth = (row) => (prices ? totalValue(row.entries, prices).sell : 0);
    const orders = { name: byName, value: (a, b) => worth(b) - worth(a) || byName(a, b) };
    const list = el('div');
    const show = (order) => list.replaceChildren(pagedList(
      [...rows].sort(orders[order]), '',
      { hints: {}, searchOf: (row) => row.name.toLowerCase(), searchLabel: 'Search by item name…' },
      (slice) => resultsTable(slice, prices),
    ));
    const sort = el('select', { 'aria-label': 'Sort by', onchange: (event) => show(event.target.value) },
      el('option', { value: 'name' }, 'Sort by name'),
      el('option', { value: 'value' }, 'Sort by value'));
    show('name');

    return el('div', {},
      skipped.length ? notice(`Not searched: ${skipped.join(', ')}. Results and totals are incomplete.`, 'warn') : null,
      el('p', { class: 'summary' }, valueText(rows.flatMap((r) => r.entries), prices)),
      el('p', { class: 'muted' }, 'Totals exclude bound items and Trading Post fees. Upgrades inside items, guild storage and active sell listings are not included.'),
      el('div', { class: 'toolbar' }, sort),
      list,
    );
  });
}
