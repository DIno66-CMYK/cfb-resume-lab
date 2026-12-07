import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { advancedDefaults, advancedOptions, assumptionDefaults, assumptionOptions, gameComponents,
  prepare, rank, rankAggregates } from '../public/model.mjs';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const keys = (value, fields) => assert.deepEqual(Object.keys(value).sort(), fields.split(' ').sort());

test('the deployable directory contains only the app and the derived 2026 release', () => {
  const assets = readdirSync('public', { recursive: true, withFileTypes: true })
    .filter(entry => !entry.isDirectory())
    .map(entry => {
      assert.ok(entry.isFile(), `Public asset must be a regular file: ${entry.name}`);
      return relative('public', join(entry.parentPath, entry.name));
    });
  assert.deepEqual(assets.sort(), [
    '.assetsignore', '_headers', 'app.mjs', 'index.html', 'model.mjs',
    'seasons/2026-summary.json', 'seasons/index.json', 'style.css'
  ]);
  assert.deepEqual(read('public/seasons/index.json'), [{ id: '2026-summary', label: '2026 Selection Day' }]);
});

test('the public JSON contains season, team, conference and CFP summaries only', () => {
  const data = read('public/seasons/2026-summary.json');
  keys(data, 'format season through completedGames weights assumptions advanced rankings conference cfp source scheduleSource scheduleLicense rankingsSource rulesSource');
  assert.equal(data.format, 'derived');
  assert.equal(data.season, 2026);
  assert.match(data.through, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(data.completedGames, 901);
  for (const field of ['source', 'scheduleSource', 'scheduleLicense', 'rankingsSource', 'rulesSource']) {
    assert.equal(typeof data[field], 'string');
  }
  assert.deepEqual(data.weights, { results: 100, opponents: 75, margin: 15 });
  assert.deepEqual(data.assumptions, { marginCap: 21, homeField: 6 });
  assert.deepEqual(data.advanced, { priorGames: 4, winBalance: 50, opponentSchedule: 0 });
  const scenarioKeys = advancedOptions.priorGames.flatMap(prior => advancedOptions.opponentSchedule.map(schedule => `${prior}:${schedule}`));
  assert.equal(data.rankings.length, 138);
  const byTeam = new Map();
  for (const [index, row] of data.rankings.entries()) {
    keys(row, 'rank team conference record gamesPlayed score scheduleQuality components scenarios opponentScenarios');
    assert.equal(row.rank, index + 1);
    assert.equal(typeof row.team, 'string');
    assert.equal(typeof row.conference, 'string');
    assert.match(row.record, /^\d+–\d+$/);
    assert.equal(row.gamesPlayed, row.record.split('–').map(Number).reduce((a, b) => a + b));
    assert.ok(Number.isFinite(row.score));
    assert.ok(Number.isFinite(row.scheduleQuality));
    keys(row.components, 'result difficulty margin');
    for (const component of Object.values(row.components)) assert.ok(Number.isFinite(component) && Math.abs(component) <= 0.5);
    keys(row.scenarios, 'homeField marginCap');
    for (const [axis, choices] of Object.entries(assumptionOptions)) {
      assert.deepEqual(Object.keys(row.scenarios[axis]).map(Number), choices);
      for (const value of Object.values(row.scenarios[axis])) assert.ok(Number.isFinite(value) && Math.abs(value) <= 0.5);
    }
    assert.equal(row.scenarios.homeField[data.assumptions.homeField], row.components.difficulty);
    assert.equal(row.scenarios.marginCap[data.assumptions.marginCap], row.components.margin);
    assert.deepEqual(Object.keys(row.opponentScenarios), scenarioKeys);
    const publishSplit = row.record.split('–').every(count => Number(count) >= 3);
    for (const scenario of Object.values(row.opponentScenarios)) {
      keys(scenario, 'quality difficulty winDifficulty');
      assert.ok(Number.isFinite(scenario.quality) && scenario.quality >= 0 && scenario.quality <= 1);
      const vectors = [scenario.difficulty];
      if (publishSplit) vectors.push(scenario.winDifficulty);
      else assert.equal(scenario.winDifficulty, null);
      for (const vector of vectors) {
        assert.ok(Array.isArray(vector));
        assert.equal(vector.length, assumptionOptions.homeField.length);
        assert.ok(vector.every(value => Number.isFinite(value) && Math.abs(value) <= 0.5));
      }
    }
    byTeam.set(row.team, row.rank);
  }
  assert.equal(byTeam.size, data.rankings.length);

  keys(data.conference, 'strength powerFour crossConferenceGames');
  assert.equal(data.conference.strength.length, 11);
  assert.equal(data.conference.crossConferenceGames, 188);
  keys(data.conference.powerFour, 'count record');
  assert.equal(data.conference.powerFour.count, 89);
  assert.match(data.conference.powerFour.record, /^\d+–\d+$/);
  for (const row of data.conference.strength) {
    keys(row, 'group count record rating');
    assert.equal(typeof row.group, 'string');
    assert.ok(Number.isInteger(row.count));
    assert.match(row.record, /^\d+–\d+$/);
    assert.ok(Number.isFinite(row.rating));
  }

  assert.equal(data.cfp.length, 26);
  assert.equal(data.cfp.filter(row => row.officialRank !== null).length, 25);
  assert.equal(data.cfp.filter(row => row.officialSeed !== null).length, 12);
  for (const row of data.cfp) {
    keys(row, 'team officialRank record officialSeed labRank');
    assert.equal(typeof row.team, 'string');
    assert.ok(row.officialRank === null || Number.isInteger(row.officialRank));
    assert.ok(row.officialSeed === null || Number.isInteger(row.officialSeed));
    assert.match(row.record, /^\d+–\d+$/);
    assert.equal(row.labRank, byTeam.get(row.team));
  }
  const boise = data.cfp.find(row => row.team === 'Boise State');
  assert.equal(boise.officialRank, null);
  assert.equal(boise.officialSeed, 12);
});

test('opponent smoothing and schedule strength retain head-to-head exclusions', () => {
  const teams = Object.fromEntries(['A', 'B', 'C', 'D'].map(name => [name, [name, 'Test', 'fbs']]));
  const data = { teams, games: [['A', 'B', 21, 10], ['B', 'C', 21, 10], ['C', 'D', 21, 10]] };
  assert.equal(prepare(data).schedules.A[0].quality, 0.6);
  assert.equal(prepare(data, { priorGames: 2, opponentSchedule: 0 }).schedules.A[0].quality, 2 / 3);
  assert.equal(prepare(data, { priorGames: 4, opponentSchedule: 100 }).schedules.A[0].quality, 0.7);
});

test('a margin cap limits blowout credit and venue changes credit in opposite directions', () => {
  const game = { result: 0.5, quality: 0.5, pf: 28, pa: 7, site: -1 };
  const defaultScore = gameComponents(game);
  assert.equal(defaultScore.margin, 0.5);
  assert.equal(gameComponents(game, { marginCap: 35, homeField: 6 }).margin, 0.3);
  assert.ok(gameComponents(game, { marginCap: 21, homeField: 12 }).difficulty > defaultScore.difficulty);
  assert.ok(gameComponents({ ...game, site: 1 }, { marginCap: 21, homeField: 12 }).difficulty < 0);
  assert.equal(gameComponents({ ...game, site: 0 }, { marginCap: 21, homeField: 12 }).difficulty, 0);
});

test('public scoring restores the published defaults and recalculates the ranking for other weights', () => {
  const data = read('public/seasons/2026-summary.json');
  const initial = rankAggregates(data.rankings, data.weights);
  assert.deepEqual(initial.map(row => [row.team, row.rank, Number(row.score.toFixed(9))]),
    data.rankings.map(row => [row.team, row.rank, row.score]));
  const adjusted = rankAggregates(data.rankings, { results: 0, opponents: 0, margin: 0 });
  assert.equal(adjusted.length, data.rankings.length);
  assert.ok(adjusted.every(row => row.score === 0));
  assert.deepEqual(adjusted.map(row => row.team),
    data.rankings.map(row => row.team).sort((a, b) => a.localeCompare(b, 'en')));
});

test('public scoring matches the private game-level calculation across weight settings',
  { skip: !process.env.CFB_SNAPSHOT }, () => {
    const data = read('public/seasons/2026-summary.json');
    const snapshot = read(process.env.CFB_SNAPSHOT);
    const prepared = prepare(snapshot);
    const cases = [data.weights];
    for (const results of [0, 12, 50, 100]) {
      for (const opponents of [0, 25, 100]) {
        for (const margin of [0, 40, 100]) cases.push({ results, opponents, margin });
      }
    }
    for (const marginCap of assumptionOptions.marginCap) {
      for (const homeField of assumptionOptions.homeField) {
        const assumptions = { ...assumptionDefaults, marginCap, homeField };
        for (const weights of cases) {
          const expected = rank(snapshot, prepared, weights, assumptions);
          const actual = rankAggregates(data.rankings, weights, assumptions);
          const settings = JSON.stringify({ weights, assumptions });
          assert.deepEqual(actual.map(row => row.team), expected.map(row => snapshot.teams[row.id][0]), settings);
          for (const [index, row] of actual.entries()) {
            assert.ok(Math.abs(row.score - expected[index].score) < 1e-10, `${row.team} at ${settings}`);
          }
        }
      }
    }
  });

test('advanced public scores agree with game-level calculations and protect sparse outcome groups',
  { skip: !process.env.CFB_SNAPSHOT }, () => {
    const data = read('public/seasons/2026-summary.json');
    const snapshot = read(process.env.CFB_SNAPSHOT);
    for (const priorGames of advancedOptions.priorGames) {
      for (const opponentSchedule of advancedOptions.opponentSchedule) {
        const prepared = prepare(snapshot, { priorGames, opponentSchedule });
        const byTeam = new Map(prepared.fbs.map(id => [snapshot.teams[id][0], prepared.schedules[id]]));
        for (const homeField of [0, 6, 12]) {
          const assumptions = { ...assumptionDefaults, homeField, marginCap: 28 };
          for (const winBalance of [0, 35, 50, 100]) {
            const actual = rankAggregates(data.rankings, data.weights, assumptions, { ...advancedDefaults,
              priorGames, opponentSchedule, winBalance });
            for (const row of actual) {
              const games = byTeam.get(row.team);
              const components = games.map(game => gameComponents(game, assumptions));
              const wins = games.filter(game => game.win).length;
              const average = components.reduce((sum, game) => sum + game.difficulty, 0) / games.length;
              const exactSplit = wins >= 3 && games.length - wins >= 3;
              const expected = components.reduce((sum, game, index) => {
                const weight = games[index].win ? Math.min(1, winBalance / 50) : Math.min(1, (100 - winBalance) / 50);
                const difficulty = winBalance === 50 || exactSplit ? game.difficulty : average;
                return sum + data.weights.results * game.result + data.weights.opponents * weight * difficulty + data.weights.margin * game.margin;
              }, 0) / games.length;
              assert.ok(Math.abs(row.score - expected) < 1e-10, row.team);
            }
          }
        }
      }
    }
  });
