// Schermen voor de eindpuntgroepen en de diagnose.
import { apiGet } from './api.js';
import { GROUPS, renderEndpoint } from './endpoints.js';
import { lookup } from './lookups.js';
import { el, lazy, notice, tabPicker } from './views.js';

function errorView(error, group, retry) {
  const text = group.scope === 'guild' && error.status === 403
    ? 'This section is only available to the guild leader.'
    : error.message;
  return el('div', {}, notice(text, 'error'), el('button', { type: 'button', onclick: retry }, 'Try Again'));
}

function endpointPanel(group, endpoint, context) {
  const box = el('div');
  async function run() {
    box.replaceChildren(notice('Loading…'));
    try {
      const result = await endpoint.load(context);
      box.replaceChildren(renderEndpoint(endpoint, result, context));
    } catch (error) {
      console.error(error);
      box.replaceChildren(errorView(error, group, run));
    }
  }
  run();
  const missing = !context.permissions.has(endpoint.perm);
  return el('div', {},
    el('p', { class: 'muted' }, endpoint.path),
    missing && notice(`This key does not have the "${endpoint.perm}" permission.`, 'warn'),
    box,
  );
}

const endpointTabs = (group, context) => tabPicker(group.endpoints.map((endpoint) => ({
  label: endpoint.label,
  render: () => endpointPanel(group, endpoint, context),
})));

/** Keuzelijst (karakter of gilde) met daaronder de eindpunten voor die keuze. */
function scoped(group, choices, contextFor) {
  const content = el('div');
  const select = el('select', { 'aria-label': group.label, onchange: () => show() },
    choices.map((c, i) => el('option', { value: String(i) }, c.label)));
  function show() {
    content.replaceChildren(endpointTabs(group, contextFor(choices[Number(select.value)])));
  }
  show();
  return el('div', {}, el('div', { class: 'toolbar' }, select), content);
}

async function guildChoices(session) {
  const account = await apiGet('/account', { key: session.key });
  const ids = account.guilds ?? [];
  const names = await lookup('guilds', ids, session.key);
  const leader = new Set(account.guild_leader ?? []);
  return ids.map((id) => ({ id, label: `${names.get(id)?.name ?? id}${leader.has(id) ? ' (Leader)' : ''}` }));
}

export function groupView(group, session, loadCharacters) {
  const base = { key: session.key, permissions: session.permissions };
  return lazy(async () => {
    if (group.scope === 'character') {
      const characters = await loadCharacters();
      if (!characters.length) return notice('This account has no characters yet.');
      return scoped(group, characters.map((c) => ({ character: c, label: c.name })),
        (choice) => ({ ...base, character: choice.character }));
    }
    if (group.scope === 'guild') {
      const choices = await guildChoices(session);
      if (!choices.length) return notice('This account is not in a guild.');
      return scoped(group, choices, (choice) => ({ ...base, guild: choice.id }));
    }
    return endpointTabs(group, base);
  });
}

/** Beschrijft de vorm van een antwoord zonder de waarden zelf. */
export function shape(value, depth = 0) {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    if (!value.length) return 'array(0)';
    const kinds = [...new Set(value.slice(0, 20).map((v) => shape(v, depth + 1)))];
    return `array(${value.length}) of ${kinds.slice(0, 3).join(' | ')}`;
  }
  if (typeof value === 'object') {
    if (depth > 4) return 'object';
    return `{${Object.entries(value).map(([k, v]) => `${k}: ${shape(v, depth + 1)}`).join(', ')}}`;
  }
  return typeof value;
}

async function diagnose(session, loadCharacters, report) {
  const base = { key: session.key, permissions: session.permissions };
  const characters = await loadCharacters().catch(() => []);
  const character = [...characters].sort((a, b) => b.level - a.level || b.age - a.age)[0];
  const account = await apiGet('/account', { key: session.key }).catch(() => null);
  const guild = account?.guild_leader?.[0] ?? account?.guilds?.[0];
  for (const group of GROUPS) {
    for (const endpoint of group.endpoints) {
      let line;
      if (group.scope === 'character' && !character) line = 'skipped (no character)';
      else if (group.scope === 'guild' && !guild) line = 'skipped (no guild)';
      else {
        try {
          line = `ok ${shape(await endpoint.load({ ...base, character, guild }))}`;
        } catch (error) {
          line = `ERROR ${error.status ?? ''} ${error.message}`;
        }
      }
      report(`${endpoint.path}: ${line}`);
    }
  }
}

export function diagnoseView(session, loadCharacters) {
  const output = el('textarea', { rows: '20', readonly: 'readonly', 'aria-label': 'Diagnostics report' });
  const progress = el('span', { class: 'muted', 'aria-live': 'polite' });
  const total = GROUPS.reduce((sum, g) => sum + g.endpoints.length, 0);
  const start = el('button', {
    type: 'button',
    onclick: async () => {
      start.disabled = true;
      const lines = [];
      try {
        await diagnose(session, loadCharacters, (line) => {
          lines.push(line);
          output.value = lines.join('\n');
          progress.textContent = `${lines.length} of ${total}`;
        });
        progress.textContent = 'Done';
      } catch (error) {
        progress.textContent = error.message;
      }
      start.disabled = false;
    },
  }, 'Start Diagnostics');
  return el('div', {},
    el('p', {}, 'Calls every endpoint once and shows whether it works and which fields come back. '
      + 'Values, names and your key are not included in the report.'),
    el('div', { class: 'toolbar' }, start, progress),
    output,
  );
}
