import { bracket, conferences, contribution, defaults, prepare, rank, record, select2026 } from './model.mjs';

const get = id => document.getElementById(id);
const weights = { ...defaults };
const labels = { results: 'Game results', opponents: 'Opponent and venue adjustment', margin: 'Scoring margin' };
const picks = {};
let data, prepared, league, rankings, currentPage = 'national', manifest;

function el(tag, value, attrs = {}) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
  return node;
}
function options(node, values) {
  node.replaceChildren(...values.map(([key, name]) => el('option', name, { value: key })));
}
function table(label, fields, rows, wide = []) {
  const grid = el('table', undefined, { 'aria-label': label });
  const header = grid.createTHead().insertRow();
  fields.forEach((field, i) => header.append(el('th', field, { scope: 'col', class: wide.includes(i) ? 'wide' : '' })));
  for (const row of rows) {
    const tr = (grid.tBodies[0] ?? grid.createTBody()).insertRow();
    row.forEach((value, i) => {
      const td = tr.insertCell();
      if (value instanceof Node) td.append(value);
      else td.textContent = value;
      if (wide.includes(i)) td.className = 'wide';
    });
  }
  const wrap = el('div', undefined, { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': label });
  wrap.append(grid);
  return wrap;
}
const name = id => data.teams[id][0];
const group = id => data.teams[id][1];
const pct = p => (p * 100).toFixed(1) + '%';
const score = n => n.toFixed(2);
const site = n => ({ '-1': 'Away', 0: 'Neutral', 1: 'Home' })[n];
const result = g => `${g.win ? 'W' : 'L'} ${g.pf}–${g.pa}`;
const clearPicks = () => Object.keys(picks).forEach(id => delete picks[id]);
const ranked = id => rankings.find(r => r.id === id);
const findTeam = team => prepared.fbs.find(id => name(id) === team);
const playedOrder = () => rankings.filter(row => row.games).map(row => row.id);

function show(page) {
  currentPage = page;
  for (const button of document.querySelectorAll('[data-page]')) {
    const active = button.dataset.page === page;
    button.setAttribute('aria-pressed', String(active));
    get(button.dataset.page).hidden = !active;
  }
  render();
}

function national() {
  const query = get('query').value.trim().toLocaleLowerCase();
  const groupFilter = get('filter').value;
  const rows = rankings.filter(r => (!groupFilter || group(r.id) === groupFilter) && name(r.id).toLocaleLowerCase().includes(query));
  const content = rows.map(r => {
    const team = el('button', name(r.id), { type: 'button' });
    team.onclick = () => { get('team-a').value = r.id; show('teams'); get('team-a').focus(); };
    return [r.rank, team, group(r.id), r.record, r.games ? score(r.score) : '—', r.games ? pct(r.sos) : '—'];
  });
  get('national-table').replaceChildren(content.length
    ? table('National rankings', ['Rank', 'Team', 'Conference', 'W–L', 'Score', 'Schedule quality'], content, [2, 5])
    : el('p', 'No teams match those filters.'));
}

function conference() {
  const from = get('conference-filter').value;
  const cross = league.crossTier;
  get('conference-data').replaceChildren(
    el('p', `Power Four vs. other FBS teams: ${record(cross)} across ${cross.length} games (includes independents).`),
    table('Conference strength', ['Rank', 'Conference', 'W–L', 'Games', 'Adjusted'], league.strength.map((r, i) =>
      [i + 1, r.group, r.record, r.count, r.count ? pct(r.rating) : '—']))
  );
  get('conference-matrix').replaceChildren(table(`${from} head-to-head records`, ['Opponent conference', 'W–L', 'Games'],
    league.groups.filter(g => g !== from).map(other => {
      const games = league.sample.filter(g => g.group === from && g.other === other);
      return [other, games.length ? record(games) : '—', games.length];
    })));
}

function teamCard(id) {
  const row = ranked(id);
  const panel = el('article');
  panel.append(el('h3', name(id)), el('p', `No. ${row.rank} · ${group(id)} · ${row.record} · Score ${row.games ? score(row.score) : '—'} · Schedule quality ${row.games ? pct(row.sos) : '—'}`));
  panel.append(table(`${name(id)} schedule`, ['Opponent', 'Site', 'Result', 'Quality', 'Points'],
    prepared.schedules[id].map(g => [name(g.opp) + (g.title ? ' (title game)' : ''), site(g.site), result(g), pct(g.quality), score(contribution(g, weights))]), [3]));
  return panel;
}
function teams() {
  const a = get('team-a').value;
  const b = get('team-b').value;
  const layout = el('div', undefined, { class: 'grid' });
  layout.append(teamCard(a));
  if (b && b !== a) layout.append(teamCard(b));
  const target = get('team-data');
  target.replaceChildren(layout);
  if (!b || a === b) return;
  const shared = [...new Set(prepared.schedules[a].map(g => g.opp))].filter(opp => prepared.schedules[b].some(g => g.opp === opp));
  target.append(el('h3', 'Common opponents'));
  target.append(shared.length ? table('Common opponents', ['Opponent', name(a), name(b)], shared.map(opp => [
    name(opp), ...[a, b].map(id => prepared.schedules[id].filter(g => g.opp === opp).map(g => `${result(g)} · ${site(g.site)}`).join('; '))
  ])) : el('p', 'These teams have no completed games against shared opponents.'));
}

function playoffs() {
  const official = get('field').value === 'official';
  const field = official ? data.seeds.map(findTeam).filter(Boolean)
    : data.rules === 'cfp-2026' ? select2026(data, playedOrder()) : [];
  const target = get('bracket-data');
  target.replaceChildren();
  if (!field.length) target.append(el('p', 'This season does not have a bracket for the selected field.'));
  if (field.length === 12) {
    target.append(table('Playoff seeds', ['Seed', 'Team'], field.map((id, i) => [i + 1, name(id)])));
    const rounds = el('div', undefined, { class: 'bracket-grid' });
    const resolved = {};
    const roundNames = ['First round', 'Quarterfinals', 'Semifinals', 'Championship'];
    bracket.forEach((round, index) => {
      const lane = el('div');
      lane.append(el('h3', roundNames[index]));
      for (const game of round) {
        const participants = game.slot.map(slot => typeof slot === 'number' ? field[slot - 1] : resolved[slot]);
        const match = el('div', undefined, { class: 'match' });
        const ready = participants.every(Boolean);
        if (ready && participants.includes(picks[game.id])) resolved[game.id] = picks[game.id];
        else delete picks[game.id];
        for (const id of participants) {
          const btn = el('button', id ? `#${field.indexOf(id) + 1} ${name(id)}` : 'Awaiting winner',
            { type: 'button', 'aria-pressed': String(!!id && resolved[game.id] === id), 'data-pick': `${game.id}-${id}` });
          btn.disabled = !ready;
          btn.onclick = () => {
            picks[game.id] = id;
            playoffs();
            document.querySelector(`[data-pick="${game.id}-${id}"]`)?.focus();
          };
          match.append(btn);
        }
        lane.append(match);
      }
      rounds.append(lane);
    });
    target.append(rounds);
    if (resolved.k) target.append(el('p', `Simulated champion: ${name(resolved.k)}`, { role: 'status' }));
  }
  const rows = data.rankings.map(([team, standing], index) => {
    const id = findTeam(team);
    const row = ranked(id);
    return [index + 1, team, standing, data.seeds.includes(team) ? data.seeds.indexOf(team) + 1 : '—', row?.rank ?? '—'];
  });
  get('cfp-compare').replaceChildren(rows.length ? table('Official CFP comparison',
    ['CFP rank', 'Team', 'W–L', 'CFP seed', 'Lab rank'], rows) : el('p', 'Official CFP rankings are unavailable for this season.'));
}

function methodology() {
  const sources = [el('h3', 'Sources'), el('p', data.source)];
  for (const [url, label] of [[data.rankingsSource, 'CFP Selection Day rankings'], [data.rulesSource, 'CFP format and qualification']]) {
    if (url) {
      const item = el('p');
      item.append(el('a', label, { href: url }));
      sources.push(item);
    }
  }
  get('sources').replaceChildren(...sources);
}

function render() {
  if (data) ({ national, conference, teams, playoff: playoffs, method: methodology })[currentPage]();
}
function update() {
  rankings = rank(data, prepared, weights);
  clearPicks();
  render();
}

function setupWeights() {
  for (const [key, description] of Object.entries(labels)) {
    const id = `weight-${key}`;
    const output = el('output', weights[key], { for: id });
    const input = el('input', undefined, { id, type: 'range', min: 0, max: 100, value: weights[key] });
    const label = el('label', undefined, { for: id });
    const line = el('span', description + ' ');
    line.append(output);
    label.append(line, input);
    get('weights').append(label);
    input.oninput = () => {
      weights[key] = +input.value;
      output.value = input.value;
      if (data) update();
    };
  }
  get('reset').onclick = () => {
    for (const [key, value] of Object.entries(defaults)) {
      const input = get(`weight-${key}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  };
}

async function json(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (HTTP ${response.status})`);
  return response.json();
}

async function load() {
  const current = manifest.find(entry => entry.id === get('season').value);
  const snapshot = await json(`./seasons/${current.id}.json`);
  if (get('season').value !== current.id) return;
  data = snapshot;
  prepared = prepare(data);
  league = conferences(data, prepared);
  const teams = [...prepared.fbs].sort((a, b) => name(a).localeCompare(name(b), 'en')).map(id => [id, name(id)]);
  const groups = league.groups.map(g => [g, g]);
  options(get('filter'), [['', 'All conferences'], ...groups]);
  options(get('conference-filter'), groups);
  options(get('team-a'), teams);
  options(get('team-b'), [['', 'No comparison'], ...teams]);
  get('field').value = data.seeds.length ? 'official' : 'lab';
  get('snapshot').textContent = `${prepared.fbs.length} FBS teams · ${data.games.length} finals · Through ${data.through}`;
  get('notice').textContent = current.notice || '';
  update();
}

function download() {
  if (!data) return;
  const fields = ['season', 'through', 'rank', 'team', 'conference', 'record', 'games', 'score', 'opponent_quality', ...Object.keys(weights)];
  const rows = rankings.map(r => [data.season, data.through, r.rank, name(r.id), group(r.id), r.record, r.games,
    r.games ? r.score.toFixed(9) : '', r.games ? r.sos.toFixed(9) : '', ...Object.values(weights)]);
  const csv = [fields, ...rows].map(row => row.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  el('a', undefined, { href: url, download: `cfb-resume-${data.season}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const failed = error => { get('notice').textContent = error.message; };
setupWeights();
for (const button of document.querySelectorAll('[data-page]')) button.onclick = () => show(button.dataset.page);
for (const id of ['query', 'filter', 'team-a', 'team-b', 'conference-filter']) get(id).oninput = render;
get('field').onchange = get('clear-picks').onclick = () => { clearPicks(); render(); };
get('download').onclick = download;
get('season').onchange = () => load().catch(failed);
try {
  manifest = await json('./seasons/index.json');
  options(get('season'), manifest.map(m => [m.id, m.label]));
  await load();
} catch (error) {
  failed(error);
}
