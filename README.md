# Trailhound

A personal trail finder: ingest open GPX/routes, index them by metadata, browse on a map, and (later) record hikes into Samsung Health.

## What exists now (2026-12-09)

- `scripts/ingest-bbox.mjs` — pulls an OSM bbox via the free OSM API, finds `route=hiking|foot` relations, stitches member ways into a track, computes distance, computes `wooded_share` by intersecting the track with OSM `landuse=forest` / `natural=wood` polygons, writes GPX + `data/index.json`.
- `web/index.html` — MapLibre UI: search by name, filter by wooded share and distance, click a trail to draw its GPX and fit bounds.
- 12 trails from the Glendalough/Wicklow bbox as a working sample.

Run:

```
node scripts/ingest-bbox.mjs 52.95 -6.42 53.01 -6.28
python3 -m http.server 8099   # then open /web/
```

## Source strategy

- **OSM route relations** are the only large, legally clean GPX corpus (ODbL). Overpass API is banned from this host, so country-scale ingest should use the Geofabrik Ireland extract (~420 MB) processed locally, not public Overpass.
- Wikiloc / AllTrails / Komoot GPX: do not scrape. ToS + copyright. REA can study app behaviour, not lift content.
- No photos in OSM. Use Mapillary (CC-BY-SA) or Wikimedia Commons geosearch, or user uploads.

## Metadata model (per trail)

`id, name, ref, network, distance_km, points, wooded_share, sac_scale, surface, osm_url, description, symbol, file`

Derived candidates next: elevation gain (Copernicus DEM), loop vs out-and-back (start/end distance), nearest town, difficulty, surface mix, water/views POIs.

## Health integration (important)

Third-party apps cannot write directly into Samsung Health. The supported route is Android **Health Connect**: write an `ExerciseSessionRecord` (activity type hiking) plus `ExerciseRoute` and let Samsung Health read it. Samsung's own Health Data SDK is partner-gated.

So: browse/search/GPX download can be a web app; recording + health sync needs a native Android app (Kotlin + Health Connect). A PWA cannot write to Health Connect.

## Licensing

OSM data © OpenStreetMap contributors, ODbL. Attribution required; derived databases share-alike.


## Status — 2026-12-09

Live: https://frankofoedu.github.io/trailhound/

Working: 961 OSM hiking routes (883 named), GPX per route, map with all routes + clusters,
filters (difficulty, length, climb, route type, features, paved, dog, day hikes, my trails),
detail sheet (Google Maps directions, GPX download, in-app GPS recording),
Wikimedia Commons photos, place search, save/complete/rating/notes in localStorage.

Known issues / next:
- 43 routes are long-distance superroutes (>60 km, e.g. Ulster Way 1789 km). Flagged long_distance;
  "Day hikes only" hides them. Proper fix is splitting them into stages.
- 78 unnamed route relations are hidden from the UI.
- Elevation comes from opentopodata (EU-DEM) sampled at ~50 points; gain is approximate.
- County is nearest-centroid, so border trails can be mislabelled.
- Browser recording stops when the tab is backgrounded; the native Android app is needed for real hikes.
- Health Connect / Samsung Health integration not started (Android only).
- Save state is per-browser localStorage, not synced.

## Updating the data

    sh scripts/build-national.sh     # download extract, filter, resolve members, ingest
    node scripts/enrich-national.mjs # elevation + difficulty (rate-limited)
    node scripts/build-routes-geojson.mjs
    sh scripts/build-site.sh         # copy into docs/
    node scripts/validate.mjs        # must print OK
    git commit -am "data" && git push

