#!/bin/sh
set -e
cd /home/frank/.openclaw/workspace/trailhound
export PATH="$HOME/bin:$PATH"
echo "to-xml $(date +%T)"
osmium cat --overwrite data/raw/hiking.pbf -o data/raw/hiking.osm
ls -lh data/raw/hiking.osm
echo "ingest $(date +%T)"
node --max-old-space-size=6000 scripts/ingest-osm-file.mjs data/raw/hiking.osm
echo "done $(date +%T)"

