import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { advancedDefaults, advancedOptions, assumptionDefaults, assumptionOptions, averageComponents,
  averageOpponentScenario, conferences, defaults, prepare, rank, record } from '../public/model.mjs';

const read = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));
const settings = read('../config/2026.json');
const snapshot = read('../private/2026.json');
if (snapshot.season !== settings.season || snapshot.through !== settings.through ||
    snapshot.games.length !== settings.expected.finals ||
    Object.entries(settings.expected).some(([key, count]) => snapshot.audit[key] !== count)) {
  throw new Error('Import and validate the 2026 Selection Day snapshot before building the release.');
}

const prepared = prepare(snapshot);
const league = conferences(snapshot, prepared);
const opponentSchedules = advancedOptions.priorGames.flatMap(priorGames => advancedOptions.opponentSchedule.map(opponentSchedule => [
  `${priorGames}:${opponentSchedule}`, prepare(snapshot, { priorGames, opponentSchedule }).schedules
]));
const fixedPrecision = value => Number(value.toFixed(9));
const rankings = rank(snapshot, prepared).map(row => {
  const games = prepared.schedules[row.id];
  return {
    rank: row.rank,
    team: snapshot.teams[row.id][0],
    conference: snapshot.teams[row.id][1],
    record: row.record,
    gamesPlayed: row.games,
    score: fixedPrecision(row.score),
    scheduleQuality: fixedPrecision(row.sos),
    components: averageComponents(games),
    scenarios: {
      homeField: Object.fromEntries(assumptionOptions.homeField.map(homeField =>
        [homeField, averageComponents(games, { ...assumptionDefaults, homeField }).difficulty])),
      marginCap: Object.fromEntries(assumptionOptions.marginCap.map(marginCap =>
        [marginCap, averageComponents(games, { ...assumptionDefaults, marginCap }).margin]))
    },
    opponentScenarios: Object.fromEntries(opponentSchedules.map(([key, schedules]) =>
      [key, averageOpponentScenario(schedules[row.id])]))
  };
});
const byTeam = new Map(rankings.map(row => [row.team, row]));
const official = new Map(settings.rankings.map(([team, standing], i) => [team, { rank: i + 1, standing }]));
const seeds = new Map(settings.seeds.map((team, i) => [team, i + 1]));
const cfp = [...new Set([...official.keys(), ...seeds.keys()])].map(team => {
  const lab = byTeam.get(team);
  const committee = official.get(team);
  if (!lab || (committee && committee.standing.replace('-', '–') !== lab.record)) {
    throw new Error(`The audited standings do not match the CFP entry for ${team}.`);
  }
  return { team, officialRank: committee?.rank ?? null, record: lab.record,
    officialSeed: seeds.get(team) ?? null, labRank: lab.rank };
});

const results = {
  format: 'derived',
  season: settings.season,
  through: settings.through,
  completedGames: snapshot.games.length,
  weights: defaults,
  assumptions: assumptionDefaults,
  advanced: advancedDefaults,
  rankings,
  conference: {
    strength: league.strength.map(row => ({
      group: row.group, count: row.count, record: row.record, rating: fixedPrecision(row.rating)
    })),
    powerFour: { count: league.crossTier.length, record: record(league.crossTier) },
    crossConferenceGames: league.sample.length / 2
  },
  cfp,
  source: 'SportsDataverse supplied the schedule data. Résumé Lab computed the rankings and conference aggregates.',
  scheduleSource: settings.scheduleSource,
  scheduleLicense: 'https://creativecommons.org/licenses/by/4.0/',
  rankingsSource: settings.rankingsSource,
  rulesSource: settings.rulesSource
};

// Keep each generated team row together while leaving the season metadata readable.
const fields = Object.entries(results).map(([key, value]) => {
  const json = key === 'rankings' ? `[\n${value.map(row => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]`
    : JSON.stringify(value, null, 2).replaceAll('\n', '\n  ');
  return `  ${JSON.stringify(key)}: ${json}`;
});
const staging = mkdtempSync(fileURLToPath(new URL('../private/.release-', import.meta.url)));
try {
  const output = join(staging, '2026-summary.json');
  writeFileSync(output, `{\n${fields.join(',\n')}\n}\n`);
  renameSync(output, new URL('../public/seasons/2026-summary.json', import.meta.url));
} finally {
  rmSync(staging, { recursive: true });
}
console.log(`Prepared ${rankings.length} team rankings, ${league.strength.length} conference rows and ${cfp.length} CFP comparison rows.`);
