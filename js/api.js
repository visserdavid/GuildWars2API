// Alle communicatie met de officiële Guild Wars 2 API.
const BASE = 'https://api.guildwars2.com/v2';
const SCHEMA = '2025-08-29T01:00:00.000Z';
const MAX_IDS = 200;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Doet een GET-verzoek. De key en de schemaversie gaan als query-parameter mee:
 * eigen headers (zoals Authorization) worden door de API in de browser geweigerd.
 */
export async function apiGet(path, options) {
  await acquire();
  try {
    return await request(path, options);
  } catch (error) {
    if (error.status !== 429) throw error;
    await new Promise((resolve) => setTimeout(resolve, 3000));
    return await request(path, options);
  } finally {
    release();
  }
}

// Nooit meer dan een paar verzoeken tegelijk, om onder de limiet van de API te blijven.
const MAX_PARALLEL = 4;
let running = 0;
const queue = [];
async function acquire() {
  if (running < MAX_PARALLEL) running += 1;
  else await new Promise((resolve) => queue.push(resolve));
}
function release() {
  if (queue.length) queue.shift()();
  else running -= 1;
}

async function request(path, { key, params = {} } = {}) {
  const url = new URL(BASE + path);
  url.searchParams.set('v', SCHEMA);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  if (key) url.searchParams.set('access_token', key);

  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new ApiError(0, 'Could not connect to the Guild Wars 2 API.');
  }

  let body = null;
  try {
    body = await response.json();
  } catch {
    // Sommige foutpagina's zijn geen JSON.
  }

  if (!response.ok) throw new ApiError(response.status, describeError(response.status, body?.text));
  if (body === null) throw new ApiError(response.status, 'The API returned an unreadable response.');
  return body;
}

function describeError(status, text) {
  if (status === 429) return 'Too many requests. Wait a minute and try again.';
  if (/invalid (access token|key)/i.test(text ?? '')) return 'This API key is invalid.';
  if (status === 401 || status === 403) return `Access denied: ${text ?? 'the key is missing a permission'}.`;
  return `The API returned an error (${status}${text ? `: ${text}` : ''}).`;
}

// Cache per endpoint: id -> object, of null als de API het id niet kent.
const caches = new Map();

export const clearCache = (endpoint) => caches.delete(endpoint);

/** Haalt publieke gegevens op voor een lijst id's. Geeft een Map id -> object terug. */
export async function fetchByIds(endpoint, ids) {
  if (!caches.has(endpoint)) caches.set(endpoint, new Map());
  const cache = caches.get(endpoint);

  const wanted = [...new Set(ids.filter(Boolean))];
  const missing = wanted.filter((id) => !cache.has(id));
  const chunks = [];
  for (let i = 0; i < missing.length; i += MAX_IDS) chunks.push(missing.slice(i, i + MAX_IDS));

  await Promise.all(chunks.map(async (chunk) => {
    let results = [];
    try {
      results = await apiGet(endpoint, { params: { ids: chunk.join(','), lang: 'en' } });
    } catch (error) {
      if (error.status !== 404) throw error; // 404 = geen enkel id bekend
    }
    for (const entry of results) cache.set(entry.id, entry);
    for (const id of chunk) if (!cache.has(id)) cache.set(id, null);
  }));

  return new Map(wanted.map((id) => [id, cache.get(id)]));
}

export const getTokenInfo = (key) => apiGet('/tokeninfo', { key });

const PAGE_SIZE = 200;
const MAX_PAGES = 50;

/**
 * Haalt alle pagina's van een gepagineerd eindpunt op. De browser mag de header met het
 * aantal pagina's niet lezen, dus we gaan door tot een pagina niet vol is.
 */
export async function getAllPages(path, key) {
  const all = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    let rows;
    try {
      rows = await apiGet(path, { key, params: { page, page_size: PAGE_SIZE } });
    } catch (error) {
      if (page > 0 && /page out of range/i.test(error.message)) break;
      throw error;
    }
    all.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return all;
}

/** Totale speeltijd van het account in seconden, inclusief verwijderde karakters; null als die ontbreekt. */
export async function getAccountAge(key) {
  try {
    const { age } = await apiGet('/account', { key });
    return Number.isFinite(age) ? age : null;
  } catch (error) {
    console.warn(`Account playtime unavailable: ${error.message}`);
    return null;
  }
}

export async function getCharacters(key) {
  try {
    return await apiGet('/characters', { key, params: { ids: 'all' } });
  } catch (error) {
    if ([0, 401, 403, 429].includes(error.status)) throw error;
    // Terugvaloptie: eerst de namen, dan elk karakter apart.
    const names = await apiGet('/characters', { key });
    const characters = [];
    for (const name of names) {
      characters.push(await apiGet(`/characters/${encodeURIComponent(name)}`, { key }));
    }
    return characters;
  }
}
