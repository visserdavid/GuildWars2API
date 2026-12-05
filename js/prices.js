// Prijzen van de handelspost.
import { clearCache, fetchByIds } from './api.js';
import { coins } from './format.js';

const ENDPOINT = '/commerce/prices';
const MAX_AGE = 2 * 60 * 1000; // zo lang bewaart de API zelf een prijs
let since = 0;

export function clearPrices() {
  clearCache(ENDPOINT);
  since = 0;
}

/** Map id -> prijs (of null als niet verhandelbaar). Geeft null als prijzen niet op te halen zijn. */
export async function fetchPrices(ids) {
  if (Date.now() - since > MAX_AGE) {
    clearPrices();
    since = Date.now();
  }
  try {
    return await fetchByIds(ENDPOINT, ids);
  } catch (error) {
    console.warn(`Could not load prices: ${error.message}`);
    return null;
  }
}

/** Gebonden items kunnen niet verkocht worden, ook al heeft het item-id een prijs. */
export const isSellable = (entry) => !entry.binding;

/** Waarde van alle verkoopbare items, tegen de hoogste kooporder en de laagste verkoopprijs. */
export function totalValue(entries, prices) {
  const total = { buy: 0, sell: 0 };
  for (const entry of entries) {
    if (!entry || !isSellable(entry)) continue;
    const price = prices.get(entry.id);
    if (!price) continue;
    const count = entry.count ?? 1; // uitrusting heeft geen aantal
    total.buy += count * price.buys.unit_price;
    total.sell += count * price.sells.unit_price;
  }
  return total;
}

/** Tekst met bedragen, als inhoud voor een element. */
export function valueText(entries, prices) {
  if (!prices) return 'Trading Post prices are currently unavailable.';
  const { buy, sell } = totalValue(entries, prices);
  return ['Value at highest buy order: ', coins(buy), ' · at lowest sell listing: ', coins(sell)];
}
