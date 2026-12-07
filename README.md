# College Football Résumé Lab

A static college football dashboard with national résumé rankings, aggregate conference results, an official CFP comparison and a ranking CSV export. Open **Ranking weights** to adjust scoring weights, margin cap and home-field adjustment, or **Advanced** for opponent record smoothing, win/loss adjustment balance and opponents’ schedules. The browser updates the Lab rankings and CSV using team-level season averages. The local private preview also provides game-by-game team views, common opponents, conference head-to-head records and the playoff simulator.

## Run and validate

Requires Node.js 24 and Python 3.12. Run `npm test` and `npm run preview`, then open `http://127.0.0.1:3000/`. The tests use the original fictional fixture in `tests/fixtures/` by default. To view it, run `python scripts/preview.py --snapshot tests/fixtures/demo.json`.

To rebuild the public release from the privately stored [SportsDataverse source CSV](https://github.com/sportsdataverse/cfbfastR-data/blob/main/schedules/csv/cfb_schedules_2026.csv):

```sh
python scripts/import.py private/cfb_schedules_2026.csv config/2026.json private/2026.json
CFB_SNAPSHOT=private/2026.json npm test
npm run build:release
npm test
```

To exercise the game-level features locally:

```sh
python scripts/preview.py --snapshot private/2026.json
```

The automated suite covers input validation, independent ranking arithmetic, loss credit, conference comparisons, playoff rules and the public asset boundary. With Playwright and Chromium installed, run `python tests/browser.py` against the private 2026 preview. Set `CFB_CHROMIUM` to your Chromium executable if it differs from `/usr/bin/chromium`, or use `CFB_ENGINE=webkit` for Playwright WebKit.

## Update an existing season or add another

1. Obtain a game-results export under terms that permit the intended analysis. Keep the input and normalized game-level snapshot under `private/`, along with a record of the source and any applicable terms.
2. Copy the appropriate season config under `config/`. Set the season, UTC cutoff, conferences, expected audit totals, official ranking records and seeds. Keep rankings and seeds empty until selection is final. Use the cutoff used by the selection committee for the Selection Day snapshot. Keep later postseason records out of that snapshot.
3. Run the importer and tests privately. Compare all completed scores and team affiliations with an independent scoreboard, check any duplicate or changed records and reconcile the title-game winners and official seeds. For a source with different columns, map it to the importer's required schedule columns before importing.
4. Generate a summary for the public asset directory using the release builder. For a new season, extend the builder, the public asset allowlists, the manifest and the release tests. The CSV download exports the season-level team rankings and weight settings.
5. Run the tests and inspect both previews in desktop and mobile browsers. The private simulator currently supports the 2026 twelve-team rules. Add and test the applicable rules and bracket UI before offering a future season's simulation.
6. Verify the intended Cloudflare account and run `npx wrangler deploy --dry-run`. The standalone `cfb-resume-lab` configuration serves the allowlisted `public/` assets on `workers.dev`. After a separately authorized deployment, open the URL in a signed-out browser and check the rankings, CSV export, conference results and CFP comparison.

## Methodology

For each team, compute the mean game contribution. Start with a signed result of ±0.5. Estimate opponent quality as `(opponent FBS wins + 2) / (opponent FBS games + 4)` after excluding all games in the head-to-head series. Assign non-FBS opponents a fixed 0.10 quality. Expectation is `1 - quality + venue`, bounded between 0.05 and 0.95. Venue is +0.06 at home, −0.06 away and zero at neutral sites. These are model parameters and the expectation serves as a benchmark for résumé credit.

Opponent smoothing adjusts the number of prior games, split evenly between wins and losses. Opponents’ schedules adjusts an opponent’s quality by a share of its opponents’ average smoothed win rate relative to .500, using eligible FBS matchups and excluding games against the original two teams from the second-layer win rates. The win/loss control runs from opponent adjustment for losses only at 0, through full adjustment for both at 50, to wins only at 100. If a team has fewer than three wins or three losses, the public release estimates both outcome groups using the overall season average and the team’s win–loss record. Defaults are four prior games, a balance of 50 and zero opponents’ schedule adjustment.

Multiply the signed result by the results weight. Add `(0.5 - expectation)` times the smaller of the opponent and results weights. Add the signed scoring margin, capped at the selected point limit and divided by twice that cap, times the margin weight. This keeps the maximum margin contribution comparable across settings. Losses score at most zero under the full slider range. Schedule quality is descriptive and the model uses opponent difficulty once. Conference ratings use the default home-field adjustment. Ties in scores rounded to nine decimals are resolved alphabetically. Teams without results sort below teams with completed games.

Conference strength uses cross-affiliation FBS games and sums `actual result - expectation` across a team's conference, divided by the sample size plus 12. This shrinks sparse results toward zero. This metric estimates collective performance against the benchmark and can still be affected by schedule composition. Independents are reported as a separate group.

See [2026 validation](VALIDATION.md) for source checks and restrictions.
