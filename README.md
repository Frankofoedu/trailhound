# Trailhound

**Find and hike Irish trails. No account, no subscription, no server.**

Trailhound is an open trail catalogue for Ireland built from OpenStreetMap: 961 hiking routes with geometry, distance, climb, difficulty, terrain and features, plus GPX export and in-app hike recording. It runs as a static site and installs nothing.

[Live app](https://frankofoedu.github.io/trailhound/) · [Report a bug](https://github.com/Frankofoedu/trailhound/issues)

## What it does

- **Browse 883 named trails** across all 32 counties, with the 78 unnamed OSM fragments hidden.
- **Filter on what matters outdoors**: difficulty, length, elevation gain, route type (loop / out-and-back / point-to-point), features (forest, lake, river, waterfall, views, beach, cave, historic, pub), paved, dog-friendly, day hikes only.
- **See every route on the map**, coloured by difficulty, with clustered pins and tap-to-open detail.
- **Search by place** — "Killarney" recentres the map and sorts everything by distance from there.
- **Trail sheet** with stats, photo strip from Wikimedia Commons, Google Maps driving directions to the trailhead, GPX download, and **Start hike** recording.
- **Personal lists**: save, mark completed, rate, and keep private notes. Stored on your device.

## Design principles

- **Static first.** Trail data is 27 MB total, so it ships as files, not queries. No backend, no database, no auth, no running costs.
- **Honest data.** Difficulty is computed from distance and climb, not invented. Missing values stay missing rather than defaulting to zero. Licences and attributions are carried through.
- **Device-owned personal data.** Saves, ratings, notes and recordings never leave the phone. That keeps health-adjacent data out of scope for a server.

## Data

| Source | Used for | Licence |
| --- | --- | --- |
| [OpenStreetMap](https://www.openstreetmap.org/) via Geofabrik | Route relations, forest polygons, POIs | ODbL 1.0 |
| [EU-DEM v1.1](https://www.opentopodata.org/) via OpenTopoData | Elevation gain and high point | Copernicus / EU-DEM |
| [Wikimedia Commons](https://commons.wikimedia.org/) | Trailhead photos | CC licences, per image |
| [Nominatim](https://nominatim.openstreetmap.org/) | Place search | ODbL |

Trail data is derived from OpenStreetMap and is therefore ODbL: attribution is required and derived databases are share-alike.

## How it works

The app is one page and a data directory:

    web/index.html              single-page app (vanilla JS + MapLibre GL)
    data/index.json             trail metadata, 961 records
    data/routes.geojson         simplified geometry for the map layer
    data/photos.json            cached Wikimedia Commons thumbnails (499 trails)
    data/gpx/<id>-<slug>.gpx    one file per route

Build pipeline (Node, plus osmium-tool):

    scripts/build-national.sh          Geofabrik extract -> filter -> resolve members -> ingest
    scripts/enrich-national.mjs        elevation + difficulty, rate-limited to 1 req/s
    scripts/build-photos.mjs           cache Commons photos near each trailhead
    scripts/build-routes-geojson.mjs   simplify geometry for the map
    scripts/build-site.sh              assemble the docs/ publish root
    scripts/validate.mjs               schema, GPX and geometry checks (exit 1 on failure)

## Running locally

    python3 -m http.server 8099
    # open http://localhost:8099/web/

Rebuilding the catalogue from scratch (needs about 1 GB free and 10 minutes):

    sh scripts/build-national.sh
    node scripts/enrich-national.mjs
    node scripts/build-routes-geojson.mjs
    sh scripts/build-site.sh
    node scripts/validate.mjs

## Deployment

GitHub Pages serves the docs/ directory from main. After any data change:

    sh scripts/build-site.sh
    node scripts/validate.mjs
    git commit -am "data: rebuild"
    git push

## Roadmap

- Split the 43 long-distance superroutes into stage-sized routes.
- Offline mode: cache the catalogue and GPX for saved trails.
- Outdoors basemap with hillshade instead of plain OSM raster.
- Native Android recorder: background GPS, offline maps, and Health Connect export so hikes appear in Samsung Health.
- Trail reviews and photos once there are users to write them.

## Known limitations

- Elevation is sampled at roughly 50 points per route, so climb is approximate.
- County labels come from the nearest county centroid; border trails can be mislabelled.
- Browser recording pauses when the tab is backgrounded or the screen locks.
- Save state is per-browser localStorage, not synced across devices.
- Long-distance routes (Ulster Way, 1,789 km) are single OSM relations; "Day hikes only" hides them.

