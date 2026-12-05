// Algemene weergaven: tabellen, collecties, checklists en ruwe gegevens.
import { lookup, pretty } from './lookups.js';
import { LOCALE, Money, coinText, coins } from './format.js';
import { entityTooltip, tooltip } from './tooltip.js';
import { cleanText, el, icon, lazy, notice } from './views.js';

const PAGE = 100;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const join = (path, key) => (path ? `${path}.${key}` : key);

const COLUMN_TITLES = { id: 'ID', coins: 'Coins', pvp_rank: 'PvP Rank', wvw_rank: 'WvW Rank', wvw: 'WvW', pvp: 'PvP', pve: 'PvE', daily_ap: 'Daily AP', monthly_ap: 'Monthly AP' };

/** Maakt van een veldnaam uit de API een leesbare kop, bv. "item_id" -> "Item". */
function columnTitle(field, path, ctx) {
  if (field === 'id' && hintFor(ctx.hints, path)) return 'Name';
  return COLUMN_TITLES[field] ?? pretty(field.replace(/_id$/, ''));
}

/**
 * hints koppelt een pad in de gegevens aan een opzoeklijst (of "coins").
 * Lijsten tellen niet mee in het pad. "*.naam" past op elk pad dat zo eindigt.
 */
function hintFor(hints, path) {
  if (Object.hasOwn(hints, path)) return hints[path];
  const match = Object.keys(hints).find((k) => k.startsWith('*.') && (path === k.slice(2) || path.endsWith(k.slice(1))));
  return match ? hints[match] : undefined;
}

function collectIds(value, path, hints, wanted) {
  if (Array.isArray(value)) value.forEach((v) => collectIds(v, path, hints, wanted));
  else if (isObject(value)) Object.entries(value).forEach(([k, v]) => collectIds(v, join(path, k), hints, wanted));
  else if (value !== null && value !== undefined) {
    const kind = hintFor(hints, path);
    if (kind && kind !== 'coins') {
      if (!wanted.has(kind)) wanted.set(kind, new Set());
      wanted.get(kind).add(value);
    }
  }
}

/** Zoekt alle namen op die in deze waarden voorkomen. */
async function resolveNames(values, path, ctx) {
  const wanted = new Map();
  values.forEach((v) => collectIds(v, path, ctx.hints, wanted));
  const names = new Map();
  await Promise.all([...wanted].map(async ([kind, ids]) => {
    try {
      names.set(kind, await lookup(kind, [...ids], ctx.key));
    } catch (error) {
      console.warn(`Could not load names (${kind}): ${error.message}`);
      ctx.failed = true;
    }
  }));
  return names;
}

function primitiveText(value, path, ctx, names) {
  const kind = hintFor(ctx.hints, path);
  if (kind === 'coins' && typeof value === 'number') return coinText(value);
  if (kind) return names.get(kind)?.get(value)?.name ?? String(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return value.toLocaleString(LOCALE);
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value)) return new Date(value).toLocaleString(LOCALE);
  return cleanText(String(value));
}

/** Naam met (indien bekend) icoon of kleurstaal. */
export function entity(info, fallback) {
  const rarity = info?.rarity ? `rarity-${info.rarity.toLowerCase()}` : '';
  const node = el('span', { class: `entity ${rarity}`, tabindex: info ? '0' : undefined },
    info?.icon && icon(info.icon, '', 28),
    info?.color && el('span', { class: 'swatch', style: `background:rgb(${info.color.map(Number).join(',')})` }),
    el('span', { class: 'name' }, info?.name || String(fallback)),
  );
  return info ? tooltip(node, () => entityTooltip(info, fallback)) : node;
}

function cell(value, path, ctx, names) {
  if (value === null || value === undefined) return el('span', { class: 'muted' }, '—');
  if (value instanceof Money) return coins(value.copper);
  if (Array.isArray(value)) {
    if (!value.length) return el('span', { class: 'muted' }, '—');
    const list = el('ul', { class: 'nested' }, value.map((v) => el('li', {}, cell(v, path, ctx, names))));
    return value.length > 5 ? el('details', {}, el('summary', {}, `${value.length} entries`), list) : list;
  }
  if (isObject(value)) {
    return el('dl', { class: 'compact' }, Object.entries(value).flatMap(([k, v]) =>
      [el('dt', {}, columnTitle(k, join(path, k), ctx)), el('dd', {}, cell(v, join(path, k), ctx, names))]));
  }
  const kind = hintFor(ctx.hints, path);
  if (kind === 'coins' && typeof value === 'number') return coins(value);
  if (kind && kind !== 'coins') return entity(names.get(kind)?.get(value), value);
  return primitiveText(value, path, ctx, names);
}

function searchText(value, path, ctx, names) {
  if (value instanceof Money) return coinText(value.copper);
  if (Array.isArray(value)) return value.map((v) => searchText(v, path, ctx, names)).join(' ');
  if (isObject(value)) return Object.entries(value).map(([k, v]) => searchText(v, join(path, k), ctx, names)).join(' ');
  return value === null || value === undefined ? '' : primitiveText(value, path, ctx, names);
}

/**
 * Lange lijst met bladeren en zoeken. Namen worden per pagina opgezocht;
 * pas bij zoeken worden ze allemaal opgehaald.
 */
export function pagedList(rows, path, ctx, renderPage) {
  let page = 0;
  let query = '';
  let turn = 0;
  let filtered = rows;
  const body = el('div');
  const label = el('span', { class: 'muted', 'aria-live': 'polite' });
  const previous = el('button', { type: 'button', onclick: () => { page -= 1; draw(); } }, '← Previous');
  const next = el('button', { type: 'button', onclick: () => { page += 1; draw(); } }, 'Next →');

  async function draw() {
    const current = ++turn;
    body.setAttribute('aria-busy', 'true');
    try {
      if (query) {
        const all = await resolveNames(rows, path, ctx);
        if (current !== turn) return;
        const textOf = ctx.searchOf ?? ((row) => searchText(row, path, ctx, all).toLowerCase());
        filtered = rows.filter((row) => textOf(row).includes(query));
      } else {
        filtered = rows;
      }
      const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
      page = Math.min(Math.max(page, 0), pages - 1);
      const slice = filtered.slice(page * PAGE, (page + 1) * PAGE);
      ctx.failed = false;
      const names = await resolveNames(slice, path, ctx);
      if (current !== turn) return;
      body.replaceChildren(...[
        ctx.failed && notice('Some names could not be loaded; IDs are shown instead.', 'warn'),
        slice.length ? renderPage(slice, names) : notice('Nothing found.'),
      ].filter(Boolean));
      label.textContent = `${filtered.length.toLocaleString(LOCALE)} ${filtered.length === 1 ? 'entry' : 'entries'} · page ${page + 1} of ${pages}`;
      previous.disabled = page === 0;
      next.disabled = page >= pages - 1;
      previous.hidden = next.hidden = pages === 1;
    } catch (error) {
      console.error(error);
      if (current === turn) body.replaceChildren(notice(error.message, 'error'));
    } finally {
      if (current === turn) body.removeAttribute('aria-busy');
    }
  }

  let timer;
  const search = (rows.length > 10 || ctx.searchOf) && el('input', {
    type: 'search',
    placeholder: ctx.searchLabel ?? 'Search…',
    'aria-label': 'Search list',
    oninput: (event) => {
      clearTimeout(timer);
      timer = setTimeout(() => { query = event.target.value.trim().toLowerCase(); page = 0; draw(); }, 300);
    },
  });

  body.append(notice('Loading…'));
  draw();
  return el('div', {}, el('div', { class: 'toolbar' }, search, previous, next, label), body);
}

function table(rows, path, ctx, names) {
  if (!rows.every(isObject)) {
    return el('ul', { class: 'chips' }, rows.map((row) => el('li', { class: 'chip plain' }, cell(row, path, ctx, names))));
  }
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return el('div', { class: 'scroll' }, el('table', {},
    el('thead', {}, el('tr', {}, columns.map((c) => el('th', {}, columnTitle(c, join(path, c), ctx))))),
    el('tbody', {}, rows.map((row) => el('tr', {},
      columns.map((c) => el('td', {}, cell(row[c], join(path, c), ctx, names)))))),
  ));
}

function block(value, path, ctx) {
  if (Array.isArray(value)) {
    if (!value.length) return notice('No data.');
    const rows = value.filter((v) => v !== null);
    return pagedList(rows, path, ctx, (slice, names) => table(slice, path, ctx, names));
  }
  if (isObject(value)) {
    const entries = Object.entries(value);
    if (!entries.length) return notice('No data.');
    const simple = entries.filter(([, v]) => v === null || typeof v !== 'object');
    const complex = entries.filter(([, v]) => v !== null && typeof v === 'object');
    return el('div', {},
      simple.length ? lazy(async () => {
        const names = await resolveNames([Object.fromEntries(simple)], path, ctx);
        return el('dl', {}, simple.flatMap(([k, v]) => [el('dt', {}, columnTitle(k, join(path, k), ctx)), el('dd', {}, cell(v, join(path, k), ctx, names))]));
      }) : null,
      complex.map(([k, v]) => el('section', {}, el('h3', {}, columnTitle(k, join(path, k), ctx)), block(v, join(path, k), ctx))),
    );
  }
  return lazy(async () => el('p', {}, cell(value, path, ctx, await resolveNames([value], path, ctx))));
}

/** Toont willekeurige API-gegevens. */
export const dataView = (data, { hints = {}, key } = {}) => block(data, '', { hints, key });

/** Ontgrendelde zaken: "X van Y" met namen en iconen. */
export function collectionView(ids, kind, total, key) {
  if (!Array.isArray(ids)) return dataView(ids, { key });
  const ctx = { hints: { '': kind }, key };
  return el('div', {},
    el('p', { class: 'summary' }, total
      ? `${ids.length.toLocaleString(LOCALE)} of ${total.toLocaleString(LOCALE)} unlocked`
      : `${ids.length.toLocaleString(LOCALE)} unlocked`),
    ids.length ? pagedList(ids, '', ctx, (slice, names) => table(slice, '', ctx, names)) : notice('Nothing yet.'),
  );
}

/** Wat deze periode al gedaan is, afgezet tegen de volledige lijst. */
export function checklistView(done, all) {
  const finished = new Set(done);
  const extra = done.filter((id) => !all.some((g) => g.ids.includes(id)));
  const groups = extra.length ? [...all, { title: 'Other', ids: extra }] : all;
  return el('div', {},
    el('p', { class: 'summary' }, `${finished.size} completed`),
    groups.map((group) => el('section', {},
      group.title && el('h3', {}, pretty(group.title)),
      el('ul', { class: 'checklist' }, group.ids.map((id) =>
        el('li', { class: finished.has(id) ? 'done' : '' }, `${finished.has(id) ? '✔' : '○'} ${pretty(id)}`))),
    )),
  );
}

export function rawView(data) {
  const pre = el('pre');
  return el('details', {
    class: 'raw',
    ontoggle: (event) => {
      if (event.target.open && !pre.textContent) pre.textContent = JSON.stringify(data, null, 2);
    },
  }, el('summary', {}, 'Raw Data (JSON)'), pre);
}
