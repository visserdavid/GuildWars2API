// Statistieken die in één oogopslag iets over een karakter vertellen.
// Ontbreekt een veld (bv. door een ontbrekende permissie), dan valt die regel weg.
import { fetchByIds } from './api.js';
import { LOCALE } from './format.js';
import { lookup } from './lookups.js';
import { SLOT_GROUPS, el, icon, lazy, rarityClass } from './views.js';

const DAY = 24 * 60 * 60 * 1000;

const parseDate = (text) => {
  const date = new Date(text ?? NaN);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Dagnummer van de kalenderdag, ongevoelig voor zomertijd. */
const dayNumber = (year, month, day) => Date.UTC(year, month, day) / DAY;
const dayOf = (date) => dayNumber(date.getFullYear(), date.getMonth(), date.getDate());

export function lastPlayedText(character, now = new Date()) {
  const date = parseDate(character.last_modified);
  if (!date) return null;
  const days = Math.max(0, dayOf(now) - dayOf(date));
  // Hoe langer geleden, hoe grover de eenheid.
  const [amount, unit] = (days < 7 && [days, 'day'])
    || (days < 35 && [Math.floor(days / 7), 'week'])
    || (days < 365 && [Math.min(11, Math.floor(days / 30.44)), 'month'])
    || [Math.floor(days / 365), 'year'];
  const format = new Intl.RelativeTimeFormat(LOCALE, { numeric: unit === 'day' ? 'auto' : 'always' });
  return `Last played ${format.format(amount ? -amount : 0, unit)}`;
}

/** Leeftijd in jaren en het aantal dagen tot de volgende verjaardag. */
export function birthdayText(character, now = new Date()) {
  const created = parseDate(character.created);
  if (!created) return null;
  const today = dayOf(now);
  const anniversary = (year) => dayNumber(year, created.getMonth(), created.getDate());
  const year = now.getFullYear();
  const passed = anniversary(year) <= today;
  const years = Math.max(0, year - created.getFullYear() - (passed ? 0 : 1));
  const age = years ? `${years} ${years === 1 ? 'year' : 'years'} old` : 'Less than a year old';
  if (anniversary(year) === today && years) return `${age} · birthday today`;
  const days = anniversary(anniversary(year) > today ? year : year + 1) - today;
  return `${age} · birthday in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Actieve disciplines, hoogste eerst. */
export function craftingText(character) {
  const active = (character.crafting ?? []).filter((c) => c.active).sort((a, b) => b.rating - a.rating);
  return active.length ? active.map((c) => `${c.discipline} ${c.rating}`).join(' · ') : null;
}

export function playShare(character, totalAge) {
  if (!totalAge || character.age === undefined) return null;
  const percent = (character.age / totalAge) * 100;
  const label = percent > 0 && percent < 1 ? '<1' : String(Math.round(percent));
  return el('span', { class: 'share' },
    el('span', { class: 'muted' }, `${label}% of playtime`),
    el('span', { class: 'bar', 'aria-hidden': 'true' }, el('span', { style: `width:${percent.toFixed(1)}%` })),
  );
}

/** Extra regels op een karakterkaart; gebruikt alleen al geladen gegevens. */
export function cardStats(character, totalAge) {
  return [
    // De verjaardagsregel is lang; twee korte regels houden alle kaarten even hoog.
    ...[lastPlayedText(character), ...(birthdayText(character)?.split(' · ') ?? []), craftingText(character)]
      .map((text) => text && el('span', { class: 'muted' }, text)),
    playShare(character, totalAge),
  ];
}

export function inventorySpace(character) {
  if (!character.bags) return null;
  const slots = character.bags.filter(Boolean).flatMap((bag) => bag.inventory);
  return { used: slots.filter(Boolean).length, total: slots.length };
}

/** Gedragen wapens, harnas en sieraden (zonder aquatic en gereedschap). */
export function wornGear(character) {
  const slots = new Set(SLOT_GROUPS
    .filter(([title]) => ['Weapons', 'Armor', 'Trinkets'].includes(title))
    .flatMap(([, group]) => Object.keys(group)));
  return character.equipment?.filter((e) => slots.has(e.slot)
    && (!e.location || e.location === 'Equipped' || e.location === 'EquippedFromLegendaryArmory'));
}

const RARITIES = ['Legendary', 'Ascended', 'Exotic', 'Rare', 'Masterwork', 'Fine', 'Basic', 'Junk', 'Unknown'];
const none = () => el('span', { class: 'muted' }, 'None');
const unavailable = () => el('span', { class: 'muted' }, 'Unavailable');

async function gearQuality(equipment) {
  if (!equipment.length) return none();
  const items = await fetchByIds('/items', equipment.map((e) => e.id));
  const counts = new Map();
  for (const entry of equipment) {
    const rarity = items.get(entry.id)?.rarity ?? 'Unknown';
    counts.set(rarity, (counts.get(rarity) ?? 0) + 1);
  }
  return el('span', { class: 'rarities' }, RARITIES.filter((r) => counts.has(r))
    .map((rarity) => el('span', { class: `name ${rarityClass({ rarity })}` }, `${counts.get(rarity)} ${rarity}`)));
}

async function eliteSpecialization(tabs) {
  const active = tabs.find((t) => t.is_active);
  if (!active) return unavailable();
  const ids = (active.build.specializations ?? []).map((s) => s?.id).filter(Boolean);
  const specs = await fetchByIds('/specializations', ids);
  const elite = [...specs.values()].find((s) => s?.elite);
  if (elite) return el('span', { class: 'entity' }, icon(elite.icon, '', 24), elite.name);
  return ids.some((id) => !specs.get(id)) ? unavailable() : none();
}

async function nameOf(kind, id, key) {
  if (!id) return none();
  const name = (await lookup(kind, [id], key)).get(id)?.name;
  return name ?? unavailable();
}

/** Blok met statistieken op de detailpagina. Elke regel laadt en faalt apart. */
export function detailStats(character, key) {
  const row = (label, build) => [el('dt', {}, label), el('dd', {}, lazy(() => build().catch((error) => {
    console.warn(`${label}: ${error.message}`);
    return unavailable();
  })))];
  const space = inventorySpace(character);
  const gear = wornGear(character);
  return el('dl', { class: 'stats' },
    character.build_tabs && row('Elite Specialization', () => eliteSpecialization(character.build_tabs)),
    gear && row('Gear Quality', () => gearQuality(gear)),
    space && row('Inventory', async () => `${space.used} / ${space.total} slots used`),
    row('Title', () => nameOf('titles', character.title, key)),
    row('Guild', () => nameOf('guilds', character.guild, key)),
  );
}
