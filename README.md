# College Football Résumé Lab

A static college football dashboard with national résumé rankings, live weighting, conference comparisons, game-by-game team views, common opponents, ranking CSV export and a fixed-tree playoff simulator. The browser computes rankings entirely from the selected season's static snapshot.

## Run and validate

Requires Node.js 24 and Python 3.12. Run `npm test` and `npm run preview`, then open `http://127.0.0.1:3000/`. The tracked demo uses original fictional data.

To validate a private export:

```sh
python scripts/import.py /path/to/cfb_schedules_2026.txt config/2026.json private/2026.json
CFB_SNAPSHOT=private/2026.json npm test
python scripts/preview.py --snapshot private/2026.json
```

The automated suite covers input validation, independent ranking arithmetic, loss credit, conference comparisons and playoff rules. With Playwright and Chromium installed, run `python tests/browser.py` against the private 2026 preview. Set `CFB_ENGINE=webkit` for Playwright WebKit with its host dependencies installed.

## Update an existing season or add another

1. Obtain a game-results snapshot with public redistribution rights. Save the full source and license reference. A browser-downloadable snapshot should be treated as public even when it is fetched automatically inside the site.
2. Copy the appropriate season config under `config/`. Set the season, UTC cutoff, conferences, expected audit totals, official ranking records and seeds. Keep rankings and seeds empty until selection is final. Use the cutoff used by the selection committee for the Selection Day snapshot. Keep later postseason records out of that snapshot.
3. Run the importer and tests privately. Compare all completed scores and team affiliations with an independent scoreboard, check any duplicate or changed records and reconcile the title-game winners and official seeds. For a source with different columns, map it to the importer's required schedule columns before importing.
4. For an authorized export, build the public asset using `python scripts/import.py /path/to/schedule.txt config/2026.json public/seasons/2026.json --redistribution-source 'Source, license and attribution'`. Add the season ID and label to `public/seasons/index.json`. After confirming its license, use `git add -f public/seasons/2026.json` to track the generated asset. The CSV download exports derived ranking scores. The site automatically loads the selected season.
5. Run the tests and inspect the season in desktop and mobile browsers. The format dispatcher currently supports the 2026 twelve-team rules. Add and test the applicable rules and bracket UI before offering a future season's playoff simulation. The CFP announced a 24-team format beginning in 2027–28.
6. Authenticate Wrangler to the intended Cloudflare account. Run `npx wrangler deploy --dry-run` followed by `npx wrangler deploy` from this repository when the release is ready. The standalone `cfb-resume-lab` configuration uses only static assets and the `workers.dev` hostname. Open the returned URL in a signed-out browser and test the season load, ranking export and CFP simulator.

## Methodology

For each team, compute the mean game contribution. Start with a signed result of ±0.5. Estimate opponent quality as `(opponent FBS wins + 2) / (opponent FBS games + 4)` after excluding all games in the head-to-head series. Assign non-FBS opponents a fixed 0.10 quality. Expectation is `1 - quality + venue`, bounded between 0.05 and 0.95. Venue is +0.06 at home, −0.06 away and zero at neutral sites. These are model parameters and the expectation serves as a benchmark for résumé credit.

Multiply the signed result by the results weight. Add `(0.5 - expectation)` times the smaller of the opponent and results weights. Add signed scoring margin, capped at 21 points and divided by 42, times the margin weight. Default weights are 100, 75 and 15. Losses score at most zero under the full slider range. Schedule quality is descriptive and the model uses opponent difficulty once. Conference ratings never change team scores. Ties in scores rounded to nine decimals are resolved alphabetically. Teams without results sort below teams with completed games.

Conference strength uses cross-affiliation FBS games and sums `actual result - expectation` across a team's conference, divided by the sample size plus 12. This shrinks sparse results toward zero. This metric estimates collective performance against the benchmark and can still be affected by schedule composition. Independents are reported as a separate group.

See [2026 validation](VALIDATION.md) for source checks and restrictions.
