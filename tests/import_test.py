import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("schedule_import", Path("scripts/import.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

SETTINGS = {"season": 2026, "through": "2026-12-06", "p4": ["ACC"], "g6": ["Pac-12"]}
GAME = {"game_id": "1", "season": "2026", "start_date": "2026-12-05T17:00:00Z",
        "home_id": "100", "away_id": "200", "home_team": "Alpha", "away_team": "Beta",
        "home_conference": "ACC", "away_conference": "ACC", "home_division": "fbs",
        "away_division": "fbs", "completed": "TRUE", "season_type": "regular", "home_points": "21",
        "away_points": "24", "notes": "ACC Championship", "conference_game": "FALSE", "neutral_site": "TRUE"}

class ImportTest(unittest.TestCase):
    def test_championship_is_recognized_despite_game_flag(self):
        snapshot, issues = module.normalize([GAME], SETTINGS)
        self.assertEqual(snapshot["champions"], {"ACC": "200"})
        self.assertEqual(issues, {"title": 1})

    def test_excluded_games_do_not_count(self):
        for override in (dict(completed="FALSE", away_points="NA"),
                         dict(start_date="2026-12-07T01:00:00Z"), dict(season_type="postseason")):
            snapshot, _ = module.normalize([{**GAME, **override}], SETTINGS)
            self.assertEqual(snapshot["games"], [])

    def test_duplicates_and_bad_scores_fail(self):
        for rows, error in (([GAME, GAME], "duplicate game ID"),
                            ([GAME, {**GAME, "game_id": "2"}], "duplicate matchup"),
                            ([{**GAME, "home_points": "24"}], "tied final"),
                            ([{**GAME, "home_points": "NA"}], "invalid score")):
            with self.assertRaisesRegex(ValueError, error):
                module.normalize(rows, SETTINGS)

if __name__ == "__main__":
    unittest.main()
