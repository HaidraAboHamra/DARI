#!/usr/bin/env python3
"""
Builds the city base map as ONE PMTiles file (read with HTTP Range requests).

  pip install pmtiles
  python3 scripts/build-pmtiles.py            # Salamiyah (default)

Tiles: OpenFreeMap (free, no key), OpenMapTiles schema - the same source and schema as
scripts/fetch-map-assets.py, so the Dari map style works on both.
Data (c) OpenStreetMap contributors (ODbL), (c) OpenMapTiles: keep the attribution in the map.
The file name carries the build date: nginx caches /map/* for 30 days.
"""
import gzip, json, math, os, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

TILEJSON = 'https://tiles.openfreemap.org/planet'
# West, south, east, north: the whole city and Shmemis castle.
BBOX = (36.95, 34.95, 37.15, 35.08)
CENTER = (37.0525, 35.0118)
MIN_ZOOM, MAX_ZOOM = 9, 14
OUT_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'apps', 'web', 'public', 'map')


def get(url):
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'dari-map-fetch/1.0', 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
                return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data
        except urllib.error.HTTPError as e:
            if e.code in (204, 404):
                return b''
        except OSError:
            pass
        time.sleep(1 + attempt * 2)
    raise RuntimeError('failed: ' + url)


def cover(z):
    n = 2 ** z
    w, s, e, nth = BBOX
    x = lambda lon: int((lon + 180) / 360 * n)
    y = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return [(z, i, j) for i in range(x(w), x(e) + 1) for j in range(y(nth), y(s) + 1)]


def main():
    meta = json.loads(get(TILEJSON))
    template = meta['tiles'][0]
    jobs = [t for z in range(MIN_ZOOM, MAX_ZOOM + 1) for t in cover(z)]
    url = lambda t: template.replace('{z}', str(t[0])).replace('{x}', str(t[1])).replace('{y}', str(t[2]))
    with ThreadPoolExecutor(8) as pool:
        tiles = dict(zip(jobs, pool.map(lambda t: get(url(t)), jobs)))
    path = os.path.join(OUT_DIR, f'salamiyah-{time.strftime("%Y%m%d")}.pmtiles')
    e7 = lambda v: int(round(v * 1e7))
    with open(path, 'wb') as f:
        writer = Writer(f)
        for t in sorted(jobs, key=lambda t: zxy_to_tileid(*t)):
            if tiles[t]:
                writer.write_tile(zxy_to_tileid(*t), gzip.compress(tiles[t], 9, mtime=0))
        writer.finalize(
            {
                'tile_type': TileType.MVT, 'tile_compression': Compression.GZIP,
                'min_zoom': MIN_ZOOM, 'max_zoom': MAX_ZOOM,
                'min_lon_e7': e7(BBOX[0]), 'min_lat_e7': e7(BBOX[1]), 'max_lon_e7': e7(BBOX[2]), 'max_lat_e7': e7(BBOX[3]),
                'center_zoom': 13, 'center_lon_e7': e7(CENTER[0]), 'center_lat_e7': e7(CENTER[1]),
            },
            {'name': 'Dari Salamiyah', 'attribution': '© OpenMapTiles © OpenStreetMap contributors', 'source': template, 'vector_layers': meta.get('vector_layers', [])},
        )
    empty = [t for t in jobs if not tiles[t]]
    print(f'{len(jobs)} tiles ({len(empty)} empty) -> {os.path.normpath(path)} {os.path.getsize(path) / 1e6:.2f} MB')


if __name__ == '__main__':
    main()
