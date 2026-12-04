// Vertaalt id's uit accountgegevens naar namen en iconen via de publieke eindpunten.
import { apiGet, fetchByIds } from './api.js';

const SMALL_WORDS = new Set(['of', 'the', 'and', 'in', 'to', 'for']);

/** "vale_guardian" -> "Vale Guardian". */
export const pretty = (id) => String(id).split('_')
  .map((word, i) => (i && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
  .join(' ');

/** Eenvoudige opzoeklijst: haal id's op en maak er {name, icon, ...} van. */
const simple = (endpoint, map = (e) => e) => async (ids) => {
  const found = await fetchByIds(endpoint, ids);
  return new Map(ids.map((id) => [id, found.get(id) ? map(found.get(id)) : null]));
};

/** Voor lijsten die naar een item verwijzen (recepten, glyphs). */
const viaItem = (endpoint, itemField) => async (ids) => {
  const found = await fetchByIds(endpoint, ids);
  const items = await fetchByIds('/items', [...found.values()].map((e) => e?.[itemField]));
  return new Map(ids.map((id) => [id, items.get(found.get(id)?.[itemField]) ?? null]));
};

// Sommige lijsten zijn klein en genest; die halen we in één keer helemaal op.
const wholeLists = new Map();
export function fetchAll(endpoint) {
  if (!wholeLists.has(endpoint)) {
    const request = apiGet(endpoint, { params: { ids: 'all', lang: 'en' } });
    request.catch(() => wholeLists.delete(endpoint));
    wholeLists.set(endpoint, request);
  }
  return wholeLists.get(endpoint);
}

async function heroSkins(ids) {
  const heroes = await fetchAll('/pvp/heroes');
  const skins = new Map(heroes.flatMap((h) => h.skins ?? []).map((s) => [s.id, s]));
  return new Map(ids.map((id) => [id, skins.get(id) ?? null]));
}

async function training(ids, profession) {
  const found = await fetchByIds('/professions', [profession]);
  const tracks = new Map((found.get(profession)?.training ?? []).map((t) => [t.id, t]));
  return new Map(ids.map((id) => [id, tracks.get(id) ?? null]));
}

const guildCache = new Map();
async function guilds(ids, key) {
  return new Map(await Promise.all(ids.map(async (id) => {
    if (!guildCache.has(id)) {
      try {
        const guild = await apiGet(`/guild/${encodeURIComponent(id)}`, { key });
        guildCache.set(id, { name: `${guild.name} [${guild.tag}]` });
      } catch {
        return [id, null];
      }
    }
    return [id, guildCache.get(id)];
  })));
}

const ACCESS = {
  None: 'None', PlayForFree: 'Free to Play', GuildWars2: 'Guild Wars 2', HeartOfThorns: 'Heart of Thorns',
  PathOfFire: 'Path of Fire', EndOfDragons: 'End of Dragons', SecretsOfTheObscure: 'Secrets of the Obscure',
  JanthirWilds: 'Janthir Wilds',
};

const KINDS = {
  label: async (ids) => new Map(ids.map((id) => [id, { name: pretty(id) }])),
  access: async (ids) => new Map(ids.map((id) => [id, ACCESS[id] ? { name: ACCESS[id] } : null])),
  items: simple('/items'),
  skins: simple('/skins'),
  dyes: simple('/colors', (c) => ({ name: c.name, color: c.cloth?.rgb })),
  titles: simple('/titles'),
  minis: simple('/minis'),
  outfits: simple('/outfits'),
  gliders: simple('/gliders'),
  finishers: simple('/finishers'),
  mailcarriers: simple('/mailcarriers'),
  novelties: simple('/novelties'),
  mountSkins: simple('/mounts/skins'),
  mountTypes: simple('/mounts/types'),
  jadebots: simple('/jadebots'),
  skiffs: simple('/skiffs'),
  emotes: simple('/emotes', (e) => ({ name: pretty(e.id), description: e.commands?.join(' ') })),
  cats: simple('/home/cats', (c) => ({ name: pretty(c.hint) })),
  decorations: simple('/homestead/decorations'),
  glyphs: viaItem('/homestead/glyphs', 'item_id'),
  recipes: viaItem('/recipes', 'output_item_id'),
  legendary: simple('/items'),
  currencies: simple('/currencies'),
  achievements: simple('/achievements'),
  masteries: simple('/masteries'),
  quests: simple('/quests'),
  answers: simple('/backstory/answers', (a) => ({ name: a.title, description: a.description })),
  guildUpgrades: simple('/guild/upgrades'),
  maps: simple('/maps'),
  worlds: simple('/worlds'),
  seasons: simple('/pvp/seasons'),
  amulets: simple('/pvp/amulets'),
  itemstats: simple('/itemstats'),
  specializations: simple('/specializations'),
  traits: simple('/traits'),
  skills: simple('/skills'),
  pets: simple('/pets'),
  legends: async (ids) => {
    const found = await fetchByIds('/legends', ids);
    const swaps = await fetchByIds('/skills', [...found.values()].map((l) => l?.swap));
    return new Map(ids.map((id) => [id, swaps.get(found.get(id)?.swap) ?? null]));
  },
  heroSkins,
};

/** kind is een naam uit KINDS, "guilds" of "training:<beroep>". */
export function lookup(kind, ids, key) {
  if (kind === 'guilds') return guilds(ids, key);
  if (kind.startsWith('training:')) return training(ids, kind.slice('training:'.length));
  return KINDS[kind](ids);
}
