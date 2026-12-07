import { advancedDefaults, advancedOptions, assumptionDefaults, assumptionOptions, bracket, conferences, contribution, defaults,
  gameComponents, prepare, rank, rankAggregates, record, select2026 } from './model.mjs';

const get = id => document.getElementById(id);
const weights = { ...defaults };
const assumptions = { ...assumptionDefaults };
const advanced = { ...advancedDefaults };
const picks = {};
let data, prepared, league, rankings, currentPage = 'national', manifest;
let isPreview = false;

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
const playedOrder = () => rankings.filter(row => row.gamesPlayed).map(row => row.id);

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
  const rows = rankings.filter(r => (!groupFilter || r.conference === groupFilter) && r.team.toLocaleLowerCase().includes(query));
  const content = rows.map(row => {
    let team = row.team;
    if (isPreview) {
      team = el('button', row.team, { type: 'button' });
      team.onclick = () => { get('team-a').value = row.id; show('teams'); get('team-a').focus(); };
    }
    return [row.rank, team, row.conference, row.record, row.gamesPlayed ? score(row.score) : '—',
      row.gamesPlayed ? pct(row.scheduleQuality) : '—'];
  });
  get('national-table').replaceChildren(content.length
    ? table('National rankings', ['Rank', 'Team', 'Conference', 'W–L', 'Score', 'Schedule quality'], content, [2, 5])
    : el('p', 'No teams match those filters.'));
}

function conference() {
  const cross = isPreview ? { count: league.crossTier.length, record: record(league.crossTier) } : league.powerFour;
  const total = isPreview ? league.sample.length / 2 : league.crossConferenceGames;
  get('conference-data').replaceChildren(
    el('p', `${total} completed FBS games between different conferences or independent affiliations.`),
    el('p', `Power Four vs. other FBS teams: ${cross.record} across ${cross.count} games (includes independents).`),
    table('Conference strength', ['Rank', 'Conference', 'W–L', 'Games', 'Adjusted'], league.strength.map((r, i) =>
      [i + 1, r.group, r.record, r.count, r.count ? pct(r.rating) : '—']))
  );
  if (!isPreview) return;
  const from = get('conference-filter').value;
  get('conference-matrix').replaceChildren(table(`${from} head-to-head records`, ['Opponent conference', 'W–L', 'Games'],
    league.groups.filter(g => g !== from).map(other => {
      const games = league.sample.filter(g => g.group === from && g.other === other);
      return [other, games.length ? record(games) : '—', games.length];
    })));
}

function teamCard(id) {
  const row = ranked(id);
  const panel = el('article');
  panel.append(el('h3', name(id)), el('p', `No. ${row.rank} · ${group(id)} · ${row.record} · Score ${row.gamesPlayed ? score(row.score) : '—'} · Schedule quality ${row.gamesPlayed ? pct(row.scheduleQuality) : '—'}`));
  panel.append(table(`${name(id)} schedule`, ['Opponent', 'Site', 'Result', 'Quality', 'Points'],
    prepared.schedules[id].map(g => [name(g.opp) + (g.title ? ' (title game)' : ''), site(g.site), result(g),
      pct(g.quality), score(contribution(gameComponents(g, assumptions), weights))]), [3]));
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

function renderBracket() {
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
}

function playoffs() {
  if (isPreview) renderBracket();
  const labRanks = new Map(rankings.map(row => [row.team, row.rank]));
  const rows = isPreview ? data.rankings.map(([team, standing], index) => [
    index + 1, team, standing, data.seeds.indexOf(team) + 1 || '—', labRanks.get(team) ?? '—'
  ]) : data.cfp.map(row => [row.officialRank ?? '—', row.team, row.record, row.officialSeed ?? '—', labRanks.get(row.team) ?? '—']);
  get('cfp-compare').replaceChildren(rows.length ? table('Official CFP comparison',
    ['CFP rank', 'Team', 'W–L', 'CFP seed', 'Lab rank'], rows) : el('p', 'Official CFP rankings are unavailable for this season.'));
}

function methodology() {
  const sources = [el('h3', 'Sources'), el('p', data.source)];
  const links = [[data.scheduleSource, 'SportsDataverse schedule source'],
    [data.scheduleLicense, 'CC BY 4.0 for the SportsDataverse contribution'],
    [data.rankingsSource, 'CFP Selection Day rankings'], [data.rulesSource, 'CFP format and qualification']];
  for (const [url, label] of links) {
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
  if (!isPreview) {
    rankings = rankAggregates(data.rankings, weights, assumptions, advanced);
    return;
  }
  rankings = rank(data, prepared, weights, assumptions).map(({ id, games, sos, ...row }) => ({
    ...row, id, team: name(id), conference: group(id), gamesPlayed: games, scheduleQuality: sos
  }));
  clearPicks();
}

function setSlider(input, value) {
  input.value = value;
  const unit = input.dataset.unit;
  const display = unit ? `${input.value} ${unit}` : input.value;
  get(`${input.id}-value`).value = display;
  if (unit) input.setAttribute('aria-valuetext', display);
}

function setupSliders(container, prefix, selected, controls) {
  for (const [key, { label: description, values = [0, 1, 100], unit = '' }] of Object.entries(controls)) {
    const id = `${prefix}-${key}`;
    const output = el('output', undefined, { id: `${id}-value`, for: id, 'aria-hidden': 'true' });
    const input = el('input', undefined, { id, type: 'range', min: values[0], max: values.at(-1),
      step: values[1] - values[0], 'data-unit': unit });
    const label = el('label', undefined, { for: id });
    const line = el('span', description + ' ');
    line.append(output);
    label.append(line, input);
    get(container).append(label);
    input.oninput = () => {
      selected[key] = +input.value;
      setSlider(input, selected[key]);
      update();
      render();
    };
  }
}

function resetSliders(prefix, selected, preset) {
  for (const [key, value] of Object.entries(preset)) {
    selected[key] = value;
    setSlider(get(`${prefix}-${key}`), value);
  }
}

function resetSettings() {
  resetSliders('weight', weights, isPreview ? defaults : data.weights);
  resetSliders('assumption', assumptions, isPreview ? assumptionDefaults : data.assumptions ?? assumptionDefaults);
  resetSliders('advanced', advanced, data.advanced ?? advancedDefaults);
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
  isPreview = current.preview === true;
  if (!isPreview && snapshot.format !== 'derived') throw new Error('The public season requires derived results.');
  data = snapshot;
  const adjustable = isPreview || data.rankings.every(row => row.components);
  for (const control of document.querySelectorAll('[data-preview-only]')) control.hidden = !isPreview;
  get('ranking-weights').hidden = !adjustable;
  get('ranking-weights').open = isPreview;
  get('fixed-weights').hidden = adjustable;
  get('scoring-assumptions').hidden = !isPreview && !data.assumptions;
  get('advanced-settings').hidden = isPreview || !data.advanced;
  get('advanced-settings').open = false;
  get('notice').textContent = current.notice || '';
  if (isPreview) {
    prepared = prepare(data);
    league = conferences(data, prepared);
    const teams = [...prepared.fbs].sort((a, b) => name(a).localeCompare(name(b), 'en')).map(id => [id, name(id)]);
    options(get('conference-filter'), league.groups.map(group => [group, group]));
    options(get('team-a'), teams);
    options(get('team-b'), [['', 'No comparison'], ...teams]);
    get('field').value = data.seeds.length ? 'official' : 'lab';
  } else {
    prepared = undefined;
    league = data.conference;
  }
  resetSettings();
  if (adjustable) {
    update();
  } else {
    rankings = data.rankings;
    const { results, opponents, margin } = weights;
    get('fixed-weights').textContent = `Fixed weights · Results ${results} · Opponent and venue ${opponents} · Margin ${margin}`;
  }
  const groups = [...new Set(rankings.map(row => row.conference))].sort().map(group => [group, group]);
  options(get('filter'), [['', 'All conferences'], ...groups]);
  const finals = isPreview ? data.games.length : data.completedGames;
  get('snapshot').textContent = `${rankings.length} FBS teams · ${finals} finals · Through ${data.through}`;
  show('national');
}

function download() {
  if (!data) return;
  const fields = ['season', 'through', 'rank', 'team', 'conference', 'record', 'games', 'score', 'opponent_quality',
    ...Object.keys(weights), 'margin_cap', 'home_field_pp', 'opponent_prior_games', 'win_loss_balance', 'opponent_schedule_pct'];
  const rows = rankings.map(r => [data.season, data.through, r.rank, r.team, r.conference, r.record, r.gamesPlayed,
    r.gamesPlayed ? r.score.toFixed(9) : '', r.gamesPlayed ? r.scheduleQuality.toFixed(9) : '',
    ...Object.values(weights), assumptions.marginCap, assumptions.homeField,
    advanced.priorGames, advanced.winBalance, advanced.opponentSchedule]);
  const csv = [fields, ...rows].map(row => row.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  el('a', undefined, { href: url, download: `cfb-resume-${data.season}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const failed = error => { get('notice').textContent = error.message; };
setupSliders('weights', 'weight', weights, {
  results: { label: 'Game results' },
  opponents: { label: 'Opponent and venue adjustment' },
  margin: { label: 'Scoring margin' }
});
setupSliders('assumptions', 'assumption', assumptions, {
  marginCap: { label: 'Margin cap', values: assumptionOptions.marginCap, unit: 'points' },
  homeField: { label: 'Home-field adjustment', values: assumptionOptions.homeField, unit: 'percentage points' }
});
setupSliders('advanced', 'advanced', advanced, {
  priorGames: { label: 'Opponent record smoothing', values: advancedOptions.priorGames, unit: 'prior games' },
  winBalance: { label: 'Win quality vs. loss forgiveness' },
  opponentSchedule: { label: 'Opponents’ schedules', values: advancedOptions.opponentSchedule, unit: 'percent' }
});
get('reset').onclick = () => { resetSettings(); update(); render(); };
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
