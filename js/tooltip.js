// Tooltips in de stijl van Guild Wars 2: één zwevend kader dat de muis volgt.
// Alle teksten uit de API worden als tekstknoop ingevoegd, nooit via innerHTML.
import { LOCALE } from './format.js';
import { isSellable } from './prices.js';
import { el } from './views.js';

// ---------- Het zwevende kader ----------

const builders = new WeakMap(); // element -> functie die de inhoud maakt
let box;
let anchor = null;
let dismissed = null; // met Escape gesloten; pas opnieuw tonen na verlaten

/** Geeft een element een tooltip. De inhoud wordt pas bij het tonen opgebouwd. */
export function tooltip(node, build) {
  builders.set(node, build);
  setUp();
  return node;
}

function setUp() {
  if (box) return;
  box = el('div', { id: 'tooltip', role: 'tooltip' });
  box.hidden = true;
  document.body.append(box);

  const find = (node) => {
    while (node && !builders.has(node)) node = node.parentElement;
    return node;
  };
  document.addEventListener('mouseover', (event) => {
    const found = find(event.target);
    if (found !== dismissed) dismissed = null;
    if (!found) hide();
    else if (found !== dismissed) show(found, event.clientX, event.clientY);
  });
  document.addEventListener('mousemove', (event) => {
    if (anchor) place(event.clientX, event.clientY);
  });
  document.addEventListener('mouseout', (event) => {
    if (!event.relatedTarget) hide(); // muis verlaat het venster
  });
  document.addEventListener('focusin', (event) => {
    const found = find(event.target);
    if (found) showAtElement(found);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !anchor) return;
    dismissed = anchor;
    hide();
  });
  document.addEventListener('click', (event) => {
    if (anchor && !anchor.contains(event.target)) hide();
  });
  document.addEventListener('scroll', () => {
    if (anchor && anchor === document.activeElement) showAtElement(anchor);
    else hide();
  }, true);
  // Schermen worden soms onder de muis vervangen.
  new MutationObserver(() => {
    if (anchor && !anchor.isConnected) hide();
  }).observe(document.body, { childList: true, subtree: true });
}

function showAtElement(node) {
  const rect = node.getBoundingClientRect();
  show(node, rect.right, rect.top);
}

function show(node, x, y) {
  if (node !== anchor) {
    hide();
    let content;
    try {
      content = builders.get(node)();
    } catch (error) {
      console.error(error);
      return;
    }
    anchor = node;
    box.replaceChildren(...[content].flat().filter(Boolean));
    box.hidden = false;
    node.setAttribute('aria-describedby', 'tooltip');
  }
  place(x, y);
}

function hide() {
  anchor?.removeAttribute('aria-describedby');
  anchor = null;
  if (box) box.hidden = true;
}

/** Rechtsonder de muis; klapt om aan de randen van het venster. */
function place(x, y) {
  const gap = 16;
  const edge = 6;
  const { offsetWidth: width, offsetHeight: height } = box;
  const { clientWidth, clientHeight } = document.documentElement;
  let left = x + gap;
  if (left + width > clientWidth - edge) left = x - gap - width;
  let top = y + gap;
  if (top + height > clientHeight - edge) top = y - gap - height;
  box.style.left = `${Math.max(edge, Math.min(left, clientWidth - width - edge))}px`;
  box.style.top = `${Math.max(edge, Math.min(top, clientHeight - height - edge))}px`;
}

// ---------- Onderdelen ----------

const ATTRIBUTES = {
  CritDamage: 'Ferocity', ConditionDamage: 'Condition Damage', Healing: 'Healing Power',
  BoonDuration: 'Concentration', ConditionDuration: 'Expertise', AgonyResistance: 'Agony Resistance',
};
const attributeName = (name) => ATTRIBUTES[name] ?? name;

const TYPES = {
  LongBow: 'Longbow', ShortBow: 'Short Bow', Harpoon: 'Spear', Speargun: 'Harpoon Gun',
  Coat: 'Chest', Boots: 'Feet', Gloves: 'Hands', Helm: 'Head', Leggings: 'Legs', HelmAquatic: 'Breather',
};
const typeName = (type) => TYPES[type] ?? String(type).replace(/([a-z])([A-Z])/g, '$1 $2');

const number = (n) => n.toLocaleString(LOCALE);

/** Zet opmaakcodes als <c=@flavor> om in gekleurde tekst. */
export function richText(text) {
  const classes = [];
  const parts = [];
  const tokens = String(text ?? '').replace(/<br\s*\/?>/gi, '\n').split(/(<\/?c(?:=[^>]*)?>)/i);
  for (const token of tokens) {
    if (/^<\/c/i.test(token)) classes.pop();
    else if (/^<c[=>]/i.test(token)) {
      const code = token.slice(3, -1).replace('@', '').toLowerCase();
      const known = code === '#9be8e4' ? 'flavor' : code;
      classes.push(['flavor', 'reminder', 'abilitytype'].includes(known) ? `tt-${known}` : '');
    } else if (token) {
      const style = classes.at(-1);
      parts.push(style ? el('span', { class: style }, token) : token);
    }
  }
  return parts;
}

const COIN = 'https://render.guildwars2.com/file/';
const COINS = [
  ['gold', `${COIN}090A980A96D39FD36FBB004903644C6DBEFB1FFB/156904.png`],
  ['silver', `${COIN}E5A2197D78ECE4AE0349C8B3710D033D22DB0DA6/156907.png`],
  ['copper', `${COIN}6CF8F96A3299CFC75D5CC90617C3C70331A1EF0E/156902.png`],
];

export function coins(copper) {
  const values = [Math.floor(copper / 10000), Math.floor((copper % 10000) / 100), copper % 100];
  const first = values.findIndex((v) => v > 0);
  return el('span', { class: 'tt-coins' }, COINS.slice(first < 0 ? 2 : first).map(([name, src], i) => {
    const value = values[(first < 0 ? 2 : first) + i];
    return el('span', { class: `tt-coin ${name}` }, number(value), el('img', { src, alt: name, width: 16, height: 16 }));
  }));
}

const line = (content, style) => el('div', { class: style }, content);
const section = (...lines) => {
  const present = lines.flat().filter(Boolean);
  return present.length ? el('div', { class: 'tt-section' }, present) : null;
};

function header(name, iconUrl, style, extra) {
  return el('div', { class: 'tt-header' },
    iconUrl && el('img', { src: iconUrl, alt: '', width: 36, height: 36 }),
    el('span', { class: `tt-name ${style}` }, name),
    extra,
  );
}

const rarityStyle = (info) => (info?.rarity ? `name rarity-${info.rarity.toLowerCase()}` : 'tt-title');

// ---------- Items ----------

function upgradeEffects(item) {
  const details = item?.details;
  if (details?.bonuses) return details.bonuses.map((bonus, i) => line(`(${i + 1}): ${bonus}`, 'tt-upgrade'));
  const buff = details?.infix_upgrade?.buff?.description;
  if (buff) return [line(richText(buff), 'tt-upgrade')];
  return (details?.infix_upgrade?.attributes ?? [])
    .map((a) => line(`+${number(a.modifier)} ${attributeName(a.attribute)}`, 'tt-upgrade'));
}

function socket(item, id) {
  return el('div', { class: 'tt-socket' },
    el('div', { class: 'tt-socket-name' },
      item?.icon && el('img', { src: item.icon, alt: '', width: 18, height: 18 }),
      item?.name ?? `Unknown item ${id}`),
    upgradeEffects(item),
  );
}

function bindingText(entry, item) {
  if (entry.binding === 'Character') return entry.bound_to ? `Soulbound to ${entry.bound_to}` : 'Soulbound';
  if (entry.binding) return 'Account Bound';
  const flags = item?.flags ?? [];
  if (flags.includes('SoulbindOnAcquire')) return 'Soulbound on Acquire';
  if (flags.includes('AccountBound')) return 'Account Bound';
  if (flags.includes('SoulBindOnUse')) return 'Soulbound on Use';
  if (flags.includes('AccountBindOnUse')) return 'Account Bound on Use';
  return null;
}

/** entry is het item van de speler ({id, count, stats, upgrades, ...}); lookup bevat de publieke gegevens. */
export function itemTooltip(entry, { items, stats, prices }) {
  const item = items.get(entry.id);
  const details = item?.details ?? {};
  const count = entry.count ?? 1;
  const name = item?.name || `Unknown item ${entry.id}`;

  const own = entry.stats?.attributes
    ? Object.entries(entry.stats.attributes)
    : (details.infix_upgrade?.attributes ?? []).map((a) => [a.attribute, a.modifier]);
  const isUpgrade = item?.type === 'UpgradeComponent';
  const statName = stats?.get(entry.stats?.id ?? details.infix_upgrade?.id)?.name;
  const infusions = entry.infusions ?? [];
  const freeSlots = Math.max(0, (details.infusion_slots?.length ?? 0) - infusions.length);
  const price = isSellable(entry) ? prices?.get(entry.id) : null;
  const priceRow = (label, unit) => el('div', { class: 'tt-price' },
    el('span', {}, count > 1 ? `${label} (${number(count)})` : label), coins(unit * count));

  const subtype = details.weight_class
    ? [`${details.weight_class} Armor`, typeName(details.type)]
    : [details.type ? typeName(details.type) : item?.type && typeName(item.type)];

  return [
    header(count > 1 ? `${number(count)} ${name}` : name, item?.icon, rarityStyle(item)),
    section(
      details.max_power > 0 && line(`Weapon Strength: ${number(details.min_power)} – ${number(details.max_power)}`),
      details.defense > 0 && line(`Defense: ${number(details.defense)}`),
      isUpgrade ? upgradeEffects(item) : own.map(([a, value]) => line(`+${number(value)} ${attributeName(a)}`, 'tt-attribute')),
      !isUpgrade && !own.length && details.infix_upgrade?.buff && line(richText(details.infix_upgrade.buff.description), 'tt-attribute'),
      details.description && line(richText(details.description)),
    ),
    section(
      (entry.upgrades ?? []).map((id) => socket(items.get(id), id)),
      infusions.map((id) => socket(items.get(id), id)),
      Array.from({ length: freeSlots }, () => line('Unused Infusion Slot', 'tt-empty-slot')),
    ),
    item && section(
      line(item.rarity, rarityStyle(item)),
      subtype.filter(Boolean).map((text) => line(text)),
      statName && line(`Stats: ${statName}`),
      item.level > 0 && line(`Required Level: ${item.level}`),
      item.description && line(richText(item.description), 'tt-text'),
      bindingText(entry, item) && line(bindingText(entry, item)),
      !item.flags?.includes('NoSell') && item.vendor_value > 0 && line(coins(item.vendor_value * count)),
    ),
    price && section(
      line('Trading Post', 'tt-reminder'),
      priceRow('Buy order', price.buys.unit_price),
      priceRow('Sell listing', price.sells.unit_price),
    ),
  ];
}

// ---------- Skills en traits ----------

function factText(fact) {
  const raw = fact.text || fact.status || '';
  const label = raw === 'Healing' ? raw : attributeName(raw); // genezing, niet het attribuut
  switch (fact.type) {
    case 'Buff':
    case 'PrefixedBuff': {
      const stacks = fact.apply_count > 1 ? `${fact.apply_count}x ` : '';
      const duration = fact.duration ? ` (${fact.duration}s)` : '';
      return `${stacks}${fact.status ?? label}${duration}${fact.description ? `: ${fact.description}` : ''}`;
    }
    case 'BuffConversion':
      return `Gain ${attributeName(fact.target)} Based on a Percentage of ${attributeName(fact.source)}: ${fact.percent}%`;
    case 'ComboField':
      return `Combo Field: ${fact.field_type}`;
    case 'ComboFinisher':
      return `Combo Finisher: ${fact.finisher_type}${fact.percent < 100 ? ` (${fact.percent}% chance)` : ''}`;
    case 'Damage':
      return fact.hit_count > 1 ? `${label} (${fact.hit_count} hits)` : label;
    case 'Distance':
    case 'Radius':
      return `${label}: ${number(fact.distance)}`;
    case 'Time':
    case 'Duration':
      return `${label}: ${fact.duration}s`;
    default:
      if (fact.percent !== undefined) return `${label}: ${fact.percent}%`;
      if (typeof fact.value === 'number') return `${label}: ${number(fact.value)}`;
      return label;
  }
}

export function skillTooltip(info) {
  const facts = info.facts ?? [];
  const recharge = facts.find((f) => f.type === 'Recharge');
  return [
    header(info.name, info.icon, 'tt-title', recharge && el('span', { class: 'tt-recharge' },
      number(recharge.value), el('img', { src: recharge.icon, alt: 'Recharge', width: 16, height: 16 }))),
    info.description && line(richText(info.description), 'tt-text'),
    section(facts.filter((f) => f !== recharge).map((fact) => el('div', { class: 'tt-fact' },
      fact.icon && el('img', { src: fact.icon, alt: '', width: 18, height: 18 }),
      el('span', {}, richText(factText(fact)))))),
  ];
}

// ---------- Overige zaken (skins, titels, achievements, ...) ----------

export function entityTooltip(info, fallback) {
  if (info?.facts) return skillTooltip(info);
  if (info && 'vendor_value' in info) {
    return itemTooltip({ id: info.id }, { items: new Map([[info.id, info]]) });
  }
  return [
    header(info?.name || String(fallback), info?.icon, rarityStyle(info)),
    section(
      info?.rarity && line(info.rarity, rarityStyle(info)),
      typeof info?.type === 'string' && info.type !== 'Default' && line(typeName(info.type)),
      info?.description && line(richText(info.description), 'tt-text'),
      info?.requirement && line(richText(info.requirement), 'tt-text'),
    ),
  ];
}
