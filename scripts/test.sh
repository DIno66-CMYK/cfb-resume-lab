#!/usr/bin/env sh
set -eu
python tests/import_test.py
reference=$(mktemp)
trap 'rm -f "$reference"' EXIT
snapshot=${CFB_SNAPSHOT:-tests/fixtures/demo.json}
python - "$snapshot" > "$reference" <<'PY'
import json
import sys
sys.path.insert(0, "scripts")
from reference import ranking
with open(sys.argv[1]) as source:
    data = json.load(source)
print(json.dumps([ranking(data, w) for w in [(100,75,15), (12,100,100), (0,0,0)]]))
PY
CFB_REFERENCE="$reference" node --test tests/*.test.mjs
