// Key-beheer, laden van gegevens en navigatie.
import { getAccountAge, getCharacters, getTokenInfo } from './api.js';
import { GROUPS, NEEDED } from './endpoints.js';
import { diagnoseView, groupView } from './explorer.js';
import { clearPrices } from './prices.js';
import { searchView } from './search.js';
import { detailStats } from './stats.js';
import {
  buildView, craftingView, deathsPerHour, el, equipmentView, formatAge, inventoryView, notice, overview,
} from './views.js';

const STORAGE_KEY = 'gw2-api-key';

const TABS = [
  ['Equipment', equipmentView],
  ['Inventory', inventoryView],
  ['Build', buildView],
  ['Crafting', craftingView],
];

const $ = (id) => document.getElementById(id);
const form = $('key-form');
const input = $('key-input');
const remember = $('remember');
const status = $('status');
const app = $('app');
const view = $('view');

let state = null; // { key, permissions, characters }
let currentScreen = null; // opnieuw uitvoeren bij "Vernieuwen"
let attempt = 0; // negeert antwoorden van een eerdere of afgebroken aanmelding

function showStatus(...nodes) {
  status.replaceChildren(...nodes);
}

function forgetKey() {
  sessionStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_KEY);
}

async function connect(key, persist) {
  const current = ++attempt;
  showStatus(notice('Checking API key…'));
  form.querySelector('button').disabled = true;
  try {
    const token = await getTokenInfo(key);
    if (current !== attempt) return;
    forgetKey();
    (persist ? localStorage : sessionStorage).setItem(STORAGE_KEY, key);

    state = { key, permissions: new Set(token.permissions), characters: null };
    input.value = '';
    form.hidden = true;
    app.hidden = false;
    view.replaceChildren();
    const missing = NEEDED.filter((p) => !state.permissions.has(p));
    showStatus(...(missing.length
      ? [notice(`This key is missing these permissions: ${missing.join(', ')}. Some sections will not work.`, 'warn')]
      : []));
    await showCharacters();
  } catch (error) {
    if (current !== attempt) return;
    console.error(error);
    showStatus(notice(error.message, 'error'));
  } finally {
    form.querySelector('button').disabled = false;
  }
}

function setNav(active) {
  for (const button of $('sections').children) button.setAttribute('aria-pressed', String(button.dataset.id === active));
}

/** Laadt de karakterlijst één keer per sessie (tot "Vernieuwen"). */
async function loadCharacters(session) {
  if (!session.characters) {
    const [characters, accountAge] = await Promise.all([
      getCharacters(session.key),
      session.permissions.has('account') ? getAccountAge(session.key) : null,
    ]);
    session.characters = characters;
    session.accountAge = accountAge;
  }
  return session.characters;
}

/** Toont een scherm dat eerst gegevens moet ophalen; een later gekozen scherm wint. */
async function showAsync(load, render) {
  const session = state;
  const box = el('div', {}, notice('Loading…'));
  view.replaceChildren(box);
  try {
    const data = await load(session);
    if (box.isConnected) box.replaceChildren(render(data));
  } catch (error) {
    console.error(error);
    if (box.isConnected) {
      box.replaceChildren(
        notice(error.message, 'error'),
        el('button', { type: 'button', onclick: () => showAsync(load, render) }, 'Try Again'),
      );
    }
  }
}

function showCharacters() {
  currentScreen = showCharacters;
  setNav('characters');
  if (!state.permissions.has('characters')) {
    view.replaceChildren(notice('Characters require the "characters" permission.', 'warn'));
    return Promise.resolve();
  }
  return showAsync(loadCharacters, (characters) => overview(characters, showCharacter, state.accountAge));
}

function showCharacter(name) {
  setNav('characters');
  const character = state.characters.find((c) => c.name === name);
  const panel = el('div');
  const buttons = TABS.map(([label, render]) => el('button', {
    type: 'button',
    onclick: () => select(label, render),
  }, label));

  function select(label, render) {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === label)));
    panel.replaceChildren(render(character));
  }

  view.replaceChildren(
    el('button', { type: 'button', class: 'back', onclick: showCharacters }, '← All Characters'),
    el('h2', {}, character.name),
    el('p', { class: 'summary' },
      `Level ${character.level} ${character.race} ${character.gender} ${character.profession} · `
      + `${formatAge(character.age)} · ${character.deaths} deaths · ${deathsPerHour(character)}`),
    detailStats(character, state.key),
    el('div', { class: 'toolbar tabs' }, buttons),
    panel,
  );
  select(...TABS[0]);
}

function showSection(id, title, build) {
  currentScreen = () => showSection(id, title, build);
  setNav(id);
  view.replaceChildren(el('h2', {}, title), build(state));
}

const SECTIONS = [
  ['characters', 'Characters', showCharacters],
  ['search', 'Item Search', () => showSection('search', 'Item Search',
    (session) => searchView(session, () => loadCharacters(session)))],
  ...GROUPS.map((group) => [group.id, group.label, () => showSection(group.id, group.label,
    (session) => groupView(group, session, () => loadCharacters(session)))]),
  ['diagnose', 'Diagnostics', () => showSection('diagnose', 'Diagnostics',
    (session) => diagnoseView(session, () => loadCharacters(session)))],
];

$('sections').append(...SECTIONS.map(([id, label, show]) =>
  el('button', { type: 'button', 'data-id': id, onclick: show }, label)));

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const key = input.value.trim();
  if (key) connect(key, remember.checked);
});

$('refresh').addEventListener('click', () => {
  state.characters = null;
  clearPrices();
  currentScreen();
});

$('logout').addEventListener('click', () => {
  attempt += 1;
  forgetKey();
  state = null;
  view.replaceChildren();
  showStatus();
  app.hidden = true;
  form.hidden = false;
  remember.checked = false;
});

const saved = sessionStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY);
if (saved) connect(saved, localStorage.getItem(STORAGE_KEY) !== null);
