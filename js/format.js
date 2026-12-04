// Opmaak van getallen en geld.
export const LOCALE = 'en-GB';

export function formatCoins(copper) {
  const value = Math.abs(copper);
  const sign = copper < 0 ? '-' : '';
  return `${sign}${Math.floor(value / 10000).toLocaleString(LOCALE)} g ${Math.floor((value % 10000) / 100)} s ${value % 100} c`;
}
