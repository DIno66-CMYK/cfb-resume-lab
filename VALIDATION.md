# 2026 Selection Day validation

## Results

- The schedule contains 902 unique game IDs and no duplicate same-date matchups. It contains 901 completed games, including 10 conference title games and 127 games against FCS teams. The Dec. 12 Army–Navy game was scheduled after Selection Day and contributes no result.
- All 901 scores matched the [NCAA FBS scoreboards for weeks 1–14](https://www.ncaa.com/scoreboard/football/fbs/2026/14). FBS affiliation values matched the NCAA scoreboard after normalizing provider labels. The snapshot includes 138 FBS teams across ten conferences plus two independents.
- Ten title games and five other same-affiliation games carry a false conference-game flag. All completed games enter team résumés. The conference-strength comparison requires different affiliations and uses 188 FBS matchups. This avoids treating championship games or same-affiliation nonconference games as cross-conference evidence. The snapshot shows 13 pre-championship games for San José State and 11 each for Army and Navy before their meeting.
- The independent Python implementation matched all JavaScript team scores within 0.0000000001 under three weight settings. The tests also checked that losses cannot add credit. Elo, win-probability fields, conference strength and CFP rankings do not enter team scores.
- All 25 final CFP records match the imported finals. Georgia, Utah, Notre Dame and Wake Forest received the byes. Boise State received the final seed as the highest-ranked Group of Six team, displacing No. 12 USC from the field. The simulator uses the published automatic bids and fixed bracket matchups. [Official rankings](https://collegefootballplayoff.com/news/2026/12/6/rankings) · [Official format](https://collegefootballplayoff.com/sports/2024/5/29/12-team-format)
- The supplied HTML was unavailable. No differences against the original algorithm can be measured. The replacement model ranks Utah, Georgia, Notre Dame, Wake Forest and Miami first through fifth. New Mexico ranks seventh and receives the model's Group of Six automatic bid. UTSA ranks 11th and receives an at-large bid.

## Data rights

The attachment has no license or provenance statement. Its schema is consistent with a CollegeFootballData schedule export. The [CollegeFootballData API terms](https://collegefootballdata.com/terms) distinguish derived outputs and reasonable displays from raw or normalized bulk redistribution. The supplied export and its processed game-level snapshot are excluded from Git and public deployment pending source-specific permission or a replacement with explicit redistribution rights. Public assets currently contain the original fictional test fixture. The College Football Playoff release is separately attributed for the factual rankings and seeds.
