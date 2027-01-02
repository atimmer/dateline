# Dateline

Live midnight map at https://dateline.24letters.com. GitHub Pages serves the root of `main`. The `dateline` CNAME in Vercel DNS points to `atimmer.github.io`.

Open `index.html` directly. No build, third-party requests, API keys, or location permission are needed at runtime.

- Red follows the moving midnight boundary. Over open water it travels west at 15° per hour. On land and in territorial waters it follows the date in each browser-provided IANA time zone, including fractional offsets. Boundaries across the fixed International Date Line are excluded. Small islands and enclaves can have separate outlines. This is a simplified visualisation, not a navigation tool.
- Lighter blue marks daylight, fading through a warm band at dawn and dusk. Both live mode and replay estimate the Sun’s position with [NOAA’s solar equations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF). The shading follows latitude and season, independently of civil time zones. It overlays the same night imagery throughout the day.
- Live time comes from the device. Update the device's time zone database when local laws change. The countdown gives one representative town for the next local midnight. January 1 takes priority during New Year.
- Fireworks launch from mapped population centres during the first five minutes of January 1. Replay covers the nearest New Year at 1,200× from just before UTC+14 midnight to just after UTC−11 midnight. Replay bursts last a few real seconds. Pause, scrub, or return to live. Drag or scroll horizontally to pan. Pinch or scroll vertically to zoom around the pointer. On iOS Safari, the map cancels native touch scrolling from the start of a drag to prevent pull-to-refresh. The help dialog scrolls independently. Keyboard controls use arrows and +/−. Home restores tracking.

## Finding Tonga

[Open Tonga](https://dateline.24letters.com/#tonga) to center the map on Nuku’alofa. The overview labels the capital as Tonga and zooming in shows both names. Links also accept other featured labels in lowercase, such as `#auckland`. The crosshair returns to live tracking.

For Pacific islands across 180°, the coastline comparison uses the nearest solar midnight to the island’s local midnight. This keeps the moving red outline visible even when the island’s UTC offset and longitude have opposite signs.

## Map sources and regeneration

- [NASA Earth Observatory Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/), Joshua Stevens, using Suomi NPP VIIRS data from Miguel Román, NASA GSFC. `earth.jpg` is the [3600 × 1800 image](https://assets.science.nasa.gov/dynamicimage/assets/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg?w=3600&h=1800&fit=clip).
- [Natural Earth](https://www.naturalearthdata.com/), public domain. [Countries 1:50m](https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_0_countries.zip) and [populated places 1:10m](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_populated_places.zip).
- [Timezone Boundary Builder 2026f](https://github.com/evansiroky/timezone-boundary-builder/releases/tag/2026f), timezones-with-oceans.geojson.zip. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived database in [map.js](map.js) is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Extract all three archives into a temporary directory. From that directory run the following, adjusting the final path to the checkout. The script simplifies borders via shared arcs, associates places with their unsimplified time zones and writes the local atlas beside the script.

```sh
npx --yes mapshaper@0.8.40 combined-with-oceans.json -simplify dp interval=7000 keep-shapes -o format=topojson quantization=36001 zones.json
npx --yes mapshaper@0.8.40 ne_50m_admin_0_countries.shp -simplify dp interval=8500 -filter-fields ISO_A3 -o format=topojson quantization=36001 countries.json
uv run --with shapely==2.2.0 --with pyshp==3.2.1 /path/to/dateline/build_map.py
```

## Verification

With Chrome installed, run `uv run --with playwright smoke_test.py` from the checkout. Append the published URL to test Pages instead. The test sets a simulated clock in a temporary browser, checks daylight at the solstices and equinox, the countdown across six offsets and the five-minute fireworks window, checks wheel capture and vertical touch drags while monitoring the header and viewport, and exercises replay controls at phone width.
