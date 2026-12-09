#!/bin/sh
set -e
cd /home/frank/.openclaw/workspace/trailhound
rm -rf docs
mkdir -p docs/data
cp web/index.html docs/index.html
cp data/index.json data/routes.geojson docs/data/
cp -r data/gpx docs/data/gpx
printf 'trailhound\n' > docs/.nojekyll
du -sh docs

