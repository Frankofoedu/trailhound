#!/bin/sh
set -e
cd /home/frank/.openclaw/workspace/trailhound
export PATH="$HOME/bin:$PATH"
echo "filter $(date +%T)"
osmium tags-filter --overwrite data/raw/ireland.osm.pbf \
  r/route=hiking,foot,walking \
  w/landuse=forest w/natural=wood \
  w/natural=water w/waterway=river w/waterway=stream w/natural=beach w/historic w/leisure=park,garden \
  n/tourism=viewpoint,attraction n/natural=peak,hill,cave_entrance,beach,bay n/waterway=waterfall n/historic n/amenity=pub \
  -o data/raw/routes.pbf
ls -lh data/raw/routes.pbf
echo "resolve $(date +%T)"
osmium getid -r --overwrite -I data/raw/routes.pbf data/raw/ireland.osm.pbf -o data/raw/hiking.pbf
ls -lh data/raw/hiking.pbf
echo "xml $(date +%T)"
osmium cat --overwrite data/raw/hiking.pbf -o data/raw/hiking.osm
ls -lh data/raw/hiking.osm
echo "ingest $(date +%T)"
node --max-old-space-size=6000 scripts/ingest-osm-file.mjs data/raw/hiking.osm
echo "done $(date +%T)"

