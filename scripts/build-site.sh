#!/bin/sh
set -e
cd /home/frank/.openclaw/workspace/trailhound
rm -rf docs
mkdir -p docs/data docs/icons
cp web/index.html docs/index.html
cp web/manifest.webmanifest docs/ 2>/dev/null || true
cp web/sw.js docs/ 2>/dev/null || true
cp web/icons/*.png docs/icons/ 2>/dev/null || true
cp data/index.json data/routes.geojson data/photos.json docs/data/ 2>/dev/null || true
cp -r data/gpx docs/data/gpx
printf 'trailhound\n' > docs/.nojekyll
du -sh docs

