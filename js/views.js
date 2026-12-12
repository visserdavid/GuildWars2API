// Opbouw van de schermen. Alle teksten uit de API gaan als tekstknoop de pagina in
// (nooit via innerHTML), zodat ze niet als HTML worden uitgevoerd.
import { fetchByIds } from './api.js';
import { LOCALE } from './format.js';
import { fetchPrices, valueText } from './prices.js';
import { cardStats, playShare } from './stats.js';
import { itemTooltip, skillTooltip, tooltip } from './tooltip.js';

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name === 'class') node.className = value;
    else node.setAttribute(name, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const notice = (text, kind = 'info') => el('p', { class: `notice ${kind}` }, text);

/** Toont "Laden…" en vervangt dat door het resultaat (of een foutmelding). */
export function lazy(build) {
  const box = el('div', {}, notice('Loading…'));
  build().then(
    (content) => box.replaceChildren(...[content].flat()),
    (error) => {
      console.error(error);
      box.replaceChildren(notice(error.message, 'error'));
    },
  );
  return box;
}

export const cleanText = (text) =>
  (text ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/?c[^>]*>/gi, '').trim();

export const icon = (src, alt = '', size = 48) =>
  src
    ? el('img', { src, alt, width: size, height: size, loading: 'lazy', class: 'icon' })
    : el('span', { class: 'icon unknown', style: `width:${size}px;height:${size}px` }, '?');

export const rarityClass = (item) => `rarity-${(item?.rarity ?? 'unknown').toLowerCase()}`;

export const SLOT_GROUPS = [
  ['Weapons', {
    WeaponA1: 'Main Hand (Set 1)', WeaponA2: 'Off Hand (Set 1)',
    WeaponB1: 'Main Hand (Set 2)', WeaponB2: 'Off Hand (Set 2)',
  }],
  ['Armor', {
    Helm: 'Head', Shoulders: 'Shoulders', Coat: 'Chest',
    Gloves: 'Hands', Leggings: 'Legs', Boots: 'Feet',
  }],
  ['Trinkets', {
    Backpack: 'Back', Amulet: 'Amulet', Accessory1: 'Accessory 1', Accessory2: 'Accessory 2',
    Ring1: 'Ring 1', Ring2: 'Ring 2', Relic: 'Relic',
  }],
  ['Aquatic', {
    HelmAquatic: 'Breather', WeaponAquaticA: 'Aquatic Weapon 1', WeaponAquaticB: 'Aquatic Weapon 2',
  }],
  ['Tools', {
    Sickle: 'Harvesting Sickle', Axe: 'Logging Axe', Pick: 'Mining Pick',
    FishingRod: 'Fishing Rod', FishingBait: 'Bait', FishingLure: 'Lure',
    PowerCore: 'Power Core', SensoryArray: 'Sensory Array', ServiceChip: 'Service Chip',
  }],
];

export function formatAge(seconds) {
  const hours = Math.floor((seconds ?? 0) / 3600);
  const minutes = Math.floor(((seconds ?? 0) % 3600) / 60);
  return `${hours.toLocaleString(LOCALE)}h ${minutes}m`;
}

const formatNumber = (n) => (n ?? 0).toLocaleString(LOCALE);

/** Sterfgevallen per gespeeld uur; zonder speeltijd valt er niets te berekenen. */
export function deathsPerHour(character) {
  if (!character.age) return '— deaths per hour';
  const rate = (character.deaths ?? 0) / (character.age / 3600);
  return `${rate.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} deaths per hour`;
}

export function overview(characters, onSelect, accountAge = null) {
  if (!characters.length) return notice('This account has no characters yet.');
  const listedAge = characters.reduce((sum, c) => sum + (c.age ?? 0), 0);
  // De accounttijd telt ook verwijderde karakters mee; het verschil heeft geen karakter.
  const totalAge = Math.max(accountAge ?? 0, listedAge);
  const unassignedAge = accountAge === null ? 0 : totalAge - listedAge;
  const totalDeaths = characters.reduce((sum, c) => sum + (c.deaths ?? 0), 0);
  const sorted = [...characters].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));

  return el('section', {},
    el('p', { class: 'summary' },
      `${characters.length} ${characters.length === 1 ? 'character' : 'characters'} · ${formatAge(totalAge)} played · ${formatNumber(totalDeaths)} deaths`
      + (accountAge === null ? '' : ` · ${formatAge(unassignedAge)} on deleted characters`)),
    el('div', { class: 'cards' }, sorted.map((c) =>
      el('button', { type: 'button', class: `card prof-${c.profession.toLowerCase()}`, onclick: () => onSelect(c.name) },
        el('strong', {}, c.name),
        el('span', {}, `Level ${c.level} ${c.race} ${c.profession}`),
        el('span', { class: 'muted' }, `${formatAge(c.age)} · ${formatNumber(c.deaths)} deaths`),
        el('span', { class: 'muted' }, deathsPerHour(c)),
        cardStats(c, totalAge),
      )),
    accountAge !== null && unassignedAge > 0 && el('div', { class: 'card unassigned' },
        el('strong', {}, 'No character'),
        el('span', {}, 'Deleted or unlinked characters'),
        el('span', { class: 'muted' }, formatAge(unassignedAge)),
        playShare({ age: unassignedAge }, totalAge),
      )),
  );
}

/** Verzamelt de id's van items, upgrades, infusies en stats en haalt ze in bulk op. */
export async function resolveItems(entries) {
  const present = entries.filter(Boolean);
  const items = await fetchByIds('/items', present.flatMap((e) =>
    [e.id, ...(e.upgrades ?? []), ...(e.infusions ?? [])]));
  const [stats, prices] = await Promise.all([
    fetchByIds('/itemstats', present.map((e) => statId(e, items.get(e.id)))),
    fetchPrices(present.map((e) => e.id)),
  ]);
  return { items, stats, prices };
}

const statId = (entry, item) => entry.stats?.id ?? item?.details?.infix_upgrade?.id;

function describeItem(entry, { items, stats }) {
  const item = items.get(entry.id);
  const names = (ids) => (ids ?? []).map((id) => items.get(id)?.name ?? `Unknown item ${id}`);
  return {
    item,
    name: item?.name ?? `Unknown item ${entry.id}`,
    stat: stats.get(statId(entry, item))?.name,
    upgrades: names(entry.upgrades),
    infusions: names(entry.infusions),
  };
}

export function slotTile(entry, lookup) {
  if (!entry) {
    return tooltip(el('div', { class: 'tile empty', 'aria-label': 'Empty' }),
      () => el('div', { class: 'tt-reminder' }, 'Empty'));
  }
  const { name, item } = describeItem(entry, lookup);
  const tile = el('div', { class: `tile ${rarityClass(item)}`, 'aria-label': name, 'data-name': name.toLowerCase(), tabindex: '0' },
    icon(item?.icon, name),
    entry.count > 1 && el('span', { class: 'count' }, String(entry.count)),
  );
  return tooltip(tile, () => itemTooltip(entry, lookup));
}

export function equipmentView(character) {
  if (!character.equipment) return notice('No equipment available. The key needs the "builds" or "inventories" permission.', 'warn');
  // De lijst bevat ook items uit andere uitrustingstabs; "location" zegt wat echt gedragen wordt.
  const worn = character.equipment.filter((e) =>
    !e.location || e.location === 'Equipped' || e.location === 'EquippedFromLegendaryArmory');
  const tabs = character.equipment_tabs ?? [];
  if (tabs.length < 2) return gearList(worn);
  return tabPicker([
    { label: 'Currently Equipped', render: () => gearList(worn) },
    ...tabs.map((tab) => ({
      label: `${tab.name || `Tab ${tab.tab}`}${tab.is_active ? ' ★' : ''}`,
      render: () => gearList(tab.equipment ?? []),
    })),
  ]);
}

/** Rij knoppen met daaronder de inhoud van de gekozen knop. */
export function tabPicker(options, initial = 0) {
  const content = el('div');
  const buttons = options.map((option, index) => el('button', { type: 'button', onclick: () => show(index) }, option.label));
  function show(index) {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    content.replaceChildren(options[index].render());
  }
  if (options.length) show(initial);
  return el('div', {}, el('div', { class: 'toolbar' }, buttons), content);
}

export function gearList(equipment) {
  if (!equipment.length) return notice('No items.');

  return lazy(async () => {
    const lookup = await resolveItems(equipment);
    const bySlot = new Map(equipment.filter((e) => e.slot).map((e) => [e.slot, e]));
    const known = new Set(SLOT_GROUPS.flatMap(([, slots]) => Object.keys(slots)));
    const others = Object.fromEntries([...bySlot.keys()].filter((s) => !known.has(s)).map((s) => [s, s]));

    return el('div', { class: 'columns' }, [...SLOT_GROUPS, ['Other', others]].map(([title, slots]) => {
      const rows = Object.entries(slots).filter(([slot]) => bySlot.has(slot)).map(([slot, label]) => {
        const entry = bySlot.get(slot);
        const info = describeItem(entry, lookup);
        return el('li', { class: 'row' },
          slotTile(entry, lookup),
          el('div', {},
            el('span', { class: 'muted' }, label),
            el('strong', { class: `name ${rarityClass(info.item)}` }, info.name),
            info.stat && el('span', {}, info.stat),
            [...info.upgrades, ...info.infusions].map((n) => el('span', { class: 'muted' }, `+ ${n}`)),
          ));
      });
      return rows.length ? el('section', {}, el('h3', {}, title), el('ul', { class: 'rows' }, rows)) : null;
    }));
  });
}

export function inventoryView(character) {
  const bags = character.bags;
  if (!bags) return notice('No inventory available. The key needs the "inventories" permission.', 'warn');

  return lazy(async () => {
    const used = bags.filter(Boolean);
    const lookup = await resolveItems(used.flatMap((bag) => [bag, ...bag.inventory]));
    return used.map((bag, index) => {
      const filled = bag.inventory.filter(Boolean).length;
      return el('section', {},
        el('h3', {}, `${index + 1}. ${lookup.items.get(bag.id)?.name ?? 'Bag'} (${filled}/${bag.inventory.length})`),
        el('div', { class: 'grid' }, bag.inventory.map((entry) => slotTile(entry, lookup))),
      );
    });
  });
}

export function bankView(bank) {
  return lazy(async () => {
    const lookup = await resolveItems(bank);
    const filled = bank.filter(Boolean).length;
    const grid = el('div', { class: 'grid' }, bank.map((entry) => slotTile(entry, lookup)));
    const result = el('span', { class: 'muted', 'aria-live': 'polite' });
    const search = el('input', {
      type: 'search',
      placeholder: 'Search by item name…',
      'aria-label': 'Search the bank',
      oninput: (event) => {
        const query = event.target.value.trim().toLowerCase();
        let hits = 0;
        for (const tile of grid.children) {
          const match = !query || (tile.dataset.name ?? '').includes(query);
          tile.hidden = !match;
          if (match) hits += 1;
        }
        result.textContent = query ? `${hits} found` : '';
      },
    });
    return el('section', {},
      el('h2', {}, 'Bank'),
      el('p', { class: 'summary' }, `${filled} of ${bank.length} slots used`),
      el('p', { class: 'summary value' }, valueText(bank, lookup.prices)),
      el('div', { class: 'toolbar' }, search, result),
      grid,
    );
  });
}

export function buildView(character) {
  const tabs = character.build_tabs;
  if (!tabs) return notice('No builds available. The key needs the "builds" permission.', 'warn');
  if (!tabs.length) return notice('This character has no build templates.');
  return tabPicker(tabs.map((tab) => ({
    label: `${tab.build.name || `Build ${tab.tab}`}${tab.is_active ? ' ★' : ''}`,
    render: () => buildDetails(tab.build),
  })), Math.max(0, tabs.findIndex((t) => t.is_active)));
}

export function buildDetails(build) {
  return lazy(async () => {
    const specs = (build.specializations ?? []).filter((s) => s?.id);
    const skillSets = [['Skills', build.skills], ['Aquatic Skills', build.aquatic_skills]]
      .map(([title, set]) => [title, [set?.heal, ...(set?.utilities ?? []), set?.elite]])
      .filter(([, ids]) => ids.some(Boolean));
    const legendIds = [...(build.legends ?? []), ...(build.aquatic_legends ?? [])];
    const petIds = [...(build.pets?.terrestrial ?? []), ...(build.pets?.aquatic ?? [])];

    const [specInfo, legends, pets] = await Promise.all([
      fetchByIds('/specializations', specs.map((s) => s.id)),
      fetchByIds('/legends', legendIds),
      fetchByIds('/pets', petIds),
    ]);
    const traitIds = specs.flatMap((s) => [...(specInfo.get(s.id)?.minor_traits ?? []), ...(s.traits ?? [])]);
    const skillIds = [...skillSets.flatMap(([, ids]) => ids), ...[...legends.values()].map((l) => l?.swap)];
    const [traits, skills] = await Promise.all([
      fetchByIds('/traits', traitIds),
      fetchByIds('/skills', skillIds),
    ]);

    const withTooltip = (node, info) => (info ? tooltip(node, () => skillTooltip(info)) : node);
    const chip = (info, fallback) => withTooltip(el('li', { class: 'chip', tabindex: '0' },
      icon(info?.icon, '', 36), el('span', {}, info?.name ?? fallback)), info);
    const chipList = (title, chips) => chips.length
      ? el('section', {}, el('h3', {}, title), el('ul', { class: 'chips' }, chips))
      : null;

    const specSections = specs.map((spec) => {
      const info = specInfo.get(spec.id);
      const minor = info?.minor_traits ?? [];
      const major = spec.traits ?? [];
      return el('section', { class: 'spec' },
        el('h3', {}, icon(info?.icon, '', 32), `${info?.name ?? `Specialization ${spec.id}`}${info?.elite ? ' (elite)' : ''}`),
        el('ul', { class: 'chips' }, [0, 1, 2].flatMap((i) => [
          minor[i] && withTooltip(el('li', { class: 'chip minor', tabindex: '0' },
            icon(traits.get(minor[i])?.icon, traits.get(minor[i])?.name ?? '', 24)), traits.get(minor[i])),
          major[i] ? chip(traits.get(major[i]), `Trait ${major[i]}`) : el('li', { class: 'chip muted' }, 'Not selected'),
        ])),
      );
    });

    const sections = [
      ...specSections,
      ...skillSets.map(([title, ids]) =>
        chipList(title, ids.filter(Boolean).map((id) => chip(skills.get(id), `Skill ${id}`)))),
      chipList('Legends', legendIds.filter(Boolean).map((id) =>
        chip(skills.get(legends.get(id)?.swap), id))),
      chipList('Pets', petIds.filter(Boolean).map((id) => chip(pets.get(id), `Pet ${id}`))),
    ].filter(Boolean);

    return sections.length ? sections : notice('This build template is empty.');
  });
}

export function craftingView(character) {
  const crafting = character.crafting;
  if (!crafting) return notice('No crafting data available for this key.', 'warn');
  if (!crafting.length) return notice('This character has not learned a crafting discipline yet.');

  const sorted = [...crafting].sort((a, b) => b.active - a.active || b.rating - a.rating);
  return el('ul', { class: 'crafting' }, sorted.map((c) => {
    return el('li', { class: c.active ? 'active' : 'inactive' },
      el('strong', {}, c.discipline),
      el('progress', { max: String(Math.max(500, c.rating)), value: String(c.rating) }),
      el('span', {}, String(c.rating)),
      el('span', { class: 'muted' }, c.active ? 'Active' : 'Inactive'),
    );
  }));
}
