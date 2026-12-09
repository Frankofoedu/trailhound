#!/bin/sh
set -e
cd /home/frank/.openclaw/workspace/trailhound
export PATH="$HOME/bin:$PATH"
echo "forest-filter $(date +%T)"
osmium tags-filter --overwrite data/raw/ireland.osm.pbf w/landuse=forest w/natural=wood -o data/raw/forests.pbf
ls -lh data/raw/forests.pbf
echo "forest-resolve $(date +%T)"
osmium getid -r -I data/raw/forests.pbf data/raw/ireland.osm.pbf -o /tmp/forests_full.pbf
ls -lh /tmp/forests_full.pbf
echo "forest-export $(date +%T)"
osmium export /tmp/forests_full.pbf -f geojsonseq --geometry-types=polygon -o data/raw/forests.geojsonseq
ls -lh data/raw/forests.geojsonseq
echo "merge $(date +%T)"
node --max-old-space-size=6000 scripts/merge-forest.mjs
echo "done $(date +%T)"

