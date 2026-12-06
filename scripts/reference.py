"""Independent exact-arithmetic ranking implementation for audit comparisons."""
from collections import Counter
from fractions import Fraction as F
import json
import sys

def ranking(data, weights=(100, 75, 15)):
    teams = data["teams"]
    fbs = {i for i, (_, _, division) in teams.items() if division == "fbs"}
    played, won = Counter(), Counter()
    for home, away, hp, ap, *_ in data["games"]:
        for team, opponent, victory in [(home, away, hp > ap), (away, home, ap > hp)]:
            if opponent in fbs:
                played[team, opponent] += 1
                won[team, opponent] += int(victory)
    tally, games = Counter(), Counter()
    result_weight, difficulty_weight, margin_weight = weights
    for home, away, hp, ap, neutral, *_ in data["games"]:
        for team, opponent, diff, loc in [(home, away, hp-ap, 1-neutral), (away, home, ap-hp, neutral-1)]:
            if team not in fbs:
                continue
            others = fbs - {team}
            w = sum(won[opponent, other] for other in others)
            n = sum(played[opponent, other] for other in others)
            q = F(w+2, n+4) if opponent in fbs else F(1,10)
            expectation = sorted([F(1,20), 1-q+F(3*loc,50), F(19,20)])[1]
            sign = 1 if diff > 0 else -1
            tally[team] += sign * (F(result_weight,2) + F(margin_weight*min(abs(diff),21),42))
            tally[team] += min(result_weight,difficulty_weight) * (F(1,2)-expectation)
            games[team] += 1
    points = {team: tally[team] / games[team] if games[team] else F(0) for team in fbs}
    return {team: float(value) for team, value in points.items()}

if __name__ == "__main__":
    with open(sys.argv[1]) as source:
        print(json.dumps(ranking(json.load(source), tuple(map(int, sys.argv[2:])) or (100,75,15))))
