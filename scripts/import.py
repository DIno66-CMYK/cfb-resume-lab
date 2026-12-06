"""Validate a CFBD-format schedule snapshot and build the browser's season file."""
import argparse
import csv
from collections import Counter
from datetime import date, datetime
import json
from pathlib import Path

def require(ok, problem):
    if not ok:
        raise ValueError(problem)

def flag(value):
    require(value in ("TRUE", "FALSE"), f"invalid boolean: {value}")
    return value == "TRUE"

def normalize(rows, settings):
    teams, games, champions = {}, [], {}
    identifiers, slots = set(), set()
    counts = Counter(games=len(rows))
    conflicts = Counter()
    for row in rows:
        key = row["game_id"]
        require(key not in identifiers, f"duplicate game ID: {key}")
        identifiers.add(key)
        require(int(row["season"]) == settings["season"], f"wrong season: {key}")
        kickoff = datetime.fromisoformat(row["start_date"])
        day = kickoff.date()
        ids = [row[f"{side}_id"] for side in ("home", "away")]
        require(len(set(ids)) == 2 and all(i.isdecimal() for i in ids), f"invalid participants: {key}")
        slot = (day, *sorted(ids))
        require(slot not in slots, f"duplicate matchup on {day}: {key}")
        slots.add(slot)
        for side, team_id in zip(("home", "away"), ids):
            name, group, division = [row[f"{side}_{field}"] for field in ("team", "conference", "division")]
            require(name and group not in ("", "NA") and division in ("fbs", "fcs", "ii", "iii"),
                    f"invalid team metadata: {key}, {team_id}")
            entry = [name, group, division]
            require(teams.setdefault(team_id, entry) == entry, f"inconsistent team metadata: {team_id}")
        if not flag(row["completed"]):
            continue
        if day > date.fromisoformat(settings["through"]) or row["season_type"] != "regular":
            continue
        raw_scores = [row["home_points"], row["away_points"]]
        require(all(s.isdecimal() for s in raw_scores), f"invalid score: {key}")
        home, away = map(int, raw_scores)
        require(home != away, f"tied final: {key}")
        require(any(teams[i][2] == "fbs" for i in ids), f"no FBS participant: {key}")
        group = teams[ids[0]][1]
        same_group = group == teams[ids[1]][1]
        conference_game = flag(row["conference_game"])
        title = "Championship" in row["notes"] and same_group and group in settings["p4"] + settings["g6"]
        if same_group != conference_game:
            conflicts["title" if title else "other"] += 1
        if title:
            require(group not in champions, f"multiple title games for {group}")
            champions[group] = ids[int(away > home)]
        counts["finals"] += 1
        counts["fcsGames"] += any(teams[i][2] == "fcs" for i in ids)
        games.append([*ids, home, away, int(flag(row["neutral_site"])), day.isoformat(), int(title)])
    counts["fbs"] = sum(t[2] == "fbs" for t in teams.values())
    counts["championships"] = len(champions)
    fbs_names = [t[0] for t in teams.values() if t[2] == "fbs"]
    require(len(set(fbs_names)) == len(fbs_names), "duplicate FBS team name")
    require(all(t[1] in settings["p4"] + settings["g6"] + ["FBS Independents"]
                for t in teams.values() if t[2] == "fbs"), "unknown FBS affiliation")
    for stat, expected in settings.get("expected", {}).items():
        require(counts[stat] == expected, f"{stat}: expected {expected}, got {counts[stat]}")
    data = {**settings, "teams": teams, "games": games, "champions": champions, "audit": dict(counts)}
    return data, dict(conflicts)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("schedule", type=Path)
    parser.add_argument("settings", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--redistribution-source", help="Documented permission or licensed dataset source")
    args = parser.parse_args()
    public = Path(__file__).resolve().parents[1] / "public"
    if args.output.resolve().is_relative_to(public) and not args.redistribution_source:
        parser.error("public output requires a documented redistribution source")
    with args.schedule.open(encoding="utf-8-sig", newline="") as source:
        data, conflicts = normalize(list(csv.DictReader(source)), json.loads(args.settings.read_text()))
    data["source"] = args.redistribution_source or "User-provided schedule export. For private validation."
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(json.dumps({"counts": data["audit"], "conferenceFlagDisagreements": conflicts}, indent=2))

if __name__ == "__main__":
    main()
