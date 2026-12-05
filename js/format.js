// Opmaak van getallen en geld.
export const LOCALE = 'en-GB';

const FILES = 'https://render.guildwars2.com/file/';
// Van groot naar klein: naam, waarde in koper en het muntsymbool uit het spel.
const UNITS = [
  ['gold', 10000, `${FILES}090A980A96D39FD36FBB004903644C6DBEFB1FFB/156904.png`],
  ['silver', 100, `${FILES}E5A2197D78ECE4AE0349C8B3710D033D22DB0DA6/156907.png`],
  ['copper', 1, `${FILES}6CF8F96A3299CFC75D5CC90617C3C70331A1EF0E/156902.png`],
];

/** Splitst een bedrag in koper in munten; voorloopnullen vallen weg. */
function coinParts(copper) {
  let rest = Math.abs(copper);
  const parts = UNITS.map(([name, size, src]) => {
    const value = Math.floor(rest / size);
    rest %= size;
    return { name, src, value };
  });
  const first = parts.findIndex((p) => p.value > 0);
  return parts.slice(first < 0 ? -1 : first);
}

const sign = (copper) => (copper < 0 ? '-' : '');

/** Bedrag als platte tekst, bv. om in te zoeken. */
export const coinText = (copper) => sign(copper)
  + coinParts(copper).map((p) => `${p.value.toLocaleString(LOCALE)} ${p.name[0]}`).join(' ');

function span(className, ...children) {
  const node = document.createElement('span');
  node.className = className;
  node.append(...children);
  return node;
}

function coinImage({ name, src }) {
  const node = document.createElement('img');
  Object.entries({ src, alt: name, width: 16, height: 16 }).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
}

/** Bedrag met de muntsymbolen en kleuren uit het spel. */
export const coins = (copper) => span('coins', ...coinParts(copper).map((p, i) => span(`coin ${p.name}`,
  `${i ? '' : sign(copper)}${p.value.toLocaleString(LOCALE)}`, coinImage(p))));

/** Markeert een waarde in algemene gegevens als geldbedrag. */
export class Money {
  constructor(copper) {
    this.copper = copper;
  }
}
