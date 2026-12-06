import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bracket, conferences, contribution, defaults, prepare, rank, select2026 } from '../public/model.mjs';

const file = process.env.CFB_SNAPSHOT || 'tests/fixtures/demo.json';
const data = JSON.parse(readFileSync(file));
const prepared = prepare(data);
const rankings = rank(data, prepared);
test('all team scores match independent exact arithmetic at representative weights', () => {
  const references = JSON.parse(readFileSync(process.env.CFB_REFERENCE));
  const cases = [defaults, { results: 12, opponents: 100, margin: 100 }, { results: 0, opponents: 0, margin: 0 }];
  for (const [i, weights] of cases.entries()) {
    const reference = references[i];
    const computed = rank(data, prepared, weights);
    assert.equal(computed.length, Object.keys(reference).length);
    for (const row of computed) assert.ok(Math.abs(row.score - reference[row.id]) < 1e-10, data.teams[row.id][0]);
  }
});
test('losses never earn credit and wins never lose credit at slider extrema', () => {
  for (const id of prepared.fbs) {
    for (const game of prepared.schedules[id]) {
      for (const results of [0, 100]) for (const opponents of [0, 100]) for (const margin of [0, 100]) {
        assert.ok(contribution(game, { results, opponents, margin }) * (game.win ? 1 : -1) >= 0);
      }
    }
  }
});
test('cross-conference sample contains each matchup in both orientations', () => {
  const { sample } = conferences(data, prepared);
  const cross = data.games.filter(([a,b]) => data.teams[a][2] === 'fbs' && data.teams[b][2] === 'fbs'
    && data.teams[a][1] !== data.teams[b][1]);
  assert.equal(sample.length, cross.length * 2);
  assert.equal(sample.filter(g => g.win).length, cross.length);
});
test('2026 playoff rules enforce auto bids and preserve seed order', () => {
  const order = rankings.map(r => r.id);
  const seeds = select2026(data, order);
  assert.equal(new Set(seeds).size, 12);
  for (const group of data.p4) assert.ok(seeds.includes(data.champions[group]));
  assert.ok(seeds.includes(order.find(id => data.g6.includes(data.teams[id][1]))));
  assert.deepEqual(order.filter(id => seeds.includes(id)), seeds);
  assert.deepEqual(bracket[0].map(g => g.slot), [[5,12],[8,9],[6,11],[7,10]]);
});
test('official 2026 record and seeding checks', { skip: !data.rankings.length }, () => {
  const byName = Object.fromEntries(rankings.map(r => [data.teams[r.id][0], r]));
  for (const [team, standing] of data.rankings) assert.equal(byName[team].record, standing.replace('-', '–'), team);
  const names = [...data.rankings.map(([team]) => team), ...data.seeds.filter(team => !data.rankings.some(([t]) => t === team))];
  const ids = names.map(team => byName[team].id);
  assert.deepEqual(select2026(data, ids).map(id => data.teams[id][0]), data.seeds);
});
test('Notre Dame at rank 12 is protected and the Group of Six bid can go to a non-champion', () => {
  const p4 = ['ACC', 'Big Ten', 'Big 12', 'SEC'];
  const g6 = ['Pac-12'];
  const order = Array.from({ length: 16 }, (_, i) => String(i + 1));
  const teams = Object.fromEntries(order.map((id, i) => [id, [
    i === 11 ? 'Notre Dame' : `Team ${id}`, i === 14 ? 'Pac-12' : 'Other', 'fbs'
  ]]));
  const champions = { ACC: '13', 'Big Ten': '14', 'Big 12': '16', SEC: '1', 'Pac-12': '10' };
  const seeds = select2026({ p4, g6, champions, teams }, order);
  assert.deepEqual(seeds, ['1','2','3','4','5','6','7','12','13','14','15','16']);
});
