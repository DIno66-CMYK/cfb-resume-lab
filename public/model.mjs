export const defaults = { results: 100, opponents: 75, margin: 15 };
export const assumptionDefaults = { marginCap: 21, homeField: 6 };
export const assumptionOptions = { marginCap: [7, 14, 21, 28, 35], homeField: [0, 2, 4, 6, 8, 10, 12] };
export const record = rows => [rows.filter(g => g.win).length, rows.filter(g => !g.win).length].join('–');
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
const expectedWin = (game, homeField) => Math.max(0.05, Math.min(0.95, 1 - game.quality + homeField / 100 * game.site));
const cappedMargin = (game, cap) => Math.max(-cap, Math.min(cap, game.pf - game.pa)) / (2 * cap);

export function prepare(data) {
  const schedules = Object.fromEntries(Object.keys(data.teams).map(id => [id, []]));
  for (const [home, away, hp, ap, neutral, date, title] of data.games) {
    schedules[home].push({ opp: away, pf: hp, pa: ap, site: neutral ? 0 : 1, date, title, win: hp > ap });
    schedules[away].push({ opp: home, pf: ap, pa: hp, site: neutral ? 0 : -1, date, title, win: ap > hp });
  }
  const fbs = Object.keys(data.teams).filter(id => data.teams[id][2] === 'fbs');
  for (const id of fbs) {
    for (const game of schedules[id]) {
      const other = data.teams[game.opp];
      const againstFbs = schedules[game.opp].filter(g => g.opp !== id && data.teams[g.opp][2] === 'fbs');
      const wins = againstFbs.filter(g => g.win).length;
      game.quality = other[2] === 'fbs' ? (wins + 2) / (againstFbs.length + 4) : 0.1;
      game.expected = expectedWin(game, assumptionDefaults.homeField);
      game.result = game.win ? 0.5 : -0.5;
      game.difficulty = 0.5 - game.expected;
      game.margin = cappedMargin(game, assumptionDefaults.marginCap);
    }
  }
  return { fbs, schedules };
}

export function rank(data, prepared, weights = defaults, assumptions = assumptionDefaults) {
  const { fbs, schedules } = prepared;
  const rows = fbs.map(id => {
    const games = schedules[id];
    const score = mean(games.map(game => contribution(gameComponents(game, assumptions), weights)));
    return { id, score, record: record(games), games: games.length, sos: mean(games.map(g => g.quality)) };
  });
  return orderRankings(rows, row => row.games, row => data.teams[row.id][0]);
}

function orderRankings(rows, gamesPlayed, teamName) {
  return rows.sort((a, b) => Number(gamesPlayed(b) > 0) - Number(gamesPlayed(a) > 0)
    || Math.round(b.score * 1e9) - Math.round(a.score * 1e9) || teamName(a).localeCompare(teamName(b), 'en'))
    .map((row, i) => ({ ...row, rank: i + 1 }));
}

export function gameComponents(game, { homeField, marginCap } = assumptionDefaults) {
  return {
    result: game.result,
    difficulty: 0.5 - expectedWin(game, homeField),
    margin: cappedMargin(game, marginCap)
  };
}

export function averageComponents(games, assumptions = assumptionDefaults) {
  const components = games.map(game => gameComponents(game, assumptions));
  return {
    result: mean(components.map(game => game.result)),
    difficulty: mean(components.map(game => game.difficulty)),
    margin: mean(components.map(game => game.margin))
  };
}

export function rankAggregates(rows, weights = defaults, { homeField, marginCap } = assumptionDefaults) {
  const scored = rows.map(row => ({ ...row, score: contribution({
    result: row.components.result,
    difficulty: row.scenarios?.homeField[homeField] ?? row.components.difficulty,
    margin: row.scenarios?.marginCap[marginCap] ?? row.components.margin
  }, weights) }));
  return orderRankings(scored, row => row.gamesPlayed, row => row.team);
}

export function contribution(components, { results, opponents, margin }) {
  return results * components.result + Math.min(results, opponents) * components.difficulty + margin * components.margin;
}

export function conferences(data, prepared) {
  const { fbs, schedules } = prepared;
  const sample = fbs.flatMap(id => schedules[id].filter(g => data.teams[g.opp][2] === 'fbs'
    && data.teams[id][1] !== data.teams[g.opp][1]).map(g => ({ ...g, group: data.teams[id][1], other: data.teams[g.opp][1] })));
  const groups = [...new Set(fbs.map(id => data.teams[id][1]))].sort();
  const strength = groups.map(group => {
    const games = sample.filter(g => g.group === group);
    return { group, count: games.length, record: record(games),
      rating: games.reduce((sum, g) => sum + Number(g.win) - g.expected, 0) / (games.length + 12) };
  }).sort((a, b) => b.rating - a.rating || a.group.localeCompare(b.group));
  const crossTier = sample.filter(g => data.p4.includes(g.group) && !data.p4.includes(g.other));
  return { groups, strength, sample, crossTier };
}

export function select2026(data, order) {
  const required = data.p4.map(group => data.champions[group]);
  required.push(order.find(id => data.g6.includes(data.teams[id][1])));
  if (required.some(id => !id || !order.includes(id)) || order.length < 12) return [];
  const notreDame = order.slice(0, 12).find(id => data.teams[id][0] === 'Notre Dame');
  if (notreDame) required.push(notreDame);
  const qualified = new Set(required);
  for (const id of order) {
    if (qualified.size === 12) break;
    qualified.add(id);
  }
  return order.filter(id => qualified.has(id));
}

export const bracket = [
  [{ id: 'a', slot: [5, 12] }, { id: 'b', slot: [8, 9] }, { id: 'c', slot: [6, 11] }, { id: 'd', slot: [7, 10] }],
  [{ id: 'e', slot: [4, 'a'] }, { id: 'f', slot: [1, 'b'] }, { id: 'g', slot: [3, 'c'] }, { id: 'h', slot: [2, 'd'] }],
  [{ id: 'i', slot: ['e', 'f'] }, { id: 'j', slot: ['g', 'h'] }],
  [{ id: 'k', slot: ['i', 'j'] }],
];
