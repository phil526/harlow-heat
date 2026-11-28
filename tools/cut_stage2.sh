#!/bin/bash
# cut the stage-2 Higgsfield sheets, matching each extra sheet's scale to the character's existing frames
set -e
cd "$(dirname "$0")/.."
H() { python3 -c "import json;print(json.load(open('assets/sprites/$1.json'))['frames'][$2][5])"; }
python3 tools/cut.py art/raw/brick_x2.png brick_x2 2 4 green $(H brick 0) --anchor-bottom --ref 4 && python3 tools/center.py brick_x2 2,7
python3 tools/cut.py art/raw/vixie.png vixie 2 4 green 186 --anchor-bottom && python3 tools/center.py vixie 7
python3 tools/cut.py art/raw/static.png static 2 4 green 180 --anchor-bottom && python3 tools/center.py static 5,7
python3 tools/cut.py art/raw/grease.png grease 2 4 green 200 --anchor-bottom && python3 tools/center.py grease 7
python3 tools/cut.py art/raw/vixie_x.png vixie_x 3 5 green $(H vixie 1) --anchor-bottom --counts 4,5,3
python3 - <<'PY'
import json; p='assets/sprites/vixie_x.json'; d=json.load(open(p)); del d['frames'][6]; json.dump(d, open(p,'w'))
PY
python3 tools/center.py vixie_x 4,5
python3 tools/cut.py art/raw/static_x.png static_x 3 4 green $(H static 1) --anchor-bottom --counts 4,4,3 && python3 tools/center.py static_x 4,5
python3 tools/cut.py art/raw/grease_x.png grease_x 3 4 green $(H grease 1) --anchor-bottom --counts 4,4,3 && python3 tools/center.py grease_x 4,5
for t in rivet strobe spoke; do python3 tools/cut.py art/raw/${t}_t.png ${t}_t 1 3 green $(H $t 0); done
python3 tools/gen_extras.py
